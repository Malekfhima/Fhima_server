"""Dépendances FastAPI : session de base, authentification, CSRF."""
from __future__ import annotations

import hmac
from dataclasses import dataclass
from datetime import timedelta

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.errors import AppError
from app.models import Session as SessionRow
from app.models import User
from app.security.audit import write_audit
from app.security.sessions import csrf_for, hash_token
from app.utils import utcnow

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


@dataclass
class AuthContext:
    user: User
    session: SessionRow
    raw_token: str
    csrf_token: str


def client_ip(request: Request) -> str:
    if request.client is not None:
        return request.client.host
    return "unknown"


ROLE_ADMIN = "admin"
ROLE_READONLY = "readonly"
ROLES = (ROLE_ADMIN, ROLE_READONLY)


def user_public(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "role": user.role,
        "is_active": bool(user.is_active),
        "totp_enabled": bool(user.totp_enabled),
    }


def require_auth(request: Request, db: DbSession = Depends(get_db)) -> AuthContext:
    """Exige une session valide. Exige aussi le jeton CSRF pour toute méthode non-GET."""
    settings = get_settings()
    raw_token = request.cookies.get(settings.cookie_name)
    if not raw_token:
        raise AppError(401, "AUTH_REQUIRED", "Authentification requise.")

    session = db.scalar(select(SessionRow).where(SessionRow.token_hash == hash_token(raw_token)))
    now = utcnow()
    if session is None or session.revoked_at is not None or session.expires_at <= now:
        raise AppError(401, "AUTH_REQUIRED", "Session absente, expirée ou révoquée.")

    user = db.get(User, session.user_id)
    if user is None:
        raise AppError(401, "AUTH_REQUIRED", "Utilisateur introuvable.")
    if not user.is_active:
        raise AppError(401, "AUTH_REQUIRED", "Compte désactivé.")

    # Expiration glissante : prolonge quand moins de la moitié de la durée reste.
    ttl = timedelta(hours=settings.session_ttl_hours)
    if session.expires_at - now < ttl / 2:
        session.expires_at = now + ttl
        db.commit()

    csrf_token = csrf_for(raw_token)
    if request.method.upper() in UNSAFE_METHODS:
        header = request.headers.get("X-CSRF-Token", "")
        if not header or not hmac.compare_digest(header, csrf_token):
            write_audit(
                db,
                category="Authentification",
                action="csrf_invalid",
                target=request.url.path[:256],
                result="error",
                actor=user.username,
                ip=client_ip(request),
                detail="jeton CSRF absent ou invalide",
                commit=True,
            )
            raise AppError(403, "CSRF_INVALID", "Jeton CSRF absent ou invalide.")

    return AuthContext(user=user, session=session, raw_token=raw_token, csrf_token=csrf_token)


def require_admin(auth: AuthContext = Depends(require_auth)) -> AuthContext:
    """Exige un compte administrateur actif."""
    if auth.user.role != ROLE_ADMIN:
        raise AppError(403, "FORBIDDEN", "Action réservée à un administrateur.")
    return auth
