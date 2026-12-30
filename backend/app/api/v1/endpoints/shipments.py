import random
import string
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.deps import RoleChecker
from app.models.user import User
from app.models.shipment import Shipment
from app.models.vehicle import Vehicle
from app.models.driver import Driver
from app.models.alert import Alert
from app.services.notifications import dispatch_alert_channels
from app.schemas.shipment import (
    ShipmentCreate,
    ShipmentAssign,
    ShipmentStatusUpdate,
    ShipmentResponse,
)

router = APIRouter()

allow_dispatch = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher"])
allow_view = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])
allow_status_update = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])


def generate_tracking_number() -> str:
    suffix = "".join(random.choices(string.digits, k=6))
    return f"SHP-{suffix}"


def create_shipment_alert(
    db: Session,
    tracking_number: str,
    status_value: str,
    origin: str = "",
    destination: str = "",
    target_role: str = "ALL",
    to_email: Optional[str] = None,
    to_phone: Optional[str] = None,
    driver_name: Optional[str] = None,
    vehicle_reg: Optional[str] = None,
):
    """Automatically creates an alert in the alerts table and dispatches Email/SMS/Push."""
    severity_map = {
        "Delayed": "warning",
        "Cancelled": "critical",
        "Delivered": "success",
        "In Transit": "info",
        "Assigned": "info",
        "Created": "info",
    }
    title_map = {
        "Created": f"New Shipment Created: {tracking_number}",
        "Assigned": f"New Shipment Assigned: {tracking_number}",
        "In Transit": f"Shipment In Transit: {tracking_number}",
        "Delayed": f"Shipment Delayed: {tracking_number}",
        "Delivered": f"Shipment Delivered: {tracking_number}",
        "Cancelled": f"Shipment Cancelled: {tracking_number}",
    }

    route_text = f" ({origin} -> {destination})" if origin and destination else ""
    vehicle_text = f" on {vehicle_reg}" if vehicle_reg else ""

    if status_value == "Assigned":
        category = "Assignment"
        if target_role == "Driver":
            greeting = f"{driver_name}, you" if driver_name else "You"
            message = f"{greeting} have been assigned {tracking_number}{route_text}{vehicle_text}."
        else:
            assignee = f" to {driver_name}" if driver_name else ""
            message = f"Shipment {tracking_number}{route_text} has been assigned{assignee}{vehicle_text}."
    elif status_value == "Created":
        category = "System"
        message = f"New shipment {tracking_number}{route_text} is awaiting assignment."
    else:
        category = "Delivery" if status_value == "Delivered" else "System"
        message = f"Shipment {tracking_number}{route_text} status changed to {status_value}."

    alert = Alert(
        title=title_map.get(status_value, f"Shipment Update: {tracking_number}"),
        message=message,
        category=category,
        severity=severity_map.get(status_value, "info"),
        target_role=None if target_role == "ALL" else target_role,
    )
    db.add(alert)

    # Dispatch multi-channel notifications (Email, SMS, Push)
    dispatch_alert_channels(
        title=alert.title,
        message=alert.message,
        category=alert.category,
        target_role=target_role,
        channels=["email", "sms", "push"],
        to_email=to_email,
        to_phone=to_phone,
    )


@router.post("/", response_model=ShipmentResponse, status_code=status.HTTP_201_CREATED)
def create_shipment(
    payload: ShipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_dispatch),
):
    tracking_num = generate_tracking_number()
    while db.query(Shipment).filter(Shipment.tracking_number == tracking_num).first():
        tracking_num = generate_tracking_number()

    shipment = Shipment(
        tracking_number=tracking_num,
        origin_address=payload.origin_address,
        destination_address=payload.destination_address,
        weight_kg=payload.weight_kg,
        estimated_delivery=payload.estimated_delivery,
        status="Created",
    )
    db.add(shipment)
    create_shipment_alert(
        db=db,
        tracking_number=tracking_num,
        status_value="Created",
        origin=payload.origin_address,
        destination=payload.destination_address,
        target_role="Dispatcher",
    )
    db.commit()
    db.refresh(shipment)
    return shipment


@router.get("/", response_model=List[ShipmentResponse])
def list_shipments(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_view),
):
    return db.query(Shipment).order_by(Shipment.id.desc()).all()


@router.patch("/{shipment_id}/assign", response_model=ShipmentResponse)
def assign_shipment(
    shipment_id: int,
    payload: ShipmentAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_dispatch),
):
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if vehicle.status != "Available":
        raise HTTPException(
            status_code=400,
            detail=f"Vehicle {vehicle.registration_number} is currently {vehicle.status}",
        )

    if vehicle.capacity_kg < shipment.weight_kg:
        raise HTTPException(
            status_code=400,
            detail=f"Cargo ({shipment.weight_kg} kg) exceeds vehicle capacity ({vehicle.capacity_kg} kg)",
        )

    driver = None
    if payload.driver_id is not None:
        driver = db.query(Driver).filter(Driver.id == payload.driver_id).first()
        if not driver:
            raise HTTPException(status_code=404, detail="Driver not found")
        shipment.driver_id = driver.id

    shipment.vehicle_id = vehicle.id
    shipment.status = "Assigned"
    vehicle.status = "In Transit"

    # Fall back to the vehicle's paired driver when driver_id is omitted
    notify_driver = (
        driver
        or db.query(Driver).filter(Driver.assigned_vehicle_id == vehicle.id).first()
    )

    create_shipment_alert(
        db=db,
        tracking_number=shipment.tracking_number,
        status_value="Assigned",
        origin=shipment.origin_address,
        destination=shipment.destination_address,
        target_role="Driver" if notify_driver else "Dispatcher",
        to_email=notify_driver.email if notify_driver else None,
        to_phone=notify_driver.phone if notify_driver else None,
        driver_name=notify_driver.full_name if notify_driver else None,
        vehicle_reg=vehicle.registration_number,
    )

    db.commit()
    db.refresh(shipment)
    return shipment


@router.patch("/{shipment_id}/status", response_model=ShipmentResponse)
def update_shipment_status(
    shipment_id: int,
    payload: ShipmentStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_status_update),
):
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    old_status = shipment.status
    shipment.status = payload.status

    if payload.status == "Delivered":
        shipment.delivered_at = datetime.now(timezone.utc)

    vehicle = (
        db.query(Vehicle).filter(Vehicle.id == shipment.vehicle_id).first()
        if shipment.vehicle_id
        else None
    )

    # Automatically release vehicle when shipment completes or is cancelled
    if payload.status in ("Delivered", "Cancelled") and vehicle:
        vehicle.status = "Available"

    if payload.status != old_status:
        driver = (
            db.query(Driver).filter(Driver.id == shipment.driver_id).first()
            if shipment.driver_id
            else None
        )
        if not driver and vehicle:
            driver = db.query(Driver).filter(Driver.assigned_vehicle_id == vehicle.id).first()

        create_shipment_alert(
            db=db,
            tracking_number=shipment.tracking_number,
            status_value=payload.status,
            origin=shipment.origin_address,
            destination=shipment.destination_address,
            target_role="ALL",
            to_email=driver.email if driver else None,
            to_phone=driver.phone if driver else None,
            driver_name=driver.full_name if driver else None,
            vehicle_reg=vehicle.registration_number if vehicle else None,
        )

    db.commit()
    db.refresh(shipment)
    return shipment