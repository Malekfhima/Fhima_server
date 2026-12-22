"""Suivi des tâches de fond."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import require_auth
from app.errors import AppError
from app.models import Job
from app.services.jobs import ACTIVE_STATUSES, job_public

router = APIRouter(prefix="/jobs", tags=["jobs"], dependencies=[Depends(require_auth)])


@router.get("")
def list_jobs(
    active: bool = False,
    limit: int = Query(default=20, ge=1, le=100),
    db: DbSession = Depends(get_db),
) -> dict:
    query = select(Job).order_by(Job.created_at.desc()).limit(limit)
    if active:
        query = select(Job).where(Job.status.in_(ACTIVE_STATUSES)).order_by(Job.created_at.desc())
    rows = db.scalars(query).all()
    return {"data": [job_public(job) for job in rows]}


@router.get("/{job_id}")
def get_job(job_id: str, db: DbSession = Depends(get_db)) -> dict:
    job = db.get(Job, job_id)
    if job is None:
        raise AppError(404, "NOT_FOUND", "Tâche introuvable.")
    return {"data": job_public(job)}
