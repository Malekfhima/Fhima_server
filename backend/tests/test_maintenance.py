"""Maintenance : tâches de fond, verrou anti-doublon, scripts privilégiés."""
from __future__ import annotations

import subprocess
import uuid

import pytest

from app.errors import AppError
from app.integrations import sudo_runner
from app.models import AuditLog, BackupRun, Job
from app.routers import maintenance as maintenance_module
from app.utils import utcnow


@pytest.fixture
def fake_script(monkeypatch):
    calls: list[tuple] = []
    state = {"rc": 0}

    def _run(script, args=(), timeout=120):
        calls.append((script, list(args), timeout))
        rc = state["rc"]
        return subprocess.CompletedProcess(
            [script, *args], rc, stdout="sortie script\n" if rc == 0 else "", stderr="erreur" if rc else ""
        )

    monkeypatch.setattr(maintenance_module, "run_script", _run)
    return calls, state


def test_prune_requires_confirm_and_is_audited(auth, fake_script, db):
    calls, _state = fake_script
    client = auth["client"]
    headers = auth["headers"]

    refused = client.post("/api/v1/maintenance/docker/prune", json={"scope": "images", "confirm": False}, headers=headers)
    assert refused.status_code == 422
    assert calls == []
    errors = db.query(AuditLog).filter_by(category="Maintenance", result="error").all()
    assert len(errors) == 1

    started = client.post("/api/v1/maintenance/docker/prune", json={"scope": "images", "confirm": True}, headers=headers)
    assert started.status_code == 202, started.text
    job = started.json()["data"]
    assert job["status"] == "success"
    assert job["progress"] == 100
    assert job["type"] == "docker_prune"
    assert job["result"]["output"] == "sortie script\n"
    assert calls[0][0] == "docker-maintenance.sh"
    assert calls[0][1] == ["prune-images"]

    fetched = client.get(f"/api/v1/jobs/{job['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["data"]["status"] == "success"
    assert client.get("/api/v1/jobs?active=true").json()["data"] == []
    assert client.get("/api/v1/jobs/unknown").status_code == 404

    audit = db.query(AuditLog).filter_by(category="Maintenance", action="docker_prune", result="success").one()
    assert audit.target == "images"

    # Portée invalide
    assert client.post(
        "/api/v1/maintenance/docker/prune", json={"scope": "volumes", "confirm": True}, headers=headers
    ).status_code == 422


def test_prune_duplicate_is_rejected(auth, fake_script, db):
    calls, _state = fake_script
    db.add(
        Job(
            id=str(uuid.uuid4()),
            type="docker_prune",
            target="all",
            lock_key="docker_prune",
            status="running",
            progress=10,
            message="en cours",
            actor="admin",
            created_at=utcnow(),
        )
    )
    db.commit()
    response = auth["client"].post(
        "/api/v1/maintenance/docker/prune", json={"scope": "all", "confirm": True}, headers=auth["headers"]
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "JOB_ALREADY_RUNNING"
    assert "job_id" in response.json()["error"]["details"]
    assert calls == []


def test_job_failure_is_recorded(auth, fake_script):
    _calls, state = fake_script
    state["rc"] = 1
    response = auth["client"].post(
        "/api/v1/maintenance/docker/prune", json={"scope": "cache", "confirm": True}, headers=auth["headers"]
    )
    assert response.status_code == 202
    job = response.json()["data"]
    assert job["status"] == "failed"
    assert job["message"] == "Échec du nettoyage Docker."
    assert job["result"] == {"code": "SOURCE_UNAVAILABLE", "details": {"exit_code": 1, "output": "erreur"}}


def test_apt_and_journal_tasks(auth, fake_script):
    calls, _state = fake_script
    client = auth["client"]
    headers = auth["headers"]

    assert client.post("/api/v1/maintenance/apt/purge", json={"confirm": False}, headers=headers).status_code == 422
    apt = client.post("/api/v1/maintenance/apt/purge", json={"confirm": True}, headers=headers)
    assert apt.status_code == 202 and apt.json()["data"]["status"] == "success"
    journal = client.post("/api/v1/maintenance/journal/vacuum", json={"confirm": True}, headers=headers)
    assert journal.status_code == 202 and journal.json()["data"]["status"] == "success"
    assert [c[0] for c in calls] == ["apt-purge.sh", "journal-vacuum.sh"]
    assert [c[1] for c in calls] == [[], []]


def test_stack_update_whitelist(auth, fake_script):
    calls, _state = fake_script
    client = auth["client"]
    headers = auth["headers"]

    unknown = client.post("/api/v1/maintenance/stacks/other/update", json={"confirm": True}, headers=headers)
    assert unknown.status_code == 404
    injected = client.post(
        "/api/v1/maintenance/stacks/immich%3Brm%20-rf%20%2F/update", json={"confirm": True}, headers=headers
    )
    assert injected.status_code == 404
    refused = client.post("/api/v1/maintenance/stacks/immich/update", json={"confirm": False}, headers=headers)
    assert refused.status_code == 422
    assert calls == []

    ok = client.post("/api/v1/maintenance/stacks/immich/update", json={"confirm": True}, headers=headers)
    assert ok.status_code == 202 and ok.json()["data"]["status"] == "success"
    assert calls[0][0] == "docker-maintenance.sh"
    assert calls[0][1] == ["stack-update", "immich"]


def test_backup_run_creates_history(auth, fake_script, db):
    calls, _state = fake_script
    client = auth["client"]
    headers = auth["headers"]

    no_confirm = client.post(
        "/api/v1/maintenance/backups/run", json={"repo": "restic-nas", "confirm": False}, headers=headers
    )
    assert no_confirm.status_code == 422
    missing_repo = client.post("/api/v1/maintenance/backups/run", json={"confirm": True}, headers=headers)
    assert missing_repo.status_code == 422
    unknown_repo = client.post(
        "/api/v1/maintenance/backups/run", json={"repo": "evil-repo", "confirm": True}, headers=headers
    )
    assert unknown_repo.status_code == 404

    started = client.post(
        "/api/v1/maintenance/backups/run", json={"repo": "restic-nas", "confirm": True}, headers=headers
    )
    assert started.status_code == 202, started.text
    assert started.json()["data"]["status"] == "success"
    assert calls[0][:2] == ("backup-run.sh", ["restic-nas"])

    runs = db.query(BackupRun).all()
    assert len(runs) == 1
    assert runs[0].target == "restic-nas" and runs[0].status == "success"

    repos = {r["id"]: r for r in client.get("/api/v1/backups/repos").json()["data"]}
    assert repos["restic-nas"]["status"] == "active"
    assert repos["b2-offsite"]["status"] == "unconfigured"


def test_backup_run_failure_marks_run_failed(auth, fake_script, db):
    _calls, state = fake_script
    state["rc"] = 2
    response = auth["client"].post(
        "/api/v1/maintenance/backups/run", json={"repo": "restic-nas", "confirm": True}, headers=auth["headers"]
    )
    assert response.status_code == 202
    assert response.json()["data"]["status"] == "failed"
    run = db.query(BackupRun).one()
    assert run.status == "failed"
    assert "Code retour 2" in run.message


def test_sudo_runner_validates_script_and_arguments(monkeypatch):
    with pytest.raises(AppError) as exc:
        sudo_runner.run_script("evil.sh", [])
    assert exc.value.code == "INTERNAL_ERROR"

    for args in (["a;b"], ["--help"], ["x" * 200], ["a", "b", "c"], ["a b"], [""], ["$(id)"], ["|cat"]):
        with pytest.raises(AppError) as exc:
            sudo_runner.run_script("apt-purge.sh", args)
        assert exc.value.code == "VALIDATION_ERROR", args

    # Script absent → 502
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "scripts_dir", "/nonexistent-scripts-dir")
    with pytest.raises(AppError) as exc:
        sudo_runner.run_script("apt-purge.sh", [])
    assert exc.value.status_code == 502
