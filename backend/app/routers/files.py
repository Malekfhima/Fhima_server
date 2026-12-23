"""Fichiers : liste, dossiers, envoi, téléchargement, suppression."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin
from app.errors import AppError
from app.schemas.files import FolderCreateRequest
from app.security.audit import write_audit
from app.services import files as files_service

router = APIRouter(prefix="/files", tags=["files"])


@router.get("", dependencies=[Depends(require_admin)])
def list_files(path: str = Query(default="", max_length=1024)) -> dict:
    result = files_service.list_directory(path)
    return {"data": result["entries"], "meta": {"path": result["path"]}}


@router.get("/download", dependencies=[Depends(require_admin)])
def download_file(path: str = Query(min_length=1, max_length=1024)) -> FileResponse:
    target = files_service.safe_resolve(path)
    if not target.exists() or target.is_symlink():
        raise AppError(404, "NOT_FOUND", "Fichier introuvable.")
    if not target.is_file():
        raise AppError(422, "VALIDATION_ERROR", "Le chemin n'est pas un fichier.")
    return FileResponse(
        path=str(target),
        filename=target.name,
        media_type="application/octet-stream",
    )


@router.post("/folders", status_code=status.HTTP_201_CREATED)
def create_folder(
    payload: FolderCreateRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        entry = files_service.create_folder(payload.path, payload.name)
    except AppError as exc:
        write_audit(
            db,
            category="Fichiers",
            action="mkdir",
            target=f"{payload.path}/{payload.name}",
            result="error",
            actor=auth.user.username,
            ip=client_ip(request),
            detail=exc.message,
            commit=True,
        )
        raise
    write_audit(
        db,
        category="Fichiers",
        action="mkdir",
        target=entry["full_path"],
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": entry}


@router.post("/upload", status_code=status.HTTP_201_CREATED)
def upload_files(
    request: Request,
    path: str = Query(default="", max_length=1024),
    files: list[UploadFile] = File(...),
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        saved = files_service.save_uploads(files, path)
    except AppError as exc:
        write_audit(
            db,
            category="Fichiers",
            action="upload",
            target=path,
            result="error",
            actor=auth.user.username,
            ip=client_ip(request),
            detail=exc.message,
            commit=True,
        )
        raise
    write_audit(
        db,
        category="Fichiers",
        action="upload",
        target=", ".join(item["name"] for item in saved)[:250],
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": saved}


@router.delete("")
def delete_file(
    request: Request,
    path: str = Query(min_length=1, max_length=1024),
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        result = files_service.delete_path(path)
    except AppError as exc:
        write_audit(
            db,
            category="Fichiers",
            action="delete",
            target=path,
            result="error",
            actor=auth.user.username,
            ip=client_ip(request),
            detail=exc.message,
            commit=True,
        )
        raise
    write_audit(
        db,
        category="Fichiers",
        action="delete",
        target=result["deleted"],
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": result}
