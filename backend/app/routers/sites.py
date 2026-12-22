"""Sites hébergés et certificats TLS."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.deps import require_auth
from app.errors import AppError
from app.integrations.sites import list_sites

router = APIRouter(prefix="/sites", tags=["sites"], dependencies=[Depends(require_auth)])


@router.get("")
def get_sites() -> dict:
    try:
        data = list_sites()
    except AppError as exc:
        return {"data": [], "meta": {"status": "unavailable", "warning": exc.message, "count": 0}}
    return {"data": data, "meta": {"status": "ok", "count": len(data)}}
