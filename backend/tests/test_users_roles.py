"""Comptes et rôles : admin / lecture seule, gestion des utilisateurs, dernier admin."""
from __future__ import annotations

import logging
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

from conftest import ADMIN_PASSWORD, ADMIN_USERNAME


def _create_user(auth, username: str, password: str, role: str):
    response = auth["client"].post(
        "/api/v1/users",
        json={"username": username, "password": password, "role": role},
        headers=auth["headers"],
    )
    assert response.status_code == 201, response.text
    return response.json()["data"]


def _login(client, username: str, password: str):
    return client.post("/api/v1/auth/login", json={"username": username, "password": password})


def _login_readonly(auth):
    client = auth["client"]
    created = client.post(
        "/api/v1/users",
        json={"username": "lecteur", "password": "Correct-Horse-Battery-9", "role": "readonly"},
        headers=auth["headers"],
    )
    assert created.status_code in (201, 409), created.text
    client.cookies.clear()
    response = _login(client, "lecteur", "Correct-Horse-Battery-9")
    assert response.status_code == 200, response.text
    token = response.json()["data"]["csrf_token"]
    return {"client": client, "csrf": token, "headers": {"X-CSRF-Token": token}}


def test_existing_admin_has_admin_role(auth):
    me = auth["client"].get("/api/v1/auth/me").json()["data"]["user"]
    assert me["username"] == ADMIN_USERNAME
    assert me["role"] == "admin"


def test_users_list_and_creation(auth):
    created = _create_user(auth, "lecteur", "Correct-Horse-Battery-9", "readonly")
    assert created["username"] == "lecteur"
    assert created["role"] == "readonly"
    assert created["role_label"] == "Lecture seule"
    assert created["is_active"] is True
    assert "password" not in created

    admin2 = _create_user(auth, "second", "Correct-Horse-Battery-9", "admin")
    assert admin2["role"] == "admin"

    users = auth["client"].get("/api/v1/users").json()["data"]
    assert {u["username"] for u in users} == {ADMIN_USERNAME, "lecteur", "second"}
    assert all("password_hash" not in u for u in users)


def test_user_creation_validation(auth):
    client = auth["client"]
    headers = auth["headers"]
    duplicate = client.post(
        "/api/v1/users",
        json={"username": ADMIN_USERNAME, "password": "Correct-Horse-Battery-9", "role": "readonly"},
        headers=headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFLICT"

    short = client.post(
        "/api/v1/users",
        json={"username": "nouveau", "password": "court", "role": "readonly"},
        headers=headers,
    )
    assert short.status_code == 422

    bad_role = client.post(
        "/api/v1/users",
        json={"username": "nouveau2", "password": "Correct-Horse-Battery-9", "role": "root"},
        headers=headers,
    )
    assert bad_role.status_code == 422

    bad_name = client.post(
        "/api/v1/users",
        json={"username": "nom avec espace", "password": "Correct-Horse-Battery-9", "role": "readonly"},
        headers=headers,
    )
    assert bad_name.status_code == 422


def test_readonly_can_read_states_and_metrics(auth):
    ro = _login_readonly(auth)
    client = ro["client"]
    allowed = [
        "/api/v1/health",
        "/api/v1/metrics/current",
        "/api/v1/storage/disks",
        "/api/v1/sites",
        "/api/v1/security",
        "/api/v1/tasks",
        "/api/v1/updates",
        "/api/v1/alerts",
        "/api/v1/backups/repos",
        "/api/v1/backups/runs",
        "/api/v1/settings/notifications",
        "/api/v1/jobs",
        "/api/v1/services",
    ]
    for path in allowed:
        response = client.get(path)
        assert response.status_code == 200, f"{path} → {response.status_code} {response.text}"

    # Docker stacks dépend du proxy : on accepte 200 ou 502 selon l'absence de proxy.
    stacks = client.get("/api/v1/docker/stacks")
    assert stacks.status_code in (200, 502)


def test_readonly_denied_on_logs_files_commands_users_audit(auth):
    ro = _login_readonly(auth)
    client = ro["client"]
    denied_gets = [
        "/api/v1/audit",
        "/api/v1/users",
        "/api/v1/files",
        "/api/v1/files/download?path=x",
        "/api/v1/commands",
        "/api/v1/commands/history",
        "/api/v1/docker/containers/abc123/logs",
        "/api/v1/services/ssh/logs",
        "/api/v1/events/logs?source=journal&unit=ssh",
    ]
    for path in denied_gets:
        response = client.get(path)
        assert response.status_code == 403, f"{path} → {response.status_code}"
        assert response.json()["error"]["code"] == "FORBIDDEN", path


def test_readonly_denied_on_every_action_route(auth):
    ro = _login_readonly(auth)
    client = ro["client"]
    headers = ro["headers"]
    cases = [
        ("post", "/api/v1/docker/containers/abc123/start", {"confirm": True}),
        ("post", "/api/v1/services/ssh/restart", {"confirm": True}),
        ("post", "/api/v1/maintenance/docker/prune", {"scope": "all", "confirm": True}),
        ("post", "/api/v1/maintenance/apt/purge", {"confirm": True}),
        ("post", "/api/v1/maintenance/journal/vacuum", {"confirm": True}),
        ("post", "/api/v1/maintenance/stacks/immich/update", {"confirm": True}),
        ("post", "/api/v1/maintenance/backups/run", {"repo": "restic-nas", "confirm": True}),
        ("post", "/api/v1/commands/run", {"id": "uptime", "params": {}}),
        ("post", "/api/v1/files/folders", {"path": "", "name": "x"}),
        ("delete", "/api/v1/files?path=x", None),
        ("put", "/api/v1/settings/notifications", {"quiet_start": "21:00"}),
        ("post", "/api/v1/settings/notifications/test", {"channel": "telegram"}),
        ("post", "/api/v1/alerts/1/ack", None),
        ("post", "/api/v1/users", {"username": "x1x", "password": "Correct-Horse-Battery-9", "role": "admin"}),
        ("patch", "/api/v1/users/1", {"role": "readonly"}),
        ("post", "/api/v1/users/1/reset-password", {"new_password": "Correct-Horse-Battery-9"}),
        ("delete", "/api/v1/users/1", None),
    ]
    for method, path, body in cases:
        if body is not None:
            response = getattr(client, method)(path, json=body, headers=headers)
        else:
            response = getattr(client, method)(path, headers=headers)
        assert response.status_code == 403, f"{method} {path} → {response.status_code} {response.text}"
        assert response.json()["error"]["code"] == "FORBIDDEN", f"{method} {path}"

    upload = client.post(
        "/api/v1/files/upload?path=",
        files={"files": ("a.txt", b"x")},
        headers=headers,
    )
    assert upload.status_code == 403, upload.text
    assert upload.json()["error"]["code"] == "FORBIDDEN"


def test_readonly_self_service_still_allowed(auth):
    ro = _login_readonly(auth)
    client = ro["client"]
    assert client.get("/api/v1/auth/me").status_code == 200
    setup = client.get("/api/v1/auth/totp/setup")
    assert setup.status_code == 200, setup.text
    assert setup.json()["data"]["secret"]
    assert setup.json()["data"]["backup_codes"]


def test_disable_user_revokes_sessions_and_blocks_login(auth, db):
    created = _create_user(auth, "lecteur", "Correct-Horse-Battery-9", "readonly")
    ro = _login_readonly(auth)
    assert ro["client"].get("/api/v1/health").status_code == 200

    # Se reconnecter en admin pour désactiver le compte.
    ro["client"].cookies.clear()
    login = _login(ro["client"], ADMIN_USERNAME, ADMIN_PASSWORD)
    token = login.json()["data"]["csrf_token"]
    response = ro["client"].patch(
        f"/api/v1/users/{created['id']}",
        json={"is_active": False},
        headers={"X-CSRF-Token": token},
    )
    assert response.status_code == 200
    assert response.json()["data"]["is_active"] is False

    # Un nouvel essai de connexion est refusé avec un message générique.
    ro["client"].cookies.clear()
    refused = _login(ro["client"], "lecteur", "Correct-Horse-Battery-9")
    assert refused.status_code == 401
    assert refused.json()["error"]["code"] == "AUTH_INVALID_CREDENTIALS"


def test_disable_existing_session_rejected(auth, db):
    created = _create_user(auth, "lecteur", "Correct-Horse-Battery-9", "readonly")
    from app.models import Session as SessionRow
    from app.models import User

    # Créer une session active pour le compte puis le désactiver côté base.
    second_client = auth["client"].__class__(auth["client"].app)
    login = _login(second_client, "lecteur", "Correct-Horse-Battery-9")
    assert login.status_code == 200
    ro_csrf = login.json()["data"]["csrf_token"]
    assert second_client.get("/api/v1/health").status_code == 200

    user = db.query(User).filter_by(username="lecteur").one()
    response = auth["client"].patch(
        f"/api/v1/users/{created['id']}",
        json={"is_active": False},
        headers=auth["headers"],
    )
    assert response.status_code == 200
    # La session existante est révoquée : 401.
    assert second_client.get("/api/v1/health").status_code == 401
    assert ro_csrf


def test_delete_last_admin_refused(auth):
    admin_id = auth["client"].get("/api/v1/auth/me").json()["data"]["user"]["id"]
    response = auth["client"].delete(f"/api/v1/users/{admin_id}", headers=auth["headers"])
    assert response.status_code == 409
    assert "dernier administrateur" in response.json()["error"]["message"].lower()

    # Le compte admin existe toujours.
    users = auth["client"].get("/api/v1/users").json()["data"]
    assert any(u["username"] == ADMIN_USERNAME for u in users)


def test_cannot_disable_or_demote_last_admin(auth):
    admin_id = auth["client"].get("/api/v1/auth/me").json()["data"]["user"]["id"]
    for payload in ({"is_active": False}, {"role": "readonly"}):
        response = auth["client"].patch(
            f"/api/v1/users/{admin_id}", json=payload, headers=auth["headers"]
        )
        assert response.status_code == 409

    # Avec un second admin actif, la rétrogradation est possible.
    second = _create_user(auth, "second", "Correct-Horse-Battery-9", "admin")
    response = auth["client"].patch(
        f"/api/v1/users/{second['id']}", json={"role": "readonly"}, headers=auth["headers"]
    )
    assert response.status_code == 200
    assert response.json()["data"]["role"] == "readonly"


def test_delete_other_accounts(auth):
    second = _create_user(auth, "second", "Correct-Horse-Battery-9", "admin")
    response = auth["client"].delete(f"/api/v1/users/{second['id']}", headers=auth["headers"])
    assert response.status_code == 204
    users = auth["client"].get("/api/v1/users").json()["data"]
    assert all(u["username"] != "second" for u in users)


def test_reset_password_revokes_sessions_and_sets_new_password(auth):
    created = _create_user(auth, "lecteur", "Correct-Horse-Battery-9", "readonly")
    other = auth["client"].__class__(auth["client"].app)
    assert _login(other, "lecteur", "Correct-Horse-Battery-9").status_code == 200
    assert other.get("/api/v1/health").status_code == 200

    response = auth["client"].post(
        f"/api/v1/users/{created['id']}/reset-password",
        json={"new_password": "Nouveau-Mot-De-Passe-42"},
        headers=auth["headers"],
    )
    assert response.status_code == 204
    # Session ancienne révoquée.
    assert other.get("/api/v1/health").status_code == 401
    other.cookies.clear()
    assert _login(other, "lecteur", "Correct-Horse-Battery-9").status_code == 401
    assert _login(other, "lecteur", "Nouveau-Mot-De-Passe-42").status_code == 200

    # Politique de mot de passe appliquée.
    short = auth["client"].post(
        f"/api/v1/users/{created['id']}/reset-password",
        json={"new_password": "court"},
        headers=auth["headers"],
    )
    assert short.status_code == 422


def test_users_routes_require_admin_and_csrf(auth):
    # Sans jeton CSRF : 403 CSRF_INVALID.
    response = auth["client"].post(
        "/api/v1/users",
        json={"username": "x1x", "password": "Correct-Horse-Battery-9", "role": "readonly"},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_INVALID"

    # Sans session : 401.
    auth["client"].cookies.clear()
    assert auth["client"].get("/api/v1/users").status_code == 401


def test_migration_existing_user_becomes_admin(tmp_path):
    """Alembic : un compte créé avant la migration devient administrateur."""
    backend_dir = Path(__file__).resolve().parent.parent
    db_file = tmp_path / "migration.db"
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{db_file.as_posix()}"
    env["APP_ENV"] = "test"
    env["APP_SECRET_KEY"] = "test-secret-key-0123456789abcdef0123456789"

    old = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "751f292447d8"],
        cwd=backend_dir,
        env=env,
        capture_output=True,
        text=True,
    )
    assert old.returncode == 0, old.stdout + old.stderr

    conn = sqlite3.connect(db_file)
    try:
        conn.execute(
            "INSERT INTO users (username, password_hash, totp_secret, totp_enabled, "
            "totp_last_counter, created_at) VALUES (?, ?, NULL, 0, NULL, ?)",
            ("ancien", "hash", "2026-01-01 00:00:00"),
        )
        conn.commit()
    finally:
        conn.close()

    new = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir,
        env=env,
        capture_output=True,
        text=True,
    )
    assert new.returncode == 0, new.stdout + new.stderr

    conn = sqlite3.connect(db_file)
    try:
        row = conn.execute("SELECT role, is_active FROM users WHERE username='ancien'").fetchone()
    finally:
        conn.close()
    assert row == ("admin", 1)


_ = logging  # import conservé pour d'éventuels diagnostics
