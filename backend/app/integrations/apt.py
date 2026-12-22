"""Mises à jour APT (lecture seule)."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

from app.errors import AppError

_LINE_RE = re.compile(
    r"^(?P<name>\S+)/(?P<suite>\S+)\s+(?P<candidate>\S+)\s+\S+\s+\[upgradable from:\s*(?P<installed>[^\]]+)\]$"
)


def list_upgradable() -> dict:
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
    reboot_required = Path("/var/run/reboot-required").exists()
    return {
        "packages": packages,
        "count": len(packages),
        "security_count": sum(1 for p in packages if p["classification"] == "security"),
        "reboot_required": reboot_required,
    }
