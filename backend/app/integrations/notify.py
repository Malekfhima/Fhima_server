"""Envoi de notifications : Telegram, Discord, e-mail."""
from __future__ import annotations

import logging
import re
import smtplib
from email.message import EmailMessage

import httpx
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.errors import AppError
from app.security.crypto import decrypt_secret
from app.services import settings_store

# Les bibliothèques HTTP journalisent l'URL des requêtes à INFO. Pour Telegram
# et Discord, l'URL contient un secret (jeton du bot ou webhook). On coupe ces
# journaux pour ne jamais écrire un secret dans les logs.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

_TOKEN_IN_URL = re.compile(r"bot\d+:[A-Za-z0-9_-]+")


def _redact(text: str, secret: str) -> str:
    """Retire un secret d'un texte destiné à l'interface ou aux journaux."""
    cleaned = text or ""
    if secret:
        cleaned = cleaned.replace(secret, "***")
    return _TOKEN_IN_URL.sub("bot***", cleaned)


def _telegram_error(status_code: int, body: object, token: str) -> tuple[str, int, str]:
    """Traduit la réponse d'erreur de l'API Telegram en (message, statut HTTP, code).

    Une erreur de configuration (jeton refusé, chat introuvable) renvoie 422 :
    le serveur a bien joint Telegram. Seules les pannes réseau ou Telegram
    renvoient 502.
    """
    description = ""
    error_code = status_code
    if isinstance(body, dict):
        raw_description = body.get("description")
        if isinstance(raw_description, str):
            description = raw_description
        raw_code = body.get("error_code")
        if isinstance(raw_code, int):
            error_code = raw_code
    description = _redact(description, token).strip()
    lowered = description.lower()
    if "chat not found" in lowered or "chat not found" in lowered.replace("_", " "):
        return (
            "Chat Telegram introuvable. Envoyez /start au bot depuis ce chat, "
            "puis vérifiez le chat_id. Pour un groupe, le chat_id est négatif (ex. -100…).",
            422,
            "VALIDATION_ERROR",
        )
    if error_code == 401 or "unauthorized" in lowered or "invalid token" in lowered:
        return (
            "Jeton Telegram refusé. Vérifiez le jeton du bot.",
            422,
            "VALIDATION_ERROR",
        )
    if "blocked" in lowered:
        return (
            "Le bot Telegram a été bloqué par le destinataire.",
            422,
            "VALIDATION_ERROR",
        )
    if "chat_id" in lowered or "chat id" in lowered:
        return (
            "Chat Telegram invalide. Vérifiez le chat_id.",
            422,
            "VALIDATION_ERROR",
        )
    if description:
        return (f"Échec de l'envoi Telegram : {description[:200]}", 502, "SOURCE_UNAVAILABLE")
    return (f"Échec de l'envoi Telegram (code HTTP {status_code}).", 502, "SOURCE_UNAVAILABLE")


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
        token = config["token"]
        if not token or not config["chat_id"]:
            raise AppError(409, "NOT_CONFIGURED", "Telegram n'est pas configuré.")
        try:
            response = httpx.post(
                f"https://api.telegram.org/bot{token}/sendMessage",
                json={"chat_id": config["chat_id"], "text": text},
                timeout=10.0,
            )
        except httpx.HTTPError:
            # Aucun enchaînement d'exception : l'exception httpx contient l'URL
            # avec le jeton et pourrait finir dans une trace ou un journal.
            raise AppError(
                502,
                "SOURCE_UNAVAILABLE",
                "Impossible de joindre l'API Telegram (erreur réseau).",
            ) from None
        if response.status_code >= 400:
            try:
                body = response.json()
            except ValueError:
                body = None
            message, api_status, api_code = _telegram_error(response.status_code, body, token)
            raise AppError(api_status, api_code, message)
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
        except httpx.HTTPError:
            raise AppError(
                502,
                "SOURCE_UNAVAILABLE",
                "Impossible de joindre l'API Discord (erreur réseau).",
            ) from None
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
        except Exception:
            raise AppError(502, "SOURCE_UNAVAILABLE", "Échec de l'envoi de l'e-mail.") from None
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
