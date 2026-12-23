"""Commandes prédéfinies avec paramètres validés."""
from __future__ import annotations

import re
import subprocess
import time

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.errors import AppError
from app.integrations import docker_proxy
from app.integrations.sudo_runner import run_script
from app.models import CommandRun
from app.utils import human_duration, iso, utcnow

MAX_OUTPUT = 64_000
COMMAND_TIMEOUT = 10


def catalog() -> list[dict]:
    settings = get_settings()
    return [
        {
            "id": "journalctl",
            "label": "Journal systemd",
            "description": "Dernières lignes d'un service autorisé.",
            "params": [
                {
                    "name": "service",
                    "type": "enum",
                    "required": True,
                    "choices": settings.allowed_services_list,
                },
                {
                    "name": "lines",
                    "type": "integer",
                    "required": False,
                    "min": 10,
                    "max": 500,
                    "default": 100,
                },
            ],
        },
        {
            "id": "df",
            "label": "Occupation disque",
            "description": "df -h sur une partition autorisée.",
            "params": [
                {
                    "name": "partition",
                    "type": "enum",
                    "required": True,
                    "choices": settings.allowed_partitions_list,
                }
            ],
        },
        {
            "id": "docker-ps",
            "label": "Conteneurs Docker",
            "description": "Liste des conteneurs via le proxy Docker.",
            "params": [],
        },
        {
            "id": "ufw-status",
            "label": "État UFW",
            "description": "État du pare-feu UFW.",
            "params": [],
        },
        {
            "id": "tailscale-status",
            "label": "État Tailscale",
            "description": "État du réseau Tailscale.",
            "params": [],
        },
        {
            "id": "free",
            "label": "Mémoire (free)",
            "description": "Mémoire RAM et swap disponibles (free -h, lecture seule).",
            "params": [],
        },
        {
            "id": "uptime",
            "label": "Durée de fonctionnement (uptime)",
            "description": "Charge et durée de fonctionnement de l'hôte (uptime, lecture seule).",
            "params": [],
        },
        {
            "id": "ip-addr",
            "label": "Adresses réseau (ip addr)",
            "description": "Adresses réseau des interfaces (ip addr show, lecture seule).",
            "params": [
                {
                    "name": "interface",
                    "type": "string",
                    "required": False,
                    "pattern": r"^[A-Za-z0-9_.:@-]{1,32}$",
                    "max_length": 32,
                }
            ],
        },
    ]


def _check_extra(params: dict, allowed: set[str]) -> None:
    extra = set(params) - allowed
    if extra:
        raise AppError(422, "VALIDATION_ERROR", "Paramètre inconnu.")


def _enum_param(params: dict, key: str, choices: list[str]) -> str:
    value = params.get(key)
    if not isinstance(value, str) or value not in choices:
        raise AppError(422, "VALIDATION_ERROR", f"Paramètre « {key} » invalide.")
    return value


def _string_param(
    params: dict,
    key: str,
    *,
    pattern: str,
    max_length: int,
) -> str | None:
    value = params.get(key)
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise AppError(422, "VALIDATION_ERROR", f"Paramètre « {key} » invalide.")
    if len(value) > max_length or not re.fullmatch(pattern, value):
        raise AppError(422, "VALIDATION_ERROR", f"Paramètre « {key} » invalide.")
    return value


def _int_param(params: dict, key: str, low: int, high: int, default: int) -> int:
    if key not in params or params[key] is None:
        return default
    value = params[key]
    if isinstance(value, bool) or not isinstance(value, int):
        raise AppError(422, "VALIDATION_ERROR", f"Paramètre « {key} » invalide.")
    if value < low or value > high:
        raise AppError(422, "VALIDATION_ERROR", f"Paramètre « {key} » hors limites.")
    return value


def _run(argv: list[str]) -> tuple[int, str]:
    try:
        proc = subprocess.run(
            argv,
            shell=False,
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise AppError(504, "SOURCE_UNAVAILABLE", "Délai dépassé pour la commande.") from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Commande indisponible.") from exc
    output = (proc.stdout or "") + (proc.stderr or "")
    return proc.returncode, output[:MAX_OUTPUT]


def _docker_ps() -> tuple[int, str]:
    containers = docker_proxy.list_containers()
    lines = ["NAMES\tSTATE\tIMAGE\tPORTS"]
    for container in sorted(containers, key=lambda c: str((c.get("Names") or [""])[0])):
        names = ",".join(str(n).lstrip("/") for n in (container.get("Names") or []))
        ports = ", ".join(
            f"{p.get('PublicPort') or p.get('PrivatePort')}/{p.get('Type', 'tcp')}"
            for p in (container.get("Ports") or [])
        )
        lines.append(f"{names}\t{container.get('State', '')}\t{container.get('Image', '')}\t{ports}")
    return 0, "\n".join(lines)[:MAX_OUTPUT]


def execute(db: DbSession, command_id: str, params: dict, actor: str) -> dict:
    settings = get_settings()
    params = params if isinstance(params, dict) else {}
    started = time.monotonic()

    if command_id == "journalctl":
        _check_extra(params, {"service", "lines"})
        service = _enum_param(params, "service", settings.allowed_services_list)
        lines = _int_param(params, "lines", 10, 500, 100)
        argv = ["journalctl", "-u", f"{service}.service", "-n", str(lines), "--no-pager", "-o", "short-iso"]
        command_line = " ".join(argv)
        exit_code, output = _run(argv)
    elif command_id == "df":
        _check_extra(params, {"partition"})
        partition = _enum_param(params, "partition", settings.allowed_partitions_list)
        argv = ["df", "-h", "--", partition]
        command_line = " ".join(argv)
        exit_code, output = _run(argv)
    elif command_id == "docker-ps":
        _check_extra(params, set())
        command_line = "docker ps (via docker-socket-proxy)"
        exit_code, output = _docker_ps()
    elif command_id in ("ufw-status", "tailscale-status"):
        _check_extra(params, set())
        script = f"{command_id}.sh"
        command_line = f"{script}"
        proc = run_script(script, [])
        exit_code = proc.returncode
        output = ((proc.stdout or "") + (proc.stderr or ""))[:MAX_OUTPUT]
    elif command_id == "free":
        _check_extra(params, set())
        argv = ["free", "-h"]
        command_line = " ".join(argv)
        exit_code, output = _run(argv)
    elif command_id == "uptime":
        _check_extra(params, set())
        argv = ["uptime"]
        command_line = " ".join(argv)
        exit_code, output = _run(argv)
    elif command_id == "ip-addr":
        _check_extra(params, {"interface"})
        interface = _string_param(
            params,
            "interface",
            pattern=r"^[A-Za-z0-9_.:@-]{1,32}$",
            max_length=32,
        )
        argv = ["ip", "addr", "show"]
        if interface:
            argv.extend(["dev", interface])
        command_line = " ".join(argv)
        exit_code, output = _run(argv)
    else:
        raise AppError(422, "VALIDATION_ERROR", "Commande inconnue.")

    duration_ms = int((time.monotonic() - started) * 1000)
    row = CommandRun(
        ts=utcnow(),
        command_id=command_id,
        command_line=command_line[:512],
        actor=actor[:64],
        exit_code=exit_code,
        duration_ms=duration_ms,
        output=output,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _public(row)


def _public(row: CommandRun) -> dict:
    return {
        "id": row.id,
        "timestamp": iso(row.ts),
        "command_id": row.command_id,
        "command_line": row.command_line,
        "user": row.actor,
        "exit_code": row.exit_code,
        "duration_ms": row.duration_ms,
        "duration": human_duration(row.duration_ms / 1000),
        "output": row.output,
    }


def history(db: DbSession, limit: int = 50) -> list[dict]:
    rows = db.scalars(
        select(CommandRun).order_by(CommandRun.ts.desc(), CommandRun.id.desc()).limit(limit)
    ).all()
    return [_public(row) for row in rows]
