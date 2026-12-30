import os
from celery import Celery
from celery.schedules import crontab

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

celery_app = Celery(
    "fleetflow_worker",
    broker=REDIS_URL,
    backend=REDIS_URL,
    include=["app.tasks.fleet_tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="Asia/Kolkata",
    enable_utc=True,
    task_track_started=True,
    broker_connection_retry_on_startup=False,
    broker_transport_options={
        "socket_connect_timeout": 1,
        "socket_timeout": 1,
        "max_retries": 0,
    },
    result_backend_transport_options={
        "socket_connect_timeout": 1,
        "socket_timeout": 1,
    },
    beat_schedule={
        "periodic-maintenance-audit": {
            "task": "app.tasks.fleet_tasks.audit_overdue_maintenance",
            "schedule": crontab(minute="*/30"),
        },
        "daily-fleet-kpi-digest": {
            "task": "app.tasks.fleet_tasks.generate_fleet_kpi_snapshot",
            "schedule": crontab(hour=8, minute=0),
        },
    },
)