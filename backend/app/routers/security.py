"""Sécurité de l'hôte : échecs SSH, Fail2ban, ports ouverts, UFW."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.deps import require_auth
from app.integrations import hostsec

router = APIRouter(prefix="/security", tags=["security"], dependencies=[Depends(require_auth)])


@router.get("")
def overview() -> dict:
    ssh_failures = hostsec.ssh_failures_24h()
    fail2ban = hostsec.fail2ban_status()
    ports = hostsec.open_ports()
    ufw = hostsec.ufw_status()
    warnings: list[str] = []
    if ssh_failures is None:
        warnings.append("Journaux SSH indisponibles.")
    if fail2ban is None:
        warnings.append("Fail2ban indisponible.")
    if ports is None:
        warnings.append("Liste des ports indisponible.")
    if ufw is None:
        warnings.append("État UFW indisponible.")
    return {
        "data": {
            "ssh_failures_24h": ssh_failures,
            "fail2ban": fail2ban,
            "open_ports": ports,
            "ufw": ufw,
        },
        "meta": {"warnings": warnings},
    }
