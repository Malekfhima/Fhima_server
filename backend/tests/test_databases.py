"""Bases MongoDB : liste blanche, suppression confirmée, masquage, rôle et audit."""
from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from bson import ObjectId, json_util
from pymongo.errors import ServerSelectionTimeoutError

from app.config import get_settings
from app.integrations import docker_proxy, mongo
from app.models import AuditLog, User

URL = "/api/v1/databases"
USERS = f"{URL}/shop-mongo/SHOP/users"


class FakeCursor(list):
    def sort(self, key, direction):
        return FakeCursor(sorted(self, key=lambda d: d[key], reverse=direction < 0))

    def skip(self, n):
        return FakeCursor(self[n:])

    def limit(self, n):
        return FakeCursor(self[:n])

    def max_time_ms(self, _ms):
        return self


class FakeCollection:
    """Lecture et delete_one seulement : toute autre écriture échouerait."""

    def __init__(self, docs):
        self.docs = docs

    def estimated_document_count(self):
        return len(self.docs)

    def count_documents(self, _query, maxTimeMS):
        return len(self.docs)

    def delete_one(self, query):
        wanted = query["_id"]["$eq"]
        kept = [d for d in self.docs if d["_id"] != wanted]
        count = len(self.docs) - len(kept)
        self.docs[:] = kept
        return SimpleNamespace(deleted_count=count)

    def find(self, _query):
        return FakeCursor(self.docs)


class FakeDatabase(dict):
    def list_collection_names(self):
        return list(self)


class FakeClient(dict):
    def list_database_names(self):
        return list(self)

    def close(self):
        pass


@pytest.fixture
def fake_mongo(monkeypatch):
    users = [
        {
            "_id": i,
            "name": f"u{i}",
            "password": "$2b$secret-hash",
            "emailVerificationToken": "tok",
            "profile": {"apiKey": "k", "city": "Tunis"},
            "createdAt": datetime(2026, 1, 1, tzinfo=timezone.utc),
        }
        for i in range(3)
    ]
    client = FakeClient(
        SHOP=FakeDatabase({"users": FakeCollection(users), "system.views": FakeCollection([])}),
        admin=FakeDatabase({"system.users": FakeCollection([{"_id": 1}])}),
    )
    hosts: list[str] = []

    def _connect(host, *_args, **_kwargs):
        hosts.append(host)
        return client

    monkeypatch.setattr(get_settings(), "mongo_containers", "shop-mongo")
    monkeypatch.setattr(
        docker_proxy,
        "list_containers",
        lambda: [
            {"Names": ["/shop-mongo"], "NetworkSettings": {"Networks": {"n": {"IPAddress": "172.19.0.4"}}}},
            {"Names": ["/other-mongo"], "NetworkSettings": {"Networks": {"n": {"IPAddress": "172.19.0.5"}}}},
        ],
    )
    monkeypatch.setattr(mongo, "MongoClient", _connect)
    return hosts


def test_overview_hides_system_data(auth, fake_mongo):
    response = auth["client"].get(URL)
    assert response.status_code == 200, response.text
    assert response.json()["data"] == [
        {
            "container": "shop-mongo",
            "error": None,
            "databases": [{"name": "SHOP", "collections": [{"name": "users", "count": 3}]}],
        }
    ]
    assert fake_mongo == ["172.19.0.4"]


def test_documents_masked_paginated_and_audited(auth, fake_mongo, db):
    response = auth["client"].get(f"{USERS}?limit=2&offset=1")
    assert response.status_code == 200, response.text
    body = response.json()
    assert [d["fields"]["_id"] for d in body["data"]] == [1, 0]
    assert body["meta"] == {"total": 3, "limit": 2, "offset": 1}
    assert body["data"][0]["fields"]["profile"] == {"apiKey": mongo.MASK, "city": "Tunis"}
    assert body["data"][0]["fields"]["createdAt"].startswith("2026-01-01T00:00:00")
    assert "secret-hash" not in response.text and '"tok"' not in response.text
    row = db.query(AuditLog).filter_by(action="database_read").one()
    assert row.target == "shop-mongo/SHOP/users"


def test_unlisted_targets_refused(auth, fake_mongo):
    client = auth["client"]
    for path in ("other-mongo/SHOP/users", "shop-mongo/admin/system.users", "shop-mongo/SHOP/system.views", "shop-mongo/SHOP/nope"):
        assert client.get(f"{URL}/{path}").status_code == 404, path
    assert client.get(f"{USERS}?limit=1000").status_code == 422
    # Ni création ni modification
    for method in ("POST", "PUT", "PATCH"):
        assert client.request(method, USERS, headers=auth["headers"]).status_code == 405


def test_admin_only(auth, fake_mongo, db):
    user = db.query(User).filter_by(username="admin").one()
    user.role = "readonly"
    db.commit()
    assert auth["client"].get(URL).status_code == 403
    assert auth["client"].get(USERS).status_code == 403
    response = auth["client"].request("DELETE", USERS, json={"ref": "1", "confirm": True}, headers=auth["headers"])
    assert response.status_code == 403


def test_requires_login(client, fake_mongo):
    assert client.get(URL).status_code == 401


def test_mongo_down_is_reported(auth, fake_mongo, monkeypatch):
    def _down(_self):
        raise ServerSelectionTimeoutError("down")

    monkeypatch.setattr(FakeClient, "list_database_names", _down)
    entry = auth["client"].get(URL).json()["data"][0]
    assert entry["databases"] == [] and "ne répond pas" in entry["error"]
    assert auth["client"].get(USERS).status_code == 502


def test_delete_one_document(auth, fake_mongo, db):
    client, headers = auth["client"], auth["headers"]
    ref = client.get(USERS).json()["data"][0]["ref"]  # _id = 2
    body = {"ref": ref, "confirm": True}

    assert client.request("DELETE", USERS, json=body).status_code == 403  # sans CSRF
    assert client.request("DELETE", USERS, json={"ref": ref}, headers=headers).status_code == 409
    assert client.get(USERS).json()["meta"]["total"] == 3

    assert client.request("DELETE", USERS, json=body, headers=headers).status_code == 200
    assert [d["fields"]["_id"] for d in client.get(USERS).json()["data"]] == [1, 0]
    assert client.request("DELETE", USERS, json=body, headers=headers).status_code == 404
    results = [r.result for r in db.query(AuditLog).filter_by(action="document_delete").order_by(AuditLog.id)]
    assert results == ["error", "success", "error"]


def test_delete_refuses_bad_targets_and_operators(auth, fake_mongo):
    client, headers = auth["client"], auth["headers"]

    def delete(url, ref):
        return client.request("DELETE", url, json={"ref": ref, "confirm": True}, headers=headers).status_code

    assert delete(USERS, "pas du json") == 422
    assert delete(USERS, '{"$oid": "xx"}') == 422
    assert delete(USERS, '{"$gt": null}') == 404
    assert delete(f"{URL}/shop-mongo/admin/system.users", "1") == 404
    assert delete(f"{URL}/other-mongo/SHOP/users", "1") == 404
    assert client.get(USERS).json()["meta"]["total"] == 3


def test_ref_keeps_id_type():
    for value in (ObjectId(), 5, "5"):
        text = json_util.dumps(value, json_options=mongo._REF_OPTIONS)
        assert json_util.loads(text, json_options=mongo._REF_OPTIONS) == value


def test_auto_detects_mongo_images(monkeypatch):
    images = {
        "a": "mongo:4.4", "b": "docker.io/library/mongo@sha256:1", "c": "mongodb/mongodb-community-server:7",
        "d": "mongo-express:1", "e": "postgres:16", "f": "mongo",
    }
    monkeypatch.setattr(get_settings(), "mongo_containers", "auto")
    monkeypatch.setattr(
        docker_proxy, "list_containers", lambda: [{"Names": [f"/{n}"], "Image": i} for n, i in images.items()]
    )
    assert mongo.containers() == ["a", "b", "c", "f"]
