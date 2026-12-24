"""Sauvegardes (marqueur timer, test de restauration, alerte 36 h) et historique."""
from __future__ import annotations

import subprocess
from datetime import timedelta

import pytest

from app.models import Alert, AuditLog, MetricRollup, MetricSample
from app.routers import maintenance as maintenance_module
from app.services import alerts_engine
from app.services import backups as backups_service
from app.utils import iso, utcnow


@pytest.fixture
def fake_script(monkeypatch):
    calls: list[tuple] = []
    state = {"rc": 0}

    def _run(script, args=(), timeout=120):
        calls.append((script, list(args), timeout))
        rc = state["rc"]
        return subprocess.CompletedProcess(
            [script, *args], rc, stdout="restauration OK\n" if rc == 0 else "", stderr="" if rc == 0 else "erreur"
        )

    monkeypatch.setattr(maintenance_module, "run_script", _run)
    return calls, state


def test_timer_marker_updates_last_success_and_status(auth, db, monkeypatch, tmp_path, settings):
    status_dir = tmp_path / "backups-status"
    status_dir.mkdir()
    monkeypatch.setenv("SENTINEL_BACKUP_STATUS_DIR", str(status_dir))
    now = utcnow()

    (status_dir / "restic-nas.last-success").write_text(str(int(utcnow().timestamp())), encoding="utf-8")
    repos = {r["id"]: r for r in auth["client"].get("/api/v1/backups/repos").json()["data"]}
    assert repos["restic-nas"]["status"] == "active"
    assert repos["restic-nas"]["last_status"] == "success"
    assert repos["restic-nas"]["last_run"]
    assert "Dernière sauvegarde réussie" in repos["restic-nas"]["detail"]

    # Marqueur ancien (> 7 jours) : test de restauration à faire.
    old = int((now - timedelta(days=10)).timestamp())
    (status_dir / "restic-nas.last-success").write_text(str(old), encoding="utf-8")
    repos = {r["id"]: r for r in auth["client"].get("/api/v1/backups/repos").json()["data"]}
    assert repos["restic-nas"]["status"] == "stale-test"
    assert "plus de" in repos["restic-nas"]["detail"]

    # Dépôt distant sans exécution reste non configuré.
    assert repos["b2-offsite"]["status"] in ("unconfigured", "unreachable")

    # backup_entries lit le marqueur.
    monkeypatch.setattr(settings, "backup_repos", "restic-nas")
    (status_dir / "restic-nas.last-success").write_text(str(int(utcnow().timestamp())), encoding="utf-8")
    entries = backups_service.backup_entries(db)
    assert entries[0]["name"] == "restic-nas"
    assert entries[0]["last_success"] is not None


def test_restore_test_endpoint_runs_script_and_audits(auth, fake_script, db):
    calls, state = fake_script
    client = auth["client"]
    headers = auth["headers"]

    refused = client.post(
        "/api/v1/maintenance/backups/restore-test",
        json={"repo": "restic-nas", "confirm": False},
        headers=headers,
    )
    assert refused.status_code == 422
    assert calls == []

    unknown = client.post(
        "/api/v1/maintenance/backups/restore-test",
        json={"repo": "inconnu", "confirm": True},
        headers=headers,
    )
    assert unknown.status_code == 404

    started = client.post(
        "/api/v1/maintenance/backups/restore-test",
        json={"repo": "restic-nas", "confirm": True},
        headers=headers,
    )
    assert started.status_code == 202, started.text
    job = started.json()["data"]
    assert job["type"] == "backup_restore_test"
    assert job["status"] == "success"
    assert calls[0][0] == "backup-restore-test.sh"
    assert calls[0][1] == ["restic-nas"]
    assert "restauration OK" in job["result"]["output"]

    audit = db.query(AuditLog).filter_by(category="Sauvegardes", action="restore_test", result="success").one()
    assert audit.target == "restic-nas"

    # Échec du script : tâche en échec explicite.
    state["rc"] = 1
    failed = client.post(
        "/api/v1/maintenance/backups/restore-test",
        json={"repo": "b2-offsite", "confirm": True},
        headers=headers,
    )
    assert failed.status_code == 202
    assert failed.json()["data"]["status"] == "failed"
    assert "restauration" in failed.json()["data"]["message"].lower()


def test_backup_alert_when_last_success_older_than_36h(db):
    now = utcnow()
    base = {"partitions": [], "ram_pct": 50.0, "services": []}

    # 35 h : pas d'alerte.
    recent = {**base, "backups": [{"name": "fhima", "last_success": iso(now - timedelta(hours=35))}]}
    assert alerts_engine.evaluate(db, snapshot=recent, notify_enabled=False) == []

    # 37 h : alerte.
    stale = {**base, "backups": [{"name": "fhima", "last_success": iso(now - timedelta(hours=37))}]}
    created = alerts_engine.evaluate(db, snapshot=stale, notify_enabled=False)
    assert [a.code for a in created] == ["backup:fhima"]
    assert created[0].severity == "warning"
    assert "36" in created[0].description

    # Pas de doublon au second passage.
    assert alerts_engine.evaluate(db, snapshot=stale, notify_enabled=False) == []

    # Retour à la normale : alerte résolue.
    assert alerts_engine.evaluate(db, snapshot=recent, notify_enabled=False) == []

    # Aucune réussite enregistrée : alerte aussi.
    never = {**base, "backups": [{"name": "fhima", "last_success": None}]}
    created = alerts_engine.evaluate(db, snapshot=never, notify_enabled=False)
    assert [a.code for a in created] == ["backup:fhima"]
    assert "Aucune sauvegarde réussie" in created[0].description

    # Snapshot sans clé backups (tests existants) : pas de nouvelle alerte sauvegarde.
    assert alerts_engine.evaluate(db, snapshot=base, notify_enabled=False) == []
    # Une réussite récente résout l'alerte.
    fresh = {**base, "backups": [{"name": "fhima", "last_success": iso(now)}]}
    assert alerts_engine.evaluate(db, snapshot=fresh, notify_enabled=False) == []
    assert db.query(Alert).filter_by(active=True).count() == 0


def test_restore_test_requires_admin_and_csrf(auth):
    client = auth["client"]
    missing = client.post(
        "/api/v1/maintenance/backups/restore-test",
        json={"repo": "restic-nas", "confirm": True},
    )
    assert missing.status_code == 403
    assert missing.json()["error"]["code"] == "CSRF_INVALID"

    # Lecture seule refusée.
    client.post(
        "/api/v1/users",
        json={"username": "lecteur", "password": "Correct-Horse-Battery-9", "role": "readonly"},
        headers=auth["headers"],
    )
    client.cookies.clear()
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "lecteur", "password": "Correct-Horse-Battery-9"},
    )
    token = login.json()["data"]["csrf_token"]
    denied = client.post(
        "/api/v1/maintenance/backups/restore-test",
        json={"repo": "restic-nas", "confirm": True},
        headers={"X-CSRF-Token": token},
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "FORBIDDEN"


def test_history_covers_cpu_ram_network_and_ranges(auth, db):
    now = utcnow()
    client = auth["client"]
    # Échantillons bruts pour 24 h (CPU, RAM, réseau).
    db.add(
        MetricSample(
            ts=now - timedelta(minutes=10),
            cpu_pct=12.5,
            load1=0.5,
            load5=0.4,
            load15=0.3,
            ram_pct=42.0,
            ram_used_mb=4000,
            ram_total_mb=10000,
            swap_pct=0,
            net_rx_bps=1500,
            net_tx_bps=700,
            temp_c=45,
        )
    )
    # Agrégats 5 min et 1 h pour 7 j / 30 j.
    bucket_5m = (now - timedelta(days=1)).replace(minute=0, second=0, microsecond=0)
    bucket_1h = (now - timedelta(days=10)).replace(minute=0, second=0, microsecond=0)
    rollup_avg = {
        "cpu_pct": 20.0,
        "ram_pct": 40.0,
        "net_rx_bps": 2000.0,
        "net_tx_bps": 800.0,
    }
    day_avg = {
        "cpu_pct": 12.5,
        "ram_pct": 42.0,
        "net_rx_bps": 1500.0,
        "net_tx_bps": 700.0,
    }
    for metric, value in rollup_avg.items():
        db.add(MetricRollup(bucket_start=bucket_5m, resolution="5m", metric=metric, avg=value, min=value, max=value, count=3))
        db.add(MetricRollup(bucket_start=bucket_1h, resolution="1h", metric=metric, avg=value, min=value, max=value, count=12))
    db.commit()

    for metric in ("cpu_pct", "ram_pct", "net_rx_bps", "net_tx_bps"):
        day = client.get(f"/api/v1/metrics/history?range=24h&metric={metric}")
        assert day.status_code == 200, day.text
        assert day.json()["data"][0]["avg"] == pytest.approx(day_avg[metric])
        week = client.get(f"/api/v1/metrics/history?range=7d&metric={metric}")
        assert week.status_code == 200
        assert week.json()["data"][0]["avg"] == pytest.approx(rollup_avg[metric])
        month = client.get(f"/api/v1/metrics/history?range=30d&metric={metric}")
        assert month.status_code == 200
        assert month.json()["meta"]["count"] == 1
        assert month.json()["data"][0]["count"] == 12

    assert client.get("/api/v1/metrics/history?range=1h&metric=cpu_pct").status_code == 422
    assert client.get("/api/v1/metrics/history?range=24h&metric=inconnue").status_code == 422
