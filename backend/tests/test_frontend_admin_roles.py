"""Tests statiques : écran Utilisateurs, rôles, TOTP, sauvegardes et commandes."""
from __future__ import annotations

import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _read(path: str) -> str:
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def test_ecran_utilisateurs_et_routes_admin():
    app = _read("src/App.tsx")
    layout = _read("src/components/Layout.tsx")
    users = _read("src/components/views/UsersView.tsx")
    client = _read("src/api/client.ts")
    types = _read("src/api/types.ts")

    for needle in (
        "UsersView",
        "effectiveRoute === 'users'",
        "ADMIN_ROUTES",
        "session?.role === 'admin'",
        "role={session.role}",
    ):
        assert needle in app, f"App.tsx : {needle} manquant"
    assert "adminOnly" in layout
    assert "Lecture seule" in layout
    assert "Utilisateurs" in layout

    for needle in (
        "api.getUsers",
        "api.createUser",
        "api.updateUser",
        "api.resetUserPassword",
        "api.deleteUser",
        "ConfirmModal",
        "role_label",
    ):
        assert needle in users, f"UsersView : {needle} manquant"
    assert "admin" in users and "readonly" in users

    for needle in (
        "getUsers",
        "createUser",
        "updateUser",
        "resetUserPassword",
        "deleteUser",
        "'/users'",
        "method: 'DELETE'",
        "method: 'PATCH'",
        "reset-password",
        "setupTotp",
        "confirmTotp",
        "/auth/totp/setup",
        "/auth/totp/confirm",
    ):
        assert needle in client, f"client.ts : {needle} manquant"

    for name in ("UserDto", "UserCreateRequest", "UserUpdateRequest", "TotpSetupDto"):
        assert name in types, f"types.ts : {name} manquant"


def test_totp_activable_depuis_interface():
    settings = _read("src/components/views/SettingsView.tsx")
    for needle in (
        "api.me",
        "api.setupTotp",
        "api.confirmTotp",
        "Activer TOTP",
        "Confirmer TOTP",
        "backup_codes",
        "TotpCard",
    ):
        assert needle in settings, f"SettingsView : {needle} manquant"


def test_actions_masquees_ou_desactivees_en_lecture_seule():
    checks = {
        "src/components/views/DockerView.tsx": ["isAdmin", "Réservé à un administrateur"],
        "src/components/views/ServicesView.tsx": ["isAdmin", "Réservé à un administrateur"],
        "src/components/views/AlertsView.tsx": ["isAdmin", "Acquitter"],
        "src/components/views/MaintenanceView.tsx": ["isAdmin", "Réservé à un administrateur"],
        "src/components/views/BackupsView.tsx": ["isAdmin", "Lancer une sauvegarde"],
        "src/components/views/SettingsView.tsx": ["isAdmin", "Réservé à un administrateur", "lecture seule"],
    }
    for path, needles in checks.items():
        source = _read(path)
        for needle in needles:
            assert needle in source, f"{path} : {needle} manquant"


def test_sauvegardes_affichent_non_configure_et_inaccessible():
    backups = _read("src/components/views/BackupsView.tsx")
    for needle in (
        "api.getBackupReposWithMeta",
        "repoMeta",
        "Non configuré",
        "Dépôt inaccessible",
        "unreachable",
        "repoMeta?.reason",
    ):
        assert needle in backups, f"BackupsView : {needle} manquant"


def test_commandes_saisie_libre_validee_dans_l_interface():
    commands = _read("src/components/views/CommandsView.tsx")
    types = _read("src/api/types.ts")
    assert "param.pattern" in commands
    assert "param.max_length" in commands
    assert "saisie libre" in commands.lower()
    assert "pattern?: string" in types
    assert "max_length?: number" in types
