from datetime import datetime, timedelta, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.deps import RoleChecker
from app.models.user import User
from app.models.shipment import Shipment
from app.models.vehicle import Vehicle
from app.models.driver import Driver
from app.models.route import Route
from app.schemas.trip import TripScheduleRequest, ScheduledTripResponse

router = APIRouter()

allow_dispatch = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher"])
allow_view = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])

def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)

@router.post("/schedule", response_model=ScheduledTripResponse, status_code=status.HTTP_201_CREATED)
def schedule_trip(
    payload: TripScheduleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_dispatch),
):
    shipment = db.query(Shipment).filter(Shipment.id == payload.shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if shipment.status in ("Delivered", "Cancelled"):
        raise HTTPException(status_code=400, detail=f"Cannot schedule a {shipment.status} shipment")

    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if vehicle.status == "Maintenance":
        raise HTTPException(
            status_code=400,
            detail=f"Vehicle {vehicle.registration_number} is currently under Maintenance",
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

    # Fetch existing route metrics or use sensible default duration
    route = db.query(Route).filter(Route.shipment_id == shipment.id).first()
    duration_mins = float(route.estimated_time_mins) if (route and route.estimated_time_mins) else 180.0
    distance_km = float(route.total_distance_km) if (route and route.total_distance_km) else 150.0

    dep_utc = _ensure_utc(payload.scheduled_departure)
    arr_utc = dep_utc + timedelta(minutes=duration_mins)

    # Conflict check: ensure vehicle is not double-booked in an overlapping time window
    active_shipments = (
        db.query(Shipment)
        .filter(
            Shipment.vehicle_id == vehicle.id,
            Shipment.id != shipment.id,
            Shipment.status.in_(["Assigned", "In Transit"]),
        )
        .all()
    )
    for other in active_shipments:
        if other.estimated_delivery:
            other_end = _ensure_utc(other.estimated_delivery)
            other_route = db.query(Route).filter(Route.shipment_id == other.id).first()
            other_dur = float(other_route.estimated_time_mins) if (other_route and other_route.estimated_time_mins) else 180.0
            other_start = other_end - timedelta(minutes=other_dur)
            if dep_utc < other_end and arr_utc > other_start:
                raise HTTPException(
                    status_code=409,
                    detail=f"Schedule conflict: Vehicle {vehicle.registration_number} is already booked for {other.tracking_number} during this window",
                )

    shipment.vehicle_id = vehicle.id
    if driver:
        shipment.driver_id = driver.id
    shipment.estimated_delivery = arr_utc
    shipment.status = "Assigned"

    db.commit()
    db.refresh(shipment)

    driver_name = None
    if shipment.driver_id:
        drv_user = db.query(Driver).filter(Driver.id == shipment.driver_id).first()
        if drv_user and hasattr(drv_user, "user") and drv_user.user:
            driver_name = drv_user.user.full_name

    return ScheduledTripResponse(
        shipment_id=shipment.id,
        tracking_number=shipment.tracking_number,
        origin_address=shipment.origin_address,
        destination_address=shipment.destination_address,
        weight_kg=shipment.weight_kg,
        vehicle_id=vehicle.id,
        vehicle_registration=vehicle.registration_number,
        driver_id=shipment.driver_id,
        driver_name=driver_name,
        scheduled_departure=dep_utc,
        estimated_arrival=arr_utc,
        estimated_duration_mins=round(duration_mins, 1),
        distance_km=round(distance_km, 2),
        schedule_state="Upcoming",
        shipment_status=shipment.status,
    )

@router.get("/schedule", response_model=List[ScheduledTripResponse])
def list_scheduled_trips(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_view),
):
    shipments = (
        db.query(Shipment)
        .filter(Shipment.vehicle_id.isnot(None))
        .order_by(Shipment.estimated_delivery.asc().nullslast(), Shipment.id.desc())
        .all()
    )

    now_utc = datetime.now(timezone.utc)
    results: List[ScheduledTripResponse] = []

    for s in shipments:
        vehicle = db.query(Vehicle).filter(Vehicle.id == s.vehicle_id).first()
        route = db.query(Route).filter(Route.shipment_id == s.id).first()

        duration_mins = float(route.estimated_time_mins) if (route and route.estimated_time_mins) else 180.0
        distance_km = float(route.total_distance_km) if (route and route.total_distance_km) else 0.0

        arr_utc = _ensure_utc(s.estimated_delivery) if s.estimated_delivery else (now_utc + timedelta(minutes=duration_mins))
        dep_utc = arr_utc - timedelta(minutes=duration_mins)

        if s.status == "Delivered":
            state = "Completed"
        elif s.status == "Cancelled":
            state = "Cancelled"
        elif s.status in ("In Transit", "Delayed"):
            state = "In Transit"
        else:
            state = "Upcoming"

        results.append(
            ScheduledTripResponse(
                shipment_id=s.id,
                tracking_number=s.tracking_number,
                origin_address=s.origin_address,
                destination_address=s.destination_address,
                weight_kg=s.weight_kg,
                vehicle_id=s.vehicle_id,
                vehicle_registration=vehicle.registration_number if vehicle else None,
                driver_id=s.driver_id,
                driver_name=None,
                scheduled_departure=dep_utc,
                estimated_arrival=arr_utc,
                estimated_duration_mins=round(duration_mins, 1),
                distance_km=round(distance_km, 2),
                schedule_state=state,
                shipment_status=s.status,
            )
        )

    return results

@router.post("/{shipment_id}/start", response_model=ScheduledTripResponse)
def start_scheduled_trip(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_dispatch),
):
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if not shipment.vehicle_id:
        raise HTTPException(status_code=400, detail="Assign or schedule a vehicle before starting the trip")

    vehicle = db.query(Vehicle).filter(Vehicle.id == shipment.vehicle_id).first()
    route = db.query(Route).filter(Route.shipment_id == shipment.id).first()

    duration_mins = float(route.estimated_time_mins) if (route and route.estimated_time_mins) else 180.0
    distance_km = float(route.total_distance_km) if (route and route.total_distance_km) else 0.0

    now_utc = datetime.now(timezone.utc)
    arr_utc = now_utc + timedelta(minutes=duration_mins)

    shipment.status = "In Transit"
    shipment.estimated_delivery = arr_utc
    if vehicle:
        vehicle.status = "In Transit"

    db.commit()
    db.refresh(shipment)

    return ScheduledTripResponse(
        shipment_id=shipment.id,
        tracking_number=shipment.tracking_number,
        origin_address=shipment.origin_address,
        destination_address=shipment.destination_address,
        weight_kg=shipment.weight_kg,
        vehicle_id=shipment.vehicle_id,
        vehicle_registration=vehicle.registration_number if vehicle else None,
        driver_id=shipment.driver_id,
        driver_name=None,
        scheduled_departure=now_utc,
        estimated_arrival=arr_utc,
        estimated_duration_mins=round(duration_mins, 1),
        distance_km=round(distance_km, 2),
        schedule_state="In Transit",
        shipment_status=shipment.status,
    )