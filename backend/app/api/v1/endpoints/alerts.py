from typing import List, Optional
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.models.alert import Alert, AlertRead
from app.models.driver import Driver
from app.models.shipment import Shipment
from app.models.user import User
from app.services.alert_ws import alert_ws_manager, register_alert_ws_hooks
from app.services.notifications import dispatch_alert_channels

router = APIRouter()
register_alert_ws_hooks()


class AlertCreate(BaseModel):
    title: str
    message: str
    category: str = "System"
    severity: str = "info"
    target_role: Optional[str] = None
    channels: Optional[List[str]] = None  # e.g., ["email", "sms", "push"]


class AlertOut(BaseModel):
    id: int
    title: str
    message: str
    category: str
    severity: str
    target_role: Optional[str] = None
    is_read: bool

    class Config:
        from_attributes = True


def _get_role_str(current_user: User) -> str:
    return (
        current_user.role.value
        if hasattr(current_user.role, "value")
        else str(current_user.role)
    )


def _get_alerts_query_for_user(
    db: Session,
    current_user: User,
    include_all: bool = False,
):
    role_str = _get_role_str(current_user)
    query = db.query(Alert)

    # Admin only sees all roles' alerts when explicitly requesting audit mode
    if role_str == "Administrator" and include_all:
        return query

    if role_str == "Driver":
        driver = (
            db.query(Driver)
            .filter(
                (Driver.user_id == current_user.id)
                | (Driver.email == current_user.email)
            )
            .first()
        )
        if not driver:
            return query.filter(False)

        conditions = [Alert.message.ilike(f"%{driver.full_name}%")]

        if driver.assigned_vehicle:
            conditions.append(
                Alert.message.ilike(f"%{driver.assigned_vehicle.registration_number}%")
            )

        shipment_filters = [Shipment.driver_id == driver.id]
        if driver.assigned_vehicle_id:
            shipment_filters.append(
                Shipment.vehicle_id == driver.assigned_vehicle_id
            )

        my_shipments = db.query(Shipment).filter(or_(*shipment_filters)).all()
        for s in my_shipments:
            if s.tracking_number:
                conditions.append(Alert.title.ilike(f"%{s.tracking_number}%"))
                conditions.append(Alert.message.ilike(f"%{s.tracking_number}%"))

        return query.filter(
            (Alert.target_role.is_(None)) | (Alert.target_role == "Driver"),
            or_(*conditions),
        )

    return query.filter(
        (Alert.target_role.is_(None)) | (Alert.target_role == role_str)
    )


@router.websocket("/ws")
async def alerts_websocket(
    websocket: WebSocket,
    token: Optional[str] = Query(default=None),
):
    await websocket.accept()

    if not token:
        await websocket.close(code=1008, reason="Missing token")
        return

    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
        )
        sub = payload.get("sub")
        email = sub.strip().lower() if isinstance(sub, str) else ""
        if not email:
            await websocket.close(code=1008, reason="Invalid token subject")
            return
    except JWTError:
        await websocket.close(code=1008, reason="Invalid or expired token")
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if not user or not user.is_active:
            await websocket.close(code=1008, reason="Inactive or unknown user")
            return
        user_id = user.id
    finally:
        db.close()

    # Reuse the already-accepted connection cleanly
    await alert_ws_manager.connect(user_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        alert_ws_manager.disconnect(user_id, websocket)


@router.get("/", response_model=List[AlertOut])
def list_alerts(
    include_all: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Seed initial demo notifications if the alerts table is completely empty
    if db.query(Alert).count() == 0:
        sample_alerts = [
            Alert(
                title="Overdue Maintenance Hold",
                message="KA-01-AB-1234 is overdue for ENGINE SERVICE by 4 day(s).",
                category="Maintenance",
                severity="critical",
                target_role="Fleet Manager",
            ),
            Alert(
                title="Vehicle Locked in Service Bay",
                message="KA-05-KL-2567 is currently locked in the bay for OIL CHANGE.",
                category="Maintenance",
                severity="warning",
                target_role="Fleet Manager",
            ),
            Alert(
                title="New Trip Assignment",
                message="Driver assigned to Bengaluru -> Hyderabad corridor (SHP-1001).",
                category="Assignment",
                severity="info",
                target_role="Driver",
            ),
            Alert(
                title="Shipment Delivered",
                message="SHP-1004 reached the destination hub on schedule.",
                category="Delivery",
                severity="success",
                target_role="Dispatcher",
            ),
            Alert(
                title="Route Update Applied",
                message="Corridor ETA recalculated due to highway congestion near Tumakuru.",
                category="Route",
                severity="warning",
                target_role=None,  # Visible to all roles
            ),
        ]
        db.add_all(sample_alerts)
        db.commit()

    query = _get_alerts_query_for_user(
        db,
        current_user,
        include_all=include_all,
    )
    alerts = query.order_by(Alert.id.desc()).all()

    # Fetch all alert IDs that THIS specific user has already marked as read
    read_ids = {
        r.alert_id
        for r in db.query(AlertRead.alert_id)
        .filter(AlertRead.user_id == current_user.id)
        .all()
    }

    return [
        AlertOut(
            id=a.id,
            title=a.title,
            message=a.message,
            category=a.category,
            severity=a.severity,
            target_role=a.target_role,
            is_read=a.id in read_ids,
        )
        for a in alerts
    ]


@router.post("/", response_model=AlertOut, status_code=status.HTTP_201_CREATED)
def create_alert(
    payload: AlertCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alert_data = payload.model_dump(exclude={"channels"})
    alert = Alert(**alert_data)
    db.add(alert)
    db.commit()
    db.refresh(alert)

    # Trigger multi-channel notifications via backend/app/services/notifications.py
    dispatch_alert_channels(
        title=alert.title,
        message=alert.message,
        category=alert.category,
        target_role=alert.target_role,
        channels=payload.channels,
    )

    return AlertOut(
        id=alert.id,
        title=alert.title,
        message=alert.message,
        category=alert.category,
        severity=alert.severity,
        target_role=alert.target_role,
        is_read=False,
    )


@router.patch("/read-all")
def mark_all_alerts_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alerts = _get_alerts_query_for_user(db, current_user).all()

    read_ids = {
        r.alert_id
        for r in db.query(AlertRead.alert_id)
        .filter(AlertRead.user_id == current_user.id)
        .all()
    }

    new_reads = [
        AlertRead(alert_id=a.id, user_id=current_user.id)
        for a in alerts
        if a.id not in read_ids
    ]
    if new_reads:
        db.add_all(new_reads)
        db.commit()

    return {"marked_read": len(new_reads)}


@router.patch("/{alert_id}/read", response_model=AlertOut)
def mark_alert_read(
    alert_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alert = (
        _get_alerts_query_for_user(db, current_user)
        .filter(Alert.id == alert_id)
        .first()
    )
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")

    existing = (
        db.query(AlertRead)
        .filter(
            AlertRead.alert_id == alert_id,
            AlertRead.user_id == current_user.id,
        )
        .first()
    )
    if not existing:
        db.add(AlertRead(alert_id=alert_id, user_id=current_user.id))
        db.commit()

    return AlertOut(
        id=alert.id,
        title=alert.title,
        message=alert.message,
        category=alert.category,
        severity=alert.severity,
        target_role=alert.target_role,
        is_read=True,
    )