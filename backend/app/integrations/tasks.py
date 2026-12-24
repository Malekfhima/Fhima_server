"""Tâches planifiées : timers systemd et cron (lecture seule)."""
from __future__ import annotations

import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from app.errors import AppError
from app.utils import iso

_CRON_D = Path("/etc/cron.d")
# Répertoires run-parts : un script par tâche, sans syntaxe crontab.
_CRON_SCRIPT_DIRS = {
    Path("/etc/cron.hourly"): "Toutes les heures",
    Path("/etc/cron.daily"): "Quotidienne",
    Path("/etc/cron.weekly"): "Hebdomadaire",
    Path("/etc/cron.monthly"): "Mensuelle",
}
# run-parts et cron ignorent les noms contenant un point (.placeholder, .bak…).
_CRON_NAME_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_CRON_ENV_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*\s*=")
_CRON_MACROS = {
    "@reboot": "Au démarrage",
    "@hourly": "Toutes les heures",
    "@daily": "Quotidienne",
    "@midnight": "Quotidienne",
    "@weekly": "Hebdomadaire",
    "@monthly": "Mensuelle",
    "@yearly": "Annuelle",
    "@annually": "Annuelle",
}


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


def _cron_task(id_: str, name: str, schedule: str) -> dict:
    return {
        "id": id_,
        "name": name[:120],
        "type": "cron",
        "schedule": schedule,
        "last_result": "unavailable",
        "last_result_label": "Inconnu",
        "last_run": None,
        "next_run": "—",
    }


def _parse_crontab(text: str, source: str, with_user: bool) -> list[dict]:
    """Lit la syntaxe crontab : cinq champs ou macro @, puis utilisateur éventuel et commande."""
    entries: list[dict] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or _CRON_ENV_RE.match(stripped):
            continue
        parts = stripped.split()
        if parts[0].startswith("@"):
            if parts[0] not in _CRON_MACROS:
                continue
            schedule, rest = _CRON_MACROS[parts[0]], parts[1:]
        else:
            schedule, rest = " ".join(parts[:5]), parts[5:]
        if with_user and len(rest) >= 2:
            rest = rest[1:]
        if not rest:
            continue
        entries.append(_cron_task(f"cron:{source}:{len(entries)}", " ".join(rest), schedule))
    return entries


def _cron_entries(path: Path, with_user: bool) -> list[dict]:
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    return _parse_crontab(text, str(path), with_user)


def _cron_files(directory: Path) -> list[Path]:
    try:
        return sorted(p for p in directory.iterdir() if _CRON_NAME_RE.match(p.name) and p.is_file())
    except OSError:
        return []


def cron_tasks() -> list[dict]:
    entries = _cron_entries(Path("/etc/crontab"), with_user=True)
    for path in _cron_files(_CRON_D):
        entries.extend(_cron_entries(path, with_user=True))
    for directory, schedule in _CRON_SCRIPT_DIRS.items():
        for path in _cron_files(directory):
            entries.append(_cron_task(f"cron:{path}", path.name, schedule))
    try:
        proc = _run(["crontab", "-l"])
    except AppError:
        # cron non installé : les autres sources restent valables.
        return entries
    if proc.returncode == 0:
        entries.extend(_parse_crontab(proc.stdout, "user", with_user=False))
    return entries


def list_tasks() -> dict:
    timers: list[dict] = []
    warning: str | None = None
    try:
        timers = systemd_timers()
    except AppError as exc:
        warning = exc.message
    return {"tasks": timers + cron_tasks(), "warning": warning}
