import asyncio
import json
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, get_db
from app.api.deps import RoleChecker
from app.models.user import User
from app.models.shipment import Shipment
from app.models.route import Route
from app.models.vehicle import Vehicle

router = APIRouter()
allow_all_roles = RoleChecker(["Administrator", "Fleet Manager", "Dispatcher", "Driver"])

IST = timezone(timedelta(hours=5, minutes=30))


class ETACalculationRequest(BaseModel):
    shipment_id: int
    progress_percent: float = 0.0
    current_speed_kmh: Optional[float] = None
    traffic_factor: float = 1.0  # 1.0 = normal, 1.25 = moderate congestion, 1.5 = heavy delay


class ETACalculationResponse(BaseModel):
    shipment_id: int
    tracking_number: str
    progress_percent: float
    total_distance_km: float
    remaining_distance_km: float
    effective_speed_kmh: float
    remaining_mins: float
    estimated_arrival_utc: datetime
    estimated_arrival_ist: str
    status: str


def compute_live_eta_payload(
    shipment: Shipment,
    route: Optional[Route],
    progress_percent: float,
    speed_kmh: Optional[float] = None,
    traffic_factor: float = 1.0,
) -> dict:
    clamped_progress = max(0.0, min(100.0, round(progress_percent, 1)))
    total_km = float(route.total_distance_km) if (route and route.total_distance_km) else 100.0
    base_total_mins = float(route.estimated_time_mins) if (route and route.estimated_time_mins) else 120.0

    remaining_km = round(total_km * (1.0 - clamped_progress / 100.0), 2)

    # Derive effective speed from route or live telemetry ping
    if speed_kmh and speed_kmh > 5.0:
        eff_speed = round(speed_kmh / max(1.0, traffic_factor), 1)
        remaining_mins = round((remaining_km / eff_speed) * 60.0, 1) if remaining_km > 0 else 0.0
    else:
        remaining_mins = round(
            base_total_mins * (1.0 - clamped_progress / 100.0) * max(1.0, traffic_factor),
            1,
        )
        eff_speed = round((total_km / (base_total_mins / 60.0)) / max(1.0, traffic_factor), 1) if base_total_mins > 0 else 55.0

    now_utc = datetime.now(timezone.utc)
    eta_utc = now_utc + timedelta(minutes=remaining_mins)
    eta_ist_str = eta_utc.astimezone(IST).strftime("%I:%M %p IST (%d %b)")

    # Interpolate GPS coordinate from stored OSRM waypoints
    current_lat = route.start_lat if route else 12.9716
    current_lng = route.start_lng if route else 77.5946
    if route and route.waypoints and len(route.waypoints) > 0:
        idx = min(
            len(route.waypoints) - 1,
            int((clamped_progress / 100.0) * (len(route.waypoints) - 1)),
        )
        current_lat = route.waypoints[idx][0]
        current_lng = route.waypoints[idx][1]

    return {
        "shipment_id": shipment.id,
        "tracking_number": shipment.tracking_number,
        "status": shipment.status,
        "progress_percent": clamped_progress,
        "current_lat": round(current_lat, 5),
        "current_lng": round(current_lng, 5),
        "total_distance_km": round(total_km, 2),
        "remaining_distance_km": remaining_km,
        "effective_speed_kmh": eff_speed,
        "remaining_mins": remaining_mins,
        "estimated_arrival_utc": eta_utc.isoformat(),
        "estimated_arrival_ist": eta_ist_str,
    }


class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[int, List[WebSocket]] = {}

    async def connect(self, shipment_id: int, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.setdefault(shipment_id, []).append(websocket)

    def disconnect(self, shipment_id: int, websocket: WebSocket):
        if shipment_id in self.active_connections:
            self.active_connections[shipment_id] = [
                ws for ws in self.active_connections[shipment_id] if ws != websocket
            ]

    async def broadcast(self, shipment_id: int, message: dict):
        for ws in list(self.active_connections.get(shipment_id, [])):
            try:
                await ws.send_json(message)
            except Exception:
                self.disconnect(shipment_id, ws)


manager = ConnectionManager()


@router.post("/eta/calculate", response_model=ETACalculationResponse)
def calculate_eta_workflow(
    payload: ETACalculationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_all_roles),
):
    shipment = db.query(Shipment).filter(Shipment.id == payload.shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    route = db.query(Route).filter(Route.shipment_id == shipment.id).first()
    telemetry = compute_live_eta_payload(
        shipment=shipment,
        route=route,
        progress_percent=payload.progress_percent,
        speed_kmh=payload.current_speed_kmh,
        traffic_factor=payload.traffic_factor,
    )

    shipment.estimated_delivery = datetime.fromisoformat(telemetry["estimated_arrival_utc"])
    db.commit()

    return ETACalculationResponse(
        shipment_id=telemetry["shipment_id"],
        tracking_number=telemetry["tracking_number"],
        progress_percent=telemetry["progress_percent"],
        total_distance_km=telemetry["total_distance_km"],
        remaining_distance_km=telemetry["remaining_distance_km"],
        effective_speed_kmh=telemetry["effective_speed_kmh"],
        remaining_mins=telemetry["remaining_mins"],
        estimated_arrival_utc=datetime.fromisoformat(telemetry["estimated_arrival_utc"]),
        estimated_arrival_ist=telemetry["estimated_arrival_ist"],
        status=telemetry["status"],
    )


@router.websocket("/tracking/{shipment_id}")
async def websocket_live_tracking(websocket: WebSocket, shipment_id: int):
    await manager.connect(shipment_id, websocket)
    progress = 0.0
    traffic_factor = 1.0

    # Initialize starting progress from shipment state
    db = SessionLocal()
    try:
        shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        if not shipment:
            await websocket.send_json({"error": "Shipment not found"})
            await websocket.close()
            return
        if shipment.status == "Delivered":
            progress = 100.0
        elif shipment.status == "In Transit":
            progress = 10.0
    finally:
        db.close()

    async def receive_commands():
        nonlocal progress, traffic_factor
        try:
            while True:
                raw = await websocket.receive_text()
                data = json.loads(raw)
                action = data.get("action")
                if action == "ping":
                    step = float(data.get("step", 10.0))
                    progress = min(100.0, progress + step)
                elif action == "set_progress":
                    progress = max(0.0, min(100.0, float(data.get("progress", progress))))
                elif action == "set_traffic":
                    traffic_factor = max(1.0, float(data.get("traffic_factor", 1.0)))
        except WebSocketDisconnect:
            pass
        except Exception:
            pass

    receiver_task = asyncio.create_task(receive_commands())

    try:
        while True:
            db = SessionLocal()
            try:
                shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
                route = db.query(Route).filter(Route.shipment_id == shipment_id).first()

                if not shipment:
                    break

                # Advance simulated GPS automatically when In Transit
                if shipment.status == "In Transit" and progress < 100.0:
                    progress = min(100.0, progress + 2.5)
                    if progress >= 100.0:
                        shipment.status = "Delivered"
                        shipment.delivered_at = datetime.now(timezone.utc)
                        if shipment.vehicle_id:
                            veh = db.query(Vehicle).filter(Vehicle.id == shipment.vehicle_id).first()
                            if veh:
                                veh.status = "Available"

                elif shipment.status == "Delivered":
                    progress = 100.0

                telemetry = compute_live_eta_payload(
                    shipment=shipment,
                    route=route,
                    progress_percent=progress,
                    traffic_factor=traffic_factor,
                )

                # Persist recalculated ETA in PostgreSQL
                shipment.estimated_delivery = datetime.fromisoformat(telemetry["estimated_arrival_utc"])
                db.commit()

                await websocket.send_json(telemetry)
            finally:
                db.close()

            await asyncio.sleep(2.5)
    except WebSocketDisconnect:
        pass
    finally:
        receiver_task.cancel()
        manager.disconnect(shipment_id, websocket)