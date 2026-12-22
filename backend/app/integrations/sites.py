"""Sondes des sites hébergés et expiration TLS."""
from __future__ import annotations

import socket
import ssl
import time
from urllib.parse import urlparse

import httpx

from app.config import get_settings


def _tls_days_left(host: str, port: int) -> int | None:
    try:
        context = ssl.create_default_context()
        with socket.create_connection((host, port), timeout=5) as sock:
            with context.wrap_socket(sock, server_hostname=host) as tls_sock:
                cert = tls_sock.getpeercert()
        not_after = cert.get("notAfter")
        if not not_after:
            return None
        expires_at = ssl.cert_time_to_seconds(not_after)
        return int((expires_at - time.time()) // 86400)
    except Exception:
        return None


def _tls_label(days_left: int | None, https: bool) -> str:
    if not https:
        return "Non configuré"
    if days_left is None:
        return "Indisponible"
    if days_left < 0:
        return "Expiré"
    return f"Expire dans {days_left} j"


def probe_site(url: str) -> dict:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return {
            "id": url,
            "domain": url,
            "url": url,
            "status": "unconfigured",
            "status_label": "Non configuré",
            "latency_ms": None,
            "tls_days_left": None,
            "tls_label": _tls_label(None, False),
        }
    host = parsed.hostname
    https = parsed.scheme == "https"
    port = parsed.port or (443 if https else 80)

    latency_ms: float | None = None
    try:
        started = time.monotonic()
        with httpx.Client(timeout=5.0, follow_redirects=False) as client:
            response = client.get(url)
        latency_ms = round((time.monotonic() - started) * 1000, 1)
        online = response.status_code < 500
    except httpx.HTTPError:
        online = False

    days_left = _tls_days_left(host, port) if https else None
    return {
        "id": host,
        "domain": host,
        "url": url,
        "status": "online" if online else "offline",
        "status_label": "En ligne" if online else "Hors ligne",
        "latency_ms": latency_ms,
        "tls_days_left": days_left,
        "tls_label": _tls_label(days_left, https),
    }


def list_sites() -> list[dict]:
    return [probe_site(url) for url in get_settings().monitored_sites_list]
