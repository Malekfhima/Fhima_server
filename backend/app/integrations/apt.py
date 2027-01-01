"""Mises à jour APT (lecture seule)."""
from __future__ import annotations

import re
import subprocess
import threading
import time
from pathlib import Path

from app.errors import AppError

_LINE_RE = re.compile(
    r"^(?P<name>\S+)/(?P<suite>\S+)\s+(?P<candidate>\S+)\s+\S+\s+\[upgradable from:\s*(?P<installed>[^\]]+)\]$"
)


_CACHE_TTL_S = 600
# Modifiés par « apt update », une installation ou un changement de source.
_WATCHED = ("/var/lib/dpkg/status", "/var/lib/apt/lists", "/etc/apt/sources.list.d")
_cache: dict | None = None
_cache_lock = threading.Lock()


def _apt_state() -> tuple[int, ...]:
    return tuple(p.stat().st_mtime_ns if p.exists() else 0 for p in map(Path, _WATCHED))


def _packages() -> list[dict]:
    """`apt list` occupe un cœur 3 s : ne le relancer que si l'état d'APT a changé."""
    global _cache
    with _cache_lock:
        state = _apt_state()
        now = time.monotonic()
        if _cache is None or _cache["state"] != state or now - _cache["at"] > _CACHE_TTL_S:
            _cache = {"state": state, "at": now, "packages": _read_packages()}
        return _cache["packages"]


def _read_packages() -> list[dict]:
    try:
        proc = subprocess.run(
            ["apt", "list", "--upgradable"],
            shell=False,
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
            env={"LC_ALL": "C", "PATH": "/usr/bin:/bin"},
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "APT indisponible.") from exc
    if proc.returncode != 0:
        raise AppError(502, "SOURCE_UNAVAILABLE", "APT indisponible.")

    packages: list[dict] = []
    for raw_line in proc.stdout.splitlines():
        line = raw_line.strip()
        match = _LINE_RE.match(line)
        if not match:
            continue
        suite = match.group("suite")
        classification = "security" if "security" in suite.lower() else "standard"
        packages.append(
            {
                "id": match.group("name"),
                "name": match.group("name"),
                "suite": suite,
                "installed_version": match.group("installed"),
                "target_version": match.group("candidate"),
                "classification": classification,
                "label": "Sécurité" if classification == "security" else "Standard",
            }
        )
    packages.sort(key=lambda p: (p["classification"] != "security", p["name"]))
    return packages


def list_upgradable() -> dict:
    packages = _packages()
    reboot_required = Path("/var/run/reboot-required").exists()
    return {
        "packages": packages,
        "count": len(packages),
        "security_count": sum(1 for p in packages if p["classification"] == "security"),
        "reboot_required": reboot_required,
    }
