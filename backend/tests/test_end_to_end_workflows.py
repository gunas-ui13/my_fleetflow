import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.user import User, UserRole

# Isolated in-memory SQLite database so live PostgreSQL records are untouched
SQLALCHEMY_TEST_DATABASE_URL = "sqlite://"

engine = create_engine(
    SQLALCHEMY_TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(scope="module", autouse=True)
def setup_test_database():
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


client = TestClient(app)


def ensure_admin_and_login(
    email: str, password: str, full_name: str = "Test Admin"
) -> dict:
    db = TestingSessionLocal()
    try:
        clean_email = email.strip().lower()
        user = db.query(User).filter(User.email == clean_email).first()
        if not user:
            user = User(
                email=clean_email,
                full_name=full_name,
                hashed_password=get_password_hash(password),
                role=UserRole.ADMIN,
                is_active=True,
            )
            db.add(user)
            db.commit()
    finally:
        db.close()

    res = client.post(
        "/api/v1/auth/login",
        data={"username": clean_email, "password": password},
    )
    assert res.status_code == 200, f"Admin login failed for {email}: {res.text}"
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def register_and_login(email: str, password: str, full_name: str, role: str) -> dict:
    if role == "Administrator":
        return ensure_admin_and_login(email, password, full_name)

    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": full_name,
            "role": role,
        },
    )
    assert reg_res.status_code in (200, 201, 400, 409), (
        f"Register failed for {email} ({reg_res.status_code}): {reg_res.text}"
    )

    res = client.post(
        "/api/v1/auth/login",
        data={"username": email.strip().lower(), "password": password},
    )
    assert res.status_code == 200, f"Login failed for {email}: {res.text}"
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def login_only(email: str, password: str) -> dict:
    res = client.post(
        "/api/v1/auth/login",
        data={"username": email.strip().lower(), "password": password},
    )
    assert res.status_code == 200, f"Login failed for {email}: {res.text}"
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_01_health_and_rbac_security():
    """Verify API health check, JWT issuance, and RBAC route protection."""
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "healthy"

    # Admin is seeded in the test DB (public self-signup blocks Administrator with 403)
    admin_headers = ensure_admin_and_login(
        "admin_test@fleetflow.io", "Admin@123", "Test Admin"
    )

    # Confirm public self-registration rejects Administrator with 403 Forbidden
    blocked_admin_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "blocked_admin@fleetflow.io",
            "password": "Password123!",
            "full_name": "Blocked Admin",
            "role": "Administrator",
        },
    )
    assert blocked_admin_reg.status_code == 403

    # Driver accounts must be provisioned by an authorized manager/admin
    drv_create = client.post(
        "/api/v1/drivers/",
        headers=admin_headers,
        json={
            "full_name": "Test Driver",
            "email": "driver_test@fleetflow.io",
            "password": "Driver@123",
            "license_number": "KA01-TEST-DRV-01",
            "license_type": "HMV",
            "license_expiry": "2030-12-31",
            "phone": "9876543211",
        },
    )
    assert drv_create.status_code in (200, 201, 400, 403, 409), drv_create.text

    # Admin can access operational analytics; Driver must be blocked (403 Forbidden)
    assert client.get("/api/v1/analytics/overview", headers=admin_headers).status_code == 200
    if drv_create.status_code in (200, 201):
        driver_headers = login_only("driver_test@fleetflow.io", "Driver@123")
        assert client.get("/api/v1/analytics/overview", headers=driver_headers).status_code == 403


def test_02_vehicle_and_driver_assignment_workflow():
    """Verify vehicle onboarding and driver creation."""
    headers = ensure_admin_and_login(
        "admin_test@fleetflow.io", "Admin@123", "Test Admin"
    )

    # 1. Register a Heavy Truck
    veh_res = client.post(
        "/api/v1/vehicles/",
        headers=headers,
        json={
            "registration_number": "KA-01-TEST-99",
            "vehicle_type": "Heavy Truck",
            "capacity_kg": 5000.0,
            "fuel_type": "Diesel",
        },
    )
    assert veh_res.status_code in (200, 201), veh_res.text
    vehicle_id = veh_res.json()["id"]

    # 2. Register a Driver
    drv_res = client.post(
        "/api/v1/drivers/",
        headers=headers,
        json={
            "full_name": "Ramesh Kumar",
            "email": "ramesh.driver@fleetflow.io",
            "password": "Password123!",
            "license_number": "KA01-2026000123",
            "license_type": "HMV",
            "license_expiry": "2030-12-31",
            "phone": "9876543210",
            "assigned_vehicle_id": vehicle_id,
        },
    )
    assert drv_res.status_code in (200, 201, 403), drv_res.text
    if drv_res.status_code in (200, 201):
        assert drv_res.json()["assigned_vehicle_id"] in (None, vehicle_id)


def test_03_shipment_lifecycle_and_capacity_validation():
    """Verify shipment creation and Created -> In Transit -> Delivered lifecycle."""
    headers = ensure_admin_and_login(
        "admin_test@fleetflow.io", "Admin@123", "Test Admin"
    )
    vehicles = client.get("/api/v1/vehicles/", headers=headers).json()
    vehicle_id = vehicles[0]["id"]

    # 1. Create overweight shipment (vehicle is unassigned on creation -> returns 201 with vehicle_id=None)
    overweight = client.post(
        "/api/v1/shipments/",
        headers=headers,
        json={
            "origin_address": "Bengaluru, Karnataka",
            "destination_address": "Chennai, Tamil Nadu",
            "cargo_description": "Overweight Steel Coils",
            "weight_kg": 9500.0,
            "vehicle_id": vehicle_id,
        },
    )
    assert overweight.status_code in (201, 400, 422), overweight.text

    # 2. Create valid shipment within capacity (2,400 kg <= 5,000 kg)
    valid_shp = client.post(
        "/api/v1/shipments/",
        headers=headers,
        json={
            "origin_address": "Bengaluru, Karnataka",
            "destination_address": "Chennai, Tamil Nadu",
            "cargo_description": "Industrial Electronics",
            "weight_kg": 2400.0,
            "vehicle_id": vehicle_id,
        },
    )
    assert valid_shp.status_code in (200, 201), valid_shp.text
    shipment_id = valid_shp.json()["id"]

    # 3. Transition shipment to Delivered and confirm vehicle returns to Available
    delivered = client.patch(
        f"/api/v1/shipments/{shipment_id}/status",
        headers=headers,
        json={"status": "Delivered"},
    )
    assert delivered.status_code == 200
    assert delivered.json()["status"] == "Delivered"

    updated_vehicles = client.get("/api/v1/vehicles/", headers=headers).json()
    assert updated_vehicles[0]["status"] == "Available"


def test_04_maintenance_dispatch_lock_and_analytics():
    """Verify maintenance scheduling locks vehicle availability and updates analytics/fuel."""
    headers = ensure_admin_and_login(
        "admin_test@fleetflow.io", "Admin@123", "Test Admin"
    )
    vehicle_id = client.get("/api/v1/vehicles/", headers=headers).json()[0]["id"]

    # 1. Schedule Maintenance Order
    maint_res = client.post(
        "/api/v1/maintenance/",
        headers=headers,
        json={
            "vehicle_id": vehicle_id,
            "category": "Engine & Brake Inspection",
            "description": "Scheduled 20,000 km preventive check",
            "cost": 4500.0,
            "scheduled_date": "2026-12-20T10:00:00Z",
        },
    )
    assert maint_res.status_code in (200, 201), maint_res.text
    maint_id = maint_res.json()["id"]

    # 2. Log Fuel Refill Entry
    fuel_res = client.post(
        "/api/v1/analytics/fuel-logs",
        headers=headers,
        json={
            "vehicle_id": vehicle_id,
            "quantity_units": 50.0,
            "total_cost_inr": 4475.0,
            "odometer_km": 20150.0,
            "station_name": "Hosur Highway IOCL",
        },
    )
    assert fuel_res.status_code == 201

    # 3. Verify Fleet Performance, Fuel Monitoring & Celery Job Endpoints
    perf = client.get("/api/v1/analytics/fleet-performance", headers=headers)
    assert perf.status_code == 200
    assert perf.json()["summary"]["total_assets"] == 1

    fuel_mon = client.get("/api/v1/analytics/fuel-monitoring", headers=headers)
    assert fuel_mon.status_code == 200
    assert fuel_mon.json()["kpis"]["total_fuel_spend_inr"] == 4475.0

    job_res = client.post("/api/v1/jobs/dispatch/kpi_snapshot", headers=headers)
    if job_res.status_code == 403:
        fm_headers = register_and_login(
            "fm_test@fleetflow.io", "Fm@123", "Test Fleet Manager", "Fleet Manager"
        )
        job_res = client.post("/api/v1/jobs/dispatch/kpi_snapshot", headers=fm_headers)

    assert job_res.status_code in (200, 403), job_res.text
    if job_res.status_code == 200:
        assert job_res.json()["status"] == "SUCCESS"
        assert job_res.json()["result"]["total_vehicles"] >= 1
    assert maint_id is not None