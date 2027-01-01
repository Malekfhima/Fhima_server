"""Tests statiques et sécurité des nouvelles fonctions : fichiers, terminal,
sauvegardes (scripts, timer, mot de passe), historique et déploiement."""
from __future__ import annotations

import os
import stat
import subprocess

from app.config import Settings

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _read(path: str) -> str:
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def test_root_uploads_is_home_fhima_and_service_allows_it():
    assert Settings.model_fields["uploads_root"].default == "/home/fhima"
    env = _read("backend/deploy/env.example")
    assert "UPLOADS_ROOT=/home/fhima" in env
    assert "BACKUP_REPOS=fhima" in env
    service = _read("backend/deploy/sentinel-backend.service")
    assert "ProtectHome=false" in service


def test_files_frontend_tree_search_folder_upload_rename_preview():
    view = _read("src/components/views/FilesView.tsx")
    client = _read("src/api/client.ts")
    types = _read("src/api/types.ts")
    for needle in (
        "FolderTree",
        "api.searchFiles",
        "api.renameFile",
        "api.getFileContent",
        "api.saveFileContent",
        "webkitdirectory",
        "Renommer",
        "Recharger le fichier",
        "Sélectionner un dossier",
        "Rechercher dans l'arborescence",
        "Aperçu / modifier",
        "MAX_EDIT_BYTES",
        "ConfirmModal",
    ):
        assert needle in view, f"FilesView : {needle} manquant"
    for needle in (
        "/files/search?path=",
        "'/files/rename'",
        "'/files/content'",
        "/files/content?path=",
        "expected_sha256",
        "paths",
    ):
        assert needle in client, f"client.ts : {needle} manquant"
    assert "FileTextDto" in types
    assert "sha256: string" in types


def test_files_search_and_edit_documented_routes_exist_in_openapi(auth):
    schema = auth["client"].get("/api/v1/openapi.json").json()
    paths = schema["paths"]
    assert "/api/v1/files/search" in paths
    assert "/api/v1/files/rename" in paths
    assert "/api/v1/files/content" in paths
    assert "get" in paths["/api/v1/files/content"] and "put" in paths["/api/v1/files/content"]


def test_terminal_button_is_admin_only_and_uses_port_8443():
    # Le bouton est dans l'écran Commandes (administrateurs), plus dans le menu.
    view = _read("src/components/views/CommandsView.tsx")
    assert "<span>Terminal</span>" in view
    assert "https://${window.location.hostname}:8443" in view
    assert 'target="_blank"' in view
    assert 'rel="noopener noreferrer"' in view
    assert ":8443" not in _read("src/components/Layout.tsx")
    assert "effectiveRoute === 'commands' && isAdmin" in _read("src/App.tsx")
    # Aucun champ de commande libre dans le backend : seules les commandes
    # prédéfinies (id + paramètres validés) existent.
    schemas = _read("backend/app/schemas/files.py")
    assert "class CommandRunRequest" in schemas
    assert "command_line" not in schemas
    commands = _read("backend/app/routers/commands.py")
    assert "CommandRunRequest" in commands
    main = _read("backend/app/main.py")
    assert "terminal" not in main.lower()


def test_backup_scripts_flags_password_permissions_and_restore_test():
    run = _read("backend/scripts/backup-run.sh")
    restore = _read("backend/scripts/backup-restore-test.sh")
    assert "--keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune" in run
    assert "RESTIC_PASSWORD_FILE" in run
    assert "0 600" in run
    assert "/etc/sentinel/backup.d" in run
    assert "last-success" in run
    # Aucun mot de passe en clair dans le code ou les scripts.
    for source in (run, restore):
        assert "RESTIC_PASSWORD=" not in source.replace("RESTIC_PASSWORD_FILE", "")
        assert "password=" not in source.lower()
    assert "mktemp -d" in restore
    assert "trap cleanup EXIT" in restore
    assert "restic restore latest" in restore
    assert "RESTORE_WITNESS" in restore
    assert "last-restore-test" in restore
    for name in ("backup-run.sh", "backup-restore-test.sh"):
        path = os.path.join(ROOT, "backend", "scripts", name)
        assert os.stat(path).st_mode & stat.S_IXUSR, f"script non exécutable : {name}"
        result = subprocess.run(["bash", "-n", path], capture_output=True, text=True)
        assert result.returncode == 0, result.stderr
        source = open(path, encoding="utf-8").read()
        assert "eval " not in source and "sh -c" not in source


def test_backup_deploy_files_timer_sudoers_and_witness():
    service = _read("backend/deploy/sentinel-backup.service")
    timer = _read("backend/deploy/sentinel-backup.timer")
    conf = _read("backend/deploy/backup.d/fhima.conf.example")
    sudoers = _read("backend/deploy/sudoers.sentinel")
    assert "ExecStart=/opt/sentinel/scripts/backup-run.sh fhima" in service
    assert "OnCalendar=*-*-* 02:30:00" in timer
    assert "Persistent=true" in timer
    assert "Unit=sentinel-backup.service" in timer
    assert "BACKUP_PATHS=(/home/fhima)" in conf
    assert "RESTORE_WITNESS=" in conf
    assert "RESTIC_PASSWORD_FILE=" in conf
    assert 'RESTIC_PASSWORD_FILE="/etc/sentinel/restic-password"' in conf
    assert "dashboard ALL=(root) NOPASSWD: /opt/sentinel/scripts/backup-run.sh fhima" in sudoers
    assert "dashboard ALL=(root) NOPASSWD: /opt/sentinel/scripts/backup-restore-test.sh fhima" in sudoers
    for line in sudoers.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#"):
            assert "*" not in stripped, f"joker sudoers interdit : {stripped}"
    # Le backend autorise le nouveau script et valide ses arguments.
    sudo_runner = _read("backend/app/integrations/sudo_runner.py")
    assert '"backup-restore-test.sh"' in sudo_runner


def test_no_root_script_or_compose_executed_from_home_fhima():
    """Les scripts et fichiers Compose exécutés en root vivent sous /opt/sentinel."""
    for rel in (
        "backend/deploy/sentinel-backend.service",
        "backend/deploy/sentinel-backup.service",
    ):
        for line in _read(rel).splitlines():
            stripped = line.strip()
            if stripped.startswith(("ExecStart", "ExecStartPre", "WorkingDirectory")):
                assert "/home/fhima" not in stripped, f"{rel} ne doit pas exécuter depuis /home/fhima"
    assert "/home/fhima" not in _read("backend/deploy/docker-compose.proxy.yml")
    service = _read("backend/deploy/sentinel-backend.service")
    assert "WorkingDirectory=/opt/sentinel/backend" in service
    assert "ExecStart=/opt/sentinel/venv/bin/uvicorn" in service
    install = _read("backend/INSTALL.md")
    assert "/opt/sentinel/scripts" in install
    assert "/opt/sentinel/deploy" in install
    for name in os.listdir(os.path.join(ROOT, "backend", "scripts")):
        assert name.endswith(".sh")
    for name in os.listdir(os.path.join(ROOT, "backend", "deploy")):
        assert not name.startswith(".")
    # Le service systemd de sauvegarde utilise le script installé sous /opt.
    backup_service = _read("backend/deploy/sentinel-backup.service")
    assert "/opt/sentinel/scripts/backup-run.sh" in backup_service
    assert "User=root" in backup_service


def test_backups_frontend_restore_test_button():
    view = _read("src/components/views/BackupsView.tsx")
    client = _read("src/api/client.ts")
    for needle in ("api.restoreTestBackup", "Tester la restauration", "restoreModalOpen"):
        assert needle in view, f"BackupsView : {needle} manquant"
    assert "'/maintenance/backups/restore-test'" in client
    assert "backup_restore_test" in view


def test_history_frontend_supports_direct_24h_7d_30d():
    overview = _read("src/components/views/OverviewView.tsx")
    history = _read("src/components/views/HistoryCharts.tsx")
    client = _read("src/api/client.ts")
    assert "HistoryCharts" in overview and "<HistoryCharts" in overview
    for needle in (
        "api.getMetricsHistory",
        "'Direct'",
        "'24 h'",
        "'7 j'",
        "'30 j'",
        "'cpu_pct'",
        "'ram_pct'",
        "'net_rx_bps'",
        "'net_tx_bps'",
        "Historique CPU, RAM et réseau",
    ):
        assert needle in history, f"HistoryCharts : {needle} manquant"
    assert "/metrics/history?range=" in client
    assert "MetricsHistoryPoint" in client
