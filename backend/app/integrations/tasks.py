"""Tâches planifiées : timers systemd et cron (lecture seule)."""
from __future__ import annotations

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from app.errors import AppError
from app.utils import iso

_CRON_DIRS = [Path("/etc/cron.d"), Path("/etc/cron.daily"), Path("/etc/cron.weekly"), Path("/etc/cron.monthly")]


def _run(argv: list[str], timeout: int = 10) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            argv, shell=False, capture_output=True, text=True, timeout=timeout, check=False
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Commande tâches indisponible.") from exc


def _usec_to_iso(value) -> str | None:
    try:
        usec = int(value)
    except (TypeError, ValueError):
        return None
    if usec <= 0:
        return None
    dt = datetime.fromtimestamp(usec / 1_000_000, tz=timezone.utc).replace(tzinfo=None)
    return iso(dt)


def _calendar(unit: str) -> str:
    proc = _run(["systemctl", "show", unit, "--property=TimersCalendar", "--value"])
    if proc.returncode != 0:
        return "—"
    text = proc.stdout.strip()
    # Format : { OnCalendar=... ; next=... }
    for part in text.strip("{} ").split(";"):
        if "OnCalendar=" in part:
            return part.split("OnCalendar=", 1)[1].strip()
    return "—"


def systemd_timers() -> list[dict]:
    proc = _run(["systemctl", "list-timers", "--all", "--output=json", "--no-pager"])
    if proc.returncode != 0:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Timers systemd indisponibles.")
    try:
        timers = json.loads(proc.stdout or "[]")
    except ValueError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Réponse systemd illisible.") from exc
    result: list[dict] = []
    for timer in timers:
        unit = str(timer.get("unit") or "")
        if not unit:
            continue
        result.append(
            {
                "id": f"systemd:{unit}",
                "name": unit,
                "type": "systemd",
                "schedule": _calendar(unit),
                "last_result": "success" if timer.get("last") else "unavailable",
                "last_result_label": "Déclenché" if timer.get("last") else "Inconnu",
                "last_run": _usec_to_iso(timer.get("last")),
                "next_run": _usec_to_iso(timer.get("next")) or "—",
            }
        )
    return result


def _cron_entries(path: Path, with_user: bool) -> list[dict]:
    entries: list[dict] = []
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return entries
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" in stripped.split()[0]:
            continue
        parts = stripped.split()
        if len(parts) < 6:
            continue
        schedule = " ".join(parts[:5])
        if with_user and len(parts) >= 7:
            command = " ".join(parts[6:])
        else:
            command = " ".join(parts[5:])
        entries.append(
            {
                "id": f"cron:{path.name}:{len(entries)}",
                "name": command[:120],
                "type": "cron",
                "schedule": schedule,
                "last_result": "unavailable",
                "last_result_label": "Inconnu",
                "last_run": None,
                "next_run": "—",
            }
        )
    return entries


def cron_tasks() -> list[dict]:
    entries: list[dict] = []
    etc_crontab = Path("/etc/crontab")
    if etc_crontab.is_file():
        entries.extend(_cron_entries(etc_crontab, with_user=True))
    for directory in _CRON_DIRS:
        if directory.is_dir():
            for path in sorted(directory.iterdir()):
                if path.is_file():
                    entries.extend(_cron_entries(path, with_user=(directory == Path("/etc/cron.d"))))
    proc = _run(["crontab", "-l"])
    if proc.returncode == 0:
        for index, line in enumerate(proc.stdout.splitlines()):
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            parts = stripped.split()
            if len(parts) < 6:
                continue
            entries.append(
                {
                    "id": f"cron:user:{index}",
                    "name": " ".join(parts[5:])[:120],
                    "type": "cron",
                    "schedule": " ".join(parts[:5]),
                    "last_result": "unavailable",
                    "last_result_label": "Inconnu",
                    "last_run": None,
                    "next_run": "—",
                }
            )
    return entries


def list_tasks() -> dict:
    timers: list[dict] = []
    warning: str | None = None
    try:
        timers = systemd_timers()
    except AppError as exc:
        warning = exc.message
    return {"tasks": timers + cron_tasks(), "warning": warning}
