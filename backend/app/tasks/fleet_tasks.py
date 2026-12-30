import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.core.celery_app import celery_app
from app.core.database import SessionLocal
from app.models.alert import Alert
from app.models.driver import Driver
from app.models.fuel_log import FuelLog
from app.models.maintenance import MaintenanceLog
from app.models.shipment import Shipment
from app.models.vehicle import Vehicle
from app.services.notifications import dispatch_alert_channels

logger = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))
ACTIVE_SHIPMENT_STATUSES = {"Assigned", "In Transit", "Delayed"}


def _create_alert_if_new(
    db,
    *,
    title: str,
    message: str,
    category: str,
    severity: str,
    target_role: str,
    to_email: Optional[str] = None,
    to_phone: Optional[str] = None,
) -> bool:
    """Inserts an alert only if an identical title/message/role alert doesn't already exist."""
    existing = (
        db.query(Alert)
        .filter(
            Alert.title == title,
            Alert.message == message,
            Alert.target_role == target_role,
        )
        .first()
    )
    if existing:
        return False

    alert = Alert(
        title=title,
        message=message,
        category=category,
        severity=severity,
        target_role=target_role,
    )
    db.add(alert)

    try:
        dispatch_alert_channels(
            title=title,
            message=message,
            category=category,
            target_role=target_role,
            channels=["email", "sms", "push"],
            to_email=to_email,
            to_phone=to_phone,
        )
    except Exception:
        logger.warning("Multi-channel notification dispatch failed for alert: %s", title)

    return True


@celery_app.task(bind=True, name="app.tasks.fleet_tasks.audit_overdue_maintenance", max_retries=3)
def audit_overdue_maintenance(self):
    """Scans scheduled maintenance logs, flags overdue vehicles, and notifies Dispatcher & Driver."""
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        open_logs = (
            db.query(MaintenanceLog)
            .filter(MaintenanceLog.status != "COMPLETED")
            .all()
        )

        vehicles_by_id = {v.id: v for v in db.query(Vehicle).all()}
        drivers = db.query(Driver).all()
        drivers_by_id = {d.id: d for d in drivers}
        driver_by_vehicle_id = {
            d.assigned_vehicle_id: d for d in drivers if d.assigned_vehicle_id
        }
        active_shipments = (
            db.query(Shipment)
            .filter(Shipment.status.in_(ACTIVE_SHIPMENT_STATUSES))
            .order_by(Shipment.id.desc())
            .all()
        )

        overdue_items = []
        notifications_created = 0

        for log in open_logs:
            if not log.scheduled_date:
                continue

            sched = (
                log.scheduled_date
                if log.scheduled_date.tzinfo
                else log.scheduled_date.replace(tzinfo=timezone.utc)
            )
            if sched >= now:
                continue

            days_overdue = max(0, (now - sched).days)
            due_text = (
                f"{days_overdue} day(s) overdue" if days_overdue > 0 else "past due today"
            )
            vehicle = vehicles_by_id.get(log.vehicle_id)
            reg = vehicle.registration_number if vehicle else f"Vehicle #{log.vehicle_id}"
            category_label = (log.category or "Scheduled Service").replace("_", " ").title()

            overdue_items.append({
                "maintenance_id": log.id,
                "vehicle_id": log.vehicle_id,
                "registration_number": reg,
                "category": log.category,
                "scheduled_date": sched.isoformat(),
                "days_overdue": days_overdue,
            })

            # 1. Notify Dispatcher so they hold off on scheduling this vehicle
            created_disp = _create_alert_if_new(
                db,
                title=f"Vehicle Maintenance Hold: {reg}",
                message=(
                    f"{reg} is {due_text} for {category_label}. "
                    "Hold new dispatches on this vehicle until service is completed."
                ),
                category="Maintenance",
                severity="warning",
                target_role="Dispatcher",
            )
            if created_disp:
                notifications_created += 1

            # 2. Notify assigned Driver (include name + reg/tracking so alerts.py delivers it)
            linked_shipment = next(
                (s for s in active_shipments if s.vehicle_id == log.vehicle_id),
                None,
            )
            driver = driver_by_vehicle_id.get(log.vehicle_id)
            if not driver and linked_shipment and linked_shipment.driver_id:
                driver = drivers_by_id.get(linked_shipment.driver_id)

            if driver:
                shipment_note = (
                    f" (active trip {linked_shipment.tracking_number})"
                    if linked_shipment and linked_shipment.tracking_number
                    else ""
                )
                created_drv = _create_alert_if_new(
                    db,
                    title=f"Maintenance Alert: {reg}",
                    message=(
                        f"{driver.full_name}, your assigned vehicle {reg}{shipment_note} "
                        f"is {due_text} for {category_label}. Please coordinate with your Fleet Manager."
                    ),
                    category="Maintenance",
                    severity="warning",
                    target_role="Driver",
                    to_email=driver.email,
                    to_phone=driver.phone,
                )
                if created_drv:
                    notifications_created += 1

        if notifications_created > 0:
            db.commit()

        logger.info(
            "Maintenance audit complete: %d overdue items found, %d notification(s) created.",
            len(overdue_items),
            notifications_created,
        )
        return {
            "status": "completed",
            "checked_at": now.isoformat(),
            "open_orders": len(open_logs),
            "overdue_count": len(overdue_items),
            "overdue_items": overdue_items,
            "notifications_created": notifications_created,
        }
    except Exception as exc:
        db.rollback()
        logger.exception("Maintenance audit failed")
        raise self.retry(exc=exc, countdown=30)
    finally:
        db.close()


@celery_app.task(bind=True, name="app.tasks.fleet_tasks.generate_fleet_kpi_snapshot", max_retries=3)
def generate_fleet_kpi_snapshot(self):
    """Compiles an executive KPI snapshot and pushes daily digests to Dispatcher & Drivers."""
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        today_label = now.astimezone(IST).strftime("%d %b %Y")

        vehicles = db.query(Vehicle).all()
        shipments = db.query(Shipment).all()
        maint_logs = db.query(MaintenanceLog).all()
        fuel_logs = db.query(FuelLog).all()
        drivers = db.query(Driver).all()

        total_vehicles = len(vehicles)
        in_transit = sum(1 for v in vehicles if v.status == "In Transit")
        available = sum(1 for v in vehicles if v.status == "Available")
        delivered = sum(1 for s in shipments if s.status == "Delivered")
        pending_dispatch = sum(1 for s in shipments if s.status == "Created")
        active_shipments = [s for s in shipments if s.status in ACTIVE_SHIPMENT_STATUSES]
        delayed_count = sum(1 for s in shipments if s.status == "Delayed")
        total_cargo_kg = round(sum(s.weight_kg or 0.0 for s in shipments), 1)
        maint_spend = round(sum(m.cost or 0.0 for m in maint_logs), 2)
        fuel_spend = round(sum(f.total_cost_inr or 0.0 for f in fuel_logs), 2)

        notifications_created = 0

        # 1. Daily dispatch summary for Dispatcher
        created_disp = _create_alert_if_new(
            db,
            title=f"Daily Dispatch Digest ({today_label})",
            message=(
                f"{available}/{total_vehicles} vehicles ready, {len(active_shipments)} active "
                f"shipment(s), {pending_dispatch} awaiting assignment, and {delayed_count} delayed."
            ),
            category="System",
            severity="warning" if delayed_count > 0 else "info",
            target_role="Dispatcher",
        )
        if created_disp:
            notifications_created += 1

        # 2. Personalized active trip reminder for each Driver with assigned/active shipments
        for driver in drivers:
            seen_ids = set()
            driver_active = []
            for s in active_shipments:
                if (
                    s.driver_id == driver.id
                    or (driver.assigned_vehicle_id and s.vehicle_id == driver.assigned_vehicle_id)
                ) and s.id not in seen_ids:
                    seen_ids.add(s.id)
                    driver_active.append(s)

            if not driver_active:
                continue

            tracking_numbers = [s.tracking_number for s in driver_active[:3] if s.tracking_number]
            tracking_text = ", ".join(tracking_numbers) if tracking_numbers else "assigned run"
            driver_delayed = sum(1 for s in driver_active if s.status == "Delayed")
            vehicle_reg = (
                driver.assigned_vehicle.registration_number
                if driver.assigned_vehicle
                else None
            )
            vehicle_text = f" on {vehicle_reg}" if vehicle_reg else ""
            delay_text = f" ({driver_delayed} delayed)" if driver_delayed > 0 else ""

            created_drv = _create_alert_if_new(
                db,
                title=f"Daily Trip Reminder ({today_label}): {tracking_text}",
                message=(
                    f"{driver.full_name}, you have {len(driver_active)} active shipment(s) "
                    f"({tracking_text}){vehicle_text}{delay_text}. "
                    "Please check Live GPS & ETA for updates."
                ),
                category="Assignment",
                severity="warning" if driver_delayed > 0 else "info",
                target_role="Driver",
                to_email=driver.email,
                to_phone=driver.phone,
            )
            if created_drv:
                notifications_created += 1

        if notifications_created > 0:
            db.commit()

        snapshot = {
            "generated_at": now.isoformat(),
            "total_vehicles": total_vehicles,
            "available_vehicles": available,
            "in_transit_vehicles": in_transit,
            "total_shipments": len(shipments),
            "delivered_shipments": delivered,
            "total_cargo_kg": total_cargo_kg,
            "maintenance_spend_inr": maint_spend,
            "logged_fuel_spend_inr": fuel_spend,
            "notifications_created": notifications_created,
        }
        logger.info("Generated Fleet KPI Snapshot: %s", snapshot)
        return snapshot
    except Exception as exc:
        db.rollback()
        logger.exception("KPI snapshot task failed")
        raise self.retry(exc=exc, countdown=30)
    finally:
        db.close()