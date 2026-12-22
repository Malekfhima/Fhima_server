"""Contrôles de sécurité de l'hôte : SSH, Fail2ban, ports, pare-feu."""
from __future__ import annotations

import re
import subprocess

from app.errors import AppError
from app.integrations.sudo_runner import run_script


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


def fail2ban_status() -> dict | None:
    proc = _run(["fail2ban-client", "status"])
    if proc is None or proc.returncode != 0:
        return None
    jails: list[str] = []
    for line in proc.stdout.splitlines():
        if "Jail list:" in line:
            jails = [j.strip() for j in line.split("Jail list:", 1)[1].split(",") if j.strip()]
    result = []
    for jail in jails:
        jail_proc = _run(["fail2ban-client", "status", jail])
        if jail_proc is None or jail_proc.returncode != 0:
            continue
        banned: list[str] = []
        currently_banned = 0
        total_banned = 0
        for line in jail_proc.stdout.splitlines():
            if "Banned IP list:" in line:
                banned = line.split(":", 1)[1].split()
            elif "Currently banned:" in line:
                try:
                    currently_banned = int(line.split(":", 1)[1].strip())
                except ValueError:
                    pass
            elif "Total banned:" in line:
                try:
                    total_banned = int(line.split(":", 1)[1].strip())
                except ValueError:
                    pass
        result.append(
            {
                "jail": jail,
                "currently_banned": currently_banned,
                "total_banned": total_banned,
                "banned_ips": banned[:100],
            }
        )
    return {"jails": result}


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
    try:
        proc = run_script("ufw-status.sh", [], timeout=15)
    except AppError:
        return None
    if proc.returncode != 0:
        return None
    status = "unknown"
    default = ""
    rules: list[str] = []
    for line in proc.stdout.splitlines():
        stripped = line.strip()
        if stripped.startswith("Status:"):
            status = stripped.split(":", 1)[1].strip().lower()
        elif stripped.startswith("Default:"):
            default = stripped.split(":", 1)[1].strip()
        elif stripped and not stripped.startswith(("To ", "To\t", "--")):
            rules.append(stripped)
    return {"status": status, "default": default, "rules_count": len(rules)}
