"""Limitation des tentatives de connexion."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session as DbSession

from app.errors import AppError
from app.models import LoginAttempt
from app.utils import utcnow

MAX_FAILURES = 5
WINDOW_MINUTES = 15
LOCK_MINUTES = 15


def record_attempt(db: DbSession, ip: str | None, username: str | None, success: bool) -> None:
    db.add(LoginAttempt(ip=ip, username=(username or "")[:64] or None, success=success))


def assert_not_locked(db: DbSession, ip: str | None, username: str | None) -> None:
    """Refuse la tentative si 5 échecs récents existent pour cette IP ou ce compte."""
    now = utcnow()
    since = now - timedelta(minutes=WINDOW_MINUTES)
    conditions = []
    if ip:
        conditions.append(LoginAttempt.ip == ip)
    if username:
        conditions.append(func.lower(LoginAttempt.username) == username.lower())
    if not conditions:
        return
    last_failure = db.scalar(
        select(func.max(LoginAttempt.created_at)).where(
            LoginAttempt.success.is_(False),
            LoginAttempt.created_at >= since,
            or_(*conditions),
        )
    )
    if last_failure is None:
        return
    count = db.scalar(
        select(func.count(LoginAttempt.id)).where(
            LoginAttempt.success.is_(False),
            LoginAttempt.created_at >= since,
            or_(*conditions),
        )
    ) or 0
    if count >= MAX_FAILURES:
        locked_until = last_failure + timedelta(minutes=LOCK_MINUTES)
        retry_after = int((locked_until - now).total_seconds())
        if retry_after > 0:
            raise AppError(
                423,
                "AUTH_LOCKED",
                "Trop de tentatives. Réessayez plus tard.",
                {"retry_after_s": retry_after},
            )
