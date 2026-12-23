"""Gestion des comptes réservée aux administrateurs."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import (
    ROLE_ADMIN,
    ROLES,
    AuthContext,
    client_ip,
    require_admin,
)
from app.errors import AppError
from app.models import BackupCode, Session as SessionRow
from app.models import User
from app.schemas.users import PasswordResetRequest, UserCreateRequest, UserUpdateRequest
from app.security.audit import write_audit
from app.security.passwords import hash_password, validate_password_policy
from app.security.sessions import revoke_other_sessions
from app.utils import iso

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_admin)])

ROLE_LABELS = {ROLE_ADMIN: "Administrateur", "readonly": "Lecture seule"}


def _public(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "role": user.role,
        "role_label": ROLE_LABELS.get(user.role, user.role),
        "is_active": bool(user.is_active),
        "totp_enabled": bool(user.totp_enabled),
        "created_at": iso(user.created_at),
    }


def _active_admins(db: DbSession) -> int:
    count = db.scalar(
        select(func.count(User.id)).where(User.role == ROLE_ADMIN, User.is_active.is_(True))
    )
    return int(count or 0)


def _audit(
    db: DbSession,
    auth: AuthContext,
    request: Request,
    action: str,
    target: str,
    result: str = "success",
    detail: str | None = None,
) -> None:
    write_audit(
        db,
        category="Utilisateurs",
        action=action,
        target=target,
        result=result,
        actor=auth.user.username,
        ip=client_ip(request),
        detail=detail,
    )


def _get_user(db: DbSession, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(404, "NOT_FOUND", "Utilisateur introuvable.")
    return user


@router.get("")
def list_users(db: DbSession = Depends(get_db)) -> dict:
    rows = db.scalars(select(User).order_by(User.username)).all()
    return {"data": [_public(user) for user in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    username = payload.username.strip()
    if payload.role not in ROLES:
        raise AppError(422, "VALIDATION_ERROR", "Rôle invalide.")
    exists = db.scalar(select(User).where(func.lower(User.username) == username.lower()))
    if exists is not None:
        raise AppError(409, "CONFLICT", "Ce nom d'utilisateur existe déjà.")
    validate_password_policy(payload.password)
    user = User(
        username=username,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    _audit(db, auth, request, "create", username, detail=f"rôle {payload.role}")
    db.commit()
    db.refresh(user)
    return {"data": _public(user)}


@router.patch("/{user_id}")
def update_user(
    user_id: int,
    payload: UserUpdateRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    user = _get_user(db, user_id)
    fields = payload.model_dump(exclude_unset=True)

    new_role = fields.get("role", user.role)
    new_active = fields.get("is_active", user.is_active)
    if new_role not in ROLES:
        raise AppError(422, "VALIDATION_ERROR", "Rôle invalide.")
    still_admin = user.role == ROLE_ADMIN and user.is_active
    loses_admin = still_admin and (new_role != ROLE_ADMIN or not new_active)
    if loses_admin and _active_admins(db) <= 1:
        _audit(db, auth, request, "update", user.username, "error", "dernier administrateur")
        db.commit()
        raise AppError(409, "CONFLICT", "Impossible de retirer le dernier administrateur actif.")

    user.role = new_role
    user.is_active = bool(new_active)
    if not user.is_active:
        revoke_other_sessions(db, user.id, keep_session_id=-1)
    _audit(db, auth, request, "update", user.username, detail=f"rôle {user.role}, actif {user.is_active}")
    db.commit()
    db.refresh(user)
    return {"data": _public(user)}


@router.post("/{user_id}/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_user_password(
    user_id: int,
    payload: PasswordResetRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
):
    from fastapi import Response

    user = _get_user(db, user_id)
    validate_password_policy(payload.new_password)
    user.password_hash = hash_password(payload.new_password)
    revoke_other_sessions(db, user.id, keep_session_id=-1)
    _audit(db, auth, request, "password_reset", user.username)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
):
    from fastapi import Response

    user = _get_user(db, user_id)
    if user.role == ROLE_ADMIN and _active_admins(db) <= 1:
        _audit(db, auth, request, "delete", user.username, "error", "dernier administrateur")
        db.commit()
        raise AppError(409, "CONFLICT", "Impossible de supprimer le dernier administrateur.")

    username = user.username
    db.query(SessionRow).filter(SessionRow.user_id == user.id).delete()
    db.query(BackupCode).filter(BackupCode.user_id == user.id).delete()
    db.delete(user)
    _audit(db, auth, request, "delete", username)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
