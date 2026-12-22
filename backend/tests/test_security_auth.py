"""Tentatives de contournement : session, CSRF, accès aux routes, fuite de secrets."""
from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient

from app.main import app as fastapi_app
from app.models import AuditLog, Session as SessionRow
from app.security.sessions import hash_token
from app.utils import utcnow
from conftest import ADMIN_PASSWORD, ADMIN_USERNAME


def test_no_cookie_rejected_on_get_routes(client):
    routes = [
        "/api/v1/auth/me",
        "/api/v1/health",
        "/api/v1/metrics/current",
        "/api/v1/metrics/history",
        "/api/v1/events/metrics",
        "/api/v1/events/logs?source=journal&unit=ssh",
        "/api/v1/docker/stacks",
        "/api/v1/services",
        "/api/v1/jobs",
        "/api/v1/backups/repos",
        "/api/v1/backups/runs",
        "/api/v1/updates",
        "/api/v1/storage/disks",
        "/api/v1/security",
        "/api/v1/sites",
        "/api/v1/tasks",
        "/api/v1/files",
        "/api/v1/commands",
        "/api/v1/commands/history",
        "/api/v1/alerts",
        "/api/v1/settings/notifications",
        "/api/v1/audit",
        "/api/v1/openapi.json",
        "/api/v1/docs",
    ]
    for path in routes:
        response = client.get(path)
        assert response.status_code == 401, f"{path} → {response.status_code}"
        assert response.json()["error"]["code"] == "AUTH_REQUIRED", path


def test_no_cookie_rejected_on_mutation_routes(client):
    cases = [
        ("post", "/api/v1/auth/logout", None),
        ("post", "/api/v1/docker/containers/abc123/start", None),
        ("post", "/api/v1/services/ssh/restart", {"confirm": True}),
        ("post", "/api/v1/maintenance/docker/prune", {"scope": "all", "confirm": True}),
        ("post", "/api/v1/commands/run", {"id": "docker-ps", "params": {}}),
        ("post", "/api/v1/alerts/1/ack", None),
        ("put", "/api/v1/settings/notifications", {"quiet_start": "21:00"}),
        ("delete", "/api/v1/files?path=x", None),
        ("post", "/api/v1/auth/password", {"current_password": "x", "new_password": "y"}),
    ]
    for method, path, body in cases:
        response = getattr(client, method)(path, json=body) if body is not None else getattr(client, method)(path)
        assert response.status_code == 401, f"{method} {path} → {response.status_code}"


def test_forged_cookie_rejected(auth):
    client = auth["client"]
    client.cookies.set("sid", "forged-cookie-value")
    assert client.get("/api/v1/auth/me").status_code == 401


def test_revoked_session_rejected(auth, db):
    client = auth["client"]
    db.query(SessionRow).update({SessionRow.revoked_at: utcnow()})
    db.commit()
    assert client.get("/api/v1/auth/me").status_code == 401


def test_expired_session_rejected(auth, db):
    client = auth["client"]
    db.query(SessionRow).update({SessionRow.expires_at: utcnow() - timedelta(seconds=1)})
    db.commit()
    assert client.get("/api/v1/auth/me").status_code == 401


def test_session_token_not_stored_in_plaintext(auth, db):
    raw_cookie = auth["client"].cookies.get("sid")
    assert raw_cookie
    row = db.query(SessionRow).one()
    assert row.token_hash == hash_token(raw_cookie)
    assert raw_cookie not in row.token_hash


def test_csrf_missing_or_wrong_rejected_and_audited(auth, db):
    client = auth["client"]
    headers = auth["headers"]

    missing = client.post("/api/v1/maintenance/apt/purge", json={"confirm": True})
    assert missing.status_code == 403
    assert missing.json()["error"]["code"] == "CSRF_INVALID"

    wrong = client.post(
        "/api/v1/maintenance/apt/purge",
        json={"confirm": True},
        headers={"X-CSRF-Token": "0" * 64},
    )
    assert wrong.status_code == 403

    for method, path, body in [
        ("put", "/api/v1/settings/notifications", {"quiet_start": "21:00"}),
        ("delete", "/api/v1/files?path=x", None),
        ("post", "/api/v1/auth/password", {"current_password": ADMIN_PASSWORD, "new_password": "New-Password-12345"}),
    ]:
        response = (
            getattr(client, method)(path, json=body) if body is not None else getattr(client, method)(path)
        )
        assert response.status_code == 403, f"{method} {path} → {response.status_code}"
        assert response.json()["error"]["code"] == "CSRF_INVALID"

    failures = db.query(AuditLog).filter(AuditLog.action == "csrf_invalid").all()
    assert len(failures) >= 5
    assert all(row.result == "error" for row in failures)

    # Avec le bon jeton, la requête passe la protection CSRF (ici échoue plus loin, faute de confirm).
    ok = client.put(
        "/api/v1/settings/notifications",
        json={"quiet_start": "21:00"},
        headers=headers,
    )
    assert ok.status_code == 200


def test_csrf_token_bound_to_session(auth):
    client = auth["client"]
    other = TestClient(fastapi_app)
    login = other.post(
        "/api/v1/auth/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
    )
    other_csrf = login.json()["data"]["csrf_token"]
    assert other_csrf != auth["csrf"]

    # Le jeton CSRF de l'autre session est refusé.
    cross = client.put(
        "/api/v1/settings/notifications",
        json={"quiet_start": "20:00"},
        headers={"X-CSRF-Token": other_csrf},
    )
    assert cross.status_code == 403
    assert cross.json()["error"]["code"] == "CSRF_INVALID"


def test_notification_secrets_never_returned(auth):
    client = auth["client"]
    headers = auth["headers"]
    secrets_values = {
        "telegram_token": "123456:SECRET-TELEGRAM-TOKEN",
        "discord_webhook": "https://discord.com/api/webhooks/123/SECRET-WEBHOOK",
        "smtp_password": "SECRET-SMTP-PASSWORD",
    }
    put = client.put(
        "/api/v1/settings/notifications",
        json={**secrets_values, "telegram_chat_id": "42", "telegram_active": True},
        headers=headers,
    )
    assert put.status_code == 200, put.text
    body_text = put.text
    for value in secrets_values.values():
        assert value not in body_text
    data = put.json()["data"]
    assert data["telegram_configured"] is True
    assert data["discord_configured"] is True
    assert "telegram_token" not in data
    assert "discord_webhook" not in data
    assert "smtp_password" not in data

    get = client.get("/api/v1/settings/notifications")
    for value in secrets_values.values():
        assert value not in get.text


def test_error_format_is_uniform(client):
    not_found = client.get("/api/v1/unknown-route")
    assert not_found.status_code == 404
    body = not_found.json()
    assert set(body.keys()) == {"error"}
    assert set(body["error"].keys()) == {"code", "message", "details"}

    invalid = client.post("/api/v1/auth/login", json={})
    assert invalid.status_code == 422
    error = invalid.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert "errors" in error["details"]
    for item in error["details"]["errors"]:
        assert set(item.keys()) == {"loc", "msg", "type"}

    method = client.delete("/api/v1/auth/login")
    assert method.status_code == 405
    assert method.json()["error"]["code"] == "METHOD_NOT_ALLOWED"


def test_security_headers_present(auth):
    response = auth["client"].get("/api/v1/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "no-store" in response.headers["cache-control"]


def test_openapi_and_docs_require_session(auth):
    client = auth["client"]
    schema = client.get("/api/v1/openapi.json")
    assert schema.status_code == 200
    paths = schema.json()["paths"]
    assert "/api/v1/auth/login" in paths
    assert "/api/v1/auth/logout" in paths
    assert "/api/v1/metrics/current" in paths
    assert "/api/v1/events/metrics" in paths
    assert len(paths) > 30
    docs = client.get("/api/v1/docs")
    assert docs.status_code == 200
    assert "swagger" in docs.text.lower()


def test_docs_html_does_not_expose_secrets(auth):
    html = auth["client"].get("/api/v1/docs").text
    assert "dev-only" not in html
    assert "test-secret-key" not in html
