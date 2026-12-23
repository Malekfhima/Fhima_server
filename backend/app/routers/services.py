"""Services système (liste blanche) : état, redémarrage, journaux."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin, require_auth
from app.errors import AppError
from app.integrations import systemd
from app.schemas.settings import ConfirmRequest
from app.security.audit import write_audit

router = APIRouter(prefix="/services", tags=["services"])


@router.get("", dependencies=[Depends(require_auth)])
def list_services() -> dict:
    data: list[dict] = []
    for name in systemd.allowed_services():
        try:
            data.append(systemd.service_status(name))
        except AppError as exc:
            data.append(
                {
                    "id": name,
                    "name": name,
                    "unit": systemd.SERVICE_UNITS[name],
                    "description": systemd.SERVICE_DESCRIPTIONS.get(name, ""),
                    "status": "unavailable",
                    "sub_state": "",
                    "active_state": "unknown",
                    "uptime": "—",
                    "memory": "—",
                    "enabled": False,
                    "note": exc.message,
                }
            )
    return {"data": data}


@router.post("/{name}/restart")
def restart_service(
    name: str,
    payload: ConfirmRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    systemd.unit_for(name)
    if not payload.confirm:
        raise AppError(422, "VALIDATION_ERROR", "Confirmation requise pour redémarrer ce service.")
    try:
        result = systemd.restart_service(name)
    except AppError as exc:
        write_audit(
            db,
            category="Services",
            action="restart",
            target=name,
            result="error",
            actor=auth.user.username,
            ip=client_ip(request),
            detail=exc.message,
        )
        db.commit()
        raise
    write_audit(
        db,
        category="Services",
        action="restart",
        target=name,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": result}


@router.get("/{name}/logs")
def get_service_logs(
    name: str,
    lines: int = 100,
    _auth: AuthContext = Depends(require_admin),
) -> dict:
    systemd.unit_for(name)
    lines = max(10, min(int(lines), 500))
    text = systemd.service_logs(name, lines)
    return {"data": {"service": name, "text": text, "lines": text.splitlines()}}
