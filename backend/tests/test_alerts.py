"""Alertes et notifications : seuils, dédoublonnage, silence, secrets, heartbeat."""
from __future__ import annotations

from datetime import datetime

from app.config import get_settings
from app.integrations import notify as notify_module
from app.models import Alert
from app.services import alerts_engine, settings_store

SNAP_OK = {
    "partitions": [{"mount": "/", "used_pct": 40.0}],
    "ram_pct": 30.0,
    "services": [{"name": "ssh", "active": True}, {"name": "docker", "active": True}],
}
SNAP_ALERT = {
    "partitions": [{"mount": "/", "used_pct": 91.0}],
    "ram_pct": 95.0,
    "services": [{"name": "docker", "active": False}],
}


def test_evaluate_creates_dedup_resolves(db, monkeypatch):
    sent: list[tuple] = []
    monkeypatch.setattr(
        notify_module,
        "broadcast",
        lambda db, title, message, critical=False: sent.append((title, critical)),
    )
    created = alerts_engine.evaluate(db, snapshot=SNAP_ALERT, notify_enabled=True)
    codes = {a.code for a in created}
    assert codes == {"disk:/", "ram", "service:docker"}
    severities = {a.code: a.severity for a in created}
    assert severities["service:docker"] == "error"
    assert severities["disk:/"] == "warning"
    assert len(sent) == 3

    # Deuxième passage : aucun doublon.
    assert alerts_engine.evaluate(db, snapshot=SNAP_ALERT) == []
    assert db.query(Alert).count() == 3

    # Retour à la normale : alertes résolues.
    assert alerts_engine.evaluate(db, snapshot=SNAP_OK) == []
    assert db.query(Alert).filter_by(active=True).count() == 0
    assert db.query(Alert).filter(Alert.resolved_at.is_not(None)).count() == 3

    # Nouvelle apparition : nouvelles alertes.
    again = alerts_engine.evaluate(db, snapshot=SNAP_ALERT)
    assert len(again) == 3
    assert db.query(Alert).count() == 6


def test_thresholds_come_from_settings(db):
    settings_store.set_value(db, "disk_alert_threshold", 95)
    settings_store.set_value(db, "ram_alert_threshold", 99)
    db.commit()
    snap = {
        "partitions": [{"mount": "/", "used_pct": 91.0}],
        "ram_pct": 95.0,
        "services": [],
    }
    assert alerts_engine.evaluate(db, snapshot=snap, notify_enabled=False) == []
    snap["partitions"] = [{"mount": "/", "used_pct": 96.0}]
    snap["ram_pct"] = 99.5
    created = alerts_engine.evaluate(db, snapshot=snap, notify_enabled=False)
    assert {a.code for a in created} == {"disk:/", "ram"}


def test_quiet_hours():
    values = {"quiet_start": "22:00", "quiet_end": "07:00"}
    assert alerts_engine.in_quiet_hours(values, datetime(2026, 1, 1, 23, 0)) is True
    assert alerts_engine.in_quiet_hours(values, datetime(2026, 1, 1, 3, 0)) is True
    assert alerts_engine.in_quiet_hours(values, datetime(2026, 1, 1, 12, 0)) is False
    day = {"quiet_start": "09:00", "quiet_end": "17:00"}
    assert alerts_engine.in_quiet_hours(day, datetime(2026, 1, 1, 10, 0)) is True
    assert alerts_engine.in_quiet_hours(day, datetime(2026, 1, 1, 18, 0)) is False
    assert alerts_engine.in_quiet_hours({"quiet_start": "08:00", "quiet_end": "08:00"}) is False
    assert alerts_engine.in_quiet_hours({"quiet_start": "bad", "quiet_end": "bad"}, datetime(2026, 1, 1, 23, 0)) is True


def test_notify_respects_quiet_hours(db, monkeypatch):
    sent: list[tuple] = []
    monkeypatch.setattr(
        notify_module,
        "broadcast",
        lambda db, title, message, critical=False: sent.append((title, critical)),
    )
    settings_store.set_value(db, "quiet_start", "22:00")
    settings_store.set_value(db, "quiet_end", "07:00")
    settings_store.set_value(db, "always_notify_critical", True)
    db.commit()
    night = datetime(2026, 1, 1, 23, 30)
    day = datetime(2026, 1, 1, 12, 0)

    # Alerte warning en période de silence : créée mais non notifiée.
    created = alerts_engine.evaluate(
        db,
        snapshot={"partitions": [{"mount": "/", "used_pct": 95.0}], "ram_pct": 50.0, "services": []},
        now_local=night,
    )
    assert len(created) == 1
    assert sent == []

    # Alerte critique (service arrêté) : notifiée malgré le silence.
    created = alerts_engine.evaluate(
        db,
        snapshot={"partitions": [], "ram_pct": 50.0, "services": [{"name": "docker", "active": False}]},
        now_local=night,
    )
    assert len(created) == 1
    assert sent and sent[0][1] is True

    # always_notify_critical désactivé : plus de notification critique la nuit.
    sent.clear()
    settings_store.set_value(db, "always_notify_critical", False)
    db.commit()
    created = alerts_engine.evaluate(
        db,
        snapshot={"partitions": [], "ram_pct": 50.0, "services": [{"name": "ssh", "active": False}]},
        now_local=night,
    )
    assert len(created) == 1
    assert sent == []

    # En journée, la notification part normalement.
    created = alerts_engine.evaluate(
        db,
        snapshot={"partitions": [], "ram_pct": 95.0, "services": []},
        now_local=day,
    )
    assert len(created) == 1
    assert len(sent) == 1


def test_alerts_endpoints(auth, db, monkeypatch):
    monkeypatch.setattr(notify_module, "broadcast", lambda *args, **kwargs: None)
    alerts_engine.evaluate(
        db,
        snapshot={"partitions": [{"mount": "/", "used_pct": 95.0}], "ram_pct": 50.0, "services": []},
    )
    client = auth["client"]
    headers = auth["headers"]

    listing = client.get("/api/v1/alerts")
    assert listing.status_code == 200
    data = listing.json()["data"]
    assert len(data) == 1
    alert = data[0]
    assert alert["severity"] == "warning"
    assert alert["acknowledged"] is False
    assert alert["title"]
    assert alert["timestamp"].endswith("Z")

    ack = client.post(f"/api/v1/alerts/{alert['id']}/ack", headers=headers)
    assert ack.status_code == 200
    assert ack.json()["data"]["acknowledged"] is True

    assert client.get("/api/v1/alerts").json()["data"] == []
    all_alerts = client.get("/api/v1/alerts?include_acknowledged=true").json()["data"]
    assert len(all_alerts) == 1

    assert client.post("/api/v1/alerts/999999/ack", headers=headers).status_code == 404
    assert client.post(f"/api/v1/alerts/{alert['id']}/ack").status_code == 403


def test_settings_defaults_update_and_validation(auth, db):
    client = auth["client"]
    headers = auth["headers"]
    defaults = client.get("/api/v1/settings/notifications").json()["data"]
    assert defaults["disk_alert_threshold"] == 85
    assert defaults["ram_alert_threshold"] == 90
    assert defaults["telegram_configured"] is False
    assert defaults["discord_configured"] is False
    assert defaults["email_configured"] is False

    updated = client.put(
        "/api/v1/settings/notifications",
        json={"disk_alert_threshold": 75, "quiet_start": "23:00", "telegram_chat_id": "123"},
        headers=headers,
    )
    assert updated.status_code == 200
    data = updated.json()["data"]
    assert data["disk_alert_threshold"] == 75
    assert data["quiet_start"] == "23:00"
    assert data["telegram_chat_id"] == "123"

    assert client.put(
        "/api/v1/settings/notifications", json={"disk_alert_threshold": 10}, headers=headers
    ).status_code == 422
    assert client.put(
        "/api/v1/settings/notifications", json={"quiet_start": "99:xx"}, headers=headers
    ).status_code == 422

    # Le seuil modifié est utilisé par le moteur d'alertes.
    alerts_engine.evaluate(
        db,
        snapshot={"partitions": [{"mount": "/", "used_pct": 80.0}], "ram_pct": 50.0, "services": []},
        notify_enabled=False,
    )
    assert db.query(Alert).filter_by(code="disk:/", active=True).count() == 1


def test_notification_test_endpoint(auth, monkeypatch):
    calls: list[tuple] = []

    class FakeResponse:
        status_code = 200

    def fake_post(url, json=None, timeout=None):
        calls.append((url, json))
        return FakeResponse()

    monkeypatch.setattr(notify_module.httpx, "post", fake_post)
    client = auth["client"]
    headers = auth["headers"]

    not_configured = client.post(
        "/api/v1/settings/notifications/test", json={"channel": "telegram"}, headers=headers
    )
    assert not_configured.status_code == 409
    assert not_configured.json()["error"]["code"] == "NOT_CONFIGURED"

    assert client.post(
        "/api/v1/settings/notifications/test", json={"channel": "sms"}, headers=headers
    ).status_code == 422

    client.put(
        "/api/v1/settings/notifications",
        json={"telegram_token": "123:SECRET", "telegram_chat_id": "42", "telegram_active": True},
        headers=headers,
    )
    ok = client.post("/api/v1/settings/notifications/test", json={"channel": "telegram"}, headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["data"] == {"channel": "telegram", "sent": True}
    assert "SECRET" not in ok.text
    assert calls and "api.telegram.org" in calls[0][0]
    assert calls[0][1]["chat_id"] == "42"

    # Discord : URL hors domaine refusée, URL valide acceptée.
    bad = client.put(
        "/api/v1/settings/notifications",
        json={"discord_webhook": "https://evil.example/hook"},
        headers=headers,
    )
    assert bad.status_code == 200
    rejected = client.post("/api/v1/settings/notifications/test", json={"channel": "discord"}, headers=headers)
    assert rejected.status_code == 422
    client.put(
        "/api/v1/settings/notifications",
        json={"discord_webhook": "https://discord.com/api/webhooks/1/abc"},
        headers=headers,
    )
    accepted = client.post("/api/v1/settings/notifications/test", json={"channel": "discord"}, headers=headers)
    assert accepted.status_code == 200

    # E-mail non configuré.
    email = client.post("/api/v1/settings/notifications/test", json={"channel": "email"}, headers=headers)
    assert email.status_code == 409


def test_clear_secret_with_empty_string(auth):
    client = auth["client"]
    headers = auth["headers"]
    client.put(
        "/api/v1/settings/notifications",
        json={"discord_webhook": "https://discord.com/api/webhooks/1/abc"},
        headers=headers,
    )
    assert client.get("/api/v1/settings/notifications").json()["data"]["discord_configured"] is True
    client.put("/api/v1/settings/notifications", json={"discord_webhook": ""}, headers=headers)
    assert client.get("/api/v1/settings/notifications").json()["data"]["discord_configured"] is False


def test_heartbeat_once(monkeypatch):
    monkeypatch.setattr(get_settings(), "heartbeat_url", "")
    assert alerts_engine.heartbeat_once() is False

    calls: list[str] = []

    class FakeResponse:
        status_code = 204

    def fake_get(url, timeout=10):
        calls.append(url)
        return FakeResponse()

    monkeypatch.setattr(alerts_engine.httpx, "get", fake_get)
    monkeypatch.setattr(get_settings(), "heartbeat_url", "https://hc.example/ping/abc")
    assert alerts_engine.heartbeat_once() is True
    assert calls == ["https://hc.example/ping/abc"]
