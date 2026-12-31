"""Sessions actives : liste, révocation, droits et arrêt des flux ouverts."""
from __future__ import annotations

import asyncio
from datetime import timedelta

from conftest import ADMIN_PASSWORD, ADMIN_USERNAME

from app.models import AuditLog, Session, User
from app.routers import events
from app.security.sessions import create_session, session_is_live
from app.utils import utcnow

URL = "/api/v1/sessions"


def _add_session(db, username: str = ADMIN_USERNAME, role: str = "admin") -> tuple[str, int]:
    user = db.query(User).filter_by(username=username).first()
    if user is None:
        user = User(username=username, password_hash="x", role=role)
        db.add(user)
        db.flush()
    token, row = create_session(db, user, ip="100.64.0.9", user_agent="Firefox/140.0")
    db.commit()
    return token, row.id


def test_list_only_live_sessions_without_secrets(auth, db):
    _, live = _add_session(db)
    _, expired = _add_session(db)
    _, revoked = _add_session(db)
    db.get(Session, expired).expires_at = utcnow() - timedelta(minutes=1)
    db.get(Session, revoked).revoked_at = utcnow()
    db.commit()

    rows = auth["client"].get(URL).json()["data"]
    assert len(rows) == 2
    assert [r["is_current"] for r in rows if r["id"] == live] == [False]
    assert sum(r["is_current"] for r in rows) == 1
    assert {r["ip"] for r in rows if r["id"] == live} == {"100.64.0.9"}
    assert all("token_hash" not in r for r in rows)


def test_revoke_disconnects_device_and_is_audited(auth, db):
    token, session_id = _add_session(db)
    client = auth["client"]
    assert client.delete(f"{URL}/{session_id}", headers=auth["headers"]).status_code == 204
    assert client.delete(f"{URL}/{session_id}", headers=auth["headers"]).status_code == 404
    assert db.query(AuditLog).filter_by(action="session_revoke").count() == 1

    client.cookies.clear()
    assert client.get("/api/v1/auth/me", headers={"Cookie": f"sid={token}"}).status_code == 401


def test_current_session_cannot_be_revoked_here(auth):
    client = auth["client"]
    current = client.get(URL).json()["data"][0]["id"]
    assert client.delete(f"{URL}/{current}", headers=auth["headers"]).status_code == 409
    assert client.get("/api/v1/auth/me").status_code == 200


def test_revoke_others_keeps_current_and_other_accounts(auth, db):
    _, mine = _add_session(db)
    _, other = _add_session(db, "second")
    response = auth["client"].post(f"{URL}/revoke-others", headers=auth["headers"])
    assert response.json()["data"] == {"revoked": 1}
    assert auth["client"].get("/api/v1/auth/me").status_code == 200
    assert not session_is_live(mine)
    assert session_is_live(other)


def test_requires_auth_csrf_and_admin(client, db):
    assert client.get(URL).status_code == 401
    _, session_id = _add_session(db)
    login = client.post(
        "/api/v1/auth/login", json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
    ).json()["data"]
    assert client.delete(f"{URL}/{session_id}").status_code == 403

    db.query(User).filter_by(username=ADMIN_USERNAME).one().role = "readonly"
    db.commit()
    headers = {"X-CSRF-Token": login["csrf_token"]}
    assert client.get(URL).status_code == 403
    assert client.delete(f"{URL}/{session_id}", headers=headers).status_code == 403
    assert client.post(f"{URL}/revoke-others", headers=headers).status_code == 403
    assert session_is_live(session_id)


class _Connected:
    async def is_disconnected(self) -> bool:
        return False


def test_metrics_stream_stops_after_revocation(db, monkeypatch):
    monkeypatch.setattr(events, "collect_current", lambda: {"cpu": 1})
    _, session_id = _add_session(db)

    async def scenario():
        stream = events.metrics_generator(_Connected(), 0, session_id)
        assert "metrics" in await anext(stream)
        db.get(Session, session_id).revoked_at = utcnow()
        db.commit()
        return [chunk async for chunk in stream]

    assert asyncio.run(scenario()) == []


def test_log_stream_stops_after_revocation(db, monkeypatch):
    monkeypatch.setattr(events, "_SESSION_CHECK_S", 0)
    _, session_id = _add_session(db)
    stream = events.log_generator(iter(["un", "deux", "trois"]), session_id)
    assert "un" in next(stream)
    db.get(Session, session_id).revoked_at = utcnow()
    db.commit()
    assert list(stream) == []
