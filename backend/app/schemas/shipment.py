from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field

class ShipmentCreate(BaseModel):
    origin_address: str = Field(..., min_length=2, example="Bengaluru Depot")
    destination_address: str = Field(..., min_length=2, example="Hyderabad Hub")
    weight_kg: float = Field(..., gt=0, example=1200.0)
    estimated_delivery: Optional[datetime] = None

class ShipmentAssign(BaseModel):
    vehicle_id: int
    driver_id: Optional[int] = None

class ShipmentStatusUpdate(BaseModel):
    status: str = Field(..., pattern="^(Created|Assigned|In Transit|Delayed|Delivered|Cancelled)$")

class ShipmentResponse(BaseModel):
    id: int
    tracking_number: str
    origin_address: str
    destination_address: str
    weight_kg: float
    status: str
    vehicle_id: Optional[int] = None
    driver_id: Optional[int] = None
    estimated_delivery: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True