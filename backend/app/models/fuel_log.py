from datetime import datetime, timezone
from sqlalchemy import Column, Integer, Float, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base


class FuelLog(Base):
    __tablename__ = "fuel_logs"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False)
    fuel_type = Column(String(30), nullable=False, default="Diesel")
    quantity_units = Column(Float, nullable=False)  # Liters for Diesel/Petrol, kg for CNG, kWh for EV
    total_cost_inr = Column(Float, nullable=False)
    odometer_km = Column(Float, nullable=True)
    station_name = Column(String(120), nullable=True)
    logged_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    vehicle = relationship("Vehicle")