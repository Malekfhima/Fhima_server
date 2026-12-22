"""Tâches planifiées : timers systemd et cron."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.deps import require_auth
from app.integrations.tasks import list_tasks

router = APIRouter(prefix="/tasks", tags=["tasks"], dependencies=[Depends(require_auth)])


@router.get("")
def get_tasks() -> dict:
    result = list_tasks()
    status = "ok" if result["warning"] is None else "partial"
    return {"data": result["tasks"], "meta": {"status": status, "warning": result["warning"]}}
