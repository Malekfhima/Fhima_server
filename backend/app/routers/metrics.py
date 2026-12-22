"""Métriques : instantané et historique agrégé."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import require_auth
from app.errors import AppError
from app.services import metrics as metrics_service

router = APIRouter(prefix="/metrics", tags=["metrics"], dependencies=[Depends(require_auth)])


@router.get("/current")
def current_metrics() -> dict:
    return {"data": metrics_service.collect_current()}


@router.get("/history")
def history_metrics(
    range: str = Query(default="24h", pattern="^(24h|7d|30d)$"),
    metric: str = Query(default="cpu_pct"),
    db: DbSession = Depends(get_db),
) -> dict:
    if metric not in metrics_service.HISTORY_METRICS:
        raise AppError(422, "VALIDATION_ERROR", "Métrique inconnue.")
    points = metrics_service.history(db, range, metric)
    return {"data": points, "meta": {"range": range, "metric": metric, "count": len(points)}}
