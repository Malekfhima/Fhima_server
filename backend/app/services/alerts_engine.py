"""Moteur d'alertes : seuils disque/RAM, service arrêté, silence, heartbeat."""
from __future__ import annotations

import logging
import threading
from datetime import datetime, time as dt_time, timedelta, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.errors import AppError
from app.integrations import notify, systemd
from app.models import Alert
from app.services import backups as backups_service
from app.services import settings_store
from app.services.metrics import collect_current
from app.utils import utcnow

logger = logging.getLogger("sentinel.alerts")

QUIET_EXEMPT_SEVERITIES = ("error",)


def _parse_hhmm(value: str, default: dt_time) -> dt_time:
    try:
        hour, minute = str(value).split(":", 1)
        return dt_time(int(hour), int(minute))
    except (ValueError, TypeError):
        return default


def in_quiet_hours(values: dict, now_local: datetime | None = None) -> bool:
    start = _parse_hhmm(values.get("quiet_start", "22:00"), dt_time(22, 0))
    end = _parse_hhmm(values.get("quiet_end", "07:00"), dt_time(7, 0))
    if start == end:
        return False
    current = (now_local or datetime.now()).time()
    if start < end:
        return start <= current < end
    return current >= start or current < end


def should_notify(db: DbSession, severity: str, now_local: datetime | None = None) -> bool:
    values = settings_store.get_all(db)
    if not in_quiet_hours(values, now_local):
        return True
    if severity in QUIET_EXEMPT_SEVERITIES and values.get("always_notify_critical", True):
        return True
    return False


def default_snapshot(db: DbSession | None = None) -> dict:
    current = collect_current()
    services: list[dict] = []
    for name in systemd.allowed_services():
        try:
            status = systemd.service_status(name)
            services.append({"name": name, "active": status["status"] == "active"})
        except AppError:
            continue
    return {
        "partitions": current["partitions"],
        "ram_pct": current["memory"]["ram_pct"],
        "services": services,
        "backups": backups_service.backup_entries(db) if db is not None else [],
    }


def _parse_iso(value: object) -> datetime | None:
    if isinstance(value, datetime):
        return value.replace(tzinfo=None) if value.tzinfo else value
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc).replace(tzinfo=None)
    except ValueError:
        return None


def evaluate(
    db: DbSession,
    snapshot: dict | None = None,
    now_local: datetime | None = None,
    notify_enabled: bool = True,
) -> list[Alert]:
    """Évalue les conditions, crée/résout les alertes et notifie les nouvelles."""
    snapshot = snapshot if snapshot is not None else default_snapshot(db)
    values = settings_store.get_all(db)
    disk_threshold = float(values.get("disk_alert_threshold", 85))
    ram_threshold = float(values.get("ram_alert_threshold", 90))

    conditions: list[tuple[str, str, str, str, str, bool]] = []

    for part in snapshot.get("partitions", []) or []:
        pct = part.get("used_pct")
        mount = part.get("mount", "?")
        if pct is None:
            continue
        conditions.append(
            (
                f"disk:{mount}",
                "warning",
                f"Disque {mount} presque plein",
                f"Occupation {float(pct):.1f} % (seuil {disk_threshold:.0f} %).",
                "disk",
                float(pct) > disk_threshold,
            )
        )

    ram_pct = snapshot.get("ram_pct")
    if ram_pct is not None:
        conditions.append(
            (
                "ram",
                "warning",
                "Mémoire RAM élevée",
                f"Utilisation {float(ram_pct):.1f} % (seuil {ram_threshold:.0f} %).",
                "memory",
                float(ram_pct) > ram_threshold,
            )
        )

    for service in snapshot.get("services", []) or []:
        name = service.get("name")
        if not name:
            continue
        is_active = bool(service.get("active"))
        conditions.append(
            (
                f"service:{name}",
                "error",
                f"Service {name} arrêté",
                f"Le service {name} n'est pas actif.",
                "service",
                not is_active,
            )
        )

    now = utcnow()
    # Alerte de sauvegarde : uniquement si le snapshot fournit les dépôts
    # (les tests unitaires qui passent un snapshot partiel gardent leur périmètre).
    if "backups" in snapshot:
        for item in snapshot.get("backups") or []:
            name = item.get("name")
            if not name:
                continue
            last_success = _parse_iso(item.get("last_success"))
            stale = last_success is None or (now - last_success) > timedelta(
                hours=backups_service.BACKUP_STALE_HOURS
            )
            if last_success is None:
                description = (
                    f"Aucune sauvegarde réussie enregistrée pour {name}. "
                    f"Dernière réussite attendue depuis moins de {backups_service.BACKUP_STALE_HOURS} heures."
                )
            else:
                description = (
                    f"La dernière sauvegarde réussie de {name} date de plus de "
                    f"{backups_service.BACKUP_STALE_HOURS} heures."
                )
            conditions.append(
                (
                    f"backup:{name}",
                    "warning",
                    f"Sauvegarde {name} en retard",
                    description,
                    "backup",
                    stale,
                )
            )
    created: list[Alert] = []
    for code, severity, title, description, source, is_active in conditions:
        existing = db.scalar(select(Alert).where(Alert.code == code, Alert.active.is_(True)))
        if is_active and existing is None:
            alert = Alert(
                code=code,
                severity=severity,
                title=title,
                description=description,
                source=source,
                active=True,
            )
            db.add(alert)
            db.flush()
            created.append(alert)
        elif not is_active and existing is not None:
            existing.active = False
            existing.resolved_at = now
        elif is_active and existing is not None:
            existing.description = description
    db.commit()

    if notify_enabled:
        for alert in created:
            if not should_notify(db, alert.severity, now_local):
                continue
            try:
                notify.broadcast(db, alert.title, alert.description, critical=alert.severity == "error")
            except Exception:
                logger.exception("Échec d'envoi de notification pour %s", alert.code)
    return created


def alert_public(alert: Alert) -> dict:
    from app.utils import iso

    return {
        "id": str(alert.id),
        "code": alert.code,
        "severity": alert.severity,
        "title": alert.title,
        "description": alert.description,
        "timestamp": iso(alert.created_at),
        "created_at": iso(alert.created_at),
        "source": alert.source,
        "acknowledged": alert.acked_at is not None,
        "acked_at": iso(alert.acked_at),
    }


class AlertsLoop(threading.Thread):
    def __init__(self) -> None:
        super().__init__(daemon=True, name="alerts-loop")
        self._stop_event = threading.Event()

    def stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:  # pragma: no cover - boucle de fond
        from app.db import new_session

        while not self._stop_event.wait(30):
            db = new_session()
            try:
                evaluate(db)
            except Exception:
                logger.exception("Échec de l'évaluation des alertes")
                db.rollback()
            finally:
                db.close()


def heartbeat_once() -> bool:
    """Signal périodique vers une surveillance externe. Ne lève jamais."""
    url = get_settings().heartbeat_url
    if not url:
        return False
    try:
        response = httpx.get(url, timeout=10.0)
        return response.status_code < 400
    except httpx.HTTPError:
        return False


class HeartbeatLoop(threading.Thread):
    def __init__(self) -> None:
        super().__init__(daemon=True, name="heartbeat-loop")
        self._stop_event = threading.Event()

    def stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:  # pragma: no cover - boucle de fond
        interval = max(10, int(get_settings().heartbeat_interval_s))
        while not self._stop_event.wait(interval):
            heartbeat_once()
