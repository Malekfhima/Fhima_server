"""Application FastAPI : assemblage des routeurs, en-têtes, tâches de fond."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.config import get_settings
from app.db import configure, new_session
from app.deps import require_auth
from app.errors import register_exception_handlers
from app.routers import (
    alerts,
    audit,
    auth,
    backups,
    commands,
    databases,
    docker,
    events,
    files,
    health,
    jobs,
    maintenance,
    metrics,
    security,
    services,
    sessions,
    sites,
    storage,
    tasks,
    updates,
    users,
)
from app.routers import settings as settings_router
from app.services import alerts_engine
from app.services import jobs as jobs_service
from app.services import metrics as metrics_service

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

logger = logging.getLogger("sentinel")

API_PREFIX = "/api/v1"

_DOCS_HTML = """<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>Sentinel Ubuntu — API</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({url: "/api/v1/openapi.json", dom_id: "#swagger-ui"});
  </script>
</body>
</html>
"""


def _recover_jobs() -> None:
    db = new_session()
    try:
        count = jobs_service.recover_interrupted(db)
        if count:
            logger.warning("%d tâche(s) interrompue(s) par le redémarrage", count)
    except SQLAlchemyError:
        # Base non migrée : le démarrage continue, /health signale l'état réel.
        logger.exception("Nettoyage des tâches interrompues impossible")
        db.rollback()
    finally:
        db.close()


def create_app() -> FastAPI:
    settings = get_settings()
    if settings.app_env == "production":
        secret = settings.app_secret_key
        if secret.startswith("dev-only") or len(secret) < 32:
            raise RuntimeError(
                "APP_SECRET_KEY doit être définie en production (32 caractères minimum)."
            )

    configure(settings.database_url)
    running_threads: list = []

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        _recover_jobs()
        threads: list = []
        if settings.collector_enabled:
            collector = metrics_service.Collector()
            collector.start()
            threads.append(collector)
        if settings.alerts_enabled:
            alerts_loop = alerts_engine.AlertsLoop()
            alerts_loop.start()
            threads.append(alerts_loop)
        if settings.heartbeat_enabled and settings.heartbeat_url:
            heartbeat = alerts_engine.HeartbeatLoop()
            heartbeat.start()
            threads.append(heartbeat)
        running_threads[:] = threads
        try:
            yield
        finally:
            for thread in threads:
                thread.stop()
            for thread in threads:
                thread.join(timeout=3)
            running_threads.clear()

    app = FastAPI(
        title="Sentinel Ubuntu API",
        version=settings.app_version,
        description="API du dashboard d'administration d'un serveur Ubuntu auto-hébergé.",
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    routers = (
        auth,
        health,
        metrics,
        events,
        docker,
        databases,
        jobs,
        services,
        maintenance,
        backups,
        updates,
        storage,
        security,
        sites,
        tasks,
        files,
        commands,
        alerts,
        settings_router,
        audit,
        users,
        sessions,
    )
    for module in routers:
        app.include_router(module.router, prefix=API_PREFIX)

    @app.get(f"{API_PREFIX}/openapi.json", include_in_schema=False, dependencies=[Depends(require_auth)])
    def openapi_schema() -> JSONResponse:
        return JSONResponse(app.openapi())

    @app.get(f"{API_PREFIX}/docs", include_in_schema=False, dependencies=[Depends(require_auth)])
    def docs_page() -> HTMLResponse:
        return HTMLResponse(_DOCS_HTML)

    return app


app = create_app()
