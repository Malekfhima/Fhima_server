"""Authentification : connexion, session, TOTP, codes de secours, mot de passe."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.deps import AuthContext, client_ip, require_auth, user_public
from app.errors import AppError
from app.models import User
from app.schemas.auth import (
    BackupCodesRequest,
    LoginRequest,
    PasswordChangeRequest,
    TotpConfirmRequest,
)
from app.security.audit import write_audit
from app.security.passwords import hash_password, validate_password_policy, verify_password
from app.security.rate_limit import assert_not_locked, record_attempt
from app.security.sessions import (
    clear_session_cookie,
    create_session,
    csrf_for,
    revoke_other_sessions,
    revoke_session,
    set_session_cookie,
)
from app.security.totp import (
    consume_backup_code,
    generate_backup_codes,
    generate_secret,
    provisioning_uri,
    store_backup_codes,
    verify_totp,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
) -> dict:
    settings = get_settings()
    ip = client_ip(request)
    username = payload.username.strip()

    try:
        assert_not_locked(db, ip, username)
    except AppError:
        write_audit(
            db,
            category="Authentification",
            action="login",
            target=username,
            result="error",
            actor=username,
            ip=ip,
            detail="compte temporairement verrouillé",
            commit=True,
        )
        raise

    user = db.scalar(select(User).where(func.lower(User.username) == username.lower()))
    disabled = user is not None and not user.is_active
    password_ok = verify_password(user.password_hash if user else None, payload.password)

    def _fail(code: str, message: str, detail: str) -> AppError:
        record_attempt(db, ip, username, False)
        write_audit(
            db,
            category="Authentification",
            action="login",
            target=username,
            result="error",
            actor=username,
            ip=ip,
            detail=detail,
        )
        db.commit()
        return AppError(401, code, message)

    if user is None or not password_ok:
        raise _fail("AUTH_INVALID_CREDENTIALS", "Identifiants invalides.", "mot de passe invalide")
    if disabled:
        raise _fail("AUTH_INVALID_CREDENTIALS", "Identifiants invalides.", "compte désactivé")

    used_backup_code = False
    if user.totp_enabled:
        if not payload.totp_code and not payload.backup_code:
            raise _fail("AUTH_TOTP_REQUIRED", "Code TOTP requis.", "code TOTP manquant")
        counter = verify_totp(user.totp_secret, payload.totp_code, user.totp_last_counter)
        if counter is not None:
            user.totp_last_counter = counter
        elif consume_backup_code(db, user, payload.backup_code):
            used_backup_code = True
        else:
            raise _fail(
                "AUTH_TOTP_INVALID",
                "Code TOTP ou code de secours invalide.",
                "code TOTP ou code de secours invalide",
            )

    record_attempt(db, ip, username, True)
    raw_token, _session = create_session(
        db,
        user,
        ip=ip,
        user_agent=request.headers.get("user-agent"),
    )
    write_audit(
        db,
        category="Authentification",
        action="login",
        target=user.username,
        result="success",
        actor=user.username,
        ip=ip,
        detail="connexion par code de secours" if used_backup_code else "connexion réussie",
    )
    db.commit()

    set_session_cookie(response, raw_token)
    response.headers["Cache-Control"] = "no-store"
    return {
        "data": {
            "user": user_public(user),
            "csrf_token": csrf_for(raw_token),
            "totp_enabled": user.totp_enabled,
        }
    }


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    auth: AuthContext = Depends(require_auth),
    db: DbSession = Depends(get_db),
) -> Response:
    revoke_session(db, auth.session)
    write_audit(
        db,
        category="Authentification",
        action="logout",
        target=auth.user.username,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response)
    return response


@router.get("/me")
def me(auth: AuthContext = Depends(require_auth)) -> dict:
    return {
        "data": {
            "user": user_public(auth.user),
            "csrf_token": auth.csrf_token,
            "totp_enabled": auth.user.totp_enabled,
        }
    }


@router.get("/totp/setup")
def totp_setup(
    request: Request,
    auth: AuthContext = Depends(require_auth),
    db: DbSession = Depends(get_db),
) -> dict:
    user = db.get(User, auth.user.id)
    assert user is not None
    if user.totp_enabled:
        raise AppError(409, "CONFLICT", "TOTP est déjà activé.")

    secret = generate_secret()
    codes = generate_backup_codes()
    user.totp_secret = secret
    user.totp_last_counter = None
    store_backup_codes(db, user, codes)
    write_audit(
        db,
        category="Authentification",
        action="totp_setup",
        target=user.username,
        result="success",
        actor=user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {
        "data": {
            "secret": secret,
            "secret_uri": provisioning_uri(secret, user.username),
            "backup_codes": codes,
        }
    }


@router.post("/totp/confirm")
def totp_confirm(
    payload: TotpConfirmRequest,
    request: Request,
    auth: AuthContext = Depends(require_auth),
    db: DbSession = Depends(get_db),
) -> dict:
    user = db.get(User, auth.user.id)
    assert user is not None
    if user.totp_enabled:
        raise AppError(409, "CONFLICT", "TOTP est déjà activé.")
    if not user.totp_secret:
        raise AppError(409, "CONFLICT", "Aucun enrôlement TOTP en cours.")

    counter = verify_totp(user.totp_secret, payload.totp_code, None)
    if counter is None:
        write_audit(
            db,
            category="Authentification",
            action="totp_confirm",
            target=user.username,
            result="error",
            actor=user.username,
            ip=client_ip(request),
            detail="code TOTP invalide",
            commit=True,
        )
        raise AppError(401, "AUTH_TOTP_INVALID", "Code TOTP invalide.")
    user.totp_enabled = True
    user.totp_last_counter = counter
    write_audit(
        db,
        category="Authentification",
        action="totp_confirm",
        target=user.username,
        result="success",
        actor=user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": {"totp_enabled": True}}


@router.post("/backup-codes/regenerate")
def regenerate_backup_codes(
    payload: BackupCodesRequest,
    request: Request,
    auth: AuthContext = Depends(require_auth),
    db: DbSession = Depends(get_db),
) -> dict:
    user = db.get(User, auth.user.id)
    assert user is not None

    if not verify_password(user.password_hash, payload.password):
        write_audit(
            db,
            category="Authentification",
            action="backup_codes_regenerate",
            target=user.username,
            result="error",
            actor=user.username,
            ip=client_ip(request),
            detail="mot de passe invalide",
            commit=True,
        )
        raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Identifiants invalides.")
    if not user.totp_enabled or verify_totp(user.totp_secret, payload.totp_code, None) is None:
        write_audit(
            db,
            category="Authentification",
            action="backup_codes_regenerate",
            target=user.username,
            result="error",
            actor=user.username,
            ip=client_ip(request),
            detail="code TOTP invalide",
            commit=True,
        )
        raise AppError(401, "AUTH_TOTP_INVALID", "Code TOTP invalide.")

    codes = generate_backup_codes()
    store_backup_codes(db, user, codes)
    write_audit(
        db,
        category="Authentification",
        action="backup_codes_regenerate",
        target=user.username,
        result="success",
        actor=user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": {"backup_codes": codes}}


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    payload: PasswordChangeRequest,
    request: Request,
    auth: AuthContext = Depends(require_auth),
    db: DbSession = Depends(get_db),
) -> Response:
    user = db.get(User, auth.user.id)
    assert user is not None
    if not verify_password(user.password_hash, payload.current_password):
        write_audit(
            db,
            category="Authentification",
            action="password_change",
            target=user.username,
            result="error",
            actor=user.username,
            ip=client_ip(request),
            detail="mot de passe actuel invalide",
            commit=True,
        )
        raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Identifiants invalides.")

    validate_password_policy(payload.new_password)
    user.password_hash = hash_password(payload.new_password)
    revoke_other_sessions(db, user.id, keep_session_id=auth.session.id)
    write_audit(
        db,
        category="Authentification",
        action="password_change",
        target=user.username,
        result="success",
        actor=user.username,
        ip=client_ip(request),
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
