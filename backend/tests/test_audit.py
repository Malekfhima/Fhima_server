"""Journal d'audit : connexions réussies/échouées, actions, filtres, pagination."""
from __future__ import annotations

from app.models import AuditLog
from app.security.audit import write_audit
from conftest import ADMIN_PASSWORD, ADMIN_USERNAME


def test_login_success_and_failure_are_audited(client, db):
    failure = client.post(
        "/api/v1/auth/login", json={"username": ADMIN_USERNAME, "password": "bad-password-123"}
    )
    assert failure.status_code == 401
    success = client.post(
        "/api/v1/auth/login", json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
    )
    assert success.status_code == 200

    rows = db.query(AuditLog).filter_by(category="Authentification", action="login").all()
    results = sorted(r.result for r in rows)
    assert results == ["error", "success"]
    failed = next(r for r in rows if r.result == "error")
    assert failed.actor == ADMIN_USERNAME
    assert failed.ip is not None
    assert "mot de passe" in (failed.detail or "")


def test_audit_listing_filters_and_pagination(auth, db):
    for index in range(7):
        write_audit(
            db,
            category="Docker",
            action="container_restart",
            target=f"immich/c{index}",
            result="success" if index % 2 == 0 else "error",
            actor="admin",
            ip="127.0.0.1",
        )
    db.commit()
    # Le login du fixture a déjà créé une entrée Authentification.
    client = auth["client"]

    everything = client.get("/api/v1/audit?limit=100")
    assert everything.status_code == 200
    body = everything.json()
    assert body["meta"]["total"] == 8  # 7 Docker + 1 login
    assert body["meta"]["limit"] == 100 and body["meta"]["offset"] == 0
    timestamps = [row["ts"] for row in body["data"]]
    assert timestamps == sorted(timestamps, reverse=True)

    docker_only = client.get("/api/v1/audit?category=Docker")
    assert docker_only.json()["meta"]["total"] == 7
    assert all(row["category"] == "Docker" for row in docker_only.json()["data"])
    assert all(row["result_label"] in ("Succès", "Échec") for row in docker_only.json()["data"])

    errors = client.get("/api/v1/audit?result=error")
    assert errors.json()["meta"]["total"] == 3
    assert all(row["result"] == "error" for row in errors.json()["data"])

    page1 = client.get("/api/v1/audit?category=Docker&limit=3&offset=0").json()
    page2 = client.get("/api/v1/audit?category=Docker&limit=3&offset=3").json()
    assert len(page1["data"]) == 3 and len(page2["data"]) == 3
    ids1 = {row["id"] for row in page1["data"]}
    ids2 = {row["id"] for row in page2["data"]}
    assert not ids1 & ids2
    assert page1["meta"]["total"] == 7

    assert client.get("/api/v1/audit?result=unknown").status_code == 422
    assert client.get("/api/v1/audit?limit=0").status_code == 422
    assert client.get("/api/v1/audit?limit=500").status_code == 422
    assert client.get("/api/v1/audit?offset=-1").status_code == 422


def test_audit_contains_no_secret_values(auth):
    client = auth["client"]
    headers = auth["headers"]
    client.put(
        "/api/v1/settings/notifications",
        json={"telegram_token": "999:TOP-SECRET-TOKEN", "telegram_chat_id": "7"},
        headers=headers,
    )
    body = client.get("/api/v1/audit?limit=200").text
    assert "TOP-SECRET-TOKEN" not in body
    assert ADMIN_PASSWORD not in body
