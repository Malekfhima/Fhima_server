"""Tests statiques du branchement des écrans Docker, Services, Alertes, Mises à jour et Paramètres.

Ces tests lisent les sources du frontend et vérifient les contrats attendus :
routes utilisées, confirmation avant arrêt/redémarrage, états chargement/erreur/vide
et absence de données fictives dans les écrans branchés.
"""
from __future__ import annotations

import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

CONNECTED_VIEWS = {
    "docker": "src/components/views/DockerView.tsx",
    "services": "src/components/views/ServicesView.tsx",
    "alerts": "src/components/views/AlertsView.tsx",
    "updates": "src/components/views/UpdatesView.tsx",
    "settings": "src/components/views/SettingsView.tsx",
}

# Valeurs fictives de initialState.ts qui ne doivent plus apparaître dans ces écrans.
FAKE_VALUES = [
    "immich-machine-learning",
    "immich-server",
    "519082314",
    "ubuntu-home-srv01",
    "6.8.0-50-generic",
    "bridge_media",
    "Docker Engine 27.3.1",
    "il y a 2 h",
    "alert-immich",
    "alert-docker-disk",
]


def _read(path: str) -> str:
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def test_les_cinq_ecrans_sont_declares_branches() -> None:
    app = _read("src/App.tsx")
    for route in CONNECTED_VIEWS:
        assert (f"effectiveRoute === '{route}'" in app or f"activeRoute === '{route}'" in app), f"{route} absent du rendu App.tsx"
    assert not os.path.exists(os.path.join(ROOT, "src/components/DemoDataBanner.tsx")), (
        "DemoDataBanner doit être supprimé"
    )
    assert not os.path.exists(os.path.join(ROOT, "src/data/initialState.ts")), (
        "initialState.ts doit être supprimé"
    )


def test_les_cinq_ecrans_sont_rendus_par_app() -> None:
    app = _read("src/App.tsx")
    for component in ("DockerView", "ServicesView", "AlertsView", "UpdatesView", "SettingsView"):
        assert f"<{component}" in app, f"{component} n'est pas rendu dans App.tsx"
    assert "DemoDataBanner" not in app
    assert "navCounts.alerts" in app


def test_client_expose_les_routes_des_cinq_ecrans() -> None:
    client = _read("src/api/client.ts")
    expected = [
        "'/docker/stacks'",
        "/docker/containers/",
        "/logs?tail=",
        "'/services'",
        "/restart",
        "/logs?lines=",
        "/alerts?include_acknowledged=",
        "/ack",
        "'/settings/notifications'",
        "'/settings/notifications/test'",
        "method: 'PUT'",
        "X-CSRF-Token",
    ]
    for needle in expected:
        assert needle in client, f"route absente du client API : {needle}"


def test_docker_liste_par_stack_agit_et_affiche_les_journaux() -> None:
    view = _read(CONNECTED_VIEWS["docker"])
    for needle in (
        "api.getDockerStacks",
        "api.dockerContainerAction",
        "api.getDockerLogs",
        "ConfirmModal",
        "stack.name",
        "LoadingState",
        "ErrorState",
        "EmptyState",
        "!c.allowed",
    ):
        assert needle in view, f"DockerView : élément manquant {needle}"


def test_services_etat_redemarrage_confirme_et_journaux() -> None:
    view = _read(CONNECTED_VIEWS["services"])
    for needle in (
        "api.getServices",
        "api.restartService",
        "api.getServiceLogs",
        "ConfirmModal",
        "LoadingState",
        "ErrorState",
        "EmptyState",
        "isUnavailable",
    ):
        assert needle in view, f"ServicesView : élément manquant {needle}"


def test_alertes_liste_et_acquittement() -> None:
    view = _read(CONNECTED_VIEWS["alerts"])
    for needle in (
        "api.getAlertsWithHistory",
        "api.acknowledgeAlert",
        "LoadingState",
        "ErrorState",
        "EmptyState",
    ):
        assert needle in view, f"AlertsView : élément manquant {needle}"
    # Les actions fictives sans route (redémarrage immich, nettoyage docker) sont retirées.
    assert "restart-immich" not in view
    assert "clean-docker" not in view


def test_mises_a_jour_consultation_seule() -> None:
    view = _read(CONNECTED_VIEWS["updates"])
    for needle in (
        "api.getUpdates",
        "LoadingState",
        "ErrorState",
        "EmptyState",
        "summary.count",
        "summary.security_count",
        "summary.reboot_required",
    ):
        assert needle in view, f"UpdatesView : élément manquant {needle}"
    # Aucune action d'écriture ni de redémarrage.
    for forbidden in ("postData", "putData", "restartService", "dockerContainerAction"):
        assert forbidden not in view, f"UpdatesView ne doit pas appeler {forbidden}"


def test_parametres_lecture_enregistrement_et_test() -> None:
    view = _read(CONNECTED_VIEWS["settings"])
    for needle in (
        "api.getNotificationSettings",
        "api.saveNotificationSettings",
        "api.testNotification",
        "telegram_token",
        "discord_webhook",
        "smtp_password",
        "LoadingState",
        "ErrorState",
        "disabled={testDisabledReason",
    ):
        assert needle in view, f"SettingsView : élément manquant {needle}"


def test_aucune_donnee_fictive_dans_les_ecrans_branches() -> None:
    for route, path in CONNECTED_VIEWS.items():
        view = _read(path)
        assert "INITIAL_STATE" not in view, f"{route} importe encore les données fictives"
        assert "DemoDataBanner" not in view, f"{route} importe encore le bandeau"
        assert "initialState" not in view, f"{route} importe encore initialState"
        for fake in FAKE_VALUES:
            assert fake not in view, f"{route} contient une valeur fictive : {fake}"


def test_etats_chargement_erreur_vide_et_confirmation() -> None:
    for route in ("docker", "services", "alerts", "updates", "settings"):
        view = _read(CONNECTED_VIEWS[route])
        assert "LoadingState" in view, f"{route} : état chargement absent"
        assert "ErrorState" in view, f"{route} : état erreur absent"
        assert "EmptyState" in view or route == "settings", f"{route} : état vide absent"
    for route in ("docker", "services"):
        view = _read(CONNECTED_VIEWS[route])
        assert "ConfirmModal" in view, f"{route} : confirmation absente"
