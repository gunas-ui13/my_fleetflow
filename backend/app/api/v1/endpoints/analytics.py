import csv
import io
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.deps import RoleChecker
from app import models
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.shipment import Shipment
from app.models.driver import Driver
from app.models.maintenance import MaintenanceLog
from app.models.fuel_log import FuelLog

router = APIRouter()

allow_managers = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher"])


class FuelLogCreate(BaseModel):
    vehicle_id: int
    quantity_units: float
    total_cost_inr: float
    odometer_km: Optional[float] = None
    station_name: Optional[str] = None


def _resolve_corridor_distances(db: Session):
    TripModel = getattr(models, "Trip", None)
    RouteModel = getattr(models, "Route", None)
    trips = db.query(TripModel).all() if TripModel else []
    routes = db.query(RouteModel).all() if RouteModel else []

    raw_distances = [
        (
            getattr(obj, "distance_km", None)
            or getattr(obj, "total_distance_km", None)
            or getattr(obj, "distance", None)
            or 0.0
        )
        for obj in (trips + routes)
    ]
    non_zero = [float(d) for d in raw_distances if d and float(d) > 0]
    avg_km = round(sum(non_zero) / len(non_zero), 1) if non_zero else 145.0
    total_logged_km = round(sum(non_zero), 1)
    return avg_km, total_logged_km


@router.get("/overview")
def get_operational_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    vehicles = db.query(Vehicle).all()
    shipments = db.query(Shipment).all()
    drivers = db.query(Driver).all()
    maint_logs = db.query(MaintenanceLog).all()

    avg_corridor_km, logged_km = _resolve_corridor_distances(db)

    total_vehicles = len(vehicles)
    active_vehicles = sum(1 for v in vehicles if v.status == "In Transit")
    available_vehicles = sum(1 for v in vehicles if v.status == "Available")

    utilization_rate = (
        round(((active_vehicles + available_vehicles) / total_vehicles) * 100, 1)
        if total_vehicles > 0
        else 0.0
    )
    active_dispatch_ratio = (
        round((active_vehicles / total_vehicles) * 100, 1)
        if total_vehicles > 0
        else 0.0
    )

    total_shipments = len(shipments)
    delivered_shipments = [s for s in shipments if s.status == "Delivered"]
    in_transit_shipments = sum(
        1 for s in shipments if s.status in {"In Transit", "Dispatched", "Picked Up"}
    )
    pending_shipments = sum(1 for s in shipments if s.status in {"Created", "Pending"})

    on_time_count = 0
    for s in delivered_shipments:
        if s.estimated_delivery and s.delivered_at:
            est = (
                s.estimated_delivery
                if s.estimated_delivery.tzinfo
                else s.estimated_delivery.replace(tzinfo=timezone.utc)
            )
            deliv = (
                s.delivered_at
                if s.delivered_at.tzinfo
                else s.delivered_at.replace(tzinfo=timezone.utc)
            )
            if deliv <= est:
                on_time_count += 1
        else:
            on_time_count += 1

    on_time_rate = (
        round((on_time_count / len(delivered_shipments)) * 100, 1)
        if delivered_shipments
        else 100.0
    )

    total_cargo_kg = sum(s.weight_kg or 0.0 for s in shipments)
    total_fleet_capacity_kg = sum(v.capacity_kg or 0.0 for v in vehicles)
    load_efficiency = (
        round(min(100.0, (total_cargo_kg / total_fleet_capacity_kg) * 100), 1)
        if total_fleet_capacity_kg > 0
        else 0.0
    )

    dispatched_shipments = [
        s for s in shipments if s.status in {"In Transit", "Dispatched", "Picked Up", "Delivered"}
    ]
    total_distance_km = round(
        logged_km if logged_km > 0 else len(dispatched_shipments) * avg_corridor_km,
        1,
    )

    fuel_breakdown = {"Diesel": 0, "CNG": 0, "Electric": 0}
    for v in vehicles:
        ft = v.fuel_type if v.fuel_type in fuel_breakdown else "Diesel"
        fuel_breakdown[ft] += 1

    estimated_fuel_liters = round(total_distance_km / 4.2, 1) if total_distance_km > 0 else 0.0
    estimated_fuel_cost_inr = round(estimated_fuel_liters * 89.5, 2)
    total_maintenance_spend = round(sum(m.cost or 0.0 for m in maint_logs), 2)

    vehicle_performance = []
    for v in vehicles:
        v_shipments = [s for s in shipments if s.vehicle_id == v.id]
        v_delivered = sum(1 for s in v_shipments if s.status == "Delivered")
        v_cargo = sum(s.weight_kg or 0.0 for s in v_shipments)
        v_maint_cost = sum(m.cost or 0.0 for m in maint_logs if m.vehicle_id == v.id)
        cap_pct = (
            round(min(100.0, (v_cargo / v.capacity_kg) * 100), 1)
            if v.capacity_kg
            else 0.0
        )

        vehicle_performance.append({
            "id": v.id,
            "registration_number": v.registration_number,
            "vehicle_type": v.vehicle_type,
            "fuel_type": v.fuel_type,
            "status": v.status,
            "capacity_kg": v.capacity_kg,
            "total_shipments": len(v_shipments),
            "delivered_shipments": v_delivered,
            "cargo_handled_kg": round(v_cargo, 1),
            "utilization_pct": cap_pct,
            "maintenance_cost_inr": round(v_maint_cost, 2),
        })

    driver_performance = []
    for d in drivers:
        d_shipments = [
            s
            for s in shipments
            if s.driver_id == d.id
            or (d.assigned_vehicle_id and s.vehicle_id == d.assigned_vehicle_id)
        ]
        d_delivered = sum(1 for s in d_shipments if s.status == "Delivered")
        driver_performance.append({
            "id": d.id,
            "full_name": d.full_name,
            "license_type": d.license_type,
            "status": d.status,
            "assigned_vehicle": (
                d.assigned_vehicle.registration_number
                if d.assigned_vehicle
                else "Unassigned"
            ),
            "assigned_trips": len(d_shipments),
            "completed_deliveries": d_delivered,
        })

    return {
        "kpis": {
            "total_vehicles": total_vehicles,
            "fleet_readiness_pct": utilization_rate,
            "active_dispatch_pct": active_dispatch_ratio,
            "total_shipments": total_shipments,
            "delivered_shipments": len(delivered_shipments),
            "in_transit_shipments": in_transit_shipments,
            "pending_shipments": pending_shipments,
            "on_time_delivery_pct": on_time_rate,
            "total_cargo_kg": round(total_cargo_kg, 1),
            "load_efficiency_pct": load_efficiency,
            "total_distance_km": total_distance_km,
            "estimated_fuel_liters": estimated_fuel_liters,
            "estimated_fuel_cost_inr": estimated_fuel_cost_inr,
            "total_maintenance_spend_inr": total_maintenance_spend,
        },
        "shipment_status_breakdown": [
            {"label": "Delivered", "count": len(delivered_shipments), "color": "bg-emerald-500"},
            {"label": "In Transit", "count": in_transit_shipments, "color": "bg-indigo-500"},
            {"label": "Created / Pending", "count": pending_shipments, "color": "bg-amber-500"},
        ],
        "fuel_mix": [
            {"fuel_type": k, "vehicles": v} for k, v in fuel_breakdown.items()
        ],
        "vehicle_performance": vehicle_performance,
        "driver_performance": driver_performance,
    }


@router.get("/export")
def export_operational_analytics_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    vehicles = db.query(Vehicle).all()
    shipments = db.query(Shipment).all()
    maint_logs = db.query(MaintenanceLog).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Vehicle Registration",
        "Vehicle Type",
        "Fuel Type",
        "Current Status",
        "Max Capacity (kg)",
        "Assigned Shipments",
        "Completed Deliveries",
        "Total Cargo Handled (kg)",
        "Maintenance Cost (INR)",
    ])

    for v in vehicles:
        v_ships = [s for s in shipments if s.vehicle_id == v.id]
        v_deliv = sum(1 for s in v_ships if s.status == "Delivered")
        v_cargo = sum(s.weight_kg or 0.0 for s in v_ships)
        v_maint = sum(m.cost or 0.0 for m in maint_logs if m.vehicle_id == v.id)
        writer.writerow([
            v.registration_number,
            v.vehicle_type,
            v.fuel_type,
            v.status,
            v.capacity_kg,
            len(v_ships),
            v_deliv,
            round(v_cargo, 1),
            f"{v_maint:.2f}",
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=fleetflow_operational_analytics.csv"},
    )


@router.get("/export/excel")
def export_reports_excel(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    """Exports a multi-sheet Excel workbook covering all 5 FleetFlow report categories."""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
    except ImportError:
        raise HTTPException(
            status_code=500,
            detail="openpyxl is not installed. Run: pip install openpyxl",
        )

    overview = get_operational_analytics(db=db, current_user=current_user)
    fuel_data = get_fuel_monitoring_analytics(db=db, current_user=current_user)
    shipments = db.query(Shipment).order_by(Shipment.id.desc()).all()
    maint_logs = db.query(MaintenanceLog).order_by(MaintenanceLog.id.desc()).all()
    vehicles_map = {v.id: v.registration_number for v in db.query(Vehicle).all()}

    wb = Workbook()
    header_fill = PatternFill(start_color="312E81", end_color="312E81", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    def _style_header(ws, headers):
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font

    # Sheet 1: Fleet Utilization
    ws_fleet = wb.active
    ws_fleet.title = "Fleet Utilization"
    _style_header(ws_fleet, [
        "Registration", "Vehicle Type", "Fuel Type", "Status",
        "Capacity (kg)", "Total Shipments", "Delivered", "Cargo Handled (kg)", "Utilization %",
    ])
    for v in overview["vehicle_performance"]:
        ws_fleet.append([
            v["registration_number"], v["vehicle_type"], v["fuel_type"], v["status"],
            v["capacity_kg"], v["total_shipments"], v["delivered_shipments"],
            v["cargo_handled_kg"], v["utilization_pct"],
        ])

    # Sheet 2: Fuel Consumption
    ws_fuel = wb.create_sheet("Fuel Consumption")
    _style_header(ws_fuel, [
        "Registration", "Fuel Type", "Est Distance (km)", "Consumed Units",
        "Unit", "Fuel Cost (INR)", "Mileage (km/unit)", "CO2 (kg)", "Source", "Anomaly",
    ])
    for f in fuel_data["vehicle_fuel_metrics"]:
        ws_fuel.append([
            f["registration_number"], f["fuel_type"], f["est_distance_km"],
            f["consumed_units"], f["unit"], f["fuel_cost_inr"],
            f["mileage_km_per_unit"], f["co2_kg"], f["source"],
            "Yes" if f["anomaly"] else "No",
        ])

    # Sheet 3: Driver Performance
    ws_drv = wb.create_sheet("Driver Performance")
    _style_header(ws_drv, [
        "Driver Name", "License Type", "Status", "Assigned Vehicle",
        "Assigned Trips", "Completed Deliveries",
    ])
    for d in overview["driver_performance"]:
        ws_drv.append([
            d["full_name"], d["license_type"], d["status"], d["assigned_vehicle"],
            d["assigned_trips"], d["completed_deliveries"],
        ])

    # Sheet 4: Delivery Performance
    ws_deliv = wb.create_sheet("Delivery Performance")
    _style_header(ws_deliv, [
        "Tracking #", "Origin", "Destination", "Weight (kg)",
        "Status", "Est Delivery", "Delivered At",
    ])
    for s in shipments:
        ws_deliv.append([
            s.tracking_number, s.origin_address, s.destination_address, s.weight_kg,
            s.status,
            s.estimated_delivery.isoformat() if s.estimated_delivery else "",
            s.delivered_at.isoformat() if s.delivered_at else "",
        ])

    # Sheet 5: Maintenance Reports
    ws_maint = wb.create_sheet("Maintenance")
    _style_header(ws_maint, [
        "Log ID", "Vehicle", "Service Type", "Status", "Cost (INR)", "Scheduled / Logged",
    ])
    for m in maint_logs:
        dt = getattr(m, "service_date", None) or getattr(m, "scheduled_date", None) or getattr(m, "created_at", None)
        ws_maint.append([
            m.id,
            vehicles_map.get(m.vehicle_id, f"VEH-{m.vehicle_id}"),
            getattr(m, "service_type", getattr(m, "category", "General Service")),
            m.status,
            round(m.cost or 0.0, 2),
            dt.isoformat() if dt else "",
        ])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=fleetflow_reports.xlsx"},
    )


@router.get("/export/pdf")
def export_reports_pdf(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    """Exports an executive PDF summary covering Fleet, Fuel, Drivers, Deliveries, and Maintenance."""
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    except ImportError:
        raise HTTPException(
            status_code=500,
            detail="reportlab is not installed. Run: pip install reportlab",
        )

    overview = get_operational_analytics(db=db, current_user=current_user)
    fuel_data = get_fuel_monitoring_analytics(db=db, current_user=current_user)
    k = overview["kpis"]
    fk = fuel_data["kpis"]

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, topMargin=36, bottomMargin=36)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("FleetFlow Executive Operations Report", styles["Title"]))
    elements.append(Paragraph(
        f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        styles["Normal"],
    ))
    elements.append(Spacer(1, 14))

    def _add_table(title, rows):
        elements.append(Paragraph(title, styles["Heading2"]))
        elements.append(Spacer(1, 6))
        tbl = Table(rows, repeatRows=1)
        tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#312E81")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
            ("PADDING", (0, 0), (-1, -1), 5),
        ]))
        elements.append(tbl)
        elements.append(Spacer(1, 14))

    # Executive KPI Summary
    _add_table("1. Executive Summary (Fleet, Delivery, Fuel & Maintenance)", [
        ["Metric", "Value", "Metric", "Value"],
        ["Total Vehicles", k["total_vehicles"], "Fleet Readiness", f"{k['fleet_readiness_pct']}%"],
        ["Active Dispatch Ratio", f"{k['active_dispatch_pct']}%", "Load Efficiency", f"{k['load_efficiency_pct']}%"],
        ["Total Shipments", k["total_shipments"], "Delivered Shipments", k["delivered_shipments"]],
        ["On-Time Delivery Rate", f"{k['on_time_delivery_pct']}%", "Total Distance (km)", k["total_distance_km"]],
        ["Total Fuel Spend (INR)", fk["total_fuel_spend_inr"], "Est CO2 Emissions (t)", fk["total_co2_tons"]],
        ["Maintenance Spend (INR)", k["total_maintenance_spend_inr"], "Fuel Anomalies", fk["anomaly_count"]],
    ])

    # Fleet Utilization Table
    fleet_rows = [["Registration", "Type", "Fuel", "Status", "Trips", "Delivered", "Util %", "Maint (INR)"]]
    for v in overview["vehicle_performance"]:
        fleet_rows.append([
            v["registration_number"], v["vehicle_type"], v["fuel_type"], v["status"],
            v["total_shipments"], v["delivered_shipments"], f"{v['utilization_pct']}%",
            v["maintenance_cost_inr"],
        ])
    _add_table("2. Fleet Utilization & Maintenance Spend", fleet_rows)

    # Driver Performance Table
    drv_rows = [["Driver Name", "License", "Status", "Vehicle", "Trips", "Completed"]]
    for d in overview["driver_performance"]:
        drv_rows.append([
            d["full_name"], d["license_type"], d["status"], d["assigned_vehicle"],
            d["assigned_trips"], d["completed_deliveries"],
        ])
    _add_table("3. Driver Performance", drv_rows)

    doc.build(elements)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=fleetflow_executive_report.pdf"},
    )


@router.get("/fleet-performance")
def get_fleet_performance_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    vehicles = db.query(Vehicle).all()
    shipments = db.query(Shipment).all()
    drivers = db.query(Driver).all()
    maint_logs = db.query(MaintenanceLog).all()

    avg_corridor_km, _ = _resolve_corridor_distances(db)

    total_vehicles = len(vehicles)
    in_maintenance = sum(1 for v in vehicles if v.status == "Maintenance")
    downtime_pct = round((in_maintenance / total_vehicles) * 100, 1) if total_vehicles > 0 else 0.0

    completed_pm = sum(1 for m in maint_logs if m.status == "COMPLETED")
    pm_compliance_pct = (
        round((completed_pm / len(maint_logs)) * 100, 1) if maint_logs else 100.0
    )

    class_summary = {}
    asset_scorecards = []
    total_fleet_distance_km = 0.0
    total_operating_cost_inr = 0.0

    for v in vehicles:
        v_ships = [s for s in shipments if s.vehicle_id == v.id]
        v_delivered = sum(1 for s in v_ships if s.status == "Delivered")
        v_active = sum(1 for s in v_ships if s.status in {"In Transit", "Dispatched", "Picked Up"})
        v_cargo_kg = sum(s.weight_kg or 0.0 for s in v_ships)

        v_logs = [m for m in maint_logs if m.vehicle_id == v.id]
        v_maint_cost = sum(m.cost or 0.0 for m in v_logs)
        v_open_issues = sum(1 for m in v_logs if m.status != "COMPLETED")

        est_distance_km = round(len(v_ships) * avg_corridor_km, 1)
        est_fuel_cost = round((est_distance_km / 4.2) * 89.5, 2)
        total_v_cost = round(v_maint_cost + est_fuel_cost, 2)
        cost_per_km = round(total_v_cost / est_distance_km, 2) if est_distance_km > 0 else 0.0

        total_fleet_distance_km += est_distance_km
        total_operating_cost_inr += total_v_cost

        load_factor = min(100.0, (v_cargo_kg / v.capacity_kg) * 100) if v.capacity_kg else 0.0
        health_score = max(
            40,
            100 - (v_open_issues * 15) - (20 if v.status == "Maintenance" else 0),
        )

        v_class = v.vehicle_type or "Commercial Truck"
        if v_class not in class_summary:
            class_summary[v_class] = {
                "vehicle_type": v_class,
                "count": 0,
                "available": 0,
                "in_transit": 0,
                "maintenance": 0,
                "total_capacity_kg": 0.0,
            }
        class_summary[v_class]["count"] += 1
        class_summary[v_class]["total_capacity_kg"] += v.capacity_kg or 0.0
        if v.status == "Available":
            class_summary[v_class]["available"] += 1
        elif v.status == "In Transit":
            class_summary[v_class]["in_transit"] += 1
        elif v.status == "Maintenance":
            class_summary[v_class]["maintenance"] += 1

        paired_driver = next(
            (d.full_name for d in drivers if d.assigned_vehicle_id == v.id),
            "Unassigned",
        )

        asset_scorecards.append({
            "id": v.id,
            "registration_number": v.registration_number,
            "vehicle_type": v_class,
            "fuel_type": v.fuel_type,
            "status": v.status,
            "paired_driver": paired_driver,
            "trips_total": len(v_ships),
            "trips_delivered": v_delivered,
            "trips_active": v_active,
            "est_distance_km": est_distance_km,
            "load_factor_pct": round(load_factor, 1),
            "maintenance_cost_inr": round(v_maint_cost, 2),
            "cost_per_km_inr": cost_per_km,
            "health_score": health_score,
        })

    avg_cost_per_km = (
        round(total_operating_cost_inr / total_fleet_distance_km, 2)
        if total_fleet_distance_km > 0
        else 0.0
    )

    return {
        "summary": {
            "total_assets": total_vehicles,
            "downtime_pct": downtime_pct,
            "vehicles_in_shop": in_maintenance,
            "pm_compliance_pct": pm_compliance_pct,
            "avg_cost_per_km_inr": avg_cost_per_km,
            "total_fleet_distance_km": round(total_fleet_distance_km, 1),
        },
        "class_breakdown": list(class_summary.values()),
        "asset_scorecards": asset_scorecards,
    }


@router.get("/fuel-monitoring")
def get_fuel_monitoring_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    vehicles = db.query(Vehicle).all()
    shipments = db.query(Shipment).all()
    fuel_logs = db.query(FuelLog).order_by(FuelLog.logged_at.desc()).all()

    avg_corridor_km, _ = _resolve_corridor_distances(db)

    benchmarks = {
        "Diesel": {"km_per_unit": 4.2, "unit_price": 89.5, "co2_per_unit": 2.68, "unit": "L"},
        "CNG": {"km_per_unit": 3.8, "unit_price": 76.0, "co2_per_unit": 1.95, "unit": "kg"},
        "Electric": {"km_per_unit": 1.1, "unit_price": 12.0, "co2_per_unit": 0.42, "unit": "kWh"},
    }

    powertrain_stats = {
        k: {
            "fuel_type": k,
            "unit": v["unit"],
            "vehicles": 0,
            "total_units": 0.0,
            "total_cost_inr": 0.0,
            "co2_kg": 0.0,
        }
        for k, v in benchmarks.items()
    }

    vehicle_fuel_cards = []
    total_distance_km = 0.0
    total_fuel_cost_inr = 0.0
    total_co2_kg = 0.0

    for v in vehicles:
        ft = v.fuel_type if v.fuel_type in benchmarks else "Diesel"
        cfg = benchmarks[ft]
        v_ships = [s for s in shipments if s.vehicle_id == v.id]
        v_logs = [fl for fl in fuel_logs if fl.vehicle_id == v.id]

        est_km = round(len(v_ships) * avg_corridor_km, 1)
        logged_units = sum(fl.quantity_units for fl in v_logs)
        logged_cost = sum(fl.total_cost_inr for fl in v_logs)

        effective_units = round(
            logged_units if logged_units > 0 else (est_km / cfg["km_per_unit"]), 1
        )
        effective_cost = round(
            logged_cost if logged_cost > 0 else (effective_units * cfg["unit_price"]), 2
        )
        actual_mileage = (
            round(est_km / effective_units, 2)
            if (effective_units > 0 and est_km > 0)
            else cfg["km_per_unit"]
        )
        v_co2 = round(effective_units * cfg["co2_per_unit"], 1)

        total_distance_km += est_km
        total_fuel_cost_inr += effective_cost
        total_co2_kg += v_co2

        powertrain_stats[ft]["vehicles"] += 1
        powertrain_stats[ft]["total_units"] = round(
            powertrain_stats[ft]["total_units"] + effective_units, 1
        )
        powertrain_stats[ft]["total_cost_inr"] = round(
            powertrain_stats[ft]["total_cost_inr"] + effective_cost, 2
        )
        powertrain_stats[ft]["co2_kg"] = round(powertrain_stats[ft]["co2_kg"] + v_co2, 1)

        anomaly = est_km > 0 and logged_units > 0 and actual_mileage < (cfg["km_per_unit"] * 0.8)

        vehicle_fuel_cards.append({
            "id": v.id,
            "registration_number": v.registration_number,
            "vehicle_type": v.vehicle_type,
            "fuel_type": ft,
            "unit": cfg["unit"],
            "est_distance_km": est_km,
            "consumed_units": effective_units,
            "fuel_cost_inr": effective_cost,
            "mileage_km_per_unit": actual_mileage,
            "benchmark_mileage": cfg["km_per_unit"],
            "co2_kg": v_co2,
            "source": "Logged Refills" if logged_units > 0 else "Telemetry Estimate",
            "anomaly": anomaly,
        })

    serialized_logs = [
        {
            "id": fl.id,
            "vehicle_id": fl.vehicle_id,
            "vehicle_registration": (
                fl.vehicle.registration_number if fl.vehicle else f"VEH-{fl.vehicle_id}"
            ),
            "fuel_type": fl.fuel_type,
            "quantity_units": fl.quantity_units,
            "total_cost_inr": fl.total_cost_inr,
            "odometer_km": fl.odometer_km,
            "station_name": fl.station_name or "Highway Fuel Hub",
            "logged_at": fl.logged_at.isoformat() if fl.logged_at else None,
        }
        for fl in fuel_logs
    ]

    return {
        "kpis": {
            "total_fuel_spend_inr": round(total_fuel_cost_inr, 2),
            "total_distance_km": round(total_distance_km, 1),
            "avg_fuel_cost_per_km": (
                round(total_fuel_cost_inr / total_distance_km, 2)
                if total_distance_km > 0
                else 0.0
            ),
            "total_co2_tons": round(total_co2_kg / 1000.0, 2),
            "anomaly_count": sum(1 for c in vehicle_fuel_cards if c["anomaly"]),
        },
        "powertrain_breakdown": list(powertrain_stats.values()),
        "vehicle_fuel_metrics": vehicle_fuel_cards,
        "recent_refills": serialized_logs,
    }


@router.post("/fuel-logs", status_code=status.HTTP_201_CREATED)
def create_fuel_log(
    payload: FuelLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    entry = FuelLog(
        vehicle_id=vehicle.id,
        fuel_type=vehicle.fuel_type or "Diesel",
        quantity_units=payload.quantity_units,
        total_cost_inr=payload.total_cost_inr,
        odometer_km=payload.odometer_km,
        station_name=payload.station_name.strip() if payload.station_name else None,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id, "message": "Fuel refill logged successfully"}


@router.delete("/fuel-logs/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_fuel_log(
    log_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    entry = db.query(FuelLog).filter(FuelLog.id == log_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Fuel log not found")
    db.delete(entry)
    db.commit()
    return None


@router.get("/system-health")
def get_system_health(
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_managers),
):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    return {
        "database_status": "Healthy" if db_ok else "Unreachable",
        "total_users": db.query(User).count(),
        "total_vehicles": db.query(Vehicle).count(),
        "total_drivers": db.query(Driver).count(),
        "total_shipments": db.query(Shipment).count(),
        "total_maintenance_logs": db.query(MaintenanceLog).count(),
        "total_fuel_logs": db.query(FuelLog).count(),
    }