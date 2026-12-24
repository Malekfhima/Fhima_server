"""Exécution des scripts privilégiés (root, liste blanche, sudo sans mot de passe)."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

from app.config import get_settings
from app.errors import AppError

# Scripts autorisés, avec leur schéma d'arguments (déjà restreints par sudoers).
ALLOWED_SCRIPTS: set[str] = {
    "svc-restart.sh",
    "docker-maintenance.sh",
    "backup-run.sh",
    "backup-restore-test.sh",
    "apt-purge.sh",
    "journal-vacuum.sh",
    "ufw-status.sh",
    "fail2ban-status.sh",
    "tailscale-status.sh",
}

_ARG_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,127}$")


def _validate(script: str, args: list[str] | tuple[str, ...]) -> None:
    if script not in ALLOWED_SCRIPTS:
        raise AppError(500, "INTERNAL_ERROR", "Script non autorisé.")
    if len(args) > 2:
        raise AppError(422, "VALIDATION_ERROR", "Trop d'arguments pour le script.")
    for arg in args:
        if not isinstance(arg, str) or not _ARG_RE.match(arg):
            raise AppError(422, "VALIDATION_ERROR", "Argument de script invalide.")


def run_script(
    script: str,
    args: list[str] | tuple[str, ...] = (),
    timeout: int = 120,
) -> subprocess.CompletedProcess:
    """Lance un script root via sudo -n (ou directement en mode test). shell=False."""
    _validate(script, args)
    settings = get_settings()
    path = Path(settings.scripts_dir) / script
    if not path.is_file():
        raise AppError(502, "SOURCE_UNAVAILABLE", f"Script indisponible : {script}")
    command = ["sudo", "-n", str(path), *args] if settings.enable_sudo else [str(path), *args]
    try:
        return subprocess.run(
            command,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise AppError(504, "SOURCE_UNAVAILABLE", "Délai dépassé pour le script.") from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Impossible de lancer le script.") from exc
