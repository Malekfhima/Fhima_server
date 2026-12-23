"""Notifications Telegram : erreurs utiles et aucun jeton dans les réponses ou journaux."""
from __future__ import annotations

import logging

import httpx
import pytest

from app.integrations import notify
from app.models import AuditLog

TOKEN = "123456789:AAFakeTokenValueForTests_abcDEF123"


def _configure_telegram(auth):
    response = auth["client"].put(
        "/api/v1/settings/notifications",
        json={
            "telegram_active": True,
            "telegram_chat_id": "42",
            "telegram_token": TOKEN,
        },
        headers=auth["headers"],
    )
    assert response.status_code == 200, response.text
    assert TOKEN not in response.text


class _FakeResponse:
    def __init__(self, status_code: int, body):
        self.status_code = status_code
        self._body = body

    def json(self):
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


def _call_test(auth):
    return auth["client"].post(
        "/api/v1/settings/notifications/test",
        json={"channel": "telegram"},
        headers=auth["headers"],
    )


def _assert_no_token(text: str):
    assert TOKEN not in text
    assert "AAFakeTokenValueForTests" not in text


@pytest.mark.parametrize(
    ("status", "body", "expected", "expected_status", "expected_code"),
    [
        (
            401,
            {"ok": False, "error_code": 401, "description": "Unauthorized"},
            "Jeton Telegram refusé",
            422,
            "VALIDATION_ERROR",
        ),
        (
            400,
            {"ok": False, "error_code": 400, "description": "Bad Request: chat not found"},
            "Chat Telegram introuvable",
            422,
            "VALIDATION_ERROR",
        ),
        (
            400,
            {"ok": False, "error_code": 400, "description": "Bad Request: chat_id is empty"},
            "Chat Telegram invalide",
            422,
            "VALIDATION_ERROR",
        ),
        (
            403,
            {
                "ok": False,
                "error_code": 403,
                "description": f"Forbidden: bot was blocked (token {TOKEN})",
            },
            "bloqué",
            422,
            "VALIDATION_ERROR",
        ),
        (
            500,
            {"ok": False, "error_code": 500, "description": f"Internal error for bot{TOKEN}"},
            "Échec de l'envoi Telegram",
            502,
            "SOURCE_UNAVAILABLE",
        ),
    ],
)
def test_telegram_http_errors_are_explicit_and_redacted(
    auth, db, monkeypatch, status, body, expected, expected_status, expected_code
):
    _configure_telegram(auth)

    def _post(url, **kwargs):
        return _FakeResponse(status, body)

    monkeypatch.setattr(notify.httpx, "post", _post)
    response = _call_test(auth)
    assert response.status_code == expected_status
    error = response.json()["error"]
    assert error["code"] == expected_code
    assert expected in error["message"]
    _assert_no_token(response.text)

    audit = db.query(AuditLog).filter_by(category="Paramètres", action="notifications_test").one()
    assert audit.result == "error"
    assert expected in (audit.detail or "")
    _assert_no_token(audit.detail or "")


def test_telegram_network_error_is_explicit_without_token_leak(auth, db, monkeypatch, caplog):
    _configure_telegram(auth)
    request = httpx.Request("POST", f"https://api.telegram.org/bot{TOKEN}/sendMessage")

    def _post(url, **kwargs):
        assert TOKEN in url  # l'URL réelle contient le jeton, il ne doit pas ressortir
        raise httpx.ConnectError("connection refused", request=request)

    monkeypatch.setattr(notify.httpx, "post", _post)
    with caplog.at_level(logging.DEBUG):
        response = _call_test(auth)
    assert response.status_code == 502
    assert "réseau" in response.json()["error"]["message"].lower()
    _assert_no_token(response.text)
    _assert_no_token(caplog.text)

    audit = db.query(AuditLog).filter_by(category="Paramètres", action="notifications_test").one()
    _assert_no_token(audit.detail or "")


def test_telegram_success(auth, monkeypatch):
    _configure_telegram(auth)
    calls = []

    def _post(url, json=None, timeout=None):
        calls.append((url, json))
        return _FakeResponse(200, {"ok": True, "result": {"message_id": 1}})

    monkeypatch.setattr(notify.httpx, "post", _post)
    response = _call_test(auth)
    assert response.status_code == 200
    assert response.json()["data"] == {"channel": "telegram", "sent": True}
    assert calls[0][0] == f"https://api.telegram.org/bot{TOKEN}/sendMessage"
    assert calls[0][1]["chat_id"] == "42"
    _assert_no_token(response.text)
