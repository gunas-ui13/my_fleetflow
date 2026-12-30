from typing import Optional
from datetime import datetime
from pydantic import BaseModel, Field

class VehicleCreate(BaseModel):
    registration_number: str = Field(..., min_length=3, max_length=50, example="KA-01-AB-1234")
    vehicle_type: str = Field(..., example="Heavy Truck")
    capacity_kg: float = Field(..., gt=0, example=5000.0)
    fuel_type: str = Field(default="Diesel", example="Diesel")
    status: str = Field(default="Available", example="Available")

class VehicleStatusUpdate(BaseModel):
    status: str = Field(..., example="In Transit")

class VehicleOut(BaseModel):
    id: int
    registration_number: str
    vehicle_type: str
    capacity_kg: float
    fuel_type: str
    status: str
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True