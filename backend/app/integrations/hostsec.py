"""Contrôles de sécurité de l'hôte : SSH, Fail2ban, ports, pare-feu."""
from __future__ import annotations

import logging
import re
import subprocess

from app.errors import AppError
from app.integrations.sudo_runner import run_script

logger = logging.getLogger("sentinel.hostsec")


def _run(argv: list[str], timeout: int = 15) -> subprocess.CompletedProcess | None:
    try:
        return subprocess.run(
            argv, shell=False, capture_output=True, text=True, timeout=timeout, check=False
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def ssh_failures_24h() -> int | None:
    proc = _run(
        ["journalctl", "-u", "ssh", "--since", "24 hours ago", "--no-pager", "-o", "cat"]
    )
    if proc is None or proc.returncode != 0:
        return None
    count = 0
    for line in proc.stdout.splitlines():
        if "Failed password" in line or "Invalid user" in line:
            count += 1
    return count


def _probe(script: str) -> str | None:
    """Sortie d'un script root en lecture seule, ou None avec la cause dans le journal."""
    try:
        proc = run_script(script, [], timeout=15)
    except AppError as exc:
        logger.warning("%s : %s", script, exc.message)
        return None
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()[-300:]
        logger.warning("%s : code %s : %s", script, proc.returncode, detail)
        return None
    return proc.stdout


def _int_after_colon(line: str) -> int:
    value = line.split(":", 1)[1].strip()
    return int(value) if value.isdigit() else 0


def fail2ban_status() -> dict | None:
    output = _probe("fail2ban-status.sh")
    if output is None:
        return None
    jails: list[dict] = []
    for line in output.splitlines():
        if "Status for the jail:" in line:
            jails.append(
                {
                    "jail": line.split(":", 1)[1].strip(),
                    "currently_banned": 0,
                    "total_banned": 0,
                    "banned_ips": [],
                }
            )
        elif not jails:
            continue
        elif "Banned IP list:" in line:
            jails[-1]["banned_ips"] = line.split(":", 1)[1].split()[:100]
        elif "Currently banned:" in line:
            jails[-1]["currently_banned"] = _int_after_colon(line)
        elif "Total banned:" in line:
            jails[-1]["total_banned"] = _int_after_colon(line)
    return {"jails": jails}


def open_ports() -> list[dict] | None:
    proc = _run(["ss", "-tulpnH"])
    if proc is None or proc.returncode != 0:
        return None
    ports: list[dict] = []
    seen: set[tuple] = set()
    for line in proc.stdout.splitlines():
        parts = line.split()
        if len(parts) < 5:
            continue
        proto = parts[0]
        local = parts[4]
        # Adresse locale : 0.0.0.0:22, [::]:443, 127.0.0.1%lo:53
        if local.startswith("["):
            host, _, port = local.rpartition("]:")
            host = host.lstrip("[")
        else:
            host, _, port = local.rpartition(":")
        if not port.isdigit():
            continue
        process = ""
        match = re.search(r'users:\(\("([^"]+)"', line)
        if match:
            process = match.group(1)
        key = (proto, host, port)
        if key in seen:
            continue
        seen.add(key)
        ports.append(
            {"proto": proto, "address": host or "*", "port": int(port), "process": process or "—"}
        )
    ports.sort(key=lambda p: (p["port"], p["proto"]))
    return ports


def ufw_status() -> dict | None:
    output = _probe("ufw-status.sh")
    if output is None:
        return None
    status = "unknown"
    default = ""
    rules: list[str] = []
    for line in output.splitlines():
        stripped = line.strip()
        if stripped.startswith("Status:"):
            status = stripped.split(":", 1)[1].strip().lower()
        elif stripped.startswith("Default:"):
            default = stripped.split(":", 1)[1].strip()
        elif stripped and not stripped.startswith(
            ("To ", "To\t", "--", "Logging:", "New profiles:")
        ):
            rules.append(stripped)
    return {"status": status, "default": default, "rules_count": len(rules)}
