import json
from datetime import datetime, timezone
from celery.result import AsyncResult
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import (
    Column,
    DateTime,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    insert,
    select,
    update,
)
from sqlalchemy.orm import Session

from app.api.deps import RoleChecker
from app.core.celery_app import celery_app
from app.core.database import get_db
from app.models.user import User
from app.tasks.fleet_tasks import (
    audit_overdue_maintenance,
    generate_fleet_kpi_snapshot,
)

router = APIRouter()

# Fleet Manager manages/triggers jobs; Admin monitors read-only
allow_job_manage = RoleChecker(["Fleet Manager"])
allow_job_monitor = RoleChecker(["Administrator", "Fleet Manager"])

TASK_REGISTRY = {
    "maintenance_audit": audit_overdue_maintenance,
    "kpi_snapshot": generate_fleet_kpi_snapshot,
}

# Standalone execution log table (no Alembic migration required)
_metadata = MetaData()
job_logs_table = Table(
    "background_job_logs",
    _metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("job_name", String(100), nullable=False),
    Column("task_id", String(128), nullable=False),
    Column("status", String(32), nullable=False),
    Column("broker", String(128), nullable=False),
    Column("result_json", Text, nullable=True),
    Column("error", Text, nullable=True),
    Column("triggered_by", String(120), nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

_table_ready = False


def _ensure_job_logs_table(db: Session) -> None:
    global _table_ready
    if _table_ready:
        return
    job_logs_table.create(bind=db.connection(), checkfirst=True)
    db.commit()
    _table_ready = True


@router.get("/history")
def get_background_job_history(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_job_monitor),
):
    _ensure_job_logs_table(db)
    safe_limit = max(1, min(limit, 200))
    rows = (
        db.execute(
            select(job_logs_table)
            .order_by(job_logs_table.c.id.desc())
            .limit(safe_limit)
        )
        .mappings()
        .all()
    )
    return [
        {
            "id": row["id"],
            "job_name": row["job_name"],
            "task_id": row["task_id"],
            "status": row["status"],
            "broker": row["broker"],
            "result": json.loads(row["result_json"]) if row["result_json"] else None,
            "error": row["error"],
            "triggered_by": row["triggered_by"],
            "created_at": row["created_at"].isoformat() if row["created_at"] else None,
        }
        for row in rows
    ]


@router.post("/dispatch/{job_name}")
def trigger_background_job(
    job_name: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_job_manage),
):
    task_fn = TASK_REGISTRY.get(job_name)
    if not task_fn:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown job '{job_name}'. Available: {list(TASK_REGISTRY.keys())}",
        )

    _ensure_job_logs_table(db)
    triggered_by = getattr(current_user, "full_name", None) or current_user.email
    now = datetime.now(timezone.utc)

    try:
        async_task = task_fn.delay()
        payload = {
            "task_id": async_task.id,
            "job_name": job_name,
            "status": "QUEUED",
            "broker": "Redis + Celery",
            "triggered_by": triggered_by,
            "created_at": now.isoformat(),
        }
        result_obj = None
    except Exception as broker_err:
        # Execute eagerly in-memory when local Redis server is offline
        prev_eager = celery_app.conf.task_always_eager
        prev_backend = celery_app.conf.result_backend
        try:
            celery_app.conf.task_always_eager = True
            celery_app.conf.result_backend = "cache+memory://"
            eager_res = task_fn.apply()
            result_obj = eager_res.get()
        finally:
            celery_app.conf.task_always_eager = prev_eager
            celery_app.conf.result_backend = prev_backend

        payload = {
            "task_id": "local-eager-worker",
            "job_name": job_name,
            "status": "SUCCESS",
            "broker": f"Celery Eager Mode ({type(broker_err).__name__})",
            "result": result_obj,
            "triggered_by": triggered_by,
            "created_at": now.isoformat(),
        }

    insert_res = db.execute(
        insert(job_logs_table).values(
            job_name=payload["job_name"],
            task_id=payload["task_id"],
            status=payload["status"],
            broker=payload["broker"],
            result_json=json.dumps(result_obj, default=str) if result_obj is not None else None,
            error=None,
            triggered_by=triggered_by,
            created_at=now,
        )
    )
    db.commit()
    payload["log_id"] = insert_res.inserted_primary_key[0]
    return payload


@router.get("/status/{task_id}")
def get_background_job_status(
    task_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(allow_job_monitor),
):
    if task_id in {"local-inline-fallback", "local-eager-worker"}:
        return {"task_id": task_id, "state": "SUCCESS", "result": None}

    res = AsyncResult(task_id, app=celery_app)
    response = {
        "task_id": task_id,
        "state": res.state,
    }
    update_values = {"status": res.state}

    if res.state == "SUCCESS":
        response["result"] = res.result
        update_values["result_json"] = json.dumps(res.result, default=str)
    elif res.state == "FAILURE":
        response["error"] = str(res.info)
        update_values["error"] = str(res.info)

    if res.state in {"STARTED", "SUCCESS", "FAILURE"}:
        _ensure_job_logs_table(db)
        db.execute(
            update(job_logs_table)
            .where(job_logs_table.c.task_id == task_id)
            .values(**update_values)
        )
        db.commit()

    return response