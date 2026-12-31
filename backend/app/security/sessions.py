"""Sessions serveur : jeton opaque, cookie, jeton CSRF dérivé."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import new_session
from app.models import Session as SessionRow
from app.models import User
from app.utils import utcnow


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def csrf_for(raw_token: str) -> str:
    """Jeton CSRF dérivé de la session (HMAC avec le secret de l'application)."""
    secret = get_settings().app_secret_key.encode("utf-8")
    return hmac.new(secret, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def create_session(
    db: DbSession,
    user: User,
    ip: str | None = None,
    user_agent: str | None = None,
) -> tuple[str, SessionRow]:
    settings = get_settings()
    raw_token = secrets.token_urlsafe(32)
    now = utcnow()
    session = SessionRow(
        token_hash=hash_token(raw_token),
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(hours=settings.session_ttl_hours),
        ip=ip,
        user_agent=(user_agent or "")[:256] or None,
    )
    db.add(session)
    db.flush()
    return raw_token, session


def set_session_cookie(response, raw_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.cookie_name,
        value=raw_token,
        max_age=settings.session_ttl_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/",
    )


def clear_session_cookie(response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.cookie_name,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
    )


def live_session_filter() -> tuple:
    """Conditions SQL d'une session ni révoquée ni expirée."""
    return SessionRow.revoked_at.is_(None), SessionRow.expires_at > utcnow()


def session_is_live(session_id: int) -> bool:
    """Relit la base : utilisé par les flux SSE, ouverts bien après le contrôle d'accès."""
    db = new_session()
    try:
        query = select(SessionRow.id).where(SessionRow.id == session_id, *live_session_filter())
        return db.scalar(query) is not None
    finally:
        db.close()


def revoke_session(db: DbSession, session: SessionRow) -> None:
    session.revoked_at = utcnow()


def revoke_other_sessions(db: DbSession, user_id: int, keep_session_id: int) -> None:
    rows = db.query(SessionRow).filter(
        SessionRow.user_id == user_id,
        SessionRow.revoked_at.is_(None),
        SessionRow.id != keep_session_id,
    )
    for row in rows:
        row.revoked_at = utcnow()
