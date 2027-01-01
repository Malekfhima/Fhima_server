"""Régressions : lenteur de Docker, historique, libellés et stacks à mettre à jour."""
from __future__ import annotations

import time
from datetime import timedelta, timezone

from app.config import get_settings
from app.integrations import apt, docker_proxy, hostsec
from app.models import BackupRun, MetricSample
from app.routers.docker import _format_ports
from app.services import metrics
from app.utils import human_duration, human_size, utcnow


def _containers(count: int, state: str = "running") -> list[dict]:
    return [
        {"Id": f"{i:064x}", "Names": [f"/c{i}"], "State": state, "Status": "Up", "Labels": {}} for i in range(count)
    ]


def test_stats_docker_en_parallele(auth, monkeypatch):
    def _slow(ref):
        time.sleep(0.2)
        return {"cpu_pct": float(int(ref, 16)), "mem_used_bytes": 1, "mem_limit_bytes": 2}

    items = _containers(10)
    for i, item in enumerate(items):
        item["Id"] = f"{i:012x}" + "0" * 52
    monkeypatch.setattr(docker_proxy, "list_containers", lambda: items)
    monkeypatch.setattr(docker_proxy, "container_stats", _slow)
    started = time.monotonic()
    data = auth["client"].get("/api/v1/docker/stacks").json()["data"]
    assert time.monotonic() - started < 1.2  # 2 s si les appels se suivaient
    # Chaque mesure reste associée à son conteneur.
    assert {c["name"]: c["cpu_pct"] for c in data[0]["containers"]} == {f"c{i}": float(i) for i in range(10)}


def test_stats_docker_facultatives(auth, monkeypatch):
    def _forbidden(_ref):
        raise AssertionError("aucune mesure attendue")

    monkeypatch.setattr(docker_proxy, "container_stats", _forbidden)
    monkeypatch.setattr(docker_proxy, "list_containers", lambda: _containers(2))
    assert auth["client"].get("/api/v1/docker/stacks?stats=false").json()["meta"]["total"] == 2
    monkeypatch.setattr(docker_proxy, "list_containers", lambda: _containers(2, "exited"))
    assert auth["client"].get("/api/v1/docker/stacks").status_code == 200


def test_ports_ipv4_ipv6_sans_doublon():
    port = {"PrivatePort": 3000, "PublicPort": 3000, "Type": "tcp"}
    assert _format_ports([{**port, "IP": "0.0.0.0"}, {**port, "IP": "::"}]) == ["3000->3000/tcp"]


def test_historique_24h(db):
    now = utcnow().replace(minute=12, second=0, microsecond=0)
    values = {"load1": 0, "load5": 0, "load15": 0, "ram_pct": 1, "ram_used_mb": 1, "ram_total_mb": 1}
    values |= {"swap_pct": 0, "net_rx_bps": 0, "net_tx_bps": 0}
    for seconds, cpu in ((0, 10), (60, 20), (400, 50), (90000, 99)):
        db.add(MetricSample(ts=now - timedelta(seconds=seconds), cpu_pct=cpu, **values))
    db.commit()
    points = metrics.history(db, "24h", "cpu_pct", now)
    assert [(p["avg"], p["min"], p["max"], p["count"]) for p in points] == [(50, 50, 50, 1), (15, 10, 20, 2)]
    assert points[1]["ts"] == now.replace(minute=10).isoformat() + "Z"
    assert metrics.history(db, "24h", "temp_c", now) == []


def test_durees_et_tailles():
    assert [human_duration(s) for s in (None, 0, 0.15, 45, 60, 3700)] == [
        "—", "0 s", "< 1 s", "45 s", "1 min", "1 h 1 min",
    ]
    assert human_size(9_500_000) == "9,1 Mo" and human_size(12) == "12 o"


def test_ufw_ne_compte_que_les_regles(monkeypatch):
    output = """Status: active
Logging: on (low)
Default: deny (incoming), allow (outgoing), deny (routed)
New profiles: skip

To                         Action      From
--                         ------      ----
22/tcp                     ALLOW IN    Anywhere
443/tcp                    ALLOW IN    Anywhere
"""
    monkeypatch.setattr(hostsec, "_probe", lambda _script: output)
    assert hostsec.ufw_status()["rules_count"] == 2


def test_sentinel_et_sans_stack_non_mis_a_jour(auth, monkeypatch):
    monkeypatch.setattr(get_settings(), "allowed_stacks", "immich,sentinel,sans-stack")
    assert get_settings().updatable_stacks_list == ["immich"]
    for stack in ("sentinel", "sans-stack"):
        response = auth["client"].post(
            f"/api/v1/maintenance/stacks/{stack}/update", json={"confirm": True}, headers=auth["headers"]
        )
        assert response.status_code == 404


def test_liste_apt_relue_seulement_si_apt_change(monkeypatch):
    calls: list[int] = []
    state = [1]
    monkeypatch.setattr(apt, "_apt_state", lambda: (state[0],))
    monkeypatch.setattr(apt, "_read_packages", lambda: calls.append(1) or [])
    apt.list_upgradable()
    apt.list_upgradable()
    assert len(calls) == 1
    state[0] = 2
    apt.list_upgradable()
    assert len(calls) == 2


def test_sauvegarde_nocturne_visible_dans_l_historique(auth, db, monkeypatch, tmp_path):
    monkeypatch.setenv("SENTINEL_BACKUP_STATUS_DIR", str(tmp_path))
    monkeypatch.setattr(get_settings(), "backup_repos", "fhima")
    now = utcnow().replace(microsecond=0)

    def _runs(url="/api/v1/backups/runs?limit=1"):
        return [(r["status"], r["message"]) for r in auth["client"].get(url).json()["data"]]

    db.add(BackupRun(target="fhima", status="failed", message="ancien échec", ts=now - timedelta(days=1)))
    db.commit()
    assert _runs() == [("failed", "ancien échec")]
    epoch = now.replace(tzinfo=timezone.utc).timestamp()
    (tmp_path / "fhima.last-success").write_text(str(int(epoch)))
    assert _runs() == [("success", "Sauvegarde automatique")]
    # Lancement manuel : le marqueur écrit à la fin ne crée pas une seconde ligne.
    db.add(BackupRun(target="fhima", status="success", message="manuel", duration_s=30, ts=now - timedelta(seconds=30)))
    db.commit()
    assert _runs("/api/v1/backups/runs") == [("success", "manuel"), ("failed", "ancien échec")]
