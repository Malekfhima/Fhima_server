"""Réglages persistés en base (table settings) et réglages de notification."""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.models import Setting
from app.security.crypto import decrypt_secret, encrypt_secret

# Clés internes (les secrets sont stockés chiffrés sous le suffixe _enc)
INTERNAL_DEFAULTS: dict[str, Any] = {
    "telegram_active": False,
    "telegram_chat_id": "",
    "telegram_token_enc": "",
    "discord_webhook_enc": "",
    "smtp_recipient": "",
    "smtp_password_enc": "",
    "restore_test_max_days": 7,
    "quiet_start": "22:00",
    "quiet_end": "07:00",
    "always_notify_critical": True,
}


def get_all(db: DbSession) -> dict[str, Any]:
    merged = dict(INTERNAL_DEFAULTS)
    settings = get_settings()
    merged.setdefault("disk_alert_threshold", int(settings.alert_disk_pct))
    merged.setdefault("ram_alert_threshold", int(settings.alert_ram_pct))
    for row in db.query(Setting).all():
        merged[row.key] = row.value_json
    return merged


def get_value(db: DbSession, key: str) -> Any:
    row = db.get(Setting, key)
    if row is not None:
        return row.value_json
    settings = get_settings()
    if key == "disk_alert_threshold":
        return int(settings.alert_disk_pct)
    if key == "ram_alert_threshold":
        return int(settings.alert_ram_pct)
    return INTERNAL_DEFAULTS.get(key)


def set_value(db: DbSession, key: str, value: Any) -> None:
    row = db.get(Setting, key)
    if row is None:
        db.add(Setting(key=key, value_json=value))
    else:
        row.value_json = value


def public_notifications(db: DbSession) -> dict[str, Any]:
    """Vue publique : aucun secret, seulement des indicateurs « configuré »."""
    data = get_all(db)
    settings = get_settings()
    telegram_token = decrypt_secret(data.get("telegram_token_enc", "")) or settings.telegram_bot_token
    smtp_password = decrypt_secret(data.get("smtp_password_enc", "")) or settings.smtp_password
    return {
        "telegram_active": bool(data.get("telegram_active", False)),
        "telegram_chat_id": data.get("telegram_chat_id", "") or "",
        "telegram_configured": bool(telegram_token),
        "discord_configured": bool(decrypt_secret(data.get("discord_webhook_enc", ""))),
        "email_configured": bool(settings.smtp_host and smtp_password and data.get("smtp_recipient")),
        "smtp_recipient": data.get("smtp_recipient", "") or "",
        "disk_alert_threshold": int(data.get("disk_alert_threshold", settings.alert_disk_pct)),
        "ram_alert_threshold": int(data.get("ram_alert_threshold", settings.alert_ram_pct)),
        "restore_test_max_days": int(data.get("restore_test_max_days", 7)),
        "quiet_start": data.get("quiet_start", "22:00"),
        "quiet_end": data.get("quiet_end", "07:00"),
        "always_notify_critical": bool(data.get("always_notify_critical", True)),
    }


def update_notifications(db: DbSession, payload: Any) -> None:
    fields = payload.model_dump(exclude_unset=True)
    secret_fields = {
        "telegram_token": "telegram_token_enc",
        "discord_webhook": "discord_webhook_enc",
        "smtp_password": "smtp_password_enc",
    }
    for name, value in fields.items():
        if value is None:
            continue
        if name in secret_fields:
            # "" efface le secret ; une valeur non vide le remplace (chiffré).
            set_value(db, secret_fields[name], encrypt_secret(value) if value else "")
        else:
            set_value(db, name, value)
    db.commit()
