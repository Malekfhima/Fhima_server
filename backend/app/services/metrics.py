"""Collecte des métriques système, agrégation et purge."""
from __future__ import annotations

import logging
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import psutil
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.models import LoginAttempt, MetricRollup, MetricSample
from app.utils import iso, utcnow

logger = logging.getLogger("sentinel.metrics")

HISTORY_METRICS = ("cpu_pct", "ram_pct", "swap_pct", "load1", "temp_c", "net_rx_bps", "net_tx_bps")
_RANGE_SECONDS = {"24h": 24 * 3600, "7d": 7 * 86400, "30d": 30 * 86400}

_net_lock = threading.Lock()
_net_state: dict = {"ts": None, "rx": 0, "tx": 0, "rates": (0.0, 0.0)}

# Le collecteur et chaque client SSE partagent ces compteurs différentiels : deux
# lectures trop proches donneraient 0 % ou un faux pic. On réutilise alors la valeur.
_MIN_DELTA_S = 1.0
_cpu_lock = threading.Lock()
_cpu_state: dict = {"ts": None, "pct": 0.0}


def _cpu_percent() -> float:
    now = time.monotonic()
    with _cpu_lock:
        if _cpu_state["ts"] is not None and now - _cpu_state["ts"] < _MIN_DELTA_S:
            return _cpu_state["pct"]
        _cpu_state.update(ts=now, pct=float(psutil.cpu_percent(interval=None)))
        return _cpu_state["pct"]


def _temperature(sensors: dict) -> tuple[float | None, float | None]:
    cpu_c: float | None = None
    nvme_c: float | None = None
    for name in ("coretemp", "k10temp", "cpu_thermal", "zenpower"):
        entries = sensors.get(name) or []
        if entries:
            cpu_c = round(float(entries[0].current), 1)
            break
    if cpu_c is None:
        for entries in sensors.values():
            if entries:
                cpu_c = round(float(entries[0].current), 1)
                break
    nvme = sensors.get("nvme") or []
    if nvme:
        nvme_c = round(float(nvme[0].current), 1)
    return cpu_c, nvme_c


def _is_physical(iface: str) -> bool:
    return os.path.exists(f"/sys/class/net/{iface}/device")


def _network_totals() -> tuple[int, int]:
    """Octets reçus et envoyés par les cartes réseau physiques.

    lo, les ponts Docker et tailscale0 sont exclus : leur trafic est interne au
    serveur ou passe déjà par la carte physique (il serait compté deux fois).
    """
    counters = psutil.net_io_counters(pernic=True)
    selected = [c for name, c in counters.items() if _is_physical(name)]
    if not selected:  # machine virtuelle sans carte visible
        selected = [c for name, c in counters.items() if name != "lo"]
    return sum(c.bytes_recv for c in selected), sum(c.bytes_sent for c in selected)


def _network_rates() -> tuple[float, float]:
    try:
        received, sent = _network_totals()
    except Exception:
        return 0.0, 0.0
    now = time.monotonic()
    with _net_lock:
        previous_ts = _net_state["ts"]
        if previous_ts is not None and now - previous_ts < _MIN_DELTA_S:
            return _net_state["rates"]
        previous_rx = _net_state["rx"]
        previous_tx = _net_state["tx"]
        rx_bps = tx_bps = 0.0
        if previous_ts is not None:
            elapsed = now - previous_ts
            rx_bps = max(0.0, (received - previous_rx) / elapsed)
            tx_bps = max(0.0, (sent - previous_tx) / elapsed)
        _net_state.update(ts=now, rx=received, tx=sent, rates=(rx_bps, tx_bps))
    return rx_bps, tx_bps


def _partitions() -> list[dict]:
    result: list[dict] = []
    for mount in get_settings().allowed_partitions_list:
        try:
            usage = psutil.disk_usage(mount)
            result.append(
                {
                    "mount": mount,
                    "used_pct": round(float(usage.percent), 1),
                    "used_bytes": int(usage.used),
                    "total_bytes": int(usage.total),
                }
            )
        except Exception:
            result.append(
                {"mount": mount, "used_pct": None, "used_bytes": None, "total_bytes": None}
            )
    return result


def collect_current() -> dict:
    """Instantané des métriques système."""
    settings = get_settings()
    cpu_pct = _cpu_percent()
    try:
        load1, load5, load15 = psutil.getloadavg()
    except Exception:
        load1 = load5 = load15 = 0.0
    vm = psutil.virtual_memory()
    sw = psutil.swap_memory()
    try:
        sensors = psutil.sensors_temperatures()
    except Exception:
        sensors = {}
    cpu_c, nvme_c = _temperature(sensors or {})
    rx_bps, tx_bps = _network_rates()
    try:
        uptime_s = max(0, int(time.time() - psutil.boot_time()))
    except Exception:
        uptime_s = 0
    return {
        "ts": iso(utcnow()),
        "uptime_s": uptime_s,
        "cpu": {
            "pct": round(float(cpu_pct), 1),
            "cores": psutil.cpu_count(logical=True) or 1,
            "load1": round(float(load1), 2),
            "load5": round(float(load5), 2),
            "load15": round(float(load15), 2),
        },
        "memory": {
            "ram_pct": round(float(vm.percent), 1),
            "ram_used_mb": round(vm.used / 1048576, 1),
            "ram_total_mb": round(vm.total / 1048576, 1),
            "swap_pct": round(float(sw.percent), 1),
            "swap_used_mb": round(sw.used / 1048576, 1),
            "swap_total_mb": round(sw.total / 1048576, 1),
        },
        "temperature": {"cpu_c": cpu_c, "nvme_c": nvme_c},
        "network": {"iface": "total", "rx_bps": round(rx_bps), "tx_bps": round(tx_bps)},
        "partitions": _partitions(),
    }


def _bucket_start(ts: datetime, minutes: int) -> datetime:
    minute = (ts.minute // minutes) * minutes
    return ts.replace(minute=minute, second=0, microsecond=0)


def _merge_rollup(
    db: DbSession, bucket: datetime, resolution: str, metric: str, value: float
) -> None:
    row = db.scalar(
        select(MetricRollup).where(
            MetricRollup.bucket_start == bucket,
            MetricRollup.resolution == resolution,
            MetricRollup.metric == metric,
        )
    )
    if row is None:
        db.add(
            MetricRollup(
                bucket_start=bucket,
                resolution=resolution,
                metric=metric,
                avg=float(value),
                min=float(value),
                max=float(value),
                count=1,
            )
        )
        return
    total = row.avg * row.count + float(value)
    row.count += 1
    row.avg = total / row.count
    row.min = min(row.min, float(value))
    row.max = max(row.max, float(value))


def sample_from_current(data: dict) -> MetricSample:
    return MetricSample(
        cpu_pct=float(data["cpu"]["pct"]),
        load1=float(data["cpu"]["load1"]),
        load5=float(data["cpu"]["load5"]),
        load15=float(data["cpu"]["load15"]),
        ram_pct=float(data["memory"]["ram_pct"]),
        ram_used_mb=float(data["memory"]["ram_used_mb"]),
        ram_total_mb=float(data["memory"]["ram_total_mb"]),
        swap_pct=float(data["memory"]["swap_pct"]),
        net_rx_bps=float(data["network"]["rx_bps"]),
        net_tx_bps=float(data["network"]["tx_bps"]),
        temp_c=data["temperature"].get("cpu_c"),
        disks_json=data.get("partitions"),
    )


def store_sample(db: DbSession, data: dict | None = None) -> MetricSample:
    """Enregistre un échantillon brut et met à jour les agrégats 5 min / 1 h."""
    data = data or collect_current()
    sample = sample_from_current(data)
    sample.ts = utcnow()
    db.add(sample)
    values = {
        "cpu_pct": data["cpu"]["pct"],
        "ram_pct": data["memory"]["ram_pct"],
        "swap_pct": data["memory"]["swap_pct"],
        "load1": data["cpu"]["load1"],
        "net_rx_bps": data["network"]["rx_bps"],
        "net_tx_bps": data["network"]["tx_bps"],
    }
    if data["temperature"].get("cpu_c") is not None:
        values["temp_c"] = data["temperature"]["cpu_c"]
    for metric, value in values.items():
        _merge_rollup(db, _bucket_start(sample.ts, 5), "5m", metric, value)
        _merge_rollup(db, _bucket_start(sample.ts, 60), "1h", metric, value)
    db.commit()
    return sample


def purge_old(db: DbSession, now: datetime | None = None) -> dict[str, int]:
    """Purge : brut > 24 h, agrégats 5 min > 7 j, agrégats 1 h > 30 j, tentatives > 7 j."""
    now = now or utcnow()
    deleted = {
        "samples": db.execute(
            delete(MetricSample).where(MetricSample.ts < now - timedelta(hours=24))
        ).rowcount,
        "rollups_5m": db.execute(
            delete(MetricRollup).where(
                MetricRollup.resolution == "5m",
                MetricRollup.bucket_start < now - timedelta(days=7),
            )
        ).rowcount,
        "rollups_1h": db.execute(
            delete(MetricRollup).where(
                MetricRollup.resolution == "1h",
                MetricRollup.bucket_start < now - timedelta(days=30),
            )
        ).rowcount,
        "login_attempts": db.execute(
            delete(LoginAttempt).where(LoginAttempt.created_at < now - timedelta(days=7))
        ).rowcount,
    }
    db.commit()
    return {key: int(value or 0) for key, value in deleted.items()}


def history(db: DbSession, range_: str, metric: str, now: datetime | None = None) -> list[dict]:
    """Série agrégée pour 24 h (brut regroupé par 5 min), 7 j (5 min) ou 30 j (1 h)."""
    now = now or utcnow()
    if range_ not in _RANGE_SECONDS:
        return []
    since = now - timedelta(seconds=_RANGE_SECONDS[range_])

    if range_ == "24h":
        rows = db.scalars(
            select(MetricSample).where(MetricSample.ts >= since).order_by(MetricSample.ts.asc())
        ).all()
        buckets: dict[int, dict] = {}
        for row in rows:
            value = getattr(row, metric, None)
            if value is None:
                continue
            epoch = int(row.ts.replace(tzinfo=timezone.utc).timestamp())
            bucket = epoch - (epoch % 300)
            item = buckets.get(bucket)
            if item is None:
                buckets[bucket] = {"avg": float(value), "min": float(value), "max": float(value), "count": 1}
            else:
                item["count"] += 1
                item["avg"] += float(value)
                item["min"] = min(item["min"], float(value))
                item["max"] = max(item["max"], float(value))
        points = []
        for bucket in sorted(buckets):
            item = buckets[bucket]
            ts = datetime.fromtimestamp(bucket, tz=timezone.utc).replace(tzinfo=None)
            points.append(
                {
                    "ts": iso(ts),
                    "avg": round(item["avg"] / item["count"], 2),
                    "min": round(item["min"], 2),
                    "max": round(item["max"], 2),
                    "count": item["count"],
                }
            )
        return points

    resolution = "5m" if range_ == "7d" else "1h"
    rows = db.scalars(
        select(MetricRollup)
        .where(
            MetricRollup.metric == metric,
            MetricRollup.resolution == resolution,
            MetricRollup.bucket_start >= since,
        )
        .order_by(MetricRollup.bucket_start.asc())
    ).all()
    return [
        {
            "ts": iso(row.bucket_start),
            "avg": round(row.avg, 2),
            "min": round(row.min, 2),
            "max": round(row.max, 2),
            "count": row.count,
        }
        for row in rows
    ]


class Collector(threading.Thread):
    """Boucle de collecte : échantillon toutes les N secondes, purge horaire."""

    def __init__(self) -> None:
        super().__init__(daemon=True, name="metrics-collector")
        self._stop_event = threading.Event()
        self._last_purge: datetime | None = None

    def stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:  # pragma: no cover - boucle de fond
        from app.db import new_session

        settings = get_settings()
        psutil.cpu_percent(interval=None)
        interval = max(1, int(settings.metrics_interval_s))
        while not self._stop_event.wait(interval):
            db = new_session()
            try:
                store_sample(db)
                now = utcnow()
                if self._last_purge is None or (now - self._last_purge) >= timedelta(hours=1):
                    purge_old(db, now)
                    self._last_purge = now
            except Exception:
                logger.exception("Échec de collecte des métriques")
                db.rollback()
            finally:
                db.close()
