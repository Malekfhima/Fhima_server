"""Alertes : liste et acquittement."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin, require_auth
from app.errors import AppError
from app.models import Alert
from app.security.audit import write_audit
from app.services.alerts_engine import alert_public
from app.utils import utcnow

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("", dependencies=[Depends(require_auth)])
def list_alerts(include_acknowledged: bool = False, db: DbSession = Depends(get_db)) -> dict:
    query = select(Alert).where(Alert.active.is_(True))
    if not include_acknowledged:
        query = query.where(Alert.acked_at.is_(None))
    rows = db.scalars(query.order_by(Alert.created_at.desc())).all()
    data = [alert_public(row) for row in rows]
    return {"data": data, "meta": {"count": len(data)}}


@router.post("/{alert_id}/ack")
def acknowledge_alert(
    alert_id: int,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    alert = db.get(Alert, alert_id)
    if alert is None or not alert.active:
        raise AppError(404, "NOT_FOUND", "Alerte introuvable.")
    if alert.acked_at is None:
        alert.acked_at = utcnow()
    write_audit(
        db,
        category="Alertes",
        action="ack",
        target=alert.code,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": alert_public(alert)}
