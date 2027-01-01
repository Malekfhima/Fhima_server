"""Tests statiques du branchement des 9 écrans restants et des scripts root.

Écrans couverts : Disques, Sites, Sécurité, Tâches, Audit (lecture seule), puis
Sauvegardes, Maintenance, Fichiers, Commandes (actions confirmées).
Ces tests lisent les sources du frontend, le client API et les scripts.
"""
from __future__ import annotations

import os
import stat

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

REST_VIEWS = {
    "disks": "src/components/views/DisksView.tsx",
    "sites": "src/components/views/SitesView.tsx",
    "security": "src/components/views/SecurityView.tsx",
    "tasks": "src/components/views/TasksView.tsx",
    "audit": "src/components/views/AuditView.tsx",
    "backups": "src/components/views/BackupsView.tsx",
    "maintenance": "src/components/views/MaintenanceView.tsx",
    "files": "src/components/views/FilesView.tsx",
    "commands": "src/components/views/CommandsView.tsx",
}

READ_ONLY = ("disks", "sites", "security", "tasks", "audit")
ACTIONS = ("backups", "maintenance", "files", "commands")

FAKE_VALUES = [
    "INITIAL_STATE",
    "HOST_INFO",
    "BANNED_IPS",
    "OPEN_PORTS",
    "PREDEFINED_COMMANDS",
    "ubuntu-home-srv01",
    "100.84.12.5",
    "519082314",
    "185.220.101.44",
    "45.148.10.92",
    "immich-machine-learning",
    "alert-immich",
    "alert-docker-disk",
    "DemoDataBanner",
    "initialState",
]


def _read(path: str) -> str:
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def _all_frontend_sources() -> list[str]:
    paths: list[str] = []
    for base, _dirs, files in os.walk(os.path.join(ROOT, "src")):
        for name in files:
            if name.endswith((".ts", ".tsx")):
                paths.append(os.path.join(base, name))
    return paths


def test_les_neuf_ecrans_sont_rendus_par_app() -> None:
    app = _read("src/App.tsx")
    for route in REST_VIEWS:
        assert (f"effectiveRoute === '{route}'" in app or f"activeRoute === '{route}'" in app), f"{route} absent du rendu App.tsx"


def test_client_expose_les_routes_des_neuf_ecrans() -> None:
    client = _read("src/api/client.ts")
    expected = [
        "'/storage/disks'",
        "'/security'",
        "'/tasks'",
        "/audit?limit=",
        "'/backups/repos'",
        "/backups/runs?limit=",
        "'/maintenance/backups/run'",
        "'/maintenance/docker/prune'",
        "'/maintenance/apt/purge'",
        "'/maintenance/journal/vacuum'",
        "/maintenance/stacks/",
        "/jobs?limit=",
        "/jobs/",
        "/files?path=",
        "'/files/folders'",
        "/files/upload?path=",
        "/files/download?path=",
        "method: 'DELETE'",
        "'/commands'",
        "/commands/run",
        "/commands/history?limit=",
    ]
    for needle in expected:
        assert needle in client, f"route absente du client API : {needle}"


def test_types_api_couvrent_les_neuf_ecrans() -> None:
    types = _read("src/api/types.ts")
    for name in (
        "PhysicalDiskDto",
        "PartitionDto",
        "SecurityDto",
        "TaskDto",
        "AuditEntryDto",
        "BackupRepoDto",
        "JobDto",
        "FileEntryDto",
        "CommandCatalogItemDto",
        "CommandRunDto",
    ):
        assert name in types, f"type manquant : {name}"


def test_disques_et_securite_affichent_indisponible() -> None:
    disks = _read(REST_VIEWS["disks"])
    for needle in ("api.getDisks", "Indisponible", "LoadingState", "ErrorState", "EmptyState", "SMART"):
        assert needle in disks, f"DisksView : élément manquant {needle}"
    security = _read(REST_VIEWS["security"])
    for needle in ("api.getSecurity", "Indisponible", "LoadingState", "ErrorState", "EmptyState", "Fail2ban", "UFW"):
        assert needle in security, f"SecurityView : élément manquant {needle}"


def test_sites_taches_audit_sont_en_lecture() -> None:
    sites = _read(REST_VIEWS["sites"])
    for needle in ("api.getSites", "LoadingState", "ErrorState", "EmptyState", "Non configuré"):
        assert needle in sites, f"SitesView : élément manquant {needle}"
    tasks = _read(REST_VIEWS["tasks"])
    for needle in ("api.getTasks", "LoadingState", "ErrorState", "EmptyState", "Indisponible"):
        assert needle in tasks, f"TasksView : élément manquant {needle}"
    audit = _read(REST_VIEWS["audit"])
    for needle in ("api.getAudit", "LoadingState", "ErrorState", "EmptyState"):
        assert needle in audit, f"AuditView : élément manquant {needle}"
    for route, path in ((r, REST_VIEWS[r]) for r in READ_ONLY):
        view = _read(path)
        for forbidden in (
            "postData",
            "putData",
            "deleteData",
            "uploadData",
            "dockerPrune",
            "aptPurge",
            "journalVacuum",
            "updateStack",
            "runBackup",
            "createFolder",
            "uploadFiles",
            "deleteFile",
            "runCommand",
            "ConfirmModal",
        ):
            assert forbidden not in view, f"{route} doit rester en lecture seule : {forbidden}"


def test_sauvegardes_et_maintenance_actions_confirmees() -> None:
    backups = _read(REST_VIEWS["backups"])
    for needle in (
        "api.getBackupRepos",
        "api.getBackupRuns",
        "api.runBackup",
        ".getJob",
        "ConfirmModal",
        "LoadingState",
        "ErrorState",
        "EmptyState",
    ):
        assert needle in backups, f"BackupsView : élément manquant {needle}"
    maintenance = _read(REST_VIEWS["maintenance"])
    for needle in (
        "api.getJobs",
        "api.dockerPrune",
        "api.aptPurge",
        "api.journalVacuum",
        "api.updateStack",
        "api.getDockerStacks",
        "ConfirmModal",
        "LoadingState",
        "ErrorState",
        "EmptyState",
        "stack.updatable",
    ):
        assert needle in maintenance, f"MaintenanceView : élément manquant {needle}"


def test_fichiers_et_commandes_actions_confirmees() -> None:
    files = _read(REST_VIEWS["files"])
    for needle in (
        "api.getFiles",
        "api.createFolder",
        "api.uploadFiles",
        "api.deleteFile",
        "api.downloadFile",
        "ConfirmModal",
        "LoadingState",
        "ErrorState",
        "EmptyState",
    ):
        assert needle in files, f"FilesView : élément manquant {needle}"
    commands = _read(REST_VIEWS["commands"])
    for needle in (
        "api.getCommands",
        "api.getCommandHistory",
        "api.runCommand",
        "ConfirmModal",
        "LoadingState",
        "ErrorState",
        "EmptyState",
    ):
        assert needle in commands, f"CommandsView : élément manquant {needle}"


def test_aucune_donnee_fictive_dans_tout_le_frontend() -> None:
    for path in _all_frontend_sources():
        source = open(path, encoding="utf-8").read()
        for fake in FAKE_VALUES:
            assert fake not in source, f"{os.path.relpath(path, ROOT)} contient une valeur fictive : {fake}"


def test_scripts_root_sans_argument_libre_et_couverts_par_sudoers() -> None:
    scripts_dir = os.path.join(ROOT, "backend", "scripts")
    sudoers = _read("backend/deploy/sudoers.sentinel")
    allowed = [
        "svc-restart.sh",
        "docker-maintenance.sh",
        "backup-run.sh",
        "backup-restore-test.sh",
        "apt-purge.sh",
        "journal-vacuum.sh",
        "ufw-status.sh",
        "fail2ban-status.sh",
        "tailscale-status.sh",
    ]
    for name in allowed:
        path = os.path.join(scripts_dir, name)
        assert os.path.isfile(path), f"script absent : {name}"
        assert os.stat(path).st_mode & stat.S_IXUSR, f"script non exécutable : {name}"
        assert f"/opt/sentinel/scripts/{name}" in sudoers, f"règle sudoers absente : {name}"
        source = open(path, encoding="utf-8").read()
        assert "eval " not in source, f"eval interdit dans {name}"
        assert "sh -c" not in source, f"shell libre interdit dans {name}"
    # Aucune règle sudoers avec joker.
    for line in sudoers.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#"):
            assert "*" not in stripped, f"joker interdit dans sudoers : {stripped}"
