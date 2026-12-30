from typing import List, Optional
from pydantic import BaseModel

class RouteGenerateRequest(BaseModel):
    shipment_id: int
    departure_hour: Optional[int] = None  # 0-23; defaults to current IST hour if omitted
    optimize_for: str = "balanced"        # "fastest", "shortest", or "balanced"

class RouteCandidate(BaseModel):
    label: str
    distance_km: float
    base_duration_mins: float
    traffic_adjusted_mins: float
    congestion_level: str
    estimated_fuel_liters: float
    optimization_score: float
    is_selected: bool

class RouteResponse(BaseModel):
    id: int
    shipment_id: int
    start_lat: float
    start_lng: float
    end_lat: float
    end_lng: float
    waypoints: Optional[List[List[float]]] = None
    total_distance_km: float
    estimated_time_mins: float
    traffic_condition: str = "Moderate"
    traffic_delay_mins: float = 0.0
    estimated_fuel_liters: float = 0.0
    optimization_mode: str = "balanced"
    alternatives: List[RouteCandidate] = []
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    progress_percent: float = 0.0

    class Config:
        from_attributes = True