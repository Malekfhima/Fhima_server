"""Sauvegardes : état de la dernière réussite (base + marqueur du timer systemd)."""
from __future__ import annotations

import os
import re
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.models import BackupRun
from app.utils import iso

REPO_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")
BACKUP_STALE_HOURS = 36


def status_dir() -> Path:
    return Path(os.environ.get("SENTINEL_BACKUP_STATUS_DIR", "/var/lib/sentinel/backups"))


def _marker_time(repo: str, suffix: str) -> datetime | None:
    """Lit un marqueur écrit par les scripts root (horodatage Unix en UTC)."""
    if not REPO_NAME_RE.match(repo or ""):
        return None
    path = status_dir() / f"{repo}.{suffix}"
    try:
        text = path.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    try:
        epoch = float(text)
    except ValueError:
        try:
            epoch = path.stat().st_mtime
        except OSError:
            return None
    try:
        return datetime.fromtimestamp(epoch, tz=timezone.utc).replace(tzinfo=None)
    except (OverflowError, OSError, ValueError):
        return None


def _db_last_success(db: DbSession, repo: str) -> datetime | None:
    row = db.scalar(
        select(BackupRun)
        .where(BackupRun.target == repo, BackupRun.status == "success")
        .order_by(BackupRun.ts.desc())
        .limit(1)
    )
    return row.ts if row is not None else None


def repo_last_success(db: DbSession, repo: str) -> datetime | None:
    """Dernière réussite connue : base (lancement manuel) ou marqueur du timer."""
    from_db = _db_last_success(db, repo)
    from_marker = _marker_time(repo, "last-success")
    candidates = [value for value in (from_db, from_marker) if value is not None]
    if not candidates:
        return None
    return max(candidates)


def backup_entries(db: DbSession) -> list[dict]:
    """Liste des dépôts configurés avec l'heure de dernière réussite (ou None)."""
    entries: list[dict] = []
    for repo in get_settings().backup_repos_list:
        last = repo_last_success(db, repo)
        entries.append({"name": repo, "last_success": iso(last) if last else None})
    return entries
