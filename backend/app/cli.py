"""Outils en ligne de commande : création de l'admin, réinitialisation, TOTP.

Usage :
    python -m app.cli create-admin --username admin
    python -m app.cli reset-password --username admin
    python -m app.cli disenroll-totp --username admin
"""
from __future__ import annotations

import argparse
import getpass
import sys

from sqlalchemy import func, select

from app.db import new_session
from app.models import BackupCode, User
from app.security.audit import write_audit
from app.security.passwords import hash_password, validate_password_policy
from app.security.sessions import revoke_other_sessions
from app.errors import AppError


def _prompt_password() -> str:
    first = getpass.getpass("Mot de passe : ")
    second = getpass.getpass("Confirmer le mot de passe : ")
    if first != second:
        print("Les mots de passe ne correspondent pas.", file=sys.stderr)
        sys.exit(1)
    try:
        validate_password_policy(first)
    except AppError as exc:
        print(exc.message, file=sys.stderr)
        sys.exit(1)
    return first


def _get_user(db, username: str) -> User:
    user = db.scalar(select(User).where(func.lower(User.username) == username.lower()))
    if user is None:
        print(f"Utilisateur introuvable : {username}", file=sys.stderr)
        sys.exit(1)
    return user


def cmd_create_admin(args: argparse.Namespace) -> None:
    db = new_session()
    try:
        exists = db.scalar(select(User).where(func.lower(User.username) == args.username.lower()))
        if exists is not None:
            print(f"L'utilisateur {args.username} existe déjà.", file=sys.stderr)
            sys.exit(1)
        password = args.password or _prompt_password()
        validate_password_policy(password)
        user = User(username=args.username, password_hash=hash_password(password))
        db.add(user)
        write_audit(
            db,
            category="Authentification",
            action="admin_create",
            target=args.username,
            result="success",
            actor="cli",
        )
        db.commit()
        print(f"Administrateur créé : {args.username}")
        print("Activez TOTP après la première connexion via GET /api/v1/auth/totp/setup.")
    finally:
        db.close()


def cmd_reset_password(args: argparse.Namespace) -> None:
    db = new_session()
    try:
        user = _get_user(db, args.username)
        password = args.password or _prompt_password()
        validate_password_policy(password)
        user.password_hash = hash_password(password)
        revoke_other_sessions(db, user.id, keep_session_id=-1)
        write_audit(
            db,
            category="Authentification",
            action="password_reset",
            target=user.username,
            result="success",
            actor="cli",
        )
        db.commit()
        print(f"Mot de passe réinitialisé pour {user.username}. Sessions révoquées.")
    finally:
        db.close()


def cmd_disenroll_totp(args: argparse.Namespace) -> None:
    db = new_session()
    try:
        user = _get_user(db, args.username)
        user.totp_enabled = False
        user.totp_secret = None
        user.totp_last_counter = None
        for row in db.scalars(select(BackupCode).where(BackupCode.user_id == user.id)).all():
            db.delete(row)
        revoke_other_sessions(db, user.id, keep_session_id=-1)
        write_audit(
            db,
            category="Authentification",
            action="totp_disenroll",
            target=user.username,
            result="warning",
            actor="cli",
        )
        db.commit()
        print(f"TOTP désactivé pour {user.username}. Réactivez-le après connexion.")
    finally:
        db.close()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="sentinel-cli")
    sub = parser.add_subparsers(dest="command", required=True)

    p_create = sub.add_parser("create-admin")
    p_create.add_argument("--username", default="admin")
    p_create.add_argument("--password", default=None, help=argparse.SUPPRESS)
    p_create.set_defaults(func=cmd_create_admin)

    p_reset = sub.add_parser("reset-password")
    p_reset.add_argument("--username", default="admin")
    p_reset.add_argument("--password", default=None, help=argparse.SUPPRESS)
    p_reset.set_defaults(func=cmd_reset_password)

    p_disenroll = sub.add_parser("disenroll-totp")
    p_disenroll.add_argument("--username", default="admin")
    p_disenroll.set_defaults(func=cmd_disenroll_totp)

    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
