from sqlalchemy import Column, Integer, String, Date, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base


class Driver(Base):
    __tablename__ = "drivers"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, unique=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(150), unique=True, index=True, nullable=True)
    phone = Column(String(30), unique=True, nullable=False)
    license_number = Column(String(60), unique=True, nullable=False)
    license_type = Column(String(40), nullable=False)
    license_expiry = Column(Date, nullable=False)
    status = Column(String(30), default="Available", nullable=False)  # Available | On Duty | Off Duty | Suspended
    assigned_vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="SET NULL"), nullable=True)
    profile_photo_url = Column(String(255), nullable=True)
    license_doc_url = Column(String(255), nullable=True)
    id_proof_url = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", backref="driver_profile")
    assigned_vehicle = relationship("Vehicle", backref="assigned_driver")


class DriverAttendance(Base):
    __tablename__ = "driver_attendance"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), nullable=False, index=True)
    attendance_date = Column(Date, nullable=False, index=True)
    status = Column(String(20), nullable=False, default="Present")  # Present | Absent | On Leave | Half Day
    check_in_time = Column(DateTime(timezone=True), nullable=True)
    check_out_time = Column(DateTime(timezone=True), nullable=True)
    notes = Column(String(255), nullable=True)

    __table_args__ = (
        UniqueConstraint("driver_id", "attendance_date", name="uq_driver_attendance_date"),
    )


class DriverActivityLog(Base):
    __tablename__ = "driver_activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), nullable=False, index=True)
    action = Column(String(80), nullable=False)  # e.g., STATUS_CHANGE, VEHICLE_ASSIGNED, CHECK_IN, TRIP_UPDATE
    details = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())