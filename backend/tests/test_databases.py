"""Bases MongoDB : liste blanche, lecture seule, masquage, rôle et audit."""
from __future__ import annotations

from datetime import datetime, timezone

import pytest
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
    """N'expose que la lecture : tout appel d'écriture échouerait."""

    def __init__(self, docs):
        self.docs = docs

    def estimated_document_count(self):
        return len(self.docs)

    def count_documents(self, _query, maxTimeMS):
        return len(self.docs)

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
    assert [d["_id"] for d in body["data"]] == [1, 0]
    assert body["meta"] == {"total": 3, "limit": 2, "offset": 1}
    assert body["data"][0]["profile"] == {"apiKey": mongo.MASK, "city": "Tunis"}
    assert body["data"][0]["createdAt"].startswith("2026-01-01T00:00:00")
    assert "secret-hash" not in response.text and '"tok"' not in response.text
    row = db.query(AuditLog).filter_by(action="database_read").one()
    assert row.target == "shop-mongo/SHOP/users"


def test_unlisted_targets_refused(auth, fake_mongo):
    client = auth["client"]
    for path in ("other-mongo/SHOP/users", "shop-mongo/admin/system.users", "shop-mongo/SHOP/system.views", "shop-mongo/SHOP/nope"):
        assert client.get(f"{URL}/{path}").status_code == 404, path
    assert client.get(f"{USERS}?limit=1000").status_code == 422
    # Aucune route d'écriture
    for method in ("POST", "PUT", "PATCH", "DELETE"):
        assert client.request(method, USERS, headers=auth["headers"]).status_code == 405


def test_admin_only(auth, fake_mongo, db):
    user = db.query(User).filter_by(username="admin").one()
    user.role = "readonly"
    db.commit()
    assert auth["client"].get(URL).status_code == 403
    assert auth["client"].get(USERS).status_code == 403


def test_requires_login(client, fake_mongo):
    assert client.get(URL).status_code == 401


def test_mongo_down_is_reported(auth, fake_mongo, monkeypatch):
    def _down(_self):
        raise ServerSelectionTimeoutError("down")

    monkeypatch.setattr(FakeClient, "list_database_names", _down)
    entry = auth["client"].get(URL).json()["data"][0]
    assert entry["databases"] == [] and "ne répond pas" in entry["error"]
    assert auth["client"].get(USERS).status_code == 502
