"""Flux SSE : métriques, journaux, progression des tâches."""
from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db, new_session
from app.deps import AuthContext, require_admin, require_auth
from app.errors import AppError
from app.integrations import docker_proxy, systemd
from app.models import Job
from app.services import jobs as jobs_service
from app.services.metrics import collect_current

router = APIRouter(prefix="/events", tags=["events"])

_SSE_HEADERS = {
    "Cache-Control": "no-cache, no-store",
    "X-Accel-Buffering": "no",
    "Connection": "keep-alive",
}


def sse_format(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def metrics_generator(request: Request, interval: int):
    """Générateur SSE des métriques (une poussée immédiate, puis toutes les N secondes)."""
    while True:
        if await request.is_disconnected():
            return
        yield sse_format("metrics", collect_current())
        await asyncio.sleep(interval)


@router.get("/metrics")
async def metrics_stream(
    request: Request,
    _auth: AuthContext = Depends(require_auth),
) -> StreamingResponse:
    interval = max(1, int(get_settings().metrics_interval_s))
    return StreamingResponse(
        metrics_generator(request, interval),
        media_type="text/event-stream",
        headers=_SSE_HEADERS,
    )


@router.get("/logs")
def logs_stream(
    source: str = Query(pattern="^(journal|docker)$"),
    unit: str | None = Query(default=None, max_length=32),
    container: str | None = Query(default=None, max_length=128),
    tail: int = Query(default=100, ge=0, le=500),
    _auth: AuthContext = Depends(require_admin),
) -> StreamingResponse:
    if source == "journal":
        if not unit:
            raise AppError(422, "VALIDATION_ERROR", "Paramètre unit requis.")
        unit_name = systemd.unit_for(unit)
        lines = systemd.journal_follow(unit_name, tail)
    else:
        if not container:
            raise AppError(422, "VALIDATION_ERROR", "Paramètre container requis.")
        docker_proxy.validate_container_ref(container)
        lines = docker_proxy.stream_logs(container, tail)

    def generator():
        for line in lines:
            yield sse_format("log", {"line": line})

    return StreamingResponse(generator(), media_type="text/event-stream", headers=_SSE_HEADERS)


@router.get("/jobs/{job_id}")
async def job_stream(
    job_id: str,
    _db: DbSession = Depends(get_db),
    _auth: AuthContext = Depends(require_auth),
) -> StreamingResponse:
    check = new_session()
    try:
        exists = check.get(Job, job_id)
        if exists is None:
            raise AppError(404, "NOT_FOUND", "Tâche introuvable.")
    finally:
        check.close()

    async def generator():
        while True:
            db = new_session()
            try:
                job = db.get(Job, job_id)
                if job is None:
                    yield sse_format("error", {"code": "NOT_FOUND"})
                    return
                payload = jobs_service.job_public(job)
            finally:
                db.close()
            yield sse_format("job", payload)
            if payload["status"] in ("success", "failed"):
                return
            await asyncio.sleep(0.5)

    return StreamingResponse(generator(), media_type="text/event-stream", headers=_SSE_HEADERS)
