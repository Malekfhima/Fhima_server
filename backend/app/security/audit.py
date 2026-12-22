"""Journal d'audit."""
from __future__ import annotations

from sqlalchemy.orm import Session as DbSession

from app.models import AuditLog


def write_audit(
    db: DbSession,
    *,
    category: str,
    action: str,
    target: str = "",
    result: str = "success",
    actor: str = "anonyme",
    ip: str | None = None,
    detail: str | None = None,
    commit: bool = False,
) -> AuditLog:
    entry = AuditLog(
        actor=(actor or "anonyme")[:64],
        category=category[:32],
        action=action[:64],
        target=(target or "")[:256],
        result=result,
        ip=ip,
        detail=(detail or None),
    )
    db.add(entry)
    if commit:
        db.commit()
    return entry
