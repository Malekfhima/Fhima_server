"""Sauvegardes : dépôts configurés et historique des exécutions."""
from __future__ import annotations

import os
import re
from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.deps import require_auth
from app.models import BackupRun
from app.services import backups as backups_service
from app.services import settings_store
from app.utils import human_duration, human_size, iso, utcnow

router = APIRouter(prefix="/backups", tags=["backups"], dependencies=[Depends(require_auth)])

_RUN_LABELS = {"success": "Réussie", "failed": "Échouée", "running": "En cours"}

_REPOSITORY_LINE = re.compile(r"^\s*RESTIC_REPOSITORY=(.*)$")


def _backup_conf_dir() -> Path:
    return Path(os.environ.get("SENTINEL_BACKUP_CONF", "/etc/sentinel/backup.d"))


def _repo_repository(conf_file: Path) -> str | None:
    """Lit RESTIC_REPOSITORY dans le fichier de configuration du dépôt."""
    try:
        text = conf_file.read_text(encoding="utf-8")
    except OSError:
        return None
    for line in text.splitlines():
        match = _REPOSITORY_LINE.match(line)
        if match:
            value = match.group(1).strip().strip('"').strip("'")
            return value or None
    return None


def repo_access(repo: str) -> tuple[str, str | None]:
    """Indique si un dépôt est configuré et accessible.

    Retourne (état, raison) :
      - ("unconfigured", raison) : fichier de configuration absent ou incomplet ;
      - ("unreachable", raison) : dépôt local introuvable ou illisible ;
      - ("ok", None) : dépôt configuré et accessible (ou distant non vérifiable).
    """
    conf_file = _backup_conf_dir() / f"{repo}.conf"
    try:
        # /etc/sentinel est réservé à root : une lecture refusée ne veut pas dire « absent ».
        conf_file.parent.stat()
        conf_file.stat()
    except PermissionError:
        return "unverified", (
            "Aucune sauvegarde réussie enregistrée. La configuration n'est lisible que par root : "
            "lancez une sauvegarde pour la vérifier."
        )
    except OSError:
        return "unconfigured", (
            f"Dépôt non configuré : fichier de configuration absent ({conf_file})."
        )
    repository = _repo_repository(conf_file)
    if not repository:
        return "unconfigured", (
            f"Dépôt non configuré : RESTIC_REPOSITORY est absent de {conf_file}."
        )
    # Les dépôts distants (s3:, b2:, rclone:, rest:, sftp:, etc.) ne sont pas
    # vérifiables par une simple lecture locale.
    if not repository.startswith("/") and not repository.startswith("."):
        return "ok", None
    target = Path(repository)
    if not target.exists():
        return "unreachable", f"Dépôt inaccessible : chemin introuvable ({repository})."
    if not target.is_dir():
        return "unreachable", f"Dépôt inaccessible : le chemin n'est pas un dossier ({repository})."
    if not os.access(target, os.R_OK | os.W_OK):
        return "unreachable", f"Dépôt inaccessible : permissions insuffisantes ({repository})."
    return "ok", None


@router.get("/repos")
def list_repos(db: DbSession = Depends(get_db)) -> dict:
    threshold = int(settings_store.get_value(db, "restore_test_max_days") or 7)
    now = utcnow()
    repos = get_settings().backup_repos_list
    if not repos:
        return {
            "data": [],
            "meta": {
                "status": "unconfigured",
                "label": "Non configuré",
                "reason": "Aucun dépôt de sauvegarde configuré (variable BACKUP_REPOS).",
            },
        }

    data: list[dict] = []
    for repo in repos:
        last = db.scalar(
            select(BackupRun).where(BackupRun.target == repo).order_by(BackupRun.ts.desc()).limit(1)
        )
        last_success = backups_service.repo_last_success(db, repo)
        # Le timer nocturne réussit sans passer par la base : un échec plus ancien ne compte plus.
        failure_is_latest = last is not None and (last_success is None or last.ts > last_success)
        if failure_is_latest and last.status == "running":
            status, label = "running", "Sauvegarde en cours"
            detail = last.message or "Sauvegarde en cours…"
            last_run = last.ts
        elif failure_is_latest and last.status != "success":
            status, label = "stale-test", "Dernière sauvegarde en échec"
            if "non configuré" in (last.message or ""):
                label = "Non configuré sur le serveur"
            detail = last.message or "La dernière exécution a échoué."
            last_run = last.ts
        elif last_success is None:
            last_run = last.ts if last is not None else None
            access, reason = repo_access(repo)
            if access == "unreachable":
                status, label = "unreachable", "Dépôt inaccessible"
                detail = reason or "Dépôt inaccessible."
            elif access == "unverified":
                status, label = "unverified", "Jamais sauvegardé"
                detail = reason or ""
            else:
                status, label = "unconfigured", "Non configuré"
                detail = reason or (
                    "Aucune sauvegarde enregistrée. Vérifiez que le dépôt est initialisé (restic init)."
                )
        elif (now - last_success) <= timedelta(days=threshold):
            status, label = "active", "Actif"
            detail = f"Dernière sauvegarde réussie le {iso(last_success)}."
            last_run = last_success
        else:
            status, label = "stale-test", "Test de restauration à faire"
            detail = f"Dernière sauvegarde il y a plus de {threshold} jours."
            last_run = last_success
        data.append(
            {
                "id": repo,
                "name": repo,
                "status": status,
                "status_label": label,
                "detail": detail,
                "last_run": iso(last_run) if last_run else None,
                "last_status": "success" if last_success is not None else (last.status if last else None),
            }
        )
    return {"data": data, "meta": {"status": "ok"}}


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
    # Le timer nocturne n'écrit pas en base, seulement un marqueur : montrer sa dernière réussite,
    # sinon un ancien échec resterait affiché comme « dernière sauvegarde ».
    for index, repo in enumerate(get_settings().backup_repos_list, start=1):
        marker = backups_service.marker_time(repo, "last-success")
        last = db.scalar(
            select(BackupRun)
            .where(BackupRun.target == repo, BackupRun.status.in_(("success", "running")))
            .order_by(BackupRun.ts.desc())
            .limit(1)
        )
        # Un lancement manuel écrit aussi le marqueur, à la fin de la sauvegarde.
        if marker is None or (
            last is not None
            and (last.status == "running" or marker <= last.ts + timedelta(seconds=(last.duration_s or 0) + 60))
        ):
            continue
        data.append(
            {
                "id": -index,
                "date": iso(marker),
                "target": repo,
                "status": "success",
                "status_label": _RUN_LABELS.get("success", "success"),
                "size_bytes": None,
                "size_label": "—",
                "duration_s": None,
                "duration": "—",
                "message": "Sauvegarde automatique",
            }
        )
    data = sorted(data, key=lambda run: run["date"], reverse=True)[:limit]
    return {"data": data, "meta": {"count": len(data)}}
