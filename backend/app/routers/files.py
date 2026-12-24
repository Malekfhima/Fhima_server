"""Fichiers : arborescence, recherche, dossiers, envoi, renommage, aperçu,
édition, téléchargement et suppression (administrateurs uniquement).

Toute route passe par app.services.files : éléments cachés, « .. », liens
symboliques et sorties de racine sont refusés avant toute opération.
"""
from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin
from app.errors import AppError
from app.schemas.files import FileContentUpdate, FolderCreateRequest, RenameRequest
from app.security.audit import write_audit
from app.services import files as files_service

router = APIRouter(
    prefix="/files",
    tags=["files"],
    dependencies=[Depends(require_admin)],
)


@router.get("")
def list_files(path: str = Query(default="", max_length=1024)) -> dict:
    result = files_service.list_directory(path)
    base = files_service.uploads_root()
    try:
        rel = Path(result["path"]).relative_to(base).as_posix()
    except ValueError:
        rel = "."
    return {
        "data": result["entries"],
        "meta": {
            "path": result["path"],
            "root": str(base),
            "relative_path": "" if rel == "." else rel,
        },
    }


@router.get("/search")
def search_files(
    path: str = Query(default="", max_length=1024),
    q: str = Query(default="", max_length=128),
    limit: int = Query(default=100, ge=1, le=200),
) -> dict:
    entries = files_service.search_entries(path, q, limit)
    return {"data": entries, "meta": {"path": path, "query": q, "count": len(entries)}}


@router.get("/download")
def download_file(path: str = Query(min_length=1, max_length=1024)) -> FileResponse:
    target = files_service.safe_resolve(path)
    if not target.exists() or target.is_symlink():
        raise AppError(404, "NOT_FOUND", "Fichier introuvable.")
    if not target.is_file():
        raise AppError(422, "VALIDATION_ERROR", "Le chemin n'est pas un fichier.")
    try:
        with target.open("rb"):
            pass
    except PermissionError as exc:
        raise files_service.permission_error() from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Lecture du fichier impossible.") from exc
    return FileResponse(
        path=str(target),
        filename=target.name,
        media_type="application/octet-stream",
    )


@router.get("/content")
def read_file_content(path: str = Query(min_length=1, max_length=1024)) -> dict:
    return {"data": files_service.read_text_file(path)}


@router.put("/content")
def update_file_content(
    payload: FileContentUpdate,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        entry = files_service.write_text_file(
            payload.path, payload.content, payload.expected_sha256
        )
    except AppError as exc:
        write_audit(
            db,
            category="Fichiers",
            action="edit",
            target=payload.path,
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
        action="edit",
        target=entry["full_path"],
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": entry}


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


@router.post("/rename")
def rename_entry(
    payload: RenameRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        entry = files_service.rename_path(payload.path, payload.new_name)
    except AppError as exc:
        write_audit(
            db,
            category="Fichiers",
            action="rename",
            target=payload.path,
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
        action="rename",
        target=f"{payload.path} → {entry['name']}",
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
    paths: list[str] | None = Form(default=None),
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        saved = files_service.save_uploads(files, path, paths)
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
