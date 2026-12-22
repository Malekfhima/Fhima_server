"""Services système : liste blanche, état, redémarrage, journaux."""
from __future__ import annotations

import subprocess

import pytest

from app.errors import AppError
from app.integrations import systemd
from app.models import AuditLog


def _fake_status(monkeypatch, name_override=None, rc=0):
    def _run(argv, timeout=10):
        unit = argv[2] if len(argv) > 2 else "ssh.service"
        props = (
            "ActiveState=active\nSubState=running\nActiveEnterTimestampMonotonic=0\n"
            "MemoryCurrent=15728640\nUnitFileState=enabled\n"
        )
        if rc != 0:
            return subprocess.CompletedProcess(argv, rc, stdout="", stderr="error")
        return subprocess.CompletedProcess(argv, 0, stdout=props, stderr="")

    monkeypatch.setattr(systemd, "_run", _run)


def test_services_list(auth, monkeypatch):
    _fake_status(monkeypatch)
    response = auth["client"].get("/api/v1/services")
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert [s["name"] for s in data] == ["ssh", "docker", "tailscaled", "ufw"]
    first = data[0]
    assert first["status"] == "active"
    assert first["enabled"] is True
    assert first["memory"] == "15.0 Mo"
    assert first["unit"] == "ssh.service"


def test_services_list_source_unavailable(auth, monkeypatch):
    _fake_status(monkeypatch, rc=1)
    response = auth["client"].get("/api/v1/services")
    assert response.status_code == 200
    data = response.json()["data"]
    assert all(s["status"] == "unavailable" for s in data)


def test_restart_requires_whitelist_confirmation_and_audit(auth, monkeypatch, db):
    calls: list[tuple] = []

    def _fake_run_script(script, args=(), timeout=120):
        calls.append((script, list(args)))
        return subprocess.CompletedProcess([script, *args], 0, stdout="ok", stderr="")

    monkeypatch.setattr(systemd, "run_script", _fake_run_script)
    client = auth["client"]
    headers = auth["headers"]

    # Nom hors liste blanche
    unknown = client.post("/api/v1/services/nginx/restart", json={"confirm": True}, headers=headers)
    assert unknown.status_code == 404
    # Injection dans le nom
    injected = client.post("/api/v1/services/ssh%3Brm%20-rf%20%2F/restart", json={"confirm": True}, headers=headers)
    assert injected.status_code == 404
    # Sans confirmation
    no_confirm = client.post("/api/v1/services/ssh/restart", json={"confirm": False}, headers=headers)
    assert no_confirm.status_code == 422
    assert calls == []

    ok = client.post("/api/v1/services/docker/restart", json={"confirm": True}, headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["data"] == {"name": "docker", "status": "restarted"}
    assert calls == [("svc-restart.sh", ["docker"])]

    rows = db.query(AuditLog).filter_by(category="Services").all()
    assert any(r.action == "restart" and r.target == "docker" and r.result == "success" for r in rows)

    # Échec du script → 502 et audit d'échec
    def _failing(script, args=(), timeout=120):
        return subprocess.CompletedProcess([script, *args], 1, stdout="", stderr="boom")

    monkeypatch.setattr(systemd, "run_script", _failing)
    failed = client.post("/api/v1/services/ufw/restart", json={"confirm": True}, headers=headers)
    assert failed.status_code == 502
    assert failed.json()["error"]["code"] == "SOURCE_UNAVAILABLE"
    rows = db.query(AuditLog).filter_by(category="Services", result="error").all()
    assert len(rows) == 1 and rows[0].target == "ufw"


def test_service_logs(auth, monkeypatch):
    captured: list[list[str]] = []

    def _run(argv, timeout=10):
        captured.append(argv)
        return subprocess.CompletedProcess(argv, 0, stdout="ligne 1\nligne 2\n", stderr="")

    monkeypatch.setattr(systemd, "_run", _run)
    client = auth["client"]

    assert client.get("/api/v1/services/sshd/logs").status_code == 404
    assert client.get("/api/v1/services/ssh/logs?lines=1").status_code == 200  # borné à 10
    assert "-n" in captured[-1] and "10" in captured[-1]
    assert client.get("/api/v1/services/ssh/logs?lines=9999").status_code == 200
    assert "500" in captured[-1]
    response = client.get("/api/v1/services/ssh/logs?lines=50")
    assert response.json()["data"]["lines"] == ["ligne 1", "ligne 2"]

    monkeypatch.setattr(
        systemd, "_run", lambda argv, timeout=10: subprocess.CompletedProcess(argv, 1, stdout="", stderr="x")
    )
    failed = client.get("/api/v1/services/ssh/logs")
    assert failed.status_code == 502


def test_unit_for_rejects_unknown():
    for bad in ("nginx", "sshd", "docker; id", "", "../ssh", "Docker"):
        with pytest.raises(AppError) as exc:
            systemd.unit_for(bad)
        assert exc.value.status_code == 404
