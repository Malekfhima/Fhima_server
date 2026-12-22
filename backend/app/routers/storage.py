"""Disques : SMART et partitions."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import require_auth
from app.errors import AppError
from app.integrations.smart import partitions, physical_disks

router = APIRouter(prefix="/storage", tags=["storage"], dependencies=[Depends(require_auth)])


@router.get("/disks")
def get_disks(db: DbSession = Depends(get_db)) -> dict:
    warnings: list[str] = []
    try:
        physical = physical_disks()
    except AppError as exc:
        physical = []
        warnings.append(exc.message)
    try:
        parts = partitions(db)
    except AppError as exc:
        parts = []
        warnings.append(exc.message)
    return {"data": {"physical": physical, "partitions": parts}, "meta": {"warnings": warnings}}
