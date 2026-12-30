import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.config import settings
from app.core.database import engine, Base
from app import models
from app.api.v1.endpoints import (
    auth,
    dashboard,
    vehicles,
    shipments,
    routes,
    trips,
    ws_tracking,
    drivers,
    maintenance,
    analytics,
    jobs,
    reports,
    alerts,
)

Base.metadata.create_all(bind=engine)

app = FastAPI(title=settings.PROJECT_NAME, version="1.0.0")

os.makedirs("uploads/drivers", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

frontend_url = os.getenv("FRONTEND_URL", "https://my-fleetflow.vercel.app").rstrip("/")

allowed_origins = list({
    frontend_url,
    "https://my-fleetflow.vercel.app",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
})

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["Authentication & RBAC"])
app.include_router(dashboard.router, prefix=f"{settings.API_V1_STR}/dashboard", tags=["Fleet Monitoring Dashboard"])
app.include_router(vehicles.router, prefix=f"{settings.API_V1_STR}/vehicles", tags=["Fleet Vehicle Management"])
app.include_router(shipments.router, prefix=f"{settings.API_V1_STR}/shipments", tags=["Shipments"])
app.include_router(routes.router, prefix=f"{settings.API_V1_STR}/routes", tags=["Routes & GPS"])
app.include_router(trips.router, prefix=f"{settings.API_V1_STR}/trips", tags=["Trips & Scheduling"])
app.include_router(ws_tracking.router, prefix=f"{settings.API_V1_STR}/ws", tags=["WebSocket Live Tracking & ETA"])
app.include_router(drivers.router, prefix=f"{settings.API_V1_STR}/drivers", tags=["Drivers"])
app.include_router(maintenance.router, prefix=f"{settings.API_V1_STR}/maintenance", tags=["Maintenance"])
app.include_router(analytics.router, prefix=f"{settings.API_V1_STR}/analytics", tags=["Operational Analytics"])
app.include_router(jobs.router, prefix=f"{settings.API_V1_STR}/jobs", tags=["Background Jobs"])
app.include_router(reports.router, prefix=f"{settings.API_V1_STR}/reports", tags=["Reports & Export"])
app.include_router(alerts.router, prefix=f"{settings.API_V1_STR}/alerts", tags=["Notifications & Alerts"])


@app.get("/")
def home():
    return {"message": "Welcome to FleetFlow API"}


@app.get("/api/v1/health")
def health_check():
    return {"status": "healthy", "service": "FleetFlow Backend API", "version": "1.0.0"}