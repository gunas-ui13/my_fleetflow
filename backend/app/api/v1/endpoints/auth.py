import secrets
import string
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_password_hash,
    verify_password,
)
from app.models.driver import Driver
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.schemas.user import Token, UserOut, UserUpdate

router = APIRouter()

ALLOWED_SIGNUP_ROLES = {"Fleet Manager", "Dispatcher", "Driver"}


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    role_str = (
        current_user.role.value
        if hasattr(current_user.role, "value")
        else str(current_user.role)
    )
    if role_str != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Fleet Administrators can manage administrator accounts.",
        )
    return current_user


def require_admin_or_fleet_manager(
    current_user: User = Depends(get_current_user),
) -> User:
    role_str = (
        current_user.role.value
        if hasattr(current_user.role, "value")
        else str(current_user.role)
    )
    if role_str not in (UserRole.ADMIN.value, "Fleet Manager"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Administrators and Fleet Managers can view or manage user accounts.",
        )
    return current_user


def generate_temp_password(length: int = 12) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%"
    return "".join(secrets.choice(alphabet) for _ in range(length))


class PublicRegisterRequest(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: UserRole
    # Optional fields used when role == "Driver"
    phone: Optional[str] = None
    license_number: Optional[str] = None
    license_type: Optional[str] = "LMV"
    license_expiry: Optional[date] = None
    # Optional vehicle owned by the driver at registration time
    has_vehicle: bool = False
    vehicle_registration_number: Optional[str] = None
    vehicle_type: Optional[str] = "Heavy Truck"
    vehicle_capacity_kg: Optional[float] = None
    vehicle_fuel_type: Optional[str] = "Diesel"


class ProvisionUserRequest(BaseModel):
    email: EmailStr
    full_name: str
    role: UserRole
    temporary_password: Optional[str] = None


class ProvisionUserResponse(BaseModel):
    user: UserOut
    temporary_password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


@router.post(
    "/register",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
)
def register_user(
    user_in: PublicRegisterRequest,
    db: Session = Depends(get_db),
):
    """Public self-registration for Fleet Manager, Dispatcher, and Driver roles."""
    role_value = (
        user_in.role.value if hasattr(user_in.role, "value") else str(user_in.role)
    )
    if role_value not in ALLOWED_SIGNUP_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public sign-up is only allowed for Fleet Manager, Dispatcher, and Driver roles.",
        )

    clean_name = user_in.full_name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name cannot be empty.",
        )

    clean_email = user_in.email.strip().lower()
    existing_user = db.query(User).filter(User.email == clean_email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered in system.",
        )

    if len(user_in.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long.",
        )

    clean_phone = (user_in.phone or "").strip() or None
    clean_license = (user_in.license_number or "").strip().upper() or None
    clean_vehicle_reg = None
    clean_vehicle_type = None
    clean_vehicle_fuel = None

    if role_value == "Driver":
        if not clean_phone:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phone number is required for Driver registration.",
            )
        if user_in.license_expiry is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="License expiry date is required for Driver registration.",
            )
        if user_in.license_expiry < date.today():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot register a driver with an expired commercial license.",
            )
        if db.query(Driver).filter(Driver.email == clean_email).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A driver profile with this email already exists.",
            )
        if db.query(Driver).filter(Driver.phone == clean_phone).first():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phone number is already registered to another driver.",
            )
        if (
            clean_license
            and db.query(Driver).filter(Driver.license_number == clean_license).first()
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="License number is already registered to another driver.",
            )

        if user_in.has_vehicle:
            clean_vehicle_reg = (user_in.vehicle_registration_number or "").strip().upper()
            if not clean_vehicle_reg:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Vehicle registration number is required when registering a vehicle.",
                )
            if user_in.vehicle_capacity_kg is None or user_in.vehicle_capacity_kg <= 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Valid vehicle capacity (kg) is required.",
                )
            if (
                db.query(Vehicle)
                .filter(Vehicle.registration_number == clean_vehicle_reg)
                .first()
            ):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Vehicle '{clean_vehicle_reg}' is already registered.",
                )
            clean_vehicle_type = (user_in.vehicle_type or "Heavy Truck").strip() or "Heavy Truck"
            clean_vehicle_fuel = (user_in.vehicle_fuel_type or "Diesel").strip() or "Diesel"

    new_user = User(
        email=clean_email,
        hashed_password=get_password_hash(user_in.password),
        full_name=clean_name,
        role=user_in.role,
        phone=clean_phone,
        is_active=True,
    )
    db.add(new_user)
    db.flush()  # Populate new_user.id before creating Driver / Vehicle records

    # Automatically create a Driver roster entry (and optional Vehicle) linked to the new User
    if role_value == "Driver":
        assigned_vehicle_id = None
        if user_in.has_vehicle and clean_vehicle_reg:
            new_vehicle = Vehicle(
                registration_number=clean_vehicle_reg,
                vehicle_type=clean_vehicle_type,
                capacity_kg=float(user_in.vehicle_capacity_kg),
                fuel_type=clean_vehicle_fuel,
                status="Available",
            )
            db.add(new_vehicle)
            db.flush()
            assigned_vehicle_id = new_vehicle.id

        driver_profile = Driver(
            user_id=new_user.id,
            full_name=new_user.full_name,
            email=new_user.email,
            phone=clean_phone,
            license_number=clean_license or f"PENDING-{new_user.id}",
            license_type=(user_in.license_type or "LMV").strip() or "LMV",
            license_expiry=user_in.license_expiry,
            status="Available",
            assigned_vehicle_id=assigned_vehicle_id,
        )
        db.add(driver_profile)

    db.commit()
    db.refresh(new_user)
    return new_user


@router.post(
    "/provision-user",
    response_model=ProvisionUserResponse,
    status_code=status.HTTP_201_CREATED,
)
def provision_user(
    payload: ProvisionUserRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    """Admin provisions a new account (e.g., another Administrator) and receives a temp password."""
    clean_name = payload.full_name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name cannot be empty.",
        )

    clean_email = payload.email.strip().lower()
    existing_user = db.query(User).filter(User.email == clean_email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered in system.",
        )

    temp_password = (payload.temporary_password or "").strip() or generate_temp_password()
    new_user = User(
        email=clean_email,
        hashed_password=get_password_hash(temp_password),
        full_name=clean_name,
        role=payload.role,
        is_active=True,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return {
        "user": new_user,
        "temporary_password": temp_password,
    }


@router.get("/users", response_model=List[UserOut])
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_fleet_manager),
):
    """Lists registered user accounts for Administrators (stats) and Fleet Managers (roster view)."""
    return db.query(User).all()


@router.patch("/users/{user_id}/toggle-active", response_model=UserOut)
def toggle_user_active(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_fleet_manager),
):
    """Activates or deactivates a user account."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.id == current_user.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot deactivate your own account.",
        )

    caller_role = (
        current_user.role.value
        if hasattr(current_user.role, "value")
        else str(current_user.role)
    )
    target_role = user.role.value if hasattr(user.role, "value") else str(user.role)
    if caller_role != UserRole.ADMIN.value and target_role == UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Fleet Managers cannot deactivate Administrator accounts.",
        )

    user.is_active = not user.is_active
    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=Token)
def login_for_access_token(
    db: Session = Depends(get_db),
    form_data: OAuth2PasswordRequestForm = Depends(),
):
    clean_email = form_data.username.strip().lower()
    user = db.query(User).filter(User.email == clean_email).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact your Fleet Administrator.",
        )

    role_value = user.role.value if hasattr(user.role, "value") else str(user.role)
    access_token = create_access_token(subject=user.email, role=role_value)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": role_value,
        "full_name": user.full_name,
    }


@router.get("/me", response_model=UserOut)
def read_users_me(current_user: User = Depends(get_current_user)):
    """Protected endpoint returning the logged-in user's profile."""
    return current_user


@router.patch("/me", response_model=UserOut)
def update_my_profile(
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allows any authenticated user to update their profile details and account preferences."""
    update_data = payload.model_dump(exclude_unset=True)

    if "full_name" in update_data and update_data["full_name"] is not None:
        cleaned_name = update_data["full_name"].strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full name cannot be empty.",
            )
        current_user.full_name = cleaned_name

    if "phone" in update_data:
        current_user.phone = (
            update_data["phone"].strip() if update_data["phone"] else None
        )

    if "notify_email" in update_data and update_data["notify_email"] is not None:
        current_user.notify_email = update_data["notify_email"]

    if "notify_push" in update_data and update_data["notify_push"] is not None:
        current_user.notify_push = update_data["notify_push"]

    if "theme" in update_data and update_data["theme"] in ("light", "dark", "system"):
        current_user.theme = update_data["theme"]

    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allows any authenticated user to update their own password."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    if len(payload.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 6 characters long.",
        )

    current_user.hashed_password = get_password_hash(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}