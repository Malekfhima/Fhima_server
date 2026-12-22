"""Envoi de notifications : Telegram, Discord, e-mail."""
from __future__ import annotations

import smtplib
from email.message import EmailMessage

import httpx
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.errors import AppError
from app.security.crypto import decrypt_secret
from app.services import settings_store


def _channel_config(db: DbSession, channel: str) -> dict:
    settings = get_settings()
    values = settings_store.get_all(db)
    if channel == "telegram":
        token = decrypt_secret(values.get("telegram_token_enc", "")) or settings.telegram_bot_token
        chat_id = values.get("telegram_chat_id", "")
        return {"token": token, "chat_id": chat_id}
    if channel == "discord":
        return {"webhook": decrypt_secret(values.get("discord_webhook_enc", ""))}
    if channel == "email":
        password = decrypt_secret(values.get("smtp_password_enc", "")) or settings.smtp_password
        return {
            "host": settings.smtp_host,
            "port": settings.smtp_port,
            "user": settings.smtp_user,
            "password": password,
            "recipient": values.get("smtp_recipient", ""),
        }
    return {}


def send_notification(db: DbSession, channel: str, title: str, message: str) -> None:
    config = _channel_config(db, channel)
    text = f"[Sentinel] {title}\n{message}"

    if channel == "telegram":
        if not config["token"] or not config["chat_id"]:
            raise AppError(409, "NOT_CONFIGURED", "Telegram n'est pas configuré.")
        try:
            response = httpx.post(
                f"https://api.telegram.org/bot{config['token']}/sendMessage",
                json={"chat_id": config["chat_id"], "text": text},
                timeout=10.0,
            )
            if response.status_code >= 400:
                raise AppError(502, "SOURCE_UNAVAILABLE", "Échec de l'envoi Telegram.")
        except httpx.HTTPError as exc:
            raise AppError(502, "SOURCE_UNAVAILABLE", "Échec de l'envoi Telegram.") from exc
        return

    if channel == "discord":
        webhook = config["webhook"]
        if not webhook:
            raise AppError(409, "NOT_CONFIGURED", "Discord n'est pas configuré.")
        if not webhook.startswith("https://discord.com/api/webhooks/"):
            raise AppError(422, "VALIDATION_ERROR", "Webhook Discord invalide.")
        try:
            response = httpx.post(webhook, json={"content": text}, timeout=10.0)
            if response.status_code >= 400:
                raise AppError(502, "SOURCE_UNAVAILABLE", "Échec de l'envoi Discord.")
        except httpx.HTTPError as exc:
            raise AppError(502, "SOURCE_UNAVAILABLE", "Échec de l'envoi Discord.") from exc
        return

    if channel == "email":
        if not config["host"] or not config["password"] or not config["recipient"]:
            raise AppError(409, "NOT_CONFIGURED", "L'e-mail n'est pas configuré.")
        mail = EmailMessage()
        mail["Subject"] = f"[Sentinel] {title}"
        mail["From"] = config["user"] or "sentinel@localhost"
        mail["To"] = config["recipient"]
        mail.set_content(text)
        try:
            with smtplib.SMTP(config["host"], int(config["port"]), timeout=10) as smtp:
                smtp.starttls()
                smtp.login(config["user"], config["password"])
                smtp.send_message(mail)
        except Exception as exc:
            raise AppError(502, "SOURCE_UNAVAILABLE", "Échec de l'envoi de l'e-mail.") from exc
        return

    raise AppError(422, "VALIDATION_ERROR", "Canal de notification inconnu.")


def broadcast(db: DbSession, title: str, message: str, critical: bool = False) -> None:
    """Envoie sur tous les canaux configurés. Ignore les erreurs (journalisées par l'appelant)."""
    values = settings_store.get_all(db)
    channels: list[str] = []
    if values.get("telegram_active") and values.get("telegram_chat_id"):
        channels.append("telegram")
    if decrypt_secret(values.get("discord_webhook_enc", "")):
        channels.append("discord")
    if values.get("smtp_recipient") and (get_settings().smtp_host or ""):
        channels.append("email")
    for channel in channels:
        try:
            send_notification(db, channel, title, message)
        except AppError:
            continue
