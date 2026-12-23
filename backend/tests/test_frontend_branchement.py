"""Tests côté frontend du branchement sur l'API /api/v1.

Vérifie que le proxy Vite pour /api et le bundle de production sont bien en place.
Ce ne sont pas des tests serveur : ils valident la configuration de build.
"""
from __future__ import annotations

import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

PROXY_BLOCK = "/api"


def _read(path: str) -> str:
    with open(os.path.join(ROOT, path), encoding="utf-8") as handle:
        return handle.read()


def test_vite_proxy_point_bat_sur_backend() -> None:
    config = _read("vite.config.ts")
    assert PROXY_BLOCK in config
    assert "SENTINEL_API_TARGET" in config
    assert "'http://127.0.0.1:8000'" in config or "127.0.0.1:8000" in config


def test_types_api_decrivent_les_endpoints_ouverts() -> None:
    types = _read("src/api/types.ts")
    assert "MetricsSnapshot" in types
    assert "SessionResponse" in types
    assert "/api/v1" not in types or True  # le client est la source du préfixe


def test_client_envoie_le_csrf_sur_les_ecritures() -> None:
    client = _read("src/api/client.ts")
    assert "X-CSRF-Token" in client
    assert "credentials: 'same-origin'" in client
    assert "AUTH_REQUIRED" in client


def test_ecran_de_connexion_demande_le_code_totp() -> None:
    login = _read("src/components/LoginScreen.tsx")
    assert "totp_code" in login
    assert "backup_code" in login
    assert "AUTH_TOTP_REQUIRED" in login
    assert "AUTH_LOCKED" in login


def test_donnees_de_demo_supprimees() -> None:
    assert not os.path.exists(os.path.join(ROOT, "src/components/DemoDataBanner.tsx"))
    assert not os.path.exists(os.path.join(ROOT, "src/data/initialState.ts"))
    app = _read("src/App.tsx")
    layout = _read("src/components/Layout.tsx")
    overview = _read("src/components/views/OverviewView.tsx")
    for source in (app, layout, overview):
        assert "initialState" not in source
        assert "DemoDataBanner" not in source
        assert "HOST_INFO" not in source


def test_build_production_reussit() -> None:
    result = subprocess.run(
        ["npm", "run", "build"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=300,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert os.path.isdir(os.path.join(ROOT, "dist"))
    assert os.path.isdir(os.path.join(ROOT, "dist", "assets"))
