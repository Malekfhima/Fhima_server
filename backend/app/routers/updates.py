"""Mises à jour APT (lecture seule)."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.deps import require_auth
from app.errors import AppError
from app.integrations.apt import list_upgradable

router = APIRouter(prefix="/updates", tags=["updates"], dependencies=[Depends(require_auth)])


@router.get("")
def get_updates() -> dict:
    try:
        data = list_upgradable()
    except AppError as exc:
        return {
            "data": {
                "packages": [],
                "count": 0,
                "security_count": 0,
                "reboot_required": False,
                "status": "unavailable",
                "warning": exc.message,
            }
        }
    return {"data": {**data, "status": "ok"}}
