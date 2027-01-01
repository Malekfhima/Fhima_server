"""Bases MongoDB des applications : lecture et suppression de documents, administrateurs uniquement."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin
from app.errors import AppError
from app.integrations import mongo
from app.schemas.settings import DocumentDeleteRequest
from app.security.audit import write_audit

router = APIRouter(prefix="/databases", tags=["databases"], dependencies=[Depends(require_admin)])


@router.get("")
def list_databases() -> dict:
    data = []
    for container in mongo.containers():
        entry: dict = {"container": container, "error": None, "databases": []}
        try:
            entry["databases"] = mongo.overview(container)
        except AppError as exc:
            entry["error"] = exc.message
        data.append(entry)
    return {"data": data}


@router.get("/{container}/{database}/{collection}")
def list_documents(
    container: str,
    database: str,
    collection: str,
    request: Request,
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    documents, total = mongo.read_documents(container, database, collection, limit, offset)
    # Données personnelles possibles : chaque consultation est tracée.
    write_audit(
        db,
        category="Base de données",
        action="database_read",
        target=f"{container}/{database}/{collection}"[:256],
        actor=auth.user.username,
        ip=client_ip(request),
        commit=True,
    )
    return {"data": documents, "meta": {"total": total, "limit": limit, "offset": offset}}


@router.delete("/{container}/{database}/{collection}")
def delete_document(
    container: str,
    database: str,
    collection: str,
    payload: DocumentDeleteRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    result, detail = "success", payload.ref
    try:
        if not payload.confirm:
            raise AppError(409, "CONFLICT", "Confirmation requise pour supprimer ce document.")
        mongo.delete_document(container, database, collection, payload.ref)
    except AppError as exc:
        result, detail = "error", f"{payload.ref} : {exc.message}"
        raise
    finally:
        write_audit(
            db,
            category="Base de données",
            action="document_delete",
            target=f"{container}/{database}/{collection}"[:256],
            result=result,
            actor=auth.user.username,
            ip=client_ip(request),
            detail=detail,
            commit=True,
        )
    return {"data": {"deleted": 1}}
