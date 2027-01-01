"""Intégration systemd / journald pour les services autorisés."""
from __future__ import annotations

import subprocess
from pathlib import Path

from app.config import get_settings
from app.errors import AppError
from app.integrations.sudo_runner import run_script
from app.utils import human_duration

SERVICE_UNITS: dict[str, str] = {
    "ssh": "ssh.service",
    "docker": "docker.service",
    "tailscaled": "tailscaled.service",
    "ufw": "ufw.service",
}

SERVICE_DESCRIPTIONS: dict[str, str] = {
    "ssh": "Serveur OpenSSH",
    "docker": "Moteur Docker",
    "tailscaled": "Démon Tailscale",
    "ufw": "Pare-feu UFW",
}


def allowed_services() -> list[str]:
    return [name for name in get_settings().allowed_services_list if name in SERVICE_UNITS]


def unit_for(name: str) -> str:
    if name not in allowed_services():
        raise AppError(404, "NOT_FOUND", "Service inconnu ou non autorisé.")
    return SERVICE_UNITS[name]


def _run(argv: list[str], timeout: int = 10) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            argv, shell=False, capture_output=True, text=True, timeout=timeout, check=False
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Commande système indisponible.") from exc


def _active_uptime(monotonic_us: str | None) -> str:
    try:
        entered = int(str(monotonic_us)) / 1_000_000
    except (TypeError, ValueError):
        return "—"
    if entered <= 0:
        return "—"
    try:
        boot_uptime = float(Path("/proc/uptime").read_text().split()[0])
    except (OSError, ValueError, IndexError):
        return "—"
    seconds = max(0, int(boot_uptime - entered))
    return human_duration(seconds)


def service_status(name: str) -> dict:
    unit = unit_for(name)
    proc = _run(
        [
            "systemctl",
            "show",
            unit,
            "--no-pager",
            "--property=ActiveState,SubState,ActiveEnterTimestampMonotonic,MemoryCurrent,UnitFileState",
        ]
    )
    if proc.returncode != 0:
        raise AppError(502, "SOURCE_UNAVAILABLE", "État systemd indisponible.")
    props: dict[str, str] = {}
    for line in proc.stdout.splitlines():
        if "=" in line:
            key, value = line.split("=", 1)
            props[key.strip()] = value.strip()

    active_state = props.get("ActiveState", "inactive")
    sub_state = props.get("SubState", "")
    if active_state == "active":
        status = "active"
    elif active_state in ("activating", "reloading", "deactivating"):
        status = "degraded"
    else:
        status = "inactive"

    memory_raw = props.get("MemoryCurrent", "")
    try:
        memory_bytes = int(memory_raw)
        memory = f"{memory_bytes / 1048576:.1f} Mo".replace(".", ",")
    except (TypeError, ValueError):
        memory = "—"

    return {
        "id": name,
        "name": name,
        "unit": unit,
        "description": SERVICE_DESCRIPTIONS.get(name, ""),
        "status": status,
        "sub_state": sub_state,
        "active_state": active_state,
        "uptime": _active_uptime(props.get("ActiveEnterTimestampMonotonic")),
        "memory": memory,
        "enabled": props.get("UnitFileState") == "enabled",
    }


def restart_service(name: str) -> dict:
    unit_for(name)
    proc = run_script("svc-restart.sh", [name], timeout=90)
    if proc.returncode != 0:
        raise AppError(
            502,
            "SOURCE_UNAVAILABLE",
            f"Échec du redémarrage de {name}.",
            {"exit_code": proc.returncode},
        )
    return {"name": name, "status": "restarted"}


def service_logs(name: str, lines: int = 100) -> str:
    unit = unit_for(name)
    lines = max(10, min(int(lines), 500))
    proc = _run(
        ["journalctl", "-u", unit, "-n", str(lines), "--no-pager", "-o", "short-iso"], timeout=15
    )
    if proc.returncode != 0:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Lecture des journaux impossible.")
    return proc.stdout


def journal_follow(unit: str, tail: int = 100):
    """Générateur de lignes journald pour un service autorisé (SSE)."""
    lines = max(0, min(int(tail), 500))
    proc = subprocess.Popen(
        ["journalctl", "-u", unit, "-n", str(lines), "-f", "--no-pager", "-o", "short-iso"],
        shell=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    try:
        if proc.stdout is not None:
            for line in proc.stdout:
                text = line.rstrip("\n")
                if text:
                    yield text
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()
