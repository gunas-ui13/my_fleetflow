import csv
import io
from datetime import datetime, timezone, timedelta
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.deps import RoleChecker
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.maintenance import MaintenanceLog
from app.schemas.maintenance import (
    MaintenanceCreate,
    MaintenanceStatusUpdate,
    MaintenanceResponse,
)

router = APIRouter()

allow_managers = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher"])
allow_all = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])


def serialize_log(log: MaintenanceLog) -> MaintenanceResponse:
    now_utc = datetime.now(timezone.utc)
    sched = log.scheduled_date
    if sched.tzinfo is None:
        sched = sched.replace(tzinfo=timezone.utc)

    is_overdue = (log.status != "COMPLETED") and (sched < now_utc)

    return MaintenanceResponse(
        id=log.id,
        vehicle_id=log.vehicle_id,
        vehicle_registration=log.vehicle.registration_number if log.vehicle else f"VEH-{log.vehicle_id}",
        vehicle_type=log.vehicle.vehicle_type if log.vehicle else "Commercial Truck",
        category=log.category,
        description=log.description,
        cost=log.cost,
        status=log.status,
        scheduled_date=log.scheduled_date,
        completed_date=log.completed_date,
        is_overdue=is_overdue,
        created_at=log.created_at,
    )


@router.get("/", response_model=List[MaintenanceResponse])
def list_maintenance_logs(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    logs = db.query(MaintenanceLog).order_by(MaintenanceLog.scheduled_date.asc()).all()
    return [serialize_log(item) for item in logs]


@router.post("/", response_model=MaintenanceResponse, status_code=status.HTTP_201_CREATED)
def schedule_maintenance(
    payload: MaintenanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if payload.lock_vehicle_now and vehicle.status == "In Transit":
        raise HTTPException(
            status_code=400,
            detail=f"Vehicle {vehicle.registration_number} is currently In Transit and cannot enter the service bay immediately.",
        )

    initial_status = "IN_PROGRESS" if payload.lock_vehicle_now else "SCHEDULED"

    new_log = MaintenanceLog(
        vehicle_id=vehicle.id,
        category=payload.category.strip().upper(),
        description=payload.description.strip() if payload.description else None,
        cost=payload.cost,
        status=initial_status,
        scheduled_date=payload.scheduled_date,
    )
    db.add(new_log)

    if payload.lock_vehicle_now:
        vehicle.status = "Maintenance"

    db.commit()
    db.refresh(new_log)
    return serialize_log(new_log)


@router.patch("/{log_id}/status", response_model=MaintenanceResponse)
def update_maintenance_status(
    log_id: int,
    payload: MaintenanceStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    valid_statuses = {"SCHEDULED", "IN_PROGRESS", "COMPLETED"}
    next_status = payload.status.strip().upper()
    if next_status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Status must be one of {valid_statuses}")

    log = db.query(MaintenanceLog).filter(MaintenanceLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Maintenance record not found")

    vehicle = db.query(Vehicle).filter(Vehicle.id == log.vehicle_id).first()

    if next_status == "IN_PROGRESS":
        if vehicle and vehicle.status == "In Transit":
            raise HTTPException(
                status_code=400,
                detail="Cannot start servicing while vehicle is actively In Transit.",
            )
        if vehicle:
            vehicle.status = "Maintenance"

    elif next_status == "COMPLETED":
        log.completed_date = datetime.now(timezone.utc)
        if vehicle and vehicle.status == "Maintenance":
            other_active = (
                db.query(MaintenanceLog)
                .filter(
                    MaintenanceLog.vehicle_id == vehicle.id,
                    MaintenanceLog.id != log.id,
                    MaintenanceLog.status == "IN_PROGRESS",
                )
                .first()
            )
            if not other_active:
                vehicle.status = "Available"

    log.status = next_status
    if payload.cost is not None:
        log.cost = payload.cost

    db.commit()
    db.refresh(log)
    return serialize_log(log)


@router.delete("/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_maintenance_log(
    log_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    log = db.query(MaintenanceLog).filter(MaintenanceLog.id == log_id).first()
    if not log:
        raise HTTPException(status_code=404, detail="Maintenance record not found")
    db.delete(log)
    db.commit()
    return None


@router.get("/alerts")
def get_maintenance_alerts(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    now_utc = datetime.now(timezone.utc)
    upcoming_window = now_utc + timedelta(days=7)

    logs = db.query(MaintenanceLog).order_by(MaintenanceLog.scheduled_date.asc()).all()
    alerts = []

    for log in logs:
        if log.status == "COMPLETED":
            continue

        sched = log.scheduled_date
        if sched.tzinfo is None:
            sched = sched.replace(tzinfo=timezone.utc)

        reg = log.vehicle.registration_number if log.vehicle else f"VEH-{log.vehicle_id}"

        if sched < now_utc:
            days_late = max(1, (now_utc - sched).days)
            alerts.append({
                "id": log.id,
                "severity": "CRITICAL",
                "type": "OVERDUE_SERVICE",
                "vehicle_registration": reg,
                "category": log.category,
                "message": f"{reg} is overdue for {log.category.replace('_', ' ')} by {days_late} day(s).",
                "scheduled_date": sched.isoformat(),
                "estimated_cost": log.cost,
            })
        elif log.status == "IN_PROGRESS":
            alerts.append({
                "id": log.id,
                "severity": "WARNING",
                "type": "IN_SERVICE_BAY",
                "vehicle_registration": reg,
                "category": log.category,
                "message": f"{reg} is currently locked in the bay for {log.category.replace('_', ' ')}.",
                "scheduled_date": sched.isoformat(),
                "estimated_cost": log.cost,
            })
        elif sched <= upcoming_window:
            days_left = max(0, (sched - now_utc).days)
            alerts.append({
                "id": log.id,
                "severity": "INFO",
                "type": "UPCOMING_INSPECTION",
                "vehicle_registration": reg,
                "category": log.category,
                "message": f"{reg} has {log.category.replace('_', ' ')} scheduled in {days_left} day(s).",
                "scheduled_date": sched.isoformat(),
                "estimated_cost": log.cost,
            })

    category_summary = {}
    for log in logs:
        cat = log.category
        if cat not in category_summary:
            category_summary[cat] = {"category": cat, "count": 0, "total_cost": 0.0}
        category_summary[cat]["count"] += 1
        category_summary[cat]["total_cost"] += log.cost or 0.0

    return {
        "total_alerts": len(alerts),
        "critical_count": sum(1 for a in alerts if a["severity"] == "CRITICAL"),
        "warning_count": sum(1 for a in alerts if a["severity"] == "WARNING"),
        "upcoming_count": sum(1 for a in alerts if a["severity"] == "INFO"),
        "alerts": alerts,
        "category_report": list(category_summary.values()),
    }


@router.get("/report/export")
def export_maintenance_report_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all),
):
    logs = db.query(MaintenanceLog).order_by(MaintenanceLog.scheduled_date.desc()).all()
    now_utc = datetime.now(timezone.utc)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Log ID",
        "Vehicle Registration",
        "Vehicle Type",
        "Service Category",
        "Description",
        "Status",
        "Overdue",
        "Scheduled Date (UTC)",
        "Completed Date (UTC)",
        "Cost (INR)",
    ])

    for log in logs:
        sched = log.scheduled_date
        if sched.tzinfo is None:
            sched = sched.replace(tzinfo=timezone.utc)
        is_overdue = "YES" if (log.status != "COMPLETED" and sched < now_utc) else "NO"

        writer.writerow([
            log.id,
            log.vehicle.registration_number if log.vehicle else f"VEH-{log.vehicle_id}",
            log.vehicle.vehicle_type if log.vehicle else "Commercial Truck",
            log.category,
            log.description or "",
            log.status,
            is_overdue,
            sched.strftime("%Y-%m-%d %H:%M"),
            log.completed_date.strftime("%Y-%m-%d %H:%M") if log.completed_date else "-",
            f"{log.cost:.2f}",
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=fleetflow_maintenance_report.csv"},
    )