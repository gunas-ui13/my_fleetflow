from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class TripScheduleRequest(BaseModel):
    shipment_id: int
    vehicle_id: int
    driver_id: Optional[int] = None
    scheduled_departure: datetime
    departure_hour_override: Optional[int] = None

class ScheduledTripResponse(BaseModel):
    shipment_id: int
    tracking_number: str
    origin_address: str
    destination_address: str
    weight_kg: float
    vehicle_id: Optional[int] = None
    vehicle_registration: Optional[str] = None
    driver_id: Optional[int] = None
    driver_name: Optional[str] = None
    scheduled_departure: datetime
    estimated_arrival: datetime
    estimated_duration_mins: float
    distance_km: float
    schedule_state: str  # "Upcoming", "In Transit", "Completed", "Cancelled"
    shipment_status: str