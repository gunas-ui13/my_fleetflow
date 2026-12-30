import os
import shutil
import uuid
from datetime import date, datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_password_hash, verify_password
from app.api.deps import RoleChecker, get_current_user
from app.models.user import User
from app.models.driver import Driver, DriverAttendance, DriverActivityLog
from app.models.vehicle import Vehicle
from app.models.shipment import Shipment
from app.models.alert import Alert
from app.services.notifications import dispatch_alert_channels
from app.schemas.driver import (
    DriverCreate,
    DriverStatusUpdate,
    DriverAssignVehicle,
    DriverSelfProfileUpdate,
    DriverPasswordChange,
    AssignedVehicleSummary,
    DriverResponse,
)

router = APIRouter()

allow_fleet_manager = RoleChecker(["Fleet Manager"])
allow_all = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])


def log_driver_activity(db: Session, driver_id: int, action: str, details: str):
    """Records a timestamped driver activity event."""
    db.add(DriverActivityLog(driver_id=driver_id, action=action, details=details))


def serialize_driver(driver: Driver) -> DriverResponse:
    today = date.today()
    veh_summary = None
    if driver.assigned_vehicle:
        v = driver.assigned_vehicle
        veh_summary = AssignedVehicleSummary(
            id=v.id,
            registration_number=v.registration_number,
            vehicle_type=v.vehicle_type,
            capacity_kg=v.capacity_kg,
            fuel_type=v.fuel_type,
            status=v.status,
        )

    return DriverResponse(
        id=driver.id,
        user_id=driver.user_id,
        full_name=driver.full_name,
        email=driver.email or (driver.user.email if driver.user else None),
        phone=driver.phone,
        license_number=driver.license_number,
        license_type=driver.license_type,
        license_expiry=driver.license_expiry,
        status=driver.status,
        assigned_vehicle_id=driver.assigned_vehicle_id,
        assigned_vehicle_reg=driver.assigned_vehicle.registration_number if driver.assigned_vehicle else None,
        assigned_vehicle=veh_summary,
        profile_photo_url=driver.profile_photo_url,
        license_doc_url=driver.license_doc_url,
        id_proof_url=driver.id_proof_url,
        is_license_valid=(driver.license_expiry >= today) if driver.license_expiry else False,
        created_at=driver.created_at or datetime.now(timezone.utc),
    )


class AttendanceMarkRequest(BaseModel):
    attendance_date: date
    status: str  # Present | Absent | On Leave | Half Day
    notes: Optional[str] = None


class DriverVehicleRegisterRequest(BaseModel):
    registration_number: str
    vehicle_type: str = "Heavy Truck"
    capacity_kg: float
    fuel_type: str = "Diesel"


@router.get("/", response_model=List[DriverResponse])
def list_drivers(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    drivers = db.query(Driver).order_by(Driver.id.desc()).all()
    return [serialize_driver(d) for d in drivers]


@router.post("/", response_model=DriverResponse, status_code=status.HTTP_201_CREATED)
def register_driver_with_credentials(
    payload: DriverCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_fleet_manager),
):
    if payload.license_expiry < date.today():
        raise HTTPException(
            status_code=400,
            detail="Cannot register driver with an expired commercial license.",
        )

    clean_email = payload.email.strip().lower()
    if db.query(User).filter(User.email == clean_email).first():
        raise HTTPException(status_code=400, detail="A user account with this email already exists.")

    if db.query(Driver).filter(Driver.license_number == payload.license_number.strip().upper()).first():
        raise HTTPException(status_code=400, detail="License number is already registered.")

    if db.query(Driver).filter(Driver.phone == payload.phone.strip()).first():
        raise HTTPException(status_code=400, detail="Phone number is already registered to another driver.")

    # 1. Create User login account with role='Driver'
    new_user = User(
        full_name=payload.full_name.strip(),
        email=clean_email,
        hashed_password=get_password_hash(payload.password),
        role="Driver",
    )
    db.add(new_user)
    db.flush()

    # 2. Create linked Driver profile
    new_driver = Driver(
        user_id=new_user.id,
        full_name=payload.full_name.strip(),
        email=clean_email,
        phone=payload.phone.strip(),
        license_number=payload.license_number.strip().upper(),
        license_type=payload.license_type.strip().upper(),
        license_expiry=payload.license_expiry,
        status="Available",
    )
    db.add(new_driver)
    db.flush()

    log_driver_activity(
        db,
        new_driver.id,
        "DRIVER_REGISTERED",
        f"Registered driver {new_driver.full_name} ({new_driver.license_number}).",
    )

    db.commit()
    db.refresh(new_driver)
    return serialize_driver(new_driver)


# --- DRIVER SELF-SERVICE PORTAL ENDPOINTS (/me) ---

def _get_driver_for_user(db: Session, current_user: User) -> Driver:
    driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
    if not driver:
        driver = db.query(Driver).filter(Driver.email == current_user.email).first()
    if not driver:
        raise HTTPException(
            status_code=404,
            detail="Driver profile not linked yet. Please contact your Fleet Administrator.",
        )
    return driver


@router.get("/me/portal")
def get_my_driver_portal(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    driver = _get_driver_for_user(db, current_user)
    shipments = []
    if driver.assigned_vehicle_id:
        shipments = (
            db.query(Shipment)
            .filter(
                (Shipment.driver_id == driver.id)
                | (Shipment.vehicle_id == driver.assigned_vehicle_id)
            )
            .order_by(Shipment.id.desc())
            .all()
        )
    else:
        shipments = (
            db.query(Shipment)
            .filter(Shipment.driver_id == driver.id)
            .order_by(Shipment.id.desc())
            .all()
        )

    return {
        "driver": serialize_driver(driver),
        "shipments": [
            {
                "id": s.id,
                "tracking_number": s.tracking_number,
                "origin_address": s.origin_address,
                "destination_address": s.destination_address,
                "weight_kg": s.weight_kg,
                "status": s.status,
                "estimated_delivery": s.estimated_delivery,
            }
            for s in shipments
        ],
    }


@router.post("/me/register-vehicle", response_model=DriverResponse, status_code=status.HTTP_201_CREATED)
def register_my_vehicle(
    payload: DriverVehicleRegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    driver = _get_driver_for_user(db, current_user)
    if driver.assigned_vehicle_id is not None:
        raise HTTPException(status_code=400, detail="You already have an assigned vehicle.")
    if driver.status == "Suspended":
        raise HTTPException(status_code=400, detail="Suspended drivers cannot register vehicles.")
    if payload.capacity_kg <= 0:
        raise HTTPException(status_code=400, detail="Capacity must be greater than 0.")

    reg_no = payload.registration_number.strip().upper()
    if not reg_no:
        raise HTTPException(status_code=400, detail="Vehicle registration number is required.")
    if db.query(Vehicle).filter(Vehicle.registration_number == reg_no).first():
        raise HTTPException(status_code=400, detail=f"Vehicle '{reg_no}' is already registered.")

    vehicle = Vehicle(
        registration_number=reg_no,
        vehicle_type=payload.vehicle_type.strip() or "Heavy Truck",
        capacity_kg=float(payload.capacity_kg),
        fuel_type=payload.fuel_type.strip() or "Diesel",
        status="Available",
    )
    db.add(vehicle)
    db.flush()

    driver.assigned_vehicle_id = vehicle.id
    driver.status = "On Duty"
    log_driver_activity(
        db,
        driver.id,
        "VEHICLE_REGISTERED",
        f"Driver registered and linked vehicle {vehicle.registration_number}.",
    )
    db.commit()
    db.refresh(driver)
    return serialize_driver(driver)


@router.patch("/me/profile", response_model=DriverResponse)
def update_my_driver_profile(
    payload: DriverSelfProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    driver = _get_driver_for_user(db, current_user)

    if payload.phone:
        clean_phone = payload.phone.strip()
        duplicate = db.query(Driver).filter(Driver.phone == clean_phone, Driver.id != driver.id).first()
        if duplicate:
            raise HTTPException(status_code=400, detail="Mobile number is already in use.")
        driver.phone = clean_phone

    if payload.full_name:
        clean_name = payload.full_name.strip()
        driver.full_name = clean_name
        current_user.full_name = clean_name

    log_driver_activity(db, driver.id, "PROFILE_UPDATED", "Driver updated self-service profile details.")
    db.commit()
    db.refresh(driver)
    return serialize_driver(driver)


@router.post("/me/documents", response_model=DriverResponse)
def upload_driver_document(
    doc_type: str = Form(...),  # "photo", "license", or "id_proof"
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    driver = _get_driver_for_user(db, current_user)
    if doc_type not in {"photo", "license", "id_proof"}:
        raise HTTPException(status_code=400, detail="doc_type must be photo, license, or id_proof")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp", ".pdf"}:
        raise HTTPException(status_code=400, detail="Allowed file types: JPG, PNG, WEBP, PDF")

    os.makedirs("uploads/drivers", exist_ok=True)
    saved_name = f"driver_{driver.id}_{doc_type}_{uuid.uuid4().hex[:8]}{ext}"
    file_path = os.path.join("uploads", "drivers", saved_name)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    public_url = f"/uploads/drivers/{saved_name}"
    if doc_type == "photo":
        driver.profile_photo_url = public_url
    elif doc_type == "license":
        driver.license_doc_url = public_url
    elif doc_type == "id_proof":
        driver.id_proof_url = public_url

    log_driver_activity(db, driver.id, "DOCUMENT_UPLOADED", f"Uploaded {doc_type} document.")
    db.commit()
    db.refresh(driver)
    return serialize_driver(driver)


@router.patch("/me/password")
def change_my_password(
    payload: DriverPasswordChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    current_user.hashed_password = get_password_hash(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}


# --- FLEET MANAGER ASSIGNMENT & STATUS ENDPOINTS ---

@router.patch("/{driver_id}/status", response_model=DriverResponse)
def update_driver_status(
    driver_id: int,
    payload: DriverStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_fleet_manager),
):
    valid_statuses = {"Available", "On Duty", "Off Duty", "Suspended"}
    if payload.status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Status must be one of {valid_statuses}")

    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    old_status = driver.status
    driver.status = payload.status
    if payload.status in {"Off Duty", "Suspended"}:
        driver.assigned_vehicle_id = None

    log_driver_activity(
        db,
        driver.id,
        "STATUS_CHANGE",
        f"Status changed from {old_status} to {payload.status}.",
    )

    db.commit()
    db.refresh(driver)
    return serialize_driver(driver)


@router.patch("/{driver_id}/assign-vehicle", response_model=DriverResponse)
def assign_vehicle_to_driver(
    driver_id: int,
    payload: DriverAssignVehicle,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_fleet_manager),
):
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    if payload.vehicle_id is None:
        driver.assigned_vehicle_id = None
        if driver.status == "On Duty":
            driver.status = "Available"
        log_driver_activity(db, driver.id, "VEHICLE_UNASSIGNED", "Vehicle unassigned from driver.")

        alert = Alert(
            title="Vehicle Unassigned",
            message=f"Vehicle has been unassigned from {driver.full_name}.",
            category="Assignment",
            severity="info",
            target_role="Driver",
        )
        db.add(alert)
        db.commit()
        db.refresh(driver)

        dispatch_alert_channels(
            title=alert.title,
            message=alert.message,
            category=alert.category,
            target_role=alert.target_role,
            channels=["email", "sms", "push"],
            to_email=driver.email,
            to_phone=driver.phone,
        )
        return serialize_driver(driver)

    if driver.license_expiry < date.today():
        raise HTTPException(
            status_code=400,
            detail="Compliance Alert: Driver license has expired and cannot be assigned a vehicle.",
        )

    if driver.status == "Suspended":
        raise HTTPException(status_code=400, detail="Suspended drivers cannot be assigned vehicles.")

    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if vehicle.status == "Maintenance":
        raise HTTPException(status_code=400, detail="Cannot assign a vehicle currently in Maintenance.")

    already_assigned = (
        db.query(Driver)
        .filter(Driver.assigned_vehicle_id == payload.vehicle_id, Driver.id != driver.id)
        .first()
    )
    if already_assigned:
        raise HTTPException(
            status_code=400,
            detail=f"Vehicle {vehicle.registration_number} is already assigned to {already_assigned.full_name}.",
        )

    driver.assigned_vehicle_id = vehicle.id
    driver.status = "On Duty"
    log_driver_activity(
        db,
        driver.id,
        "VEHICLE_ASSIGNED",
        f"Assigned vehicle {vehicle.registration_number} ({vehicle.vehicle_type}).",
    )

    alert = Alert(
        title="Vehicle Assigned",
        message=f"Vehicle {vehicle.registration_number} ({vehicle.vehicle_type}) assigned to {driver.full_name}.",
        category="Assignment",
        severity="info",
        target_role="Driver",
    )
    db.add(alert)
    db.commit()
    db.refresh(driver)

    dispatch_alert_channels(
        title=alert.title,
        message=alert.message,
        category=alert.category,
        target_role=alert.target_role,
        channels=["email", "sms", "push"],
        to_email=driver.email,
        to_phone=driver.phone,
    )
    return serialize_driver(driver)


# --- ATTENDANCE, ACTIVITY LOGS & PERFORMANCE ANALYTICS ---

@router.post("/{driver_id}/attendance")
def mark_driver_attendance(
    driver_id: int,
    payload: AttendanceMarkRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_fleet_manager),
):
    valid = {"Present", "Absent", "On Leave", "Half Day"}
    if payload.status not in valid:
        raise HTTPException(status_code=400, detail=f"Status must be one of {valid}")

    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    record = (
        db.query(DriverAttendance)
        .filter(
            DriverAttendance.driver_id == driver_id,
            DriverAttendance.attendance_date == payload.attendance_date,
        )
        .first()
    )
    now_utc = datetime.now(timezone.utc)
    if record:
        record.status = payload.status
        record.notes = payload.notes
        if payload.status == "Present" and not record.check_in_time:
            record.check_in_time = now_utc
    else:
        record = DriverAttendance(
            driver_id=driver_id,
            attendance_date=payload.attendance_date,
            status=payload.status,
            check_in_time=now_utc if payload.status == "Present" else None,
            notes=payload.notes,
        )
        db.add(record)

    log_driver_activity(
        db,
        driver_id,
        "ATTENDANCE_MARKED",
        f"Marked {payload.status} for {payload.attendance_date.isoformat()}",
    )
    db.commit()
    db.refresh(record)
    return record


@router.get("/{driver_id}/attendance")
def list_driver_attendance(
    driver_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    records = (
        db.query(DriverAttendance)
        .filter(DriverAttendance.driver_id == driver_id)
        .order_by(DriverAttendance.attendance_date.desc())
        .all()
    )
    present_days = sum(1 for r in records if r.status == "Present")
    total_days = len(records)
    return {
        "driver_id": driver_id,
        "total_days_logged": total_days,
        "present_days": present_days,
        "attendance_rate_pct": round((present_days / total_days) * 100, 1) if total_days else 0.0,
        "records": [
            {
                "id": r.id,
                "date": r.attendance_date.isoformat(),
                "status": r.status,
                "check_in_time": r.check_in_time,
                "check_out_time": r.check_out_time,
                "notes": r.notes,
            }
            for r in records
        ],
    }


@router.get("/{driver_id}/activity-logs")
def get_driver_activity_logs(
    driver_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    logs = (
        db.query(DriverActivityLog)
        .filter(DriverActivityLog.driver_id == driver_id)
        .order_by(DriverActivityLog.id.desc())
        .limit(30)
        .all()
    )
    return [
        {
            "id": l.id,
            "action": l.action,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in logs
    ]


@router.get("/{driver_id}/analytics")
def get_driver_analytics(
    driver_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    shipments = (
        db.query(Shipment)
        .filter(Shipment.driver_id == driver_id)
        .order_by(Shipment.id.desc())
        .all()
    )

    total_trips = len(shipments)
    delivered = sum(1 for s in shipments if s.status == "Delivered")
    delayed = sum(1 for s in shipments if s.status == "Delayed")
    cancelled = sum(1 for s in shipments if s.status == "Cancelled")
    in_transit = sum(1 for s in shipments if s.status in {"Assigned", "In Transit"})

    completion_rate = round((delivered / total_trips) * 100, 1) if total_trips > 0 else 0.0
    on_time_rate = round(((delivered - delayed) / delivered) * 100, 1) if delivered > 0 else 100.0

    return {
        "driver_id": driver.id,
        "full_name": driver.full_name,
        "status": driver.status,
        "total_trips": total_trips,
        "delivered": delivered,
        "in_transit": in_transit,
        "delayed": delayed,
        "cancelled": cancelled,
        "completion_rate_pct": completion_rate,
        "on_time_rate_pct": max(0.0, on_time_rate),
    }