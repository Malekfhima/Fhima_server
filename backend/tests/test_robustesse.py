"""Non-régression : tâches interrompues, cron, métriques partagées, session et navigation."""
from __future__ import annotations

import os
import time
from datetime import timedelta
from types import SimpleNamespace

from app.integrations import tasks as tasks_module
from app.main import _recover_jobs
from app.models import BackupRun, Job
from app.routers import backups as backups_router
from app.services import jobs as jobs_service
from app.services import metrics as metrics_module
from app.utils import utcnow

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _read(path: str) -> str:
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def test_redemarrage_libere_les_taches_interrompues(db):
    job = jobs_service.create_job(db, type_="backup", target="r", lock_key="backup:r", actor="admin")
    job.status = "running"
    db.add(BackupRun(target="r", status="running", message="…"))
    db.commit()

    _recover_jobs()

    db.expire_all()
    stale = db.get(Job, job.id)
    assert stale.status == "failed"
    assert stale.ended_at is not None
    assert db.query(BackupRun).one().status == "failed"
    # Le verrou est libéré : la même tâche peut être relancée.
    jobs_service.create_job(db, type_="backup", target="r", lock_key="backup:r", actor="admin")


def test_scripts_cron_daily_ne_sont_pas_lus_comme_des_crontabs(tmp_path, monkeypatch):
    daily = tmp_path / "cron.daily"
    daily.mkdir()
    (daily / "man-db").write_text(
        "#!/bin/sh\nif [ -d /run/systemd/system ]; then\n  exit 0 && echo a b c d\nfi\n", encoding="utf-8"
    )
    (daily / ".placeholder").write_text("a b c d e f g\n", encoding="utf-8")
    monkeypatch.setattr(tasks_module, "_CRON_D", tmp_path / "absent")
    monkeypatch.setattr(tasks_module, "_CRON_SCRIPT_DIRS", {daily: "Quotidienne"})
    monkeypatch.setattr(
        tasks_module,
        "_run",
        lambda _argv: SimpleNamespace(returncode=0, stdout="A=1\n@daily /bin/a\n0 2 * * * /bin/b --x\n"),
    )
    tasks = [t for t in tasks_module.cron_tasks() if "/etc/crontab" not in t["id"]]
    assert [(t["name"], t["schedule"]) for t in tasks] == [
        ("man-db", "Quotidienne"),
        ("/bin/a", "Quotidienne"),
        ("/bin/b --x", "0 2 * * *"),
    ]
    assert len({t["id"] for t in tasks}) == len(tasks)


def test_lectures_rapprochees_reutilisent_les_debits(monkeypatch):
    clock = {"now": 100.0}
    counters = SimpleNamespace(bytes_recv=0, bytes_sent=0)
    # Le trafic interne (lo) ne doit pas être compté.
    loopback = SimpleNamespace(bytes_recv=10**9, bytes_sent=10**9)
    cpu = iter([10.0, 40.0])
    monkeypatch.setattr(metrics_module.time, "monotonic", lambda: clock["now"])
    monkeypatch.setattr(metrics_module.psutil, "net_io_counters", lambda pernic: {"eth0": counters, "lo": loopback})
    monkeypatch.setattr(metrics_module, "_is_physical", lambda name: name == "eth0")
    monkeypatch.setattr(metrics_module.psutil, "cpu_percent", lambda interval=None: next(cpu))
    monkeypatch.setattr(
        metrics_module, "_net_state", {"ts": None, "rx": 0, "tx": 0, "rates": (0.0, 0.0)}
    )
    monkeypatch.setattr(metrics_module, "_cpu_state", {"ts": None, "pct": 0.0})

    assert metrics_module._network_rates() == (0.0, 0.0)
    assert metrics_module._cpu_percent() == 10.0
    clock["now"], counters.bytes_recv = 105.0, 5000
    loopback.bytes_recv += 10**9
    assert metrics_module._network_rates() == (1000.0, 0.0)
    assert metrics_module._cpu_percent() == 40.0
    # Un second client 10 ms plus tard ne fausse ni le CPU ni le débit.
    clock["now"], counters.bytes_recv = 105.01, 6000
    assert metrics_module._network_rates() == (1000.0, 0.0)
    assert metrics_module._cpu_percent() == 40.0


def test_session_expiree_ecoutee_quand_connecte_et_ecran_dans_l_url():
    app = _read("src/App.tsx")
    assert "if (!session) return undefined;" in app
    assert "|| session) return undefined" not in app
    assert "useHashRoute()" in app
    assert "hashchange" in _read("src/hooks/useHashRoute.ts")


def test_terminal_web_local_et_authentifie():
    unit = _read("backend/deploy/sentinel-terminal.service")
    command = next(line for line in unit.splitlines() if line.startswith("ExecStart="))
    # Jamais exposé directement, et toujours derrière la connexion Linux.
    assert "-i 127.0.0.1" in command and command.endswith("/bin/login")
    assert " -W " in command
    installer = _read("backend/deploy/install-terminal.sh")
    assert "--https=8443" in installer and "127.0.0.1:7682" in installer


def test_reussite_du_timer_efface_un_echec_plus_ancien(auth, db, monkeypatch, tmp_path):
    monkeypatch.setenv("SENTINEL_BACKUP_STATUS_DIR", str(tmp_path))
    db.add(BackupRun(target="restic-nas", status="failed", message="x", ts=utcnow() - timedelta(hours=2)))
    db.commit()

    def status():
        repos = auth["client"].get("/api/v1/backups/repos").json()["data"]
        return next(r["status"] for r in repos if r["id"] == "restic-nas")

    assert status() == "stale-test"
    (tmp_path / "restic-nas.last-success").write_text(str(int(time.time())), encoding="utf-8")
    assert status() == "active"


def test_configuration_reservee_a_root_n_est_pas_dite_absente(monkeypatch):
    class Refused:
        parent = None

        def __truediv__(self, _name):
            return self

        def stat(self):
            raise PermissionError

    refused = Refused()
    refused.parent = refused
    monkeypatch.setattr(backups_router, "_backup_conf_dir", lambda: refused)
    assert backups_router.repo_access("fhima")[0] == "unverified"
