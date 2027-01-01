"""Lecture seule des bases MongoDB des conteneurs autorisés (MONGO_CONTAINERS).

Aucune fonction d'écriture ici. Les champs sensibles sont masqués avant de
quitter le backend.
"""
from __future__ import annotations

import re
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime

from pymongo import MongoClient
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.errors import AppError
from app.integrations import docker_proxy

SYSTEM_DATABASES = {"admin", "config", "local"}
MASK = "••••••"
MAX_TEXT = 2000
QUERY_TIMEOUT_MS = 5000
_SENSITIVE_RE = re.compile(
    r"pass(word|wd|phrase)?$|password|pwd|secret|token|hash|salt|otp|credential|(api|private|access)[_-]?key",
    re.IGNORECASE,
)


def _address(container: str) -> str:
    """IP du conteneur sur son réseau Docker : le port n'a pas à être publié."""
    if container not in get_settings().mongo_containers_list:
        raise AppError(404, "NOT_FOUND", "Base de données inconnue.")
    for item in docker_proxy.list_containers():
        if container in [str(n).lstrip("/") for n in (item.get("Names") or [])]:
            networks = (item.get("NetworkSettings") or {}).get("Networks") or {}
            for network in networks.values():
                if network.get("IPAddress"):
                    return str(network["IPAddress"])
            raise AppError(502, "SOURCE_UNAVAILABLE", f"Le conteneur {container} est arrêté.")
    raise AppError(502, "SOURCE_UNAVAILABLE", f"Conteneur {container} introuvable.")


@contextmanager
def _client(container: str) -> Iterator[MongoClient]:
    client: MongoClient = MongoClient(
        _address(container),
        27017,
        directConnection=True,
        serverSelectionTimeoutMS=3000,
        connectTimeoutMS=3000,
        socketTimeoutMS=10000,
        tz_aware=True,
    )
    try:
        yield client
    except PyMongoError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", f"MongoDB ({container}) ne répond pas.") from exc
    finally:
        client.close()


def _databases(client: MongoClient) -> list[str]:
    return sorted(n for n in client.list_database_names() if n not in SYSTEM_DATABASES)


def _collections(client: MongoClient, database: str) -> list[str]:
    names = client[database].list_collection_names()
    return sorted(n for n in names if not n.startswith("system."))


def to_json(value: object) -> object:
    """Convertit un document BSON en JSON, champs sensibles masqués."""
    if isinstance(value, dict):
        return {
            str(k): MASK if v not in (None, "") and _SENSITIVE_RE.search(str(k)) else to_json(v)
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [to_json(v) for v in value]
    if value is None or isinstance(value, (bool, int)):
        return value
    if isinstance(value, float):
        return value if value - value == 0 else str(value)  # NaN et infinis
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, bytes):
        return f"<binaire, {len(value)} octets>"
    text = str(value)
    return text if len(text) <= MAX_TEXT else f"{text[:MAX_TEXT]}… (tronqué)"


def overview(container: str) -> list[dict]:
    with _client(container) as client:
        return [
            {
                "name": database,
                "collections": [
                    {"name": name, "count": client[database][name].estimated_document_count()}
                    for name in _collections(client, database)
                ],
            }
            for database in _databases(client)
        ]


def read_documents(
    container: str, database: str, collection: str, limit: int, offset: int
) -> tuple[list[object], int]:
    with _client(container) as client:
        if database not in _databases(client) or collection not in _collections(client, database):
            raise AppError(404, "NOT_FOUND", "Collection introuvable.")
        source = client[database][collection]
        total = source.count_documents({}, maxTimeMS=QUERY_TIMEOUT_MS)
        cursor = source.find({}).sort("_id", -1).skip(offset).limit(limit).max_time_ms(QUERY_TIMEOUT_MS)
        return [to_json(document) for document in cursor], total
