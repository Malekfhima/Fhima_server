"""Docker via docker-socket-proxy : piles, actions autorisées, contournements."""
from __future__ import annotations

import pytest

from app.config import get_settings
from app.integrations import docker_proxy
from app.models import AuditLog


def _container(cid: str, name: str, project: str | None, state: str = "running", ports=None) -> dict:
    labels = {"com.docker.compose.project": project} if project else {}
    return {
        "Id": cid,
        "Names": [f"/{name}"],
        "Image": "ghcr.io/example/app:1.2",
        "State": state,
        "Status": "Up 2 hours (healthy)" if state == "running" else "Exited (1) 2 minutes ago",
        "Ports": ports or [],
        "Labels": labels,
    }


IMMICH_ID = "a" * 64
TRAEFIK_ID = "b" * 64
OTHER_ID = "c" * 64
PLAIN_ID = "d" * 64


@pytest.fixture
def fake_docker(monkeypatch):
    containers = [
        _container(IMMICH_ID, "immich-web", "immich", ports=[{"PrivatePort": 80, "PublicPort": 8080, "Type": "tcp", "IP": "0.0.0.0"}]),
        _container(TRAEFIK_ID, "traefik", "traefik"),
        _container(OTHER_ID, "secret-db", "other-stack", state="exited"),
        _container(PLAIN_ID, "manual-nginx", None),
    ]
    calls: list[tuple] = []
    log_calls: list[tuple] = []

    def _stats(ref):
        return {"cpu_pct": 12.3, "mem_used_bytes": 1024, "mem_limit_bytes": 2048}

    def _logs(ref, tail):
        log_calls.append((ref, tail))
        return "line one\nline two\n"

    monkeypatch.setattr(docker_proxy, "list_containers", lambda: containers)
    monkeypatch.setattr(docker_proxy, "container_stats", _stats)
    monkeypatch.setattr(docker_proxy, "container_action", lambda ref, action: calls.append((ref, action)))
    monkeypatch.setattr(docker_proxy, "container_logs", _logs)
    return containers, calls, log_calls


def test_list_stacks(auth, fake_docker):
    client = auth["client"]
    response = client.get("/api/v1/docker/stacks")
    assert response.status_code == 200, response.text
    stacks = {s["name"]: s for s in response.json()["data"]}
    assert set(stacks) == {"immich", "traefik", "other-stack", "sans-stack"}
    immich = stacks["immich"]
    assert immich["allowed"] is True
    container = immich["containers"][0]
    assert container["name"] == "immich-web"
    assert container["state"] == "running"
    assert container["status"] == "running"
    assert container["health"] == "healthy"
    assert container["ports"] == ["8080->80/tcp"]
    assert container["cpu_pct"] == 12.3
    assert container["allowed"] is True
    other = stacks["other-stack"]["containers"][0]
    assert other["status"] == "exited"
    assert other["health"] is None
    assert stacks["other-stack"]["allowed"] is False
    assert stacks["sans-stack"]["allowed"] is False
    assert response.json()["meta"]["total"] == 4


def test_allowed_action_and_audit(auth, fake_docker, db):
    _containers, calls, _ = fake_docker
    client = auth["client"]
    headers = auth["headers"]

    start = client.post("/api/v1/docker/containers/immich-web/start", headers=headers)
    assert start.status_code == 200, start.text
    assert start.json()["data"] == {"container": "immich-web", "stack": "immich", "action": "start", "status": "ok"}
    assert calls == [(IMMICH_ID, "start")]

    restart = client.post("/api/v1/docker/containers/traefik/restart", headers=headers)
    assert restart.status_code == 200
    assert calls[-1] == (TRAEFIK_ID, "restart")

    row = db.query(AuditLog).filter_by(category="Docker", action="container_start").one()
    assert row.result == "success" and row.target == "immich/immich-web"


def test_stop_requires_confirmation(auth, fake_docker):
    _containers, calls, _ = fake_docker
    client = auth["client"]
    headers = auth["headers"]
    refused = client.post("/api/v1/docker/containers/immich-web/stop", headers=headers)
    assert refused.status_code == 409
    assert refused.json()["error"]["code"] == "CONFLICT"
    assert calls == []

    confirmed = client.post(
        "/api/v1/docker/containers/immich-web/stop", json={"confirm": True}, headers=headers
    )
    assert confirmed.status_code == 200
    assert calls == [(IMMICH_ID, "stop")]


def test_non_whitelisted_stack_or_no_stack_forbidden(auth, fake_docker, db):
    _containers, calls, _ = fake_docker
    client = auth["client"]
    headers = auth["headers"]

    for name in ("secret-db", "manual-nginx"):
        response = client.post(f"/api/v1/docker/containers/{name}/restart", headers=headers)
        assert response.status_code == 403, name
        assert response.json()["error"]["code"] == "FORBIDDEN"
    assert calls == []
    errors = db.query(AuditLog).filter_by(category="Docker", result="error").all()
    assert len(errors) == 2


def test_no_stack_allowed_when_listed(auth, fake_docker, monkeypatch):
    _containers, calls, _ = fake_docker
    client = auth["client"]
    headers = auth["headers"]
    monkeypatch.setattr(get_settings(), "allowed_stacks", "immich,sans-stack")

    stacks = {s["name"]: s for s in client.get("/api/v1/docker/stacks").json()["data"]}
    assert stacks["sans-stack"]["allowed"] is True
    response = client.post("/api/v1/docker/containers/manual-nginx/restart", headers=headers)
    assert response.status_code == 200, response.text
    assert calls == [(PLAIN_ID, "restart")]
    assert client.post("/api/v1/docker/containers/secret-db/restart", headers=headers).status_code == 403


def test_unknown_container_and_invalid_actions(auth, fake_docker):
    client = auth["client"]
    headers = auth["headers"]
    assert client.post("/api/v1/docker/containers/does-not-exist/start", headers=headers).status_code == 404
    # Action hors liste blanche
    response = client.post("/api/v1/docker/containers/immich-web/exec", headers=headers)
    assert response.status_code == 404
    # Référence invalide (caractères, espace, tiret initial)
    assert client.post("/api/v1/docker/containers/bad%20name/start", headers=headers).status_code == 422
    assert client.post("/api/v1/docker/containers/-bad/start", headers=headers).status_code == 422
    assert client.post("/api/v1/docker/containers/..%2F..%2Fetc/start", headers=headers).status_code in (404, 422)
    # Sans CSRF
    assert client.post("/api/v1/docker/containers/immich-web/start").status_code == 403


def test_container_logs(auth, fake_docker):
    _containers, _calls, log_calls = fake_docker
    client = auth["client"]
    response = client.get("/api/v1/docker/containers/immich-web/logs?tail=10")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["lines"] == ["line one", "line two"]
    assert log_calls == [("immich-web", 10)]

    clamped = client.get("/api/v1/docker/containers/immich-web/logs?tail=99999")
    assert clamped.status_code == 200
    assert log_calls[-1] == ("immich-web", 1000)


def test_proxy_unreachable_returns_502(auth, monkeypatch):
    monkeypatch.setattr(get_settings(), "docker_proxy_url", "http://127.0.0.1:9")
    response = auth["client"].get("/api/v1/docker/stacks")
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "SOURCE_UNAVAILABLE"


def test_validate_container_ref_unit():
    assert docker_proxy.validate_container_ref("abc123") == "abc123"
    for bad in ("", "-x", "a b", "a;b", "a..b", "a/b", "x" * 200, "../etc"):
        with pytest.raises(Exception):
            docker_proxy.validate_container_ref(bad)


def test_cpu_memory_and_demux_helpers():
    stats = {
        "cpu_stats": {"cpu_usage": {"total_usage": 200}, "system_cpu_usage": 2000, "online_cpus": 2},
        "precpu_stats": {"cpu_usage": {"total_usage": 100}, "system_cpu_usage": 1000},
        "memory_stats": {"usage": 500, "limit": 1000, "stats": {"inactive_file": 100}},
    }
    assert docker_proxy.compute_cpu_pct(stats) == pytest.approx(20.0)
    assert docker_proxy.compute_cpu_pct({}) == 0.0
    assert docker_proxy.compute_memory(stats) == (400, 1000)

    payload = b"hello"
    frame = bytes([1, 0, 0, 0]) + len(payload).to_bytes(4, "big") + payload
    frame += bytes([2, 0, 0, 0]) + len(b"world") .to_bytes(4, "big") + b"world"
    assert docker_proxy.demux_logs(frame) == "helloworld"
    assert docker_proxy.demux_logs(b"plain text") == "plain text"
