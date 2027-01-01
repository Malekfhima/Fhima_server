"""Docker : piles Compose, conteneurs, actions start/stop/restart, journaux."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin, require_auth
from app.errors import AppError
from app.integrations import docker_proxy
from app.schemas.settings import ConfirmRequest
from app.security.audit import write_audit

router = APIRouter(prefix="/docker", tags=["docker"], dependencies=[Depends(require_auth)])


# Nom affiché pour les conteneurs lancés hors Compose ; à mettre dans
# ALLOWED_STACKS pour autoriser leurs actions.
NO_STACK = "sans-stack"
_NO_STATS = {"cpu_pct": 0.0, "mem_used_bytes": 0, "mem_limit_bytes": 0}


def _allowed_stacks() -> list[str]:
    return get_settings().allowed_stacks_list


def _stack_of(container: dict) -> str | None:
    labels = container.get("Labels") or {}
    return labels.get("com.docker.compose.project")


def _container_name(container: dict) -> str:
    names = container.get("Names") or []
    if names:
        return str(names[0]).lstrip("/")
    return str(container.get("Id", ""))[:12]


def _find_container(ref: str) -> dict:
    for container in docker_proxy.list_containers():
        cid = str(container.get("Id", ""))
        names = [str(n).lstrip("/") for n in (container.get("Names") or [])]
        if ref == cid or (len(ref) >= 6 and cid.startswith(ref)) or ref in names:
            return container
    raise AppError(404, "NOT_FOUND", "Conteneur introuvable.")


def _format_ports(ports: list[dict]) -> list[str]:
    formatted: list[str] = []
    for port in ports or []:
        private = port.get("PrivatePort")
        public = port.get("PublicPort")
        proto = port.get("Type", "tcp")
        ip = str(port.get("IP", ""))
        if public and private:
            if ip and ip not in ("0.0.0.0", "::"):
                formatted.append(f"{ip}:{public}->{private}/{proto}")
            else:
                formatted.append(f"{public}->{private}/{proto}")
        elif private:
            formatted.append(f"{private}/{proto}")
    # Docker publie une ligne en IPv4 et une en IPv6 : n'en garder qu'une.
    return list(dict.fromkeys(formatted))


def _health_from_status(status: str) -> str | None:
    lowered = (status or "").lower()
    if "(healthy)" in lowered:
        return "healthy"
    if "(unhealthy)" in lowered:
        return "unhealthy"
    if "(health: starting)" in lowered:
        return "starting"
    return None


def _map_state(state: str) -> str:
    if state in ("running",):
        return "running"
    if state in ("paused",):
        return "paused"
    if state in ("restarting", "removing"):
        return "stopped"
    return "exited"


def _stats(container: dict) -> dict:
    if container.get("State") != "running":
        return _NO_STATS
    try:
        return docker_proxy.container_stats(str(container.get("Id", ""))[:12])
    except AppError:
        return _NO_STATS


@router.get("/stacks")
def list_stacks(stats: bool = True) -> dict:
    """Piles et conteneurs. `stats=false` : réponse immédiate, sans CPU ni mémoire."""
    containers = docker_proxy.list_containers()
    if stats and containers:
        # Docker met 1 à 2 s par conteneur pour mesurer le CPU : interroger en parallèle.
        with ThreadPoolExecutor(max_workers=min(16, len(containers))) as pool:
            measured = list(pool.map(_stats, containers))
    else:
        measured = [_NO_STATS] * len(containers)
    groups: dict[str, list[dict]] = {}
    for container, usage in zip(containers, measured, strict=True):
        cid = str(container.get("Id", ""))
        stack = _stack_of(container) or NO_STACK
        short_id = cid[:12]
        state = str(container.get("State", ""))
        item = {
            "id": short_id,
            "name": _container_name(container),
            "image": container.get("Image", ""),
            "stack": stack,
            "state": state,
            "status": _map_state(state),
            "status_text": container.get("Status", ""),
            "health": _health_from_status(str(container.get("Status", ""))),
            "ports": _format_ports(container.get("Ports") or []),
            "cpu_pct": usage["cpu_pct"],
            "mem_used_bytes": usage["mem_used_bytes"],
            "mem_limit_bytes": usage["mem_limit_bytes"],
            "allowed": stack in _allowed_stacks(),
        }
        groups.setdefault(stack, []).append(item)

    data = [
        {
            "name": name,
            "allowed": name in _allowed_stacks(),
            "updatable": name in get_settings().updatable_stacks_list,
            "containers": sorted(items, key=lambda c: c["name"]),
        }
        for name, items in sorted(groups.items())
    ]
    return {"data": data, "meta": {"total": len(containers), "stacks": len(data)}}


@router.post("/containers/{ref}/{action}")
def container_action(
    ref: str,
    action: str,
    request: Request,
    payload: ConfirmRequest | None = None,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    username = auth.user.username
    audit_action = f"container_{action}"[:64]
    try:
        if action not in docker_proxy.ALLOWED_ACTIONS:
            raise AppError(404, "NOT_FOUND", "Action inconnue.")
        ref = docker_proxy.validate_container_ref(ref)
        container = _find_container(ref)
        stack = _stack_of(container) or NO_STACK
        name = _container_name(container)

        if stack not in _allowed_stacks():
            raise AppError(403, "FORBIDDEN", "Stack non autorisée pour cette action.")

        if action == "stop" and (payload is None or not payload.confirm):
            raise AppError(409, "CONFLICT", "Confirmation requise pour arrêter ce conteneur.")

        docker_proxy.container_action(str(container.get("Id", ref)), action)
    except AppError as exc:
        write_audit(
            db,
            category="Docker",
            action=audit_action,
            target=ref[:256],
            result="error",
            actor=username,
            ip=client_ip(request),
            detail=exc.message,
            commit=True,
        )
        raise

    write_audit(
        db,
        category="Docker",
        action=audit_action,
        target=f"{stack}/{name}",
        result="success",
        actor=username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": {"container": name, "stack": stack, "action": action, "status": "ok"}}


@router.get("/containers/{ref}/logs")
def container_logs(
    ref: str,
    tail: int = 100,
    _auth: AuthContext = Depends(require_admin),
) -> dict:
    ref = docker_proxy.validate_container_ref(ref)
    tail = max(1, min(int(tail), 1000))
    text = docker_proxy.container_logs(ref, tail)
    return {"data": {"container": ref, "text": text, "lines": text.splitlines()}}
