"""TOTP et codes de secours."""
from __future__ import annotations

import hmac
import re
import secrets
import time

import pyotp
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from argon2 import PasswordHasher
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.models import BackupCode, User
from app.utils import utcnow

_backup_hasher = PasswordHasher()
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
BACKUP_CODE_COUNT = 8


def generate_secret() -> str:
    return pyotp.random_base32()


def provisioning_uri(secret: str, username: str, issuer: str = "Sentinel Ubuntu") -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=username, issuer_name=issuer)


def verify_totp(secret: str | None, code: str | None, last_counter: int | None = None) -> int | None:
    """Retourne le compteur de pas validé, ou None.

    Fenêtre ±1 pas (30 s). Un compteur <= last_counter est refusé (anti-rejeu).
    """
    if not secret or not code:
        return None
    cleaned = re.sub(r"[\s-]+", "", str(code))
    if not re.fullmatch(r"\d{6}", cleaned):
        return None
    totp = pyotp.TOTP(secret)
    current = int(time.time()) // 30
    for offset in (0, -1, 1):
        counter = current + offset
        if hmac.compare_digest(totp.at(counter * 30), cleaned):
            if last_counter is not None and counter <= last_counter:
                return None
            return counter
    return None


def _normalize_backup_code(code: str) -> str:
    return re.sub(r"[\s-]+", "", str(code)).upper()


def generate_backup_codes() -> list[str]:
    codes: list[str] = []
    for _ in range(BACKUP_CODE_COUNT):
        raw = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(8))
        codes.append(f"{raw[:4]}-{raw[4:]}")
    return codes


def store_backup_codes(db: DbSession, user: User, codes: list[str]) -> None:
    """Remplace tous les codes de secours de l'utilisateur (hachés, normalisés)."""
    old = db.scalars(select(BackupCode).where(BackupCode.user_id == user.id)).all()
    for item in old:
        db.delete(item)
    for code in codes:
        db.add(BackupCode(user_id=user.id, code_hash=_backup_hasher.hash(_normalize_backup_code(code))))


def consume_backup_code(db: DbSession, user: User, code: str | None) -> bool:
    """Vérifie et consomme un code de secours (usage unique)."""
    if not code:
        return False
    cleaned = _normalize_backup_code(code)
    if not cleaned:
        return False
    rows = db.scalars(
        select(BackupCode).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None))
    ).all()
    for row in rows:
        try:
            if _backup_hasher.verify(row.code_hash, cleaned):
                row.used_at = utcnow()
                return True
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            continue
    return False
