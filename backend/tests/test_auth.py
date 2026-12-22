"""Tests d'authentification : connexion, session, TOTP, codes de secours, mot de passe."""
from __future__ import annotations

import time

import pyotp
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app as fastapi_app
from app.models import AuditLog, User
from app.utils import utcnow
from conftest import ADMIN_PASSWORD, ADMIN_USERNAME

LOGIN = "/api/v1/auth/login"


def _login(client, **extra):
    payload = {"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD, **extra}
    return client.post(LOGIN, json=payload)


def _enroll_totp(client, csrf: str) -> tuple[str, list[str]]:
    setup = client.get("/api/v1/auth/totp/setup", headers={"X-CSRF-Token": csrf})
    assert setup.status_code == 200, setup.text
    secret = setup.json()["data"]["secret"]
    codes = setup.json()["data"]["backup_codes"]
    code = pyotp.TOTP(secret).now()
    confirm = client.post(
        "/api/v1/auth/totp/confirm",
        json={"totp_code": code},
        headers={"X-CSRF-Token": csrf},
    )
    assert confirm.status_code == 200, confirm.text
    return secret, codes


def _next_code(secret: str) -> str:
    counter = int(time.time()) // 30 + 1
    return pyotp.TOTP(secret).at(counter * 30)


def test_login_success_and_cookie_attributes(auth, monkeypatch):
    client = auth["client"]
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    data = me.json()["data"]
    assert data["user"]["username"] == ADMIN_USERNAME
    assert data["csrf_token"] == auth["csrf"]
    assert data["totp_enabled"] is False

    # Cookie HttpOnly + SameSite=Strict ; Secure quand COOKIE_SECURE=true.
    monkeypatch.setattr(get_settings(), "cookie_secure", True)
    fresh = TestClient(fastapi_app)
    response = _login(fresh)
    assert response.status_code == 200
    cookie_header = response.headers.get("set-cookie", "")
    assert "HttpOnly" in cookie_header
    assert "SameSite=strict" in cookie_header.lower().replace("samesite=strict", "SameSite=strict")
    assert "Secure" in cookie_header
    assert "sid=" in cookie_header


def test_login_wrong_password_and_unknown_user_same_error(client, db):
    bad_password = _login(client, password="wrong-password-123")
    unknown = _login(client, username="ghost")
    assert bad_password.status_code == 401
    assert unknown.status_code == 401
    body_bad = bad_password.json()
    body_unknown = unknown.json()
    assert body_bad["error"]["code"] == "AUTH_INVALID_CREDENTIALS"
    assert body_bad["error"] == body_unknown["error"]

    rows = db.query(AuditLog).filter(AuditLog.category == "Authentification").all()
    failures = [r for r in rows if r.result == "error"]
    assert len(failures) == 2
    assert any(r.actor == ADMIN_USERNAME and r.action == "login" for r in failures)


def test_lockout_after_five_failures(client):
    for _ in range(5):
        response = _login(client, password="wrong-password-123")
        assert response.status_code == 401, response.text
    locked = _login(client, password="wrong-password-123")
    assert locked.status_code == 423
    assert locked.json()["error"]["code"] == "AUTH_LOCKED"
    assert "retry_after_s" in locked.json()["error"]["details"]
    # Même avec le bon mot de passe, le compte reste verrouillé.
    still_locked = _login(client)
    assert still_locked.status_code == 423


def test_me_without_session_is_401(client):
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    body = response.json()
    assert body["error"]["code"] == "AUTH_REQUIRED"
    assert "message" in body["error"] and "details" in body["error"]


def test_logout_revokes_session(auth):
    client = auth["client"]
    headers = auth["headers"]
    no_csrf = client.post("/api/v1/auth/logout")
    assert no_csrf.status_code == 403
    assert no_csrf.json()["error"]["code"] == "CSRF_INVALID"

    logout = client.post("/api/v1/auth/logout", headers=headers)
    assert logout.status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401


def test_totp_required_invalid_replay(auth, db):
    client = auth["client"]
    csrf = auth["csrf"]
    secret, _codes = _enroll_totp(client, csrf)
    user = db.query(User).filter_by(username=ADMIN_USERNAME).one()
    assert user.totp_enabled is True

    client.post("/api/v1/auth/logout", headers=auth["headers"])
    missing = _login(client)
    assert missing.status_code == 401
    assert missing.json()["error"]["code"] == "AUTH_TOTP_REQUIRED"

    wrong = _login(client, totp_code="000000")
    assert wrong.status_code == 401
    assert wrong.json()["error"]["code"] == "AUTH_TOTP_INVALID"

    code = _next_code(secret)
    ok = _login(client, totp_code=code)
    assert ok.status_code == 200, ok.text
    assert ok.json()["data"]["totp_enabled"] is True

    # Rejeu du même code après déconnexion : refusé.
    token = ok.json()["data"]["csrf_token"]
    assert client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": token}).status_code == 204
    replay = _login(client, totp_code=code)
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "AUTH_TOTP_INVALID"


def test_backup_code_single_use(auth):
    client = auth["client"]
    csrf = auth["csrf"]
    _secret, codes = _enroll_totp(client, csrf)
    assert len(codes) == 8
    client.post("/api/v1/auth/logout", headers=auth["headers"])

    first = _login(client, backup_code=codes[0])
    assert first.status_code == 200, first.text
    token = first.json()["data"]["csrf_token"]
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": token})

    reused = _login(client, backup_code=codes[0])
    assert reused.status_code == 401
    assert reused.json()["error"]["code"] == "AUTH_TOTP_INVALID"

    second = _login(client, backup_code=codes[1])
    assert second.status_code == 200


def test_totp_setup_conflict_when_enabled(auth):
    client = auth["client"]
    csrf = auth["csrf"]
    _enroll_totp(client, csrf)
    again = client.get("/api/v1/auth/totp/setup", headers={"X-CSRF-Token": csrf})
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "CONFLICT"


def test_totp_confirm_requires_pending_enrollment(auth):
    client = auth["client"]
    csrf = auth["csrf"]
    response = client.post(
        "/api/v1/auth/totp/confirm",
        json={"totp_code": "123456"},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 409


def test_backup_codes_regenerate_requires_password_and_totp(auth):
    client = auth["client"]
    csrf = auth["csrf"]
    headers = {"X-CSRF-Token": csrf}
    secret, old_codes = _enroll_totp(client, csrf)

    bad_password = client.post(
        "/api/v1/auth/backup-codes/regenerate",
        json={"password": "wrong-password", "totp_code": pyotp.TOTP(secret).now()},
        headers=headers,
    )
    assert bad_password.status_code == 401

    bad_totp = client.post(
        "/api/v1/auth/backup-codes/regenerate",
        json={"password": ADMIN_PASSWORD, "totp_code": "000000"},
        headers=headers,
    )
    assert bad_totp.status_code == 401
    assert bad_totp.json()["error"]["code"] == "AUTH_TOTP_INVALID"

    codes = None
    for bump in (0, 1):
        counter = int(time.time()) // 30 + bump
        code = pyotp.TOTP(secret).at(counter * 30)
        response = client.post(
            "/api/v1/auth/backup-codes/regenerate",
            json={"password": ADMIN_PASSWORD, "totp_code": code},
            headers=headers,
        )
        if response.status_code == 200:
            codes = response.json()["data"]["backup_codes"]
            break
    assert codes is not None and len(codes) == 8
    assert not set(codes) & set(old_codes)


def test_password_change_revokes_other_sessions(auth):
    client = auth["client"]
    headers = auth["headers"]
    other = TestClient(fastapi_app)
    other_login = _login(other)
    assert other_login.status_code == 200
    other_headers = {"X-CSRF-Token": other_login.json()["data"]["csrf_token"]}
    assert other.get("/api/v1/auth/me").status_code == 200

    wrong = client.post(
        "/api/v1/auth/password",
        json={"current_password": "wrong-password", "new_password": "New-Long-Password-123"},
        headers=headers,
    )
    assert wrong.status_code == 401

    short = client.post(
        "/api/v1/auth/password",
        json={"current_password": ADMIN_PASSWORD, "new_password": "short"},
        headers=headers,
    )
    assert short.status_code == 422
    assert short.json()["error"]["code"] == "VALIDATION_ERROR"

    changed = client.post(
        "/api/v1/auth/password",
        json={"current_password": ADMIN_PASSWORD, "new_password": "New-Long-Password-123"},
        headers=headers,
    )
    assert changed.status_code == 204
    # La session courante reste valide, l'autre est révoquée.
    assert client.get("/api/v1/auth/me").status_code == 200
    assert other.get("/api/v1/auth/me").status_code == 401

    fresh = TestClient(fastapi_app)
    assert fresh.post(LOGIN, json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}).status_code == 401
    assert fresh.post(
        LOGIN, json={"username": ADMIN_USERNAME, "password": "New-Long-Password-123"}
    ).status_code == 200
    assert other_headers  # jeton utilisé plus haut


def test_password_hash_is_argon2id(db):
    user = db.query(User).filter_by(username=ADMIN_USERNAME).one()
    assert user.password_hash.startswith("$argon2id$")


def test_session_expiry_in_database_is_rejected(auth, db):
    from app.models import Session as SessionRow
    from datetime import timedelta

    client = auth["client"]
    assert client.get("/api/v1/auth/me").status_code == 200
    db.query(SessionRow).update({SessionRow.expires_at: utcnow() - timedelta(minutes=1)})
    db.commit()
    assert client.get("/api/v1/auth/me").status_code == 401
