"""Santé du service (session requise, comme toutes les routes)."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.deps import require_auth
from app.models import MetricSample
from app.utils import utcnow

router = APIRouter(tags=["health"], dependencies=[Depends(require_auth)])


@router.get("/health")
def health(db: DbSession = Depends(get_db)) -> dict:
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    last = db.scalar(select(func.max(MetricSample.ts)))
    age = round((utcnow() - last).total_seconds(), 1) if last is not None else None
    return {
        "data": {
            "status": "ok" if db_ok else "degraded",
            "version": get_settings().app_version,
            "db": "ok" if db_ok else "error",
            "collector_age_s": age,
        }
    }
