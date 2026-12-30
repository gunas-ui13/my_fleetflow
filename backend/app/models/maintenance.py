from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base


class MaintenanceLog(Base):
    __tablename__ = "maintenance_logs"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False)
    category = Column(String(60), nullable=False)  # OIL_CHANGE, TIRE_REPLACEMENT, ENGINE_SERVICE, BRAKE_SERVICE, GENERAL_INSPECTION
    description = Column(String(255), nullable=True)
    cost = Column(Float, default=0.0, nullable=False)
    status = Column(String(30), default="SCHEDULED", nullable=False)  # SCHEDULED, IN_PROGRESS, COMPLETED
    scheduled_date = Column(DateTime(timezone=True), nullable=False)
    completed_date = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    vehicle = relationship("Vehicle", backref="maintenance_logs")