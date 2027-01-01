from __future__ import annotations

from pydantic import BaseModel, Field


class NotificationSettingsUpdate(BaseModel):
    """Champs absents = inchangés. Champs secrets en écriture seule."""

    telegram_active: bool | None = None
    telegram_chat_id: str | None = Field(default=None, max_length=64)
    telegram_token: str | None = Field(default=None, max_length=256)
    discord_webhook: str | None = Field(default=None, max_length=512)
    smtp_recipient: str | None = Field(default=None, max_length=256)
    smtp_password: str | None = Field(default=None, max_length=256)
    disk_alert_threshold: int | None = Field(default=None, ge=50, le=99)
    ram_alert_threshold: int | None = Field(default=None, ge=50, le=99)
    restore_test_max_days: int | None = Field(default=None, ge=1, le=365)
    quiet_start: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    quiet_end: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    always_notify_critical: bool | None = None


class NotificationTestRequest(BaseModel):
    channel: str = Field(pattern="^(telegram|discord|email)$")


class ConfirmRequest(BaseModel):
    confirm: bool = False


class DocumentDeleteRequest(ConfirmRequest):
    ref: str = Field(min_length=1, max_length=1024)


class PruneRequest(BaseModel):
    scope: str = Field(default="all", pattern="^(images|cache|all)$")
    confirm: bool = False
