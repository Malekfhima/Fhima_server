"""Paramètres de notification (secrets en écriture seule)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin, require_auth
from app.errors import AppError
from app.integrations.notify import send_notification
from app.schemas.settings import NotificationSettingsUpdate, NotificationTestRequest
from app.security.audit import write_audit
from app.services import settings_store

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("/notifications", dependencies=[Depends(require_auth)])
def get_notifications(db: DbSession = Depends(get_db)) -> dict:
    return {"data": settings_store.public_notifications(db)}


@router.put("/notifications")
def put_notifications(
    payload: NotificationSettingsUpdate,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    settings_store.update_notifications(db, payload)
    write_audit(
        db,
        category="Paramètres",
        action="notifications_update",
        target="notifications",
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": settings_store.public_notifications(db)}


@router.post("/notifications/test")
def test_notification(
    payload: NotificationTestRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        send_notification(db, payload.channel, "Test", "Notification de test depuis Sentinel.")
    except AppError as exc:
        write_audit(
            db,
            category="Paramètres",
            action="notifications_test",
            target=payload.channel,
            result="error",
            actor=auth.user.username,
            ip=client_ip(request),
            detail=exc.message,
            commit=True,
        )
        raise
    write_audit(
        db,
        category="Paramètres",
        action="notifications_test",
        target=payload.channel,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": {"channel": payload.channel, "sent": True}}
