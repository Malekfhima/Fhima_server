"""Sauvegardes : dépôts configurés et historique des exécutions."""
from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.deps import require_auth
from app.models import BackupRun
from app.services import settings_store
from app.utils import human_duration, human_size, iso, utcnow

router = APIRouter(prefix="/backups", tags=["backups"], dependencies=[Depends(require_auth)])

_RUN_LABELS = {"success": "Réussie", "failed": "Échouée", "running": "En cours"}


@router.get("/repos")
def list_repos(db: DbSession = Depends(get_db)) -> dict:
    threshold = int(settings_store.get_value(db, "restore_test_max_days") or 7)
    now = utcnow()
    data: list[dict] = []
    for repo in get_settings().backup_repos_list:
        last = db.scalar(
            select(BackupRun).where(BackupRun.target == repo).order_by(BackupRun.ts.desc()).limit(1)
        )
        if last is None:
            status, label = "unconfigured", "Aucune sauvegarde"
            detail = "Aucune exécution enregistrée."
        elif last.status == "success" and (now - last.ts) <= timedelta(days=threshold):
            status, label = "active", "Actif"
            detail = f"Dernière sauvegarde réussie le {iso(last.ts)}."
        elif last.status == "success":
            status, label = "stale-test", "Test de restauration à faire"
            detail = f"Dernière sauvegarde il y a plus de {threshold} jours."
        else:
            status, label = "stale-test", "Dernière sauvegarde en échec"
            detail = last.message or "La dernière exécution a échoué."
        data.append(
            {
                "id": repo,
                "name": repo,
                "status": status,
                "status_label": label,
                "detail": detail,
                "last_run": iso(last.ts) if last else None,
                "last_status": last.status if last else None,
            }
        )
    return {"data": data}


@router.get("/runs")
def list_runs(
    limit: int = Query(default=50, ge=1, le=200),
    db: DbSession = Depends(get_db),
) -> dict:
    rows = db.scalars(select(BackupRun).order_by(BackupRun.ts.desc()).limit(limit)).all()
    data = [
        {
            "id": row.id,
            "date": iso(row.ts),
            "target": row.target,
            "status": row.status,
            "status_label": _RUN_LABELS.get(row.status, row.status),
            "size_bytes": row.size_bytes,
            "size_label": human_size(row.size_bytes) if row.size_bytes else "—",
            "duration_s": row.duration_s,
            "duration": human_duration(row.duration_s),
            "message": row.message,
        }
        for row in rows
    ]
    return {"data": data, "meta": {"count": len(data)}}
