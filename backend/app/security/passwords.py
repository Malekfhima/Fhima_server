"""Hachage des mots de passe avec Argon2id."""
from __future__ import annotations

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.errors import AppError

_hasher = PasswordHasher()
# Haché factice pour égaliser le temps de réponse quand le compte n'existe pas.
_DUMMY_HASH = _hasher.hash("dummy-password-for-timing-equalization")

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 256


def validate_password_policy(password: str) -> None:
    if not isinstance(password, str) or len(password) < MIN_PASSWORD_LENGTH:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            f"Le mot de passe doit contenir au moins {MIN_PASSWORD_LENGTH} caractères.",
        )
    if len(password) > MAX_PASSWORD_LENGTH:
        raise AppError(422, "VALIDATION_ERROR", "Mot de passe trop long.")


def hash_password(password: str) -> str:
    if not password:
        raise ValueError("mot de passe vide")
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    """Vérifie un mot de passe. Si le haché est absent, fait un calcul factice."""
    if not password_hash:
        try:
            _hasher.verify(_DUMMY_HASH, password or "")
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            pass
        return False
    try:
        return bool(_hasher.verify(password_hash, password or ""))
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False
