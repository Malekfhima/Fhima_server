"""Exploration système : sauvegardes, APT, disques, sécurité, sites, tâches."""
from __future__ import annotations

import subprocess
from datetime import timedelta

import pytest

from app.errors import AppError
from app.integrations import apt as apt_module
from app.integrations import hostsec
from app.integrations import smart as smart_module
from app.integrations import tasks as tasks_module
from app.integrations.sites import _tls_label, probe_site
from app.models import BackupRun
from app.routers import sites as sites_router
from app.routers import storage as storage_router
from app.security.audit import write_audit
from app.utils import iso, utcnow


# --- Sauvegardes ---


def test_backups_unconfigured_sans_repo(auth, monkeypatch, settings):
    monkeypatch.setattr(settings, "backup_repos", "")
    response = auth["client"].get("/api/v1/backups/repos")
    assert response.status_code == 200
    body = response.json()
    assert body["data"] == []
    assert body["meta"]["status"] == "unconfigured"
    assert body["meta"]["label"] == "Non configuré"
    assert "BACKUP_REPOS" in body["meta"]["reason"]


def test_backups_repo_inaccessible_avec_raison(auth, monkeypatch, tmp_path):
    conf_dir = tmp_path / "backup.d"
    conf_dir.mkdir()
    (conf_dir / "restic-nas.conf").write_text(
        'RESTIC_REPOSITORY="/srv/absent-restic-nas"\nRESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"\n',
        encoding="utf-8",
    )
    (conf_dir / "b2-offsite.conf").write_text(
        'RESTIC_REPOSITORY="s3:s3.example/bucket"\nRESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"\n',
        encoding="utf-8",
    )
    monkeypatch.setenv("SENTINEL_BACKUP_CONF", str(conf_dir))
    repos = {r["id"]: r for r in auth["client"].get("/api/v1/backups/repos").json()["data"]}
    assert repos["restic-nas"]["status"] == "unreachable"
    assert repos["restic-nas"]["status_label"] == "Dépôt inaccessible"
    assert "/srv/absent-restic-nas" in repos["restic-nas"]["detail"]
    # Dépôt distant sans exécution : non configuré mais accessible (pas d'erreur locale).
    assert repos["b2-offsite"]["status"] == "unconfigured"
    assert repos["b2-offsite"]["status_label"] == "Non configuré"
    assert "restic init" in repos["b2-offsite"]["detail"]


def test_backups_repo_inaccessible_chemin_non_dossier(auth, monkeypatch, tmp_path):
    conf_dir = tmp_path / "backup.d"
    conf_dir.mkdir()
    not_a_dir = tmp_path / "fichier"
    not_a_dir.write_text("x", encoding="utf-8")
    (conf_dir / "restic-nas.conf").write_text(
        f'RESTIC_REPOSITORY="{not_a_dir}"\n', encoding="utf-8"
    )
    (conf_dir / "b2-offsite.conf").write_text("# sans RESTIC_REPOSITORY\n", encoding="utf-8")
    monkeypatch.setenv("SENTINEL_BACKUP_CONF", str(conf_dir))
    repos = {r["id"]: r for r in auth["client"].get("/api/v1/backups/repos").json()["data"]}
    assert repos["restic-nas"]["status"] == "unreachable"
    assert "pas un dossier" in repos["restic-nas"]["detail"]
    assert repos["b2-offsite"]["status"] == "unconfigured"
    assert "RESTIC_REPOSITORY" in repos["b2-offsite"]["detail"]


def test_backups_repos_statuses(auth, db):
    client = auth["client"]
    now = utcnow()
    # restic-nas : succès récent → actif ; b2-offsite : aucune exécution → unconfigured
    db.add(BackupRun(ts=now - timedelta(hours=2), target="restic-nas", status="success", duration_s=300))
    db.commit()
    repos = {r["id"]: r for r in client.get("/api/v1/backups/repos").json()["data"]}
    assert repos["restic-nas"]["status"] == "active"
    assert repos["restic-nas"]["status_label"] == "Actif"
    assert repos["b2-offsite"]["status"] == "unconfigured"

    # Succès trop ancien → stale-test
    db.add(BackupRun(ts=now - timedelta(days=10), target="b2-offsite", status="success"))
    db.commit()
    repos = {r["id"]: r for r in client.get("/api/v1/backups/repos").json()["data"]}
    assert repos["b2-offsite"]["status"] == "stale-test"

    # Dernière exécution en échec → stale-test avec message
    db.add(BackupRun(target="b2-offsite", status="failed", message="disque plein"))
    db.commit()
    repos = {r["id"]: r for r in client.get("/api/v1/backups/repos").json()["data"]}
    assert repos["b2-offsite"]["status"] == "stale-test"
    assert "échec" in repos["b2-offsite"]["status_label"].lower()
    assert repos["b2-offsite"]["detail"] == "disque plein"

    runs = client.get("/api/v1/backups/runs?limit=2")
    assert runs.status_code == 200
    data = runs.json()["data"]
    assert len(data) == 2
    assert data[0]["target"] == "b2-offsite"
    assert data[0]["status"] == "failed" and data[0]["status_label"] == "Échouée"


# --- Mises à jour APT ---

APT_SAMPLE = """\
Listing... Done
curl/noble-updates 8.5.0-2ubuntu10.6 amd64 [upgradable from: 8.5.0-2ubuntu10.5]
openssl/noble-security 3.0.13-0ubuntu3.4 amd64 [upgradable from: 3.0.13-0ubuntu3.3]
vim/noble 2:9.1.0016-1ubuntu7.5 amd64 [upgradable from: 2:9.1.0016-1ubuntu7.4]
"""


def test_updates_parsing_and_endpoint(auth, monkeypatch):
    monkeypatch.setattr(
        apt_module.subprocess,
        "run",
        lambda *args, **kwargs: subprocess.CompletedProcess(args, 0, stdout=APT_SAMPLE, stderr=""),
    )
    response = auth["client"].get("/api/v1/updates")
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["status"] == "ok"
    assert data["count"] == 3
    assert data["security_count"] == 1
    packages = {p["name"]: p for p in data["packages"]}
    assert packages["openssl"]["classification"] == "security"
    assert packages["openssl"]["label"] == "Sécurité"
    assert packages["curl"]["installed_version"] == "8.5.0-2ubuntu10.5"
    assert packages["vim"]["target_version"] == "2:9.1.0016-1ubuntu7.5"
    # Les mises à jour de sécurité sont listées en premier
    assert data["packages"][0]["name"] == "openssl"


def test_updates_unavailable_returns_200(auth, monkeypatch):
    def _boom(*args, **kwargs):
        raise FileNotFoundError("apt absent")

    monkeypatch.setattr(apt_module.subprocess, "run", _boom)
    response = auth["client"].get("/api/v1/updates")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["status"] == "unavailable"
    assert data["packages"] == []
    assert "warning" in data


# --- Disques / SMART ---


def test_storage_disks(auth, monkeypatch):
    monkeypatch.setattr(
        storage_router,
        "physical_disks",
        lambda: [
            {
                "id": "nvme0n1",
                "device": "/dev/nvme0n1",
                "model": "Samsung SSD 990",
                "status": "ok",
                "temp_c": 41,
                "wear": "3 % d'usure",
            }
        ],
    )
    monkeypatch.setattr(
        storage_router,
        "partitions",
        lambda db: [
            {
                "mount": "/",
                "used_pct": 42.0,
                "used_bytes": 100,
                "total_bytes": 200,
                "saturation": "Stable",
                "saturation_tone": "success",
            }
        ],
    )
    response = auth["client"].get("/api/v1/storage/disks")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["physical"][0]["model"] == "Samsung SSD 990"
    assert data["partitions"][0]["mount"] == "/"
    assert response.json()["meta"]["warnings"] == []


def test_storage_disks_unavailable_partial(auth, monkeypatch):
    def _boom():
        raise AppError(502, "SOURCE_UNAVAILABLE", "lsblk indisponible.")

    monkeypatch.setattr(storage_router, "physical_disks", _boom)
    monkeypatch.setattr(storage_router, "partitions", lambda db: [])
    response = auth["client"].get("/api/v1/storage/disks")
    assert response.status_code == 200
    assert response.json()["data"]["physical"] == []
    assert response.json()["meta"]["warnings"] == ["lsblk indisponible."]


def test_smart_info_handles_missing_tool(monkeypatch):
    def _run(argv, timeout=10):
        return subprocess.CompletedProcess(argv, 0, stdout='{"smart_status": {"passed": true}, "temperature": {"current": 38}, "nvme": {"percentage_used": 7}}', stderr="")

    monkeypatch.setattr(smart_module, "_run", _run)
    info = smart_module._smart_info("/dev/nvme0n1")
    assert info["status"] == "ok" and info["temp_c"] == 38 and "7 %" in info["wear"]

    def _missing(argv, timeout=10):
        raise AppError(502, "SOURCE_UNAVAILABLE", "absent")

    monkeypatch.setattr(smart_module, "_run", _missing)
    info = smart_module._smart_info("/dev/sda")
    assert info["status"] == "unavailable"


# --- Sécurité de l'hôte ---


def test_security_overview(auth, monkeypatch):
    monkeypatch.setattr(hostsec, "ssh_failures_24h", lambda: 12)
    monkeypatch.setattr(hostsec, "fail2ban_status", lambda: {"jails": [{"jail": "sshd", "currently_banned": 2, "total_banned": 5, "banned_ips": ["1.2.3.4"]}]})
    monkeypatch.setattr(hostsec, "open_ports", lambda: [{"proto": "tcp", "address": "0.0.0.0", "port": 22, "process": "sshd"}])
    monkeypatch.setattr(hostsec, "ufw_status", lambda: {"status": "active", "default": "deny (incoming)", "rules_count": 4})
    response = auth["client"].get("/api/v1/security")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["ssh_failures_24h"] == 12
    assert data["fail2ban"]["jails"][0]["currently_banned"] == 2
    assert data["open_ports"][0]["port"] == 22
    assert data["ufw"]["status"] == "active"
    assert response.json()["meta"]["warnings"] == []


def test_security_overview_unavailable_warnings(auth, monkeypatch):
    for name in ("ssh_failures_24h", "fail2ban_status", "open_ports", "ufw_status"):
        monkeypatch.setattr(hostsec, name, lambda: None)
    response = auth["client"].get("/api/v1/security")
    assert response.status_code == 200
    assert response.json()["data"] == {
        "ssh_failures_24h": None,
        "fail2ban": None,
        "open_ports": None,
        "ufw": None,
    }
    assert len(response.json()["meta"]["warnings"]) == 4


def test_hostsec_parsers(monkeypatch):
    ss_output = (
        'tcp LISTEN 0 4096 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=123,fd=3))\n'
        'tcp LISTEN 0 4096 [::]:443 [::]:* users:(("tailscaled",pid=456,fd=7))\n'
        'udp UNCONN 0 0 127.0.0.53%lo:53 0.0.0.0:* users:(("systemd-resolve",pid=789,fd=12))\n'
    )

    def _fake_run(argv, timeout=15):
        if argv[0] == "ss":
            return subprocess.CompletedProcess(argv, 0, stdout=ss_output, stderr="")
        if argv[0] == "journalctl":
            return subprocess.CompletedProcess(
                argv,
                0,
                stdout="Failed password for root\nInvalid user admin\nAccepted publickey\nFailed password for admin\n",
                stderr="",
            )
        return subprocess.CompletedProcess(argv, 1, stdout="", stderr="")

    monkeypatch.setattr(hostsec, "_run", _fake_run)
    ports = hostsec.open_ports()
    assert {(p["proto"], p["address"], p["port"]) for p in ports} == {
        ("tcp", "0.0.0.0", 22),
        ("tcp", "::", 443),
        ("udp", "127.0.0.53%lo", 53),
    }
    assert ports[0]["process"] == "sshd"
    outputs = {
        "fail2ban-status.sh": (
            "Status\n|- Number of jail:\t2\n`- Jail list:\tsshd, web\n"
            "Status for the jail: sshd\n|  |- Currently failed:\t1\n   |- Currently banned:\t2\n"
            "   |- Total banned:\t5\n   `- Banned IP list:\t1.2.3.4 5.6.7.8\n"
            "Status for the jail: web\n   |- Currently banned:\t0\n   `- Banned IP list:\t\n"
        ),
        "ufw-status.sh": "Status: active\nDefault: deny (incoming)\n\nTo   Action   From\n--   ------   ----\n22   ALLOW IN   Anywhere\n",
    }
    monkeypatch.setattr(
        hostsec,
        "run_script",
        lambda script, args, timeout: subprocess.CompletedProcess([script], 0, stdout=outputs[script], stderr=""),
    )
    assert hostsec.ufw_status() == {"status": "active", "default": "deny (incoming)", "rules_count": 1}
    status = hostsec.fail2ban_status()
    assert [j["jail"] for j in status["jails"]] == ["sshd", "web"]
    assert status["jails"][0]["banned_ips"] == ["1.2.3.4", "5.6.7.8"]
    assert status["jails"][0]["currently_banned"] == 2
    assert hostsec.ssh_failures_24h() == 3


# --- Sites et TLS ---


def test_sites_endpoint_and_probe(auth, monkeypatch):
    monkeypatch.setattr(
        sites_router,
        "list_sites",
        lambda: [
            {"id": "a.example", "domain": "a.example", "status": "online", "latency_ms": 42.5, "tls_days_left": 30, "tls_label": "Expire dans 30 j"}
        ],
    )
    response = auth["client"].get("/api/v1/sites")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data[0]["domain"] == "a.example"
    assert data[0]["tls_days_left"] == 30

    unavailable = {"list_sites"}
    monkeypatch.setattr(sites_router, "list_sites", lambda: (_ for _ in ()).throw(AppError(502, "SOURCE_UNAVAILABLE", "HS")))
    assert auth["client"].get("/api/v1/sites").json()["meta"]["status"] == "unavailable"
    assert unavailable


def test_probe_site_unconfigured_and_offline():
    bad = probe_site("ftp://example.com")
    assert bad["status"] == "unconfigured"
    assert bad["tls_label"] == "Non configuré"

    offline = probe_site("http://127.0.0.1:9")
    assert offline["status"] == "offline"
    assert offline["latency_ms"] is None

    assert _tls_label(30, True) == "Expire dans 30 j"
    assert _tls_label(-1, True) == "Expiré"
    assert _tls_label(None, True) == "Indisponible"
    assert _tls_label(None, False) == "Non configuré"


# --- Tâches planifiées ---


def test_tasks_endpoint_and_parser(auth, monkeypatch, tmp_path):
    monkeypatch.setattr(
        tasks_module,
        "systemd_timers",
        lambda: [
            {
                "id": "systemd:daily.service",
                "name": "daily.timer",
                "type": "systemd",
                "schedule": "*-*-* 03:00:00",
                "last_result": "success",
                "last_result_label": "Déclenché",
                "next_run": "2026-12-23T03:00:00Z",
            }
        ],
    )
    monkeypatch.setattr(
        tasks_module,
        "cron_tasks",
        lambda: [
            {
                "id": "cron:user:0",
                "name": "backup.sh",
                "type": "cron",
                "schedule": "0 2 * * *",
                "last_result": "unavailable",
                "last_result_label": "Inconnu",
                "next_run": "—",
            }
        ],
    )
    response = auth["client"].get("/api/v1/tasks")
    assert response.status_code == 200
    assert response.json()["meta"]["status"] == "ok"
    types = [t["type"] for t in response.json()["data"]]
    assert types == ["systemd", "cron"]

    # Parseur cron
    cron_file = tmp_path / "crontab"
    cron_file.write_text(
        "# commentaire\nSHELL=/bin/sh\n0 3 * * * root /opt/scripts/backup.sh --full\n"
        "*/5 * * * * /usr/bin/true\n",
        encoding="utf-8",
    )
    entries = tasks_module._cron_entries(cron_file, with_user=True)
    assert len(entries) == 2
    assert entries[0]["schedule"] == "0 3 * * *"
    assert entries[0]["name"] == "/opt/scripts/backup.sh --full"

    # Conversion usec → ISO
    assert tasks_module._usec_to_iso(0) is None
    assert tasks_module._usec_to_iso("bad") is None
    value = tasks_module._usec_to_iso(1_767_225_600_000_000)
    assert value is not None and value.endswith("Z")


# --- Format uniforme ---


def test_uniform_list_meta(auth):
    response = auth["client"].get("/api/v1/audit?limit=5&offset=0")
    assert response.status_code == 200
    body = response.json()
    assert set(body.keys()) == {"data", "meta"}
    assert set(body["meta"].keys()) == {"total", "limit", "offset"}
    assert iso(utcnow()).endswith("Z")
    _ = write_audit  # import utilisé
