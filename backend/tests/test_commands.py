"""Commandes prédéfinies : catalogue, validation des paramètres, exécution, historique."""
from __future__ import annotations

import subprocess

import pytest

from app.integrations import docker_proxy
from app.models import AuditLog
from app.services import commands as commands_service


def test_catalog(auth):
    response = auth["client"].get("/api/v1/commands")
    assert response.status_code == 200
    catalog = {c["id"]: c for c in response.json()["data"]}
    assert set(catalog) == {
        "journalctl",
        "df",
        "docker-ps",
        "ufw-status",
        "tailscale-status",
        "free",
        "uptime",
        "ip-addr",
    }
    journal = catalog["journalctl"]
    assert journal["params"][0]["choices"] == ["ssh", "docker", "tailscaled", "ufw"]
    df = catalog["df"]
    assert "/" in df["params"][0]["choices"]


@pytest.fixture
def fake_run(monkeypatch):
    calls: list[list[str]] = []
    result = {"rc": 0, "out": "ok output\n"}

    def _run(argv):
        calls.append(argv)
        return result["rc"], result["out"]

    monkeypatch.setattr(commands_service, "_run", _run)
    return calls, result


def test_journalctl_allowed_and_recorded(auth, fake_run, db):
    calls, result = fake_run
    client = auth["client"]
    headers = auth["headers"]
    response = client.post(
        "/api/v1/commands/run",
        json={"id": "journalctl", "params": {"service": "docker", "lines": 50}},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    execution = response.json()["data"]
    assert execution["command_line"] == "journalctl -u docker.service -n 50 --no-pager -o short-iso"
    assert execution["exit_code"] == 0
    assert execution["output"] == "ok output\n"
    assert execution["user"] == "admin"
    assert calls == [["journalctl", "-u", "docker.service", "-n", "50", "--no-pager", "-o", "short-iso"]]

    history = client.get("/api/v1/commands/history")
    assert len(history.json()["data"]) == 1
    assert history.json()["data"][0]["id"] == execution["id"]
    audit = db.query(AuditLog).filter_by(category="Commandes", target="journalctl").one()
    assert audit.result == "success"

    # Code retour non nul → résultat renvoyé quand même (audit warning)
    result["rc"] = 3
    failed = client.post("/api/v1/commands/run", json={"id": "journalctl", "params": {"service": "ssh"}}, headers=headers)
    assert failed.status_code == 200
    assert failed.json()["data"]["exit_code"] == 3
    audits = db.query(AuditLog).filter_by(category="Commandes", target="journalctl").all()
    assert any(a.result == "warning" for a in audits)


@pytest.mark.parametrize(
    "payload",
    [
        {"id": "rm-rf", "params": {}},
        {"id": "", "params": {}},
        {"id": "journalctl", "params": {"service": "sshd"}},
        {"id": "journalctl", "params": {"service": "ssh; id"}},
        {"id": "journalctl", "params": {"service": "docker", "lines": 5}},
        {"id": "journalctl", "params": {"service": "docker", "lines": 501}},
        {"id": "journalctl", "params": {"service": "docker", "lines": "abc"}},
        {"id": "journalctl", "params": {"service": "docker", "lines": True}},
        {"id": "journalctl", "params": {"service": "docker", "lines": 50.5}},
        {"id": "journalctl", "params": {"service": "docker", "extra": "x"}},
        {"id": "journalctl", "params": {}},
        {"id": "df", "params": {"partition": "/etc"}},
        {"id": "df", "params": {"partition": "/;cat /etc/shadow"}},
        {"id": "df", "params": {}},
        {"id": "docker-ps", "params": {"stdin": "x"}},
        {"id": "ufw-status", "params": {"x": 1}},
        {"id": "free", "params": {"x": 1}},
        {"id": "uptime", "params": {"x": 1}},
        {"id": "ip-addr", "params": {"interface": "eth0; id"}},
        {"id": "ip-addr", "params": {"interface": "eth 0"}},
        {"id": "ip-addr", "params": {"interface": "a" * 33}},
        {"id": "ip-addr", "params": {"interface": 42}},
        {"id": "ip-addr", "params": {"extra": "x"}},
    ],
)
def test_invalid_commands_and_params_rejected(auth, payload):
    response = auth["client"].post("/api/v1/commands/run", json=payload, headers=auth["headers"])
    assert response.status_code == 422, payload
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_readonly_commands_allowed(auth, fake_run):
    calls, _result = fake_run
    client = auth["client"]
    headers = auth["headers"]

    free = client.post("/api/v1/commands/run", json={"id": "free", "params": {}}, headers=headers)
    assert free.status_code == 200, free.text
    assert free.json()["data"]["command_line"] == "free -h"

    uptime = client.post("/api/v1/commands/run", json={"id": "uptime", "params": {}}, headers=headers)
    assert uptime.status_code == 200, uptime.text
    assert uptime.json()["data"]["command_line"] == "uptime"

    ip_all = client.post("/api/v1/commands/run", json={"id": "ip-addr", "params": {}}, headers=headers)
    assert ip_all.status_code == 200, ip_all.text
    ip_dev = client.post(
        "/api/v1/commands/run",
        json={"id": "ip-addr", "params": {"interface": "eth0"}},
        headers=headers,
    )
    assert ip_dev.status_code == 200, ip_dev.text

    assert calls == [
        ["free", "-h"],
        ["uptime"],
        ["ip", "addr", "show"],
        ["ip", "addr", "show", "dev", "eth0"],
    ]


def test_ip_addr_catalog_param_is_free_and_validated(auth):
    catalog = {c["id"]: c for c in auth["client"].get("/api/v1/commands").json()["data"]}
    param = catalog["ip-addr"]["params"][0]
    assert param["name"] == "interface"
    assert param["type"] == "string"
    assert param["required"] is False
    assert param["pattern"] == r"^[A-Za-z0-9_.:@-]{1,32}$"
    assert catalog["free"]["params"] == []
    assert catalog["uptime"]["params"] == []


def test_df_allowed(auth, fake_run):
    calls, _result = fake_run
    response = auth["client"].post(
        "/api/v1/commands/run", json={"id": "df", "params": {"partition": "/"}}, headers=auth["headers"]
    )
    assert response.status_code == 200
    assert calls == [["df", "-h", "--", "/"]]


def test_docker_ps_uses_proxy(auth, monkeypatch):
    fake = [
        {"Names": ["/immich-web"], "State": "running", "Image": "immich:1", "Ports": [{"PublicPort": 8080, "Type": "tcp"}]},
        {"Names": ["/traefik"], "State": "running", "Image": "traefik:3", "Ports": []},
    ]
    monkeypatch.setattr(docker_proxy, "list_containers", lambda: fake)
    response = auth["client"].post("/api/v1/commands/run", json={"id": "docker-ps", "params": {}}, headers=auth["headers"])
    assert response.status_code == 200, response.text
    output = response.json()["data"]["output"]
    assert "NAMES\tSTATE\tIMAGE\tPORTS" in output
    assert "immich-web\trunning\timmich:1\t8080/tcp" in output
    assert "traefik\trunning\ttraefik:3" in output


def test_ufw_and_tailscale_use_root_script(auth, monkeypatch):
    from app.services import commands as module

    calls: list[tuple] = []

    def _fake_script(script, args=(), timeout=120):
        calls.append((script, list(args)))
        return subprocess.CompletedProcess([script], 0, stdout="Status: active\n", stderr="")

    monkeypatch.setattr(module, "run_script", _fake_script)
    client = auth["client"]
    headers = auth["headers"]
    for command_id in ("ufw-status", "tailscale-status"):
        response = client.post("/api/v1/commands/run", json={"id": command_id, "params": {}}, headers=headers)
        assert response.status_code == 200
        assert response.json()["data"]["output"] == "Status: active\n"
    assert calls == [("ufw-status.sh", []), ("tailscale-status.sh", [])]


def test_commands_run_requires_csrf(auth):
    response = auth["client"].post("/api/v1/commands/run", json={"id": "docker-ps", "params": {}})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_INVALID"
