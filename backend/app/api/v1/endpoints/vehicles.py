from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.api.deps import RoleChecker
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.schemas.vehicle import VehicleCreate, VehicleOut, VehicleStatusUpdate

router = APIRouter()

# RBAC Guards
allow_manage_vehicles = RoleChecker([UserRole.ADMIN, UserRole.FLEET_MANAGER])
allow_view_vehicles = RoleChecker([UserRole.ADMIN, UserRole.FLEET_MANAGER, UserRole.DISPATCHER])

@router.post("/", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def register_vehicle(
    vehicle_in: VehicleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_manage_vehicles)
):
    """Register a new fleet vehicle (Administrator & Fleet Manager only)."""
    reg_clean = vehicle_in.registration_number.strip().upper()
    existing = db.query(Vehicle).filter(Vehicle.registration_number == reg_clean).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Vehicle with registration '{reg_clean}' is already registered."
        )

    new_vehicle = Vehicle(
        registration_number=reg_clean,
        vehicle_type=vehicle_in.vehicle_type,
        capacity_kg=vehicle_in.capacity_kg,
        fuel_type=vehicle_in.fuel_type,
        status=vehicle_in.status
    )
    db.add(new_vehicle)
    db.commit()
    db.refresh(new_vehicle)
    return new_vehicle

@router.get("/", response_model=List[VehicleOut])
def list_vehicles(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_view_vehicles)
):
    """Retrieve all registered vehicles in the fleet."""
    return db.query(Vehicle).order_by(Vehicle.id.desc()).all()

@router.patch("/{vehicle_id}/status", response_model=VehicleOut)
def update_vehicle_status(
    vehicle_id: int,
    status_in: VehicleStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_manage_vehicles)
):
    """Update vehicle operational state (Available, In Transit, Maintenance)."""
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    vehicle.status = status_in.status
    db.commit()
    db.refresh(vehicle)
    return vehicle