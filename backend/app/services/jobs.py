"""Tâches de fond : création, verrou anti-doublon, progression, résultat."""
from __future__ import annotations

import logging
import threading
import uuid
from collections.abc import Callable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import new_session
from app.errors import AppError
from app.models import BackupRun, Job
from app.utils import iso, utcnow

logger = logging.getLogger("sentinel.jobs")

ProgressFn = Callable[[int, str], None]
WorkerFn = Callable[[DbSession, Job, ProgressFn], dict[str, Any] | None]

ACTIVE_STATUSES = ("queued", "running")


def job_public(job: Job) -> dict:
    return {
        "id": job.id,
        "type": job.type,
        "target": job.target,
        "status": job.status,
        "progress": job.progress,
        "message": job.message,
        "started_at": iso(job.started_at),
        "ended_at": iso(job.ended_at),
        "created_at": iso(job.created_at),
        "result": job.result_json or {},
    }


def create_job(db: DbSession, *, type_: str, target: str, lock_key: str, actor: str) -> Job:
    active = db.scalar(
        select(Job).where(Job.lock_key == lock_key, Job.status.in_(ACTIVE_STATUSES))
    )
    if active is not None:
        raise AppError(
            409,
            "JOB_ALREADY_RUNNING",
            "Une tâche identique est déjà en cours.",
            {"job_id": active.id},
        )
    job = Job(
        id=str(uuid.uuid4()),
        type=type_,
        target=target,
        lock_key=lock_key,
        status="queued",
        progress=0,
        message="En attente…",
        actor=actor,
    )
    db.add(job)
    db.commit()
    return job


def recover_interrupted(db: DbSession) -> int:
    """Clôt les tâches restées actives après un arrêt du backend.

    Les tâches vivent dans des threads du processus : au démarrage, aucune ne peut
    encore tourner. Sans ce nettoyage, leur verrou bloquerait toute relance.
    """
    now = utcnow()
    stale = db.scalars(select(Job).where(Job.status.in_(ACTIVE_STATUSES))).all()
    for job in stale:
        job.status = "failed"
        job.message = "Interrompue par un redémarrage du backend."
        job.result_json = {"code": "INTERRUPTED"}
        job.ended_at = now
    for run in db.scalars(select(BackupRun).where(BackupRun.status == "running")).all():
        run.status = "failed"
        run.message = "Interrompue par un redémarrage du backend."
    db.commit()
    return len(stale)


def _runner(job_id: str, worker: WorkerFn) -> None:
    db = new_session()
    try:
        job = db.get(Job, job_id)
        if job is None:
            return
        job.status = "running"
        job.started_at = utcnow()
        job.progress = 0
        job.message = "Démarrage…"
        db.commit()

        def progress(pct: int, message: str = "") -> None:
            job.progress = max(0, min(100, int(pct)))
            if message:
                job.message = message
            db.commit()

        try:
            result = worker(db, job, progress)
        except AppError as exc:
            job.status = "failed"
            job.message = exc.message
            job.result_json = {"code": exc.code, "details": exc.details or {}}
            job.ended_at = utcnow()
            db.commit()
            return
        except Exception:
            logger.exception("Échec interne de la tâche %s", job_id)
            job.status = "failed"
            job.message = "Erreur interne pendant la tâche."
            job.result_json = {"code": "INTERNAL_ERROR"}
            job.ended_at = utcnow()
            db.commit()
            return

        job.status = "success"
        job.progress = 100
        job.ended_at = utcnow()
        job.result_json = result or {}
        # « … » : message d'étape, devenu faux une fois la tâche finie.
        if not job.message or job.message.endswith("…"):
            job.message = "Terminé"
        db.commit()
    except Exception:
        logger.exception("Échec du lanceur de tâche %s", job_id)
    finally:
        db.close()


def start_job(
    db: DbSession,
    *,
    type_: str,
    target: str,
    lock_key: str,
    actor: str,
    worker: WorkerFn,
) -> Job:
    job = create_job(db, type_=type_, target=target, lock_key=lock_key, actor=actor)
    if get_settings().jobs_sync:
        _runner(job.id, worker)
        db.expire_all()
        fresh = db.get(Job, job.id)
        assert fresh is not None
        return fresh
    thread = threading.Thread(
        target=_runner,
        args=(job.id, worker),
        daemon=True,
        name=f"job-{job.id[:8]}",
    )
    thread.start()
    return job
