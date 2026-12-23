"""Commandes prédéfinies : catalogue, exécution, historique."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin
from app.errors import AppError
from app.schemas.files import CommandRunRequest
from app.security.audit import write_audit
from app.services import commands as commands_service

router = APIRouter(prefix="/commands", tags=["commands"], dependencies=[Depends(require_admin)])


@router.get("")
def list_commands() -> dict:
    return {"data": commands_service.catalog()}


@router.get("/history")
def command_history(
    limit: int = Query(default=50, ge=1, le=200),
    db: DbSession = Depends(get_db),
) -> dict:
    rows = commands_service.history(db, limit)
    return {"data": rows, "meta": {"count": len(rows)}}


@router.post("/run")
def run_command(
    payload: CommandRunRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        execution = commands_service.execute(db, payload.id, payload.params, auth.user.username)
    except AppError as exc:
        write_audit(
            db,
            category="Commandes",
            action="run",
            target=payload.id,
            result="error",
            actor=auth.user.username,
            ip=client_ip(request),
            detail=exc.message,
            commit=True,
        )
        raise
    write_audit(
        db,
        category="Commandes",
        action="run",
        target=payload.id,
        result="success" if execution["exit_code"] == 0 else "warning",
        actor=auth.user.username,
        ip=client_ip(request),
        detail=f"code retour {execution['exit_code']}",
    )
    db.commit()
    return {"data": execution}
