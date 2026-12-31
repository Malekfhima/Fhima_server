"""Métriques : collecte, échantillons, agrégats, historique, purge, SSE."""
from __future__ import annotations

import asyncio
import json
import uuid
from datetime import timedelta

import pytest

from app.models import Job, MetricRollup, MetricSample
from app.routers.events import metrics_generator, sse_format
from app.services import metrics as metrics_service
from app.utils import utcnow

FAKE = {
    "ts": "2026-12-22T10:00:00Z",
    "uptime_s": 3600,
    "cpu": {"pct": 12.5, "cores": 4, "load1": 0.5, "load5": 0.4, "load15": 0.3},
    "memory": {
        "ram_pct": 40.0,
        "ram_used_mb": 4000.0,
        "ram_total_mb": 10000.0,
        "swap_pct": 0.0,
        "swap_used_mb": 0.0,
        "swap_total_mb": 1000.0,
    },
    "temperature": {"cpu_c": 45.0, "nvme_c": None},
    "network": {"iface": "total", "rx_bps": 1000.0, "tx_bps": 500.0},
    "partitions": [{"mount": "/", "used_pct": 50.0, "used_bytes": 5, "total_bytes": 10}],
}


def test_current_metrics_shape(auth):
    response = auth["client"].get("/api/v1/metrics/current")
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    for key in ("ts", "uptime_s", "cpu", "memory", "temperature", "network", "partitions"):
        assert key in data
    assert data["cpu"]["cores"] >= 1
    for key in ("pct", "load1", "load5", "load15"):
        assert key in data["cpu"]
    for key in ("ram_pct", "ram_used_mb", "ram_total_mb", "swap_pct"):
        assert key in data["memory"]
    mounts = [p["mount"] for p in data["partitions"]]
    assert "/" in mounts


def test_sample_from_current_maps_fields():
    sample = metrics_service.sample_from_current(FAKE)
    assert sample.cpu_pct == 12.5
    assert sample.ram_pct == 40.0
    assert sample.load1 == 0.5
    assert sample.net_rx_bps == 1000.0
    assert sample.temp_c == 45.0
    assert sample.disks_json[0]["mount"] == "/"


def test_store_sample_creates_and_merges_rollups(db):
    metrics_service.store_sample(db, FAKE)
    metrics_service.store_sample(db, FAKE)
    assert db.query(MetricSample).count() == 2
    # 7 métriques × 2 résolutions (5m et 1h)
    assert db.query(MetricRollup).count() == 14

    second = json.loads(json.dumps(FAKE))
    second["cpu"]["pct"] = 22.5
    second["network"]["rx_bps"] = 3000.0
    metrics_service.store_sample(db, second)
    row = db.query(MetricRollup).filter_by(resolution="5m", metric="cpu_pct").one()
    assert row.count == 3
    assert row.avg == pytest.approx((12.5 + 12.5 + 22.5) / 3)
    assert row.min == 12.5
    assert row.max == 22.5

    points_24h = metrics_service.history(db, "24h", "cpu_pct")
    assert len(points_24h) == 1
    assert points_24h[0]["count"] == 3
    assert points_24h[0]["max"] == 22.5
    assert metrics_service.history(db, "7d", "cpu_pct")[0]["count"] == 3
    assert metrics_service.history(db, "30d", "cpu_pct")[0]["count"] == 3


def test_history_endpoint_aggregates(auth, db):
    now = utcnow()
    bucket_5m = (now - timedelta(minutes=35)).replace(second=0, microsecond=0)
    bucket_5m = bucket_5m.replace(minute=(bucket_5m.minute // 5) * 5)
    bucket_1h = (now - timedelta(hours=5)).replace(minute=0, second=0, microsecond=0)
    db.add_all(
        [
            MetricRollup(bucket_start=bucket_5m, resolution="5m", metric="ram_pct", avg=42.0, min=40.0, max=45.0, count=5),
            MetricRollup(bucket_start=bucket_1h, resolution="1h", metric="ram_pct", avg=41.0, min=39.0, max=44.0, count=60),
        ]
    )
    db.commit()

    client = auth["client"]
    week = client.get("/api/v1/metrics/history?range=7d&metric=ram_pct")
    assert week.status_code == 200
    assert week.json()["data"][0]["avg"] == 42.0
    assert week.json()["meta"]["count"] == 1

    month = client.get("/api/v1/metrics/history?range=30d&metric=ram_pct")
    assert month.json()["data"][0]["avg"] == 41.0

    day = client.get("/api/v1/metrics/history?range=24h&metric=ram_pct")
    assert day.json()["data"] == []

    assert client.get("/api/v1/metrics/history?metric=password_hash").status_code == 422
    assert client.get("/api/v1/metrics/history?range=99d").status_code == 422


def test_purge_old(db):
    now = utcnow()

    def _sample(ts):
        return MetricSample(
            ts=ts,
            cpu_pct=1,
            load1=0,
            load5=0,
            load15=0,
            ram_pct=1,
            ram_used_mb=1,
            ram_total_mb=1,
            swap_pct=0,
            net_rx_bps=0,
            net_tx_bps=0,
        )

    db.add_all(
        [
            _sample(now - timedelta(hours=25)),
            _sample(now - timedelta(hours=1)),
            MetricRollup(bucket_start=now - timedelta(days=8), resolution="5m", metric="cpu_pct", avg=1, min=1, max=1, count=1),
            MetricRollup(bucket_start=now - timedelta(days=6), resolution="5m", metric="cpu_pct", avg=1, min=1, max=1, count=1),
            MetricRollup(bucket_start=now - timedelta(days=31), resolution="1h", metric="cpu_pct", avg=1, min=1, max=1, count=1),
            MetricRollup(bucket_start=now - timedelta(days=29), resolution="1h", metric="cpu_pct", avg=1, min=1, max=1, count=1),
        ]
    )
    db.commit()
    deleted = metrics_service.purge_old(db, now)
    assert deleted["samples"] == 1
    assert deleted["rollups_5m"] == 1
    assert deleted["rollups_1h"] == 1
    assert db.query(MetricSample).count() == 1
    assert db.query(MetricRollup).count() == 2


def test_sse_format_and_metrics_generator(monkeypatch):
    monkeypatch.setattr("app.routers.events.session_is_live", lambda _session_id: True)
    assert sse_format("x", {"a": 1}) == 'event: x\ndata: {"a": 1}\n\n'

    class FakeRequest:
        async def is_disconnected(self):
            return False

    async def collect_first():
        generator = metrics_generator(FakeRequest(), 5, session_id=1)
        chunk = await generator.__anext__()
        await generator.aclose()
        return chunk

    chunk = asyncio.run(collect_first())
    assert chunk.startswith("event: metrics\ndata: ")
    payload = json.loads(chunk.split("data: ", 1)[1].strip())
    assert "cpu" in payload and "memory" in payload


def test_jobs_sse_returns_final_state(auth, db):
    job = Job(
        id=str(uuid.uuid4()),
        type="apt_purge",
        target="apt",
        lock_key="apt_purge",
        status="success",
        progress=100,
        message="Terminé",
        actor="admin",
    )
    db.add(job)
    db.commit()
    response = auth["client"].get(f"/api/v1/events/jobs/{job.id}")
    assert response.status_code == 200
    assert "event: job" in response.text
    assert '"status": "success"' in response.text
    assert auth["client"].get("/api/v1/events/jobs/unknown-id").status_code == 404


def test_logs_sse_validation(auth):
    client = auth["client"]
    assert client.get("/api/v1/events/logs?source=journal&unit=sshd").status_code == 404
    assert client.get("/api/v1/events/logs?source=journal").status_code == 422
    assert client.get("/api/v1/events/logs?source=docker").status_code == 422
    assert client.get("/api/v1/events/logs?source=docker&container=..%2Fetc").status_code == 422
    assert client.get("/api/v1/events/logs?source=bad").status_code == 422
