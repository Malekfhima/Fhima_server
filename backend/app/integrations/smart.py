"""Disques physiques (SMART) et partitions."""
from __future__ import annotations

import json
import subprocess
from datetime import timedelta

import psutil
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.errors import AppError
from app.models import MetricSample
from app.utils import human_size, utcnow


def _run(argv: list[str], timeout: int = 10) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            argv, shell=False, capture_output=True, text=True, timeout=timeout, check=False
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Commande disque indisponible.") from exc


def _lsblk_devices() -> list[dict]:
    proc = _run(["lsblk", "-J", "-b", "-d", "-o", "NAME,MODEL,SERIAL,SIZE,ROTA,TYPE"])
    if proc.returncode != 0:
        raise AppError(502, "SOURCE_UNAVAILABLE", "lsblk indisponible.")
    try:
        data = json.loads(proc.stdout)
    except ValueError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Réponse lsblk illisible.") from exc
    devices = data.get("blockdevices", [])
    return [d for d in devices if d.get("type") == "disk"]


def _smart_info(device: str) -> dict:
    """Lecture SMART sans privilège. Retourne un état « unavailable » si refusé/absent."""
    try:
        proc = _run(["smartctl", "-j", "-a", device])
    except AppError:
        return {"status": "unavailable", "temp_c": None, "wear": "—", "note": "smartctl absent"}
    try:
        data = json.loads(proc.stdout) if proc.stdout.strip() else {}
    except ValueError:
        data = {}
    if proc.returncode not in (0, 4) or not data:
        return {"status": "unavailable", "temp_c": None, "wear": "—", "note": "SMART non lisible"}
    passed = (data.get("smart_status") or {}).get("passed")
    temp = (data.get("temperature") or {}).get("current")
    wear = "—"
    if "nvme" in data and isinstance(data["nvme"], dict):
        used = data["nvme"].get("percentage_used")
        if used is not None:
            wear = f"{used} % d'usure"
    else:
        for attr in (data.get("ata_smart_attributes") or {}).get("table", []) or []:
            if attr.get("id") == 5:
                raw_value = (attr.get("raw") or {}).get("value")
                if raw_value is not None:
                    wear = f"{raw_value} secteurs réalloués"
                break
    if passed is True:
        status = "ok"
    elif passed is False:
        status = "warning"
    else:
        status = "unavailable"
    return {"status": status, "temp_c": temp, "wear": wear, "note": None}


def physical_disks() -> list[dict]:
    devices = _lsblk_devices()
    result: list[dict] = []
    for dev in devices:
        name = str(dev.get("name") or "")
        if not name:
            continue
        smart = _smart_info(f"/dev/{name}")
        result.append(
            {
                "id": name,
                "device": f"/dev/{name}",
                "model": (dev.get("model") or "").strip() or "Inconnu",
                "serial": (dev.get("serial") or "").strip() or None,
                "size_bytes": int(dev.get("size") or 0),
                "size_label": human_size(dev.get("size")),
                "rotational": bool(dev.get("rota")),
                **smart,
            }
        )
    return result


def _trend_7d(db: DbSession, mount: str, current_pct: float | None) -> str:
    if current_pct is None:
        return "—"
    since = utcnow() - timedelta(days=7)
    row = db.scalar(
        select(MetricSample)
        .where(MetricSample.ts >= since, MetricSample.disks_json.is_not(None))
        .order_by(MetricSample.ts.asc())
        .limit(1)
    )
    if row is None or not row.disks_json:
        return "—"
    for item in row.disks_json:
        if isinstance(item, dict) and item.get("mount") == mount and item.get("used_pct") is not None:
            delta = float(current_pct) - float(item["used_pct"])
            return f"{delta:+.1f} pts / 7 j"
    return "—"


def partitions(db: DbSession) -> list[dict]:
    result: list[dict] = []
    seen: set[str] = set()
    configured = get_settings().allowed_partitions_list
    mounts: list[str] = []
    try:
        for part in psutil.disk_partitions(all=False):
            if part.mountpoint in configured and part.mountpoint not in seen:
                seen.add(part.mountpoint)
                mounts.append(part.mountpoint)
                result.append(_partition_entry(db, part.mountpoint, part.device, part.fstype))
    except Exception:
        pass
    for mount in configured:
        if mount not in seen:
            result.append(_partition_entry(db, mount, None, None))
    return result


def _partition_entry(
    db: DbSession, mount: str, device: str | None, fs: str | None
) -> dict:
    try:
        usage = psutil.disk_usage(mount)
    except Exception:
        return {
            "mount": mount,
            "device": device,
            "fs": fs,
            "configured": True,
            "available": False,
            "used_pct": None,
            "used_bytes": None,
            "total_bytes": None,
            "free_bytes": None,
            "display_used": "—",
            "display_total": "—",
            "trend_7d": "—",
            "saturation": "Indisponible",
            "saturation_tone": "muted",
        }
    pct = round(float(usage.percent), 1)
    if pct >= 90:
        saturation, tone = "Proche saturation", "warning"
    elif pct >= 85:
        saturation, tone = "À surveiller", "warning"
    else:
        saturation, tone = "Stable", "success"
    return {
        "mount": mount,
        "device": device,
        "fs": fs,
        "configured": True,
        "available": True,
        "used_pct": pct,
        "used_bytes": int(usage.used),
        "total_bytes": int(usage.total),
        "free_bytes": int(usage.free),
        "display_used": human_size(usage.used),
        "display_total": human_size(usage.total),
        "trend_7d": _trend_7d(db, mount, pct),
        "saturation": saturation,
        "saturation_tone": tone,
    }
