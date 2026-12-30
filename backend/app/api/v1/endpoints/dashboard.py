from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.api.deps import RoleChecker
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.shipment import Shipment

router = APIRouter()

allow_dashboard_access = RoleChecker([
    UserRole.ADMIN,
    UserRole.FLEET_MANAGER,
    UserRole.DISPATCHER
])

@router.get("/summary")
def get_fleet_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_dashboard_access)
):
    """Returns fleet monitoring KPIs and live registered vehicles."""
    all_vehicles = db.query(Vehicle).order_by(Vehicle.id.desc()).all()
    total_vehicles = len(all_vehicles)

    # Starter sample data before first vehicle is registered
    if total_vehicles == 0:
        return {
            "operator": current_user.full_name,
            "role": current_user.role.value,
            "is_sample_data": True,
            "kpis": {
                "total_vehicles": 0,
                "active_vehicles": 0,
                "idle_vehicles": 0,
                "maintenance_vehicles": 0,
                "utilization_rate": 0.0,
                "active_shipments": 0,
                "delayed_shipments": 0
            },
            "vehicles": [],
            "maintenance_alerts": [
                {"id": 101, "vehicle": "No Vehicles Yet", "category": "Register your first vehicle to begin tracking", "due": "Ready", "priority": "Medium"}
            ]
        }

    active_count = sum(1 for v in all_vehicles if v.status == "In Transit")
    idle_count = sum(1 for v in all_vehicles if v.status == "Available")
    maint_count = sum(1 for v in all_vehicles if v.status == "Maintenance")
    utilization = round((active_count / total_vehicles) * 100, 1)

    vehicle_rows = [
        {
            "id": v.id,
            "registration": v.registration_number,
            "type": f"{v.vehicle_type} ({v.capacity_kg:,.0f} kg)",
            "driver": v.fuel_type,
            "status": v.status,
            "fuel": v.fuel_type,
            "location": "Depot / Active Grid"
        }
        for v in all_vehicles
    ]

    maint_alerts = [
        {
            "id": v.id,
            "vehicle": v.registration_number,
            "category": f"{v.vehicle_type} Servicing",
            "due": "In Service Bay",
            "priority": "High"
        }
        for v in all_vehicles if v.status == "Maintenance"
    ]

    return {
        "operator": current_user.full_name,
        "role": current_user.role.value,
        "is_sample_data": False,
        "kpis": {
            "total_vehicles": total_vehicles,
            "active_vehicles": active_count,
            "idle_vehicles": idle_count,
            "maintenance_vehicles": maint_count,
            "utilization_rate": utilization,
            "active_shipments": db.query(Shipment).count(),
            "delayed_shipments": 0
        },
        "vehicles": vehicle_rows,
        "maintenance_alerts": maint_alerts
    }