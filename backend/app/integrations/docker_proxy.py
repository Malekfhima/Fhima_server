"""Client du proxy Docker (docker-socket-proxy). Lecture + start/stop/restart uniquement."""
from __future__ import annotations

import re

import httpx

from app.config import get_settings
from app.errors import AppError

CONTAINER_REF_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$")
ALLOWED_ACTIONS = ("start", "stop", "restart")


def validate_container_ref(ref: str) -> str:
    if not isinstance(ref, str) or not CONTAINER_REF_RE.match(ref) or ".." in ref:
        raise AppError(422, "VALIDATION_ERROR", "Référence de conteneur invalide.")
    return ref


def _request(method: str, path: str, params: dict | None = None, timeout: float = 10.0) -> httpx.Response:
    base_url = get_settings().docker_proxy_url
    try:
        with httpx.Client(base_url=base_url, timeout=timeout) as client:
            response = client.request(method, path, params=params)
    except httpx.HTTPError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Proxy Docker injoignable.") from exc

    if response.status_code == 404:
        raise AppError(404, "NOT_FOUND", "Conteneur introuvable.")
    if response.status_code == 304:
        return response
    if response.status_code == 403:
        raise AppError(403, "FORBIDDEN", "Action refusée par le proxy Docker.")
    if response.status_code in (400, 409):
        raise AppError(409, "CONFLICT", "Action refusée par Docker.")
    if response.status_code >= 400:
        raise AppError(
            502, "SOURCE_UNAVAILABLE", f"Erreur du proxy Docker ({response.status_code})."
        )
    return response


def list_containers() -> list[dict]:
    response = _request("GET", "/containers/json", params={"all": "1"})
    try:
        data = response.json()
    except ValueError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Réponse Docker illisible.") from exc
    return data if isinstance(data, list) else []


def inspect_container(ref: str) -> dict:
    return _request("GET", f"/containers/{validate_container_ref(ref)}/json").json()


def compute_cpu_pct(stats: dict) -> float:
    try:
        cpu = stats.get("cpu_stats") or {}
        pre = stats.get("precpu_stats") or {}
        cpu_delta = float(cpu["cpu_usage"]["total_usage"]) - float(
            pre.get("cpu_usage", {}).get("total_usage", 0)
        )
        system_delta = float(cpu.get("system_cpu_usage", 0) or 0) - float(
            pre.get("system_cpu_usage", 0) or 0
        )
        online = cpu.get("online_cpus") or len(cpu["cpu_usage"].get("percpu_usage") or [1])
        if cpu_delta <= 0 or system_delta <= 0 or not online:
            return 0.0
        return round((cpu_delta / system_delta) * float(online) * 100.0, 1)
    except (KeyError, TypeError, ValueError):
        return 0.0


def compute_memory(stats: dict) -> tuple[int, int]:
    try:
        memory = stats.get("memory_stats") or {}
        usage = int(memory.get("usage") or 0)
        detail = memory.get("stats") or {}
        cache = int(detail.get("inactive_file") or detail.get("cache") or 0)
        used = max(0, usage - cache)
        limit = int(memory.get("limit") or 0)
        return used, limit
    except (TypeError, ValueError):
        return 0, 0


def container_stats(ref: str) -> dict:
    response = _request(
        "GET", f"/containers/{validate_container_ref(ref)}/stats", params={"stream": "false"}
    )
    data = response.json()
    used, limit = compute_memory(data)
    return {"cpu_pct": compute_cpu_pct(data), "mem_used_bytes": used, "mem_limit_bytes": limit}


def demux_logs(data: bytes) -> str:
    """Décode le flux de logs Docker (en-tête 8 octets) ou du texte brut."""
    chunks: list[str] = []
    index = 0
    framed = False
    total = len(data)
    while index + 8 <= total:
        stream = data[index]
        if stream not in (0, 1, 2):
            break
        size = int.from_bytes(data[index + 4 : index + 8], "big")
        if index + 8 + size > total:
            break
        chunks.append(data[index + 8 : index + 8 + size].decode("utf-8", "replace"))
        framed = True
        index += 8 + size
    if framed:
        return "".join(chunks)
    return data.decode("utf-8", "replace")


def container_logs(ref: str, tail: int = 100) -> str:
    tail = max(1, min(int(tail), 1000))
    response = _request(
        "GET",
        f"/containers/{validate_container_ref(ref)}/logs",
        params={"stdout": "1", "stderr": "1", "tail": str(tail), "timestamps": "0"},
    )
    return demux_logs(response.content)


def container_action(ref: str, action: str) -> None:
    if action not in ALLOWED_ACTIONS:
        raise AppError(422, "VALIDATION_ERROR", "Action Docker non autorisée.")
    _request("POST", f"/containers/{validate_container_ref(ref)}/{action}", timeout=30.0)


def stream_logs(ref: str, tail: int = 50):
    """Générateur de lignes de logs suivies (utilisé pour le flux SSE)."""
    tail = max(0, min(int(tail), 500))
    settings = get_settings()
    ref = validate_container_ref(ref)
    url = f"{settings.docker_proxy_url}/containers/{ref}/logs"
    try:
        with httpx.Client(timeout=httpx.Timeout(10.0, read=None)) as client:
            with client.stream(
                "GET",
                url,
                params={"stdout": "1", "stderr": "1", "follow": "1", "tail": str(tail), "timestamps": "0"},
            ) as response:
                if response.status_code >= 400:
                    return
                for chunk in response.iter_bytes():
                    text = demux_logs(chunk)
                    for line in text.splitlines():
                        if line.strip():
                            yield line
    except httpx.HTTPError:
        return
