import csv
import io
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User, UserRole

router = APIRouter()

ReportType = Literal[
    "fleet-utilization",
    "fuel-consumption",
    "driver-performance",
    "delivery-performance",
    "maintenance",
]


def require_report_access(current_user: User = Depends(get_current_user)) -> User:
    role_str = (
        current_user.role.value
        if hasattr(current_user.role, "value")
        else str(current_user.role)
    )
    if role_str not in (UserRole.ADMIN.value, UserRole.FLEET_MANAGER.value):
        raise HTTPException(
            status_code=403,
            detail="Only Administrators and Fleet Managers can export reports.",
        )
    return current_user


def _get_report_rows(report_type: ReportType, db: Session):
    """Returns (headers, rows) for the requested report. Replace sample rows with your DB models."""
    if report_type == "fleet-utilization":
        return (
            ["Vehicle", "Status", "Trips Completed", "Utilization (%)", "Distance (km)"],
            [
                ["KA-01-AB-1234", "Active", 18, "84%", 4120],
                ["KA-05-CD-5678", "Active", 14, "72%", 3280],
                ["TN-09-EF-9012", "Maintenance", 9, "45%", 1950],
            ],
        )
    if report_type == "fuel-consumption":
        return (
            ["Vehicle", "Fuel Used (L)", "Distance (km)", "Efficiency (km/L)", "Cost (INR)"],
            [
                ["KA-01-AB-1234", 515, 4120, 8.0, 48925],
                ["KA-05-CD-5678", 438, 3280, 7.5, 41610],
            ],
        )
    if report_type == "driver-performance":
        return (
            ["Driver", "Trips Completed", "On-Time Rate (%)", "Avg Rating"],
            [
                ["Ramesh Kumar", 22, "95%", 4.8],
                ["Suresh Nair", 19, "89%", 4.6],
            ],
        )
    if report_type == "delivery-performance":
        return (
            ["Shipment ID", "Route", "Status", "ETA Variance (mins)"],
            [
                ["SHP-1001", "Bengaluru -> Hyderabad", "Delivered", -10],
                ["SHP-1002", "Bengaluru -> Chennai", "In Transit", 15],
            ],
        )
    # maintenance
    return (
        ["Vehicle", "Service Type", "Last Service", "Status", "Cost (INR)"],
        [
            ["TN-09-EF-9012", "Engine Oil & Brake Check", "2026-12-10", "In Progress", 8500],
            ["KA-01-AB-1234", "Tire Rotation", "2026-11-28", "Completed", 3200],
        ],
    )


@router.get("/export")
def export_report(
    report_type: ReportType = Query(...),
    format: Literal["csv", "pdf"] = Query("csv"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_report_access),
):
    headers, rows = _get_report_rows(report_type, db)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"fleetflow_{report_type}_{timestamp}.{format}"

    if format == "csv":
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(headers)
        writer.writerows(rows)
        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # Lightweight printable HTML fallback for PDF until reportlab is added
    html_rows = "".join(
        "<tr>" + "".join(f"<td style='padding:8px;border:1px solid #ddd;'>{c}</td>" for c in r) + "</tr>"
        for r in rows
    )
    html_headers = "".join(
        f"<th style='padding:8px;border:1px solid #ddd;background:#f1f5f9;text-align:left;'>{h}</th>"
        for h in headers
    )
    html = f"""
    <html>
      <body style="font-family: sans-serif; padding: 24px;">
        <h2>FleetFlow Report: {report_type.replace('-', ' ').title()}</h2>
        <p style="color:#64748b;font-size:12px;">Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}</p>
        <table style="border-collapse: collapse; width: 100%; margin-top: 16px;">
          <thead><tr>{html_headers}</tr></thead>
          <tbody>{html_rows}</tbody>
        </table>
      </body>
    </html>
    """
    return StreamingResponse(
        iter([html]),
        media_type="text/html",
        headers={"Content-Disposition": f'attachment; filename="fleetflow_{report_type}_{timestamp}.html"'},
    )