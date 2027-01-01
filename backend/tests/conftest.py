"""Configuration commune des tests : base temporaire, admin, nettoyage d'état."""
from __future__ import annotations

import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

# --- Environnement AVANT tout import de l'application ---
_TEST_ROOT = Path(tempfile.mkdtemp(prefix="sentinel-tests-"))
_UPLOADS = _TEST_ROOT / "uploads"
_UPLOADS.mkdir(parents=True, exist_ok=True)

ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "Correct-Horse-Battery-9"

os.environ.update(
    {
        "APP_ENV": "test",
        "APP_SECRET_KEY": "test-secret-key-0123456789abcdef0123456789",
        "DATABASE_URL": f"sqlite:///{(_TEST_ROOT / 'test.db').as_posix()}",
        "COOKIE_SECURE": "false",
        "ENABLE_SUDO": "false",
        "COLLECTOR_ENABLED": "false",
        "ALERTS_ENABLED": "false",
        "HEARTBEAT_ENABLED": "false",
        "HEARTBEAT_URL": "",
        "JOBS_SYNC": "true",
        "UPLOADS_ROOT": str(_UPLOADS),
        "MAX_UPLOAD_MB": "1",
        "UPLOADS_QUOTA_GB": "1",
        "ALLOWED_STACKS": "immich,traefik",
        "ALLOWED_SERVICES": "ssh,docker,tailscaled,ufw",
        "ALLOWED_PARTITIONS": "/,/var/lib/docker,/mnt/nas-data",
        "MONITORED_SITES": "https://a.example,https://b.example",
        "BACKUP_REPOS": "restic-nas,b2-offsite",
        "METRICS_INTERVAL_S": "5",
        "SCRIPTS_DIR": str(Path(__file__).resolve().parent.parent / "scripts"),
    }
)

# Permet « import app... » depuis backend/ quel que soit le répertoire d'appel.
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

from app.integrations import apt  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.db import configure, get_engine, new_session  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402
from app.models import (  # noqa: E402
    Alert,
    AuditLog,
    BackupCode,
    BackupRun,
    Base,
    CommandRun,
    Job,
    LoginAttempt,
    MetricRollup,
    MetricSample,
    Session,
    Setting,
    User,
)
from app.security.passwords import hash_password  # noqa: E402

configure(os.environ["DATABASE_URL"])
Base.metadata.create_all(get_engine())

_ADMIN_HASH = hash_password(ADMIN_PASSWORD)
_setup_db = new_session()
try:
    _admin = _setup_db.query(User).filter_by(username=ADMIN_USERNAME).first()
    if _admin is None:
        _admin = User(username=ADMIN_USERNAME, password_hash=_ADMIN_HASH)
        _setup_db.add(_admin)
        _setup_db.commit()
finally:
    _setup_db.close()

_RESET_MODELS = (
    LoginAttempt,
    Alert,
    Job,
    BackupRun,
    CommandRun,
    MetricSample,
    MetricRollup,
    Setting,
    BackupCode,
    Session,
    AuditLog,
)


@pytest.fixture(autouse=True)
def reset_state():
    """Réinitialise la base et le dossier d'uploads avant chaque test."""
    apt._cache = None
    db = new_session()
    try:
        for model in _RESET_MODELS:
            db.query(model).delete()
        db.query(User).filter(User.username != ADMIN_USERNAME).delete()
        user = db.query(User).filter_by(username=ADMIN_USERNAME).one()
        user.password_hash = _ADMIN_HASH
        user.role = "admin"
        user.is_active = True
        user.totp_enabled = False
        user.totp_secret = None
        user.totp_last_counter = None
        db.commit()
    finally:
        db.close()

    for child in _UPLOADS.iterdir():
        if child.is_dir() and not child.is_symlink():
            shutil.rmtree(child, ignore_errors=True)
        else:
            child.unlink(missing_ok=True)
    _UPLOADS.mkdir(parents=True, exist_ok=True)
    yield


@pytest.fixture
def settings():
    return get_settings()


@pytest.fixture
def client():
    with TestClient(fastapi_app) as test_client:
        yield test_client


@pytest.fixture
def auth(client):
    """Client connecté + jeton CSRF."""
    response = client.post(
        "/api/v1/auth/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
    )
    assert response.status_code == 200, response.text
    token = response.json()["data"]["csrf_token"]
    return {"client": client, "csrf": token, "headers": {"X-CSRF-Token": token}}


@pytest.fixture
def db():
    session = new_session()
    try:
        yield session
    finally:
        session.close()
