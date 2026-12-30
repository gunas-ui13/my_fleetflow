from datetime import date, datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field


class DriverCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=100)
    phone: str = Field(..., min_length=8, max_length=20)
    license_number: str = Field(..., min_length=5, max_length=50)
    license_type: str = Field(default="HMV")
    license_expiry: date


class DriverStatusUpdate(BaseModel):
    status: str


class DriverAssignVehicle(BaseModel):
    vehicle_id: Optional[int] = None


class DriverSelfProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=8, max_length=20)


class DriverPasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=6, max_length=100)


class AssignedVehicleSummary(BaseModel):
    id: int
    registration_number: str
    vehicle_type: str
    capacity_kg: float
    fuel_type: str
    status: str


class DriverResponse(BaseModel):
    id: int
    user_id: Optional[int] = None
    full_name: str
    email: Optional[str] = None
    phone: str
    license_number: str
    license_type: str
    license_expiry: date
    status: str
    assigned_vehicle_id: Optional[int] = None
    assigned_vehicle_reg: Optional[str] = None
    assigned_vehicle: Optional[AssignedVehicleSummary] = None
    profile_photo_url: Optional[str] = None
    license_doc_url: Optional[str] = None
    id_proof_url: Optional[str] = None
    is_license_valid: bool
    created_at: datetime

    class Config:
        from_attributes = True