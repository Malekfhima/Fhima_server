"""Bases MongoDB des conteneurs autorisés (MONGO_CONTAINERS).

Lecture et suppression d'un document à la fois. Les champs sensibles sont masqués avant de
quitter le backend.
"""
from __future__ import annotations

import re
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime

from bson import json_util
from bson.errors import BSONError
from pymongo import MongoClient
from pymongo.collection import Collection
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.errors import AppError
from app.integrations import docker_proxy

SYSTEM_DATABASES = {"admin", "config", "local"}
MASK = "••••••"
MAX_TEXT = 2000
QUERY_TIMEOUT_MS = 5000
_REF_OPTIONS = json_util.CANONICAL_JSON_OPTIONS
_SENSITIVE_RE = re.compile(
    r"pass(word|wd|phrase)?$|password|pwd|secret|token|hash|salt|otp|credential|(api|private|access)[_-]?key",
    re.IGNORECASE,
)

_MONGO_IMAGE_RE = re.compile(
    r"(^|/)(mongo|mongodb|mongodb-(community|enterprise)-server|percona-server-mongodb)([:@]|$)"
)


def _names(item: dict) -> list[str]:
    return [str(n).lstrip("/") for n in (item.get("Names") or [])]


def containers() -> list[str]:
    """Conteneurs autorisés ; « auto » retient toutes les images MongoDB."""
    configured = get_settings().mongo_containers_list
    if configured != ["auto"]:
        return configured
    return sorted(
        _names(item)[0]
        for item in docker_proxy.list_containers()
        if _names(item) and _MONGO_IMAGE_RE.search(str(item.get("Image", "")))
    )


def _address(container: str) -> str:
    """IP du conteneur sur son réseau Docker : le port n'a pas à être publié."""
    if container not in containers():
        raise AppError(404, "NOT_FOUND", "Base de données inconnue.")
    for item in docker_proxy.list_containers():
        if container in _names(item):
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


def _collection(client: MongoClient, database: str, collection: str) -> Collection:
    if database not in _databases(client) or collection not in _collections(client, database):
        raise AppError(404, "NOT_FOUND", "Collection introuvable.")
    return client[database][collection]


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
) -> tuple[list[dict], int]:
    with _client(container) as client:
        source = _collection(client, database, collection)
        total = source.count_documents({}, maxTimeMS=QUERY_TIMEOUT_MS)
        cursor = source.find({}).sort("_id", -1).skip(offset).limit(limit).max_time_ms(QUERY_TIMEOUT_MS)
        # « ref » : _id avec son type exact (ObjectId, entier…), requis pour supprimer.
        return [
            {"ref": json_util.dumps(doc["_id"], json_options=_REF_OPTIONS), "fields": to_json(doc)}
            for doc in cursor
        ], total


def delete_document(container: str, database: str, collection: str, ref: str) -> None:
    try:
        document_id = json_util.loads(ref, json_options=_REF_OPTIONS)
    except (ValueError, TypeError, KeyError, BSONError) as exc:
        raise AppError(422, "VALIDATION_ERROR", "Identifiant de document invalide.") from exc
    with _client(container) as client:
        source = _collection(client, database, collection)
        # $eq : la valeur reçue n'est jamais interprétée comme un opérateur.
        result = source.delete_one({"_id": {"$eq": document_id}})
        if result.deleted_count != 1:
            raise AppError(404, "NOT_FOUND", "Document introuvable ou déjà supprimé.")
