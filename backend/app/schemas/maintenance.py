from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class MaintenanceCreate(BaseModel):
    vehicle_id: int
    category: str = Field(..., min_length=2, max_length=60)
    description: Optional[str] = Field(default=None, max_length=255)
    cost: float = Field(default=0.0, ge=0.0)
    scheduled_date: datetime
    lock_vehicle_now: bool = False


class MaintenanceStatusUpdate(BaseModel):
    status: str  # SCHEDULED, IN_PROGRESS, COMPLETED
    cost: Optional[float] = Field(default=None, ge=0.0)


class MaintenanceResponse(BaseModel):
    id: int
    vehicle_id: int
    vehicle_registration: str
    vehicle_type: str
    category: str
    description: Optional[str] = None
    cost: float
    status: str
    scheduled_date: datetime
    completed_date: Optional[datetime] = None
    is_overdue: bool
    created_at: datetime

    class Config:
        from_attributes = True