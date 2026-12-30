from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.sql import func
from app.core.database import Base


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(120), nullable=False)
    message = Column(String(500), nullable=False)
    category = Column(String(50), default="System", nullable=False)  # Maintenance | Delivery | Assignment | Route | System
    severity = Column(String(20), default="info", nullable=False)  # info | warning | critical | success
    target_role = Column(String(50), nullable=True)  # None = visible to all roles
    is_read = Column(Boolean, default=False)  # Kept for backwards compatibility
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AlertRead(Base):
    __tablename__ = "alert_reads"

    id = Column(Integer, primary_key=True, index=True)
    alert_id = Column(Integer, ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    read_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("alert_id", "user_id", name="uq_alert_user_read"),
    )