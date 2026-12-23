"""Journal d'audit (lecture)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import require_admin
from app.models import AuditLog
from app.utils import iso

router = APIRouter(prefix="/audit", tags=["audit"])

_RESULT_LABELS = {"success": "Succès", "warning": "Avertissement", "error": "Échec"}


@router.get("", dependencies=[Depends(require_admin)])
def list_audit(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    category: str | None = Query(default=None, max_length=32),
    result: str | None = Query(default=None, pattern="^(success|warning|error)$"),
    db: DbSession = Depends(get_db),
) -> dict:
    conditions = []
    if category:
        conditions.append(AuditLog.category == category)
    if result:
        conditions.append(AuditLog.result == result)

    total = db.scalar(select(func.count(AuditLog.id)).where(*conditions)) or 0
    rows = db.scalars(
        select(AuditLog)
        .where(*conditions)
        .order_by(AuditLog.ts.desc(), AuditLog.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    data = [
        {
            "id": row.id,
            "ts": iso(row.ts),
            "actor": row.actor,
            "category": row.category,
            "action": row.action,
            "target": row.target,
            "result": row.result,
            "result_label": _RESULT_LABELS.get(row.result, row.result),
            "ip": row.ip,
        }
        for row in rows
    ]
    return {"data": data, "meta": {"total": total, "limit": limit, "offset": offset}}
