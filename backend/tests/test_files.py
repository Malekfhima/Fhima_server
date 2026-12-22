"""Fichiers : confinement /srv/uploads, traversées, liens symboliques, quota, taille."""
from __future__ import annotations

import os

import pytest

from app.config import get_settings
from app.models import AuditLog
from conftest import _UPLOADS


def _upload(client, headers, path: str, files: list[tuple[str, bytes]]):
    multipart = [("files", (name, content, "application/octet-stream")) for name, content in files]
    return client.post(f"/api/v1/files/upload?path={path}", files=multipart, headers=headers)


def test_list_create_upload_download_delete(auth, db):
    client = auth["client"]
    headers = auth["headers"]

    empty = client.get("/api/v1/files")
    assert empty.status_code == 200
    assert empty.json()["data"] == []
    assert empty.json()["meta"]["path"] == str(_UPLOADS.resolve())

    folder = client.post("/api/v1/files/folders", json={"path": "", "name": "backups-config"}, headers=headers)
    assert folder.status_code == 201, folder.text
    assert folder.json()["data"]["is_folder"] is True

    uploaded = _upload(client, headers, "backups-config", [("app.conf", b"key=value\n")])
    assert uploaded.status_code == 201, uploaded.text
    entry = uploaded.json()["data"][0]
    assert entry["name"] == "app.conf"
    assert entry["size_bytes"] == 10
    assert entry["is_folder"] is False
    assert entry["kind"] == "text"

    listing = client.get("/api/v1/files?path=backups-config")
    names = [e["name"] for e in listing.json()["data"]]
    assert names == ["app.conf"]

    download = client.get("/api/v1/files/download?path=backups-config/app.conf")
    assert download.status_code == 200
    assert download.content == b"key=value\n"
    assert "attachment" in download.headers["content-disposition"]

    # Dossier non vide → 409
    assert client.delete("/api/v1/files?path=backups-config", headers=headers).status_code == 409
    assert client.delete("/api/v1/files?path=backups-config/app.conf", headers=headers).status_code == 200
    assert client.delete("/api/v1/files?path=backups-config", headers=headers).status_code == 200

    actions = [a.action for a in db.query(AuditLog).filter_by(category="Fichiers").all()]
    assert {"mkdir", "upload", "delete"} <= set(actions)


def test_csrf_required_for_mutations(auth):
    client = auth["client"]
    assert _upload(client, {}, "", [("a.txt", b"x")]).status_code == 403
    assert client.post("/api/v1/files/folders", json={"path": "", "name": "x"}).status_code == 403
    assert client.delete("/api/v1/files?path=x").status_code == 403


def test_traversal_and_outside_paths_rejected(auth):
    client = auth["client"]
    headers = auth["headers"]
    bad_paths = [
        "../",
        "../../etc",
        "backups/../../etc/passwd",
        "/etc",
        "/etc/passwd",
        "/srv/uploads/../etc/passwd",
        "foo/../../../etc/shadow",
    ]
    for bad in bad_paths:
        response = client.get(f"/api/v1/files?path={bad}")
        assert response.status_code == 403, f"{bad} → {response.status_code}"
        download = client.get(f"/api/v1/files/download?path={bad}")
        assert download.status_code == 403, f"download {bad} → {download.status_code}"
        delete = client.delete(f"/api/v1/files?path={bad}", headers=headers)
        assert delete.status_code == 403, f"delete {bad} → {delete.status_code}"
        upload = _upload(client, headers, bad, [("x.txt", b"x")])
        assert upload.status_code == 403, f"upload {bad} → {upload.status_code}"

    # Nom de dossier/fichier invalidé
    for bad_name in ("..", ".", "a/b", "a\\b", "a b", ".hidden/../x", "x" * 80):
        response = client.post("/api/v1/files/folders", json={"path": "", "name": bad_name}, headers=headers)
        assert response.status_code in (403, 422), bad_name
    response = _upload(client, headers, "", [("../evil.txt", b"x")])
    assert response.status_code == 422
    response = _upload(client, headers, "", [("bad/name.txt", b"x")])
    assert response.status_code == 422


def test_symlinks_rejected(auth):
    client = auth["client"]
    headers = auth["headers"]
    outside = _UPLOADS.parent / "outside-secret.txt"
    outside.write_text("secret")
    try:
        os.symlink(outside, _UPLOADS / "link.txt")
        os.symlink(_UPLOADS.parent, _UPLOADS / "linkdir")

        listing = client.get("/api/v1/files")
        assert listing.status_code == 200
        assert listing.json()["data"] == []  # les liens ne sont pas listés

        assert client.get("/api/v1/files/download?path=link.txt").status_code == 403
        assert client.get("/api/v1/files/download?path=linkdir/outside-secret.txt").status_code == 403
        assert client.delete("/api/v1/files?path=link.txt", headers=headers).status_code == 403
        assert _upload(client, headers, "linkdir", [("x.txt", b"x")]).status_code == 403
        assert client.get("/api/v1/files?path=linkdir").status_code == 403
    finally:
        outside.unlink(missing_ok=True)


def test_max_file_size_enforced_and_temp_cleaned(auth, monkeypatch):
    client = auth["client"]
    headers = auth["headers"]
    monkeypatch.setattr(get_settings(), "max_upload_mb", 0.001)  # ~1 Ko
    big = b"x" * 5000
    response = _upload(client, headers, "", [("big.bin", big)])
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"
    assert list(_UPLOADS.iterdir()) == []


def test_quota_enforced(auth, monkeypatch):
    client = auth["client"]
    headers = auth["headers"]
    monkeypatch.setattr(get_settings(), "uploads_quota_gb", 0.000001)  # ~1 Ko
    response = _upload(client, headers, "", [("quota.bin", b"y" * 3000)])
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    assert list(_UPLOADS.iterdir()) == []


def test_duplicate_and_root_protection(auth):
    client = auth["client"]
    headers = auth["headers"]
    assert _upload(client, headers, "", [("dup.txt", b"1")]).status_code == 201
    duplicate = _upload(client, headers, "", [("dup.txt", b"2")])
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFLICT"

    # Fichier envoyé deux fois dans la même requête
    twice = _upload(client, headers, "", [("same.txt", b"1"), ("same.txt", b"2")])
    assert twice.status_code == 409

    # Suppression de la racine interdite (chemin résolu ou nom vide)
    root_delete = client.delete(f"/api/v1/files?path={_UPLOADS.resolve()}", headers=headers)
    assert root_delete.status_code == 403

    # Dossier cible inexistant
    assert _upload(client, headers, "missing-dir", [("a.txt", b"x")]).status_code == 404
    # Téléchargement d'un dossier → 422
    client.post("/api/v1/files/folders", json={"path": "", "name": "dir1"}, headers=headers)
    assert client.get("/api/v1/files/download?path=dir1").status_code == 422
    # Création en double
    assert client.post("/api/v1/files/folders", json={"path": "", "name": "dir1"}, headers=headers).status_code == 409


def test_download_missing_file_404(auth):
    assert auth["client"].get("/api/v1/files/download?path=missing.txt").status_code == 404
