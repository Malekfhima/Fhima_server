"""Petites fonctions utilitaires partagées."""
from __future__ import annotations

from datetime import datetime, timezone


def utcnow() -> datetime:
    """Date-heure UTC sans fuseau (stockage SQLite homogène)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(dt: datetime | None) -> str | None:
    """Formate une date naïve UTC en ISO 8601 avec suffixe Z."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt.isoformat(timespec="seconds") + "Z"


def human_size(num_bytes: int | float | None) -> str:
    if num_bytes is None:
        return "—"
    value = float(num_bytes)
    for unit in ("o", "Ko", "Mo", "Go", "To"):
        if abs(value) < 1024 or unit == "To":
            text = f"{value:.0f} {unit}" if unit == "o" else f"{value:.1f} {unit}"
            return text.replace(".", ",")
        value /= 1024
    raise AssertionError("unité non atteinte")


def human_duration(seconds: int | float | None) -> str:
    if seconds is None:
        return "—"
    if 0 < seconds < 1:
        return "< 1 s"
    seconds = int(seconds)
    if seconds < 60:
        return f"{seconds} s"
    days, rest = divmod(seconds, 86400)
    hours, rest = divmod(rest, 3600)
    minutes = rest // 60
    if days:
        return f"{days} j {hours} h {minutes} min"
    if hours:
        return f"{hours} h {minutes} min"
    return f"{minutes} min"
