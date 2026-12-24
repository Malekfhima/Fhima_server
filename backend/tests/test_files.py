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


def _upload_with_paths(client, headers, dest: str, files: list[tuple[str, bytes, str]]):
    """files : liste (chemin relatif, contenu, nom de fichier)."""
    multipart = [("files", (name, content, "application/octet-stream")) for _rel, content, name in files]
    data = {"paths": [rel for rel, _content, _name in files]}
    return client.post(
        f"/api/v1/files/upload?path={dest}", files=multipart, data=data, headers=headers
    )


def test_hidden_elements_are_masked_and_refused_everywhere(auth):
    client = auth["client"]
    headers = auth["headers"]

    # Fichiers cachés présents sur le disque (comme /home/fhima/.ssh par exemple).
    (_UPLOADS / ".secret").write_text("top-secret", encoding="utf-8")
    (_UPLOADS / ".ssh").mkdir()
    (_UPLOADS / ".ssh" / "id_rsa").write_text("private", encoding="utf-8")
    (_UPLOADS / "visible").mkdir()
    (_UPLOADS / "visible" / ".hidden").write_text("hidden", encoding="utf-8")
    (_UPLOADS / "visible" / "ok.txt").write_text("ok", encoding="utf-8")

    listing = client.get("/api/v1/files")
    assert listing.status_code == 200
    names = [e["name"] for e in listing.json()["data"]]
    assert names == ["visible"]
    assert ".secret" not in names and ".ssh" not in names

    sub = client.get("/api/v1/files?path=visible")
    assert [e["name"] for e in sub.json()["data"]] == ["ok.txt"]

    # Recherche : jamais de résultat caché, et chemin caché refusé.
    assert client.get("/api/v1/files/search?q=secret").json()["data"] == []
    assert client.get("/api/v1/files/search?q=.ssh").json()["data"] == []
    assert client.get("/api/v1/files/search?q=id_rsa").json()["data"] == []
    results = client.get("/api/v1/files/search?q=ok").json()["data"]
    assert [r["name"] for r in results] == ["ok.txt"]
    assert results[0]["size_bytes"] == 2 and results[0]["modified"]
    assert client.get("/api/v1/files/search?path=.ssh&q=id").status_code == 403
    assert client.get("/api/v1/files/search?path=visible/..&q=ok").status_code == 403

    # Téléchargement, suppression, aperçu, édition, renommage : chemins cachés refusés.
    for bad in (".secret", ".ssh/id_rsa", "visible/.hidden", "/.secret"):
        assert client.get(f"/api/v1/files/download?path={bad}").status_code == 403, bad
        assert client.delete(f"/api/v1/files?path={bad}", headers=headers).status_code == 403, bad
        assert client.get(f"/api/v1/files/content?path={bad}").status_code == 403, bad
        assert client.get(f"/api/v1/files?path={bad}").status_code == 403, bad
        renamed = client.post(
            "/api/v1/files/rename",
            json={"path": bad, "new_name": "x.txt"},
            headers=headers,
        )
        assert renamed.status_code == 403, bad

    # Envoi vers un dossier caché ou avec un chemin caché refusé ; nom caché refusé.
    assert _upload(client, headers, ".ssh", [("x.txt", b"x")]).status_code == 403
    assert _upload(client, headers, "visible", [(".env", b"x")]).status_code in (403, 422)
    folder_hidden = _upload_with_paths(
        client, headers, "visible", [(".hidden/evil.txt", b"x", "evil.txt")]
    )
    assert folder_hidden.status_code in (403, 422)
    folder_traversal = _upload_with_paths(
        client, headers, "visible", [("../evil.txt", b"x", "evil.txt")]
    )
    assert folder_traversal.status_code in (403, 422)

    # Création et renommage vers un nom caché refusés.
    mkdir = client.post(
        "/api/v1/files/folders", json={"path": "", "name": ".cache"}, headers=headers
    )
    assert mkdir.status_code in (403, 422)
    rename_hidden = client.post(
        "/api/v1/files/rename",
        json={"path": "visible/ok.txt", "new_name": ".cache"},
        headers=headers,
    )
    assert rename_hidden.status_code in (403, 422)


def test_folder_upload_creates_nested_folders(auth):
    client = auth["client"]
    headers = auth["headers"]
    response = _upload_with_paths(
        client,
        headers,
        "",
        [
            ("projet/sous/a.txt", b"aaa", "a.txt"),
            ("projet/b.txt", b"bb", "b.txt"),
        ],
    )
    assert response.status_code == 201, response.text
    saved = response.json()["data"]
    assert {item["name"] for item in saved} == {"a.txt", "b.txt"}
    assert (_UPLOADS / "projet" / "sous" / "a.txt").read_bytes() == b"aaa"
    assert (_UPLOADS / "projet" / "b.txt").read_bytes() == b"bb"
    assert (_UPLOADS / "projet").is_dir()
    listing = client.get("/api/v1/files?path=projet").json()["data"]
    assert {e["name"] for e in listing} == {"sous", "b.txt"}
    # Re-envoi du même dossier : conflit.
    again = _upload_with_paths(
        client, headers, "", [("projet/b.txt", b"bb", "b.txt")]
    )
    assert again.status_code == 409


def test_rename_entry(auth, db):
    client = auth["client"]
    headers = auth["headers"]
    assert _upload(client, headers, "", [("old.txt", b"data")]).status_code == 201
    assert client.post(
        "/api/v1/files/folders", json={"path": "", "name": "dest"}, headers=headers
    ).status_code == 201

    response = client.post(
        "/api/v1/files/rename",
        json={"path": "old.txt", "new_name": "new.txt"},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["data"]["name"] == "new.txt"
    assert (_UPLOADS / "new.txt").read_bytes() == b"data"
    assert not (_UPLOADS / "old.txt").exists()

    # Destination existante ou renommage de la racine refusés.
    assert _upload(client, headers, "", [("other.txt", b"x")]).status_code == 201
    conflict = client.post(
        "/api/v1/files/rename",
        json={"path": "new.txt", "new_name": "other.txt"},
        headers=headers,
    )
    assert conflict.status_code == 409
    assert client.post(
        "/api/v1/files/rename",
        json={"path": "", "new_name": "x"},
        headers=headers,
    ).status_code == 403
    assert client.post(
        "/api/v1/files/rename",
        json={"path": "new.txt", "new_name": "x"},
    ).status_code == 403  # CSRF
    actions = [a.action for a in db.query(AuditLog).filter_by(category="Fichiers").all()]
    assert "rename" in actions


def test_preview_edit_and_concurrent_modification(auth, db):
    client = auth["client"]
    headers = auth["headers"]
    assert _upload(client, headers, "", [("note.txt", "bonjour\n".encode())]).status_code == 201

    preview = client.get("/api/v1/files/content?path=note.txt")
    assert preview.status_code == 200, preview.text
    data = preview.json()["data"]
    assert data["content"] == "bonjour\n"
    sha = data["sha256"]
    assert len(sha) == 64

    updated = client.put(
        "/api/v1/files/content",
        json={"path": "note.txt", "content": "salut\n", "expected_sha256": sha},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert (_UPLOADS / "note.txt").read_text(encoding="utf-8") == "salut\n"
    new_sha = updated.json()["data"]["sha256"]
    assert new_sha != sha

    # Écriture concurrente : le SHA attendu est périmé → 409 sans écrasement.
    concurrent = client.put(
        "/api/v1/files/content",
        json={"path": "note.txt", "content": "écrasé", "expected_sha256": sha},
        headers=headers,
    )
    assert concurrent.status_code == 409
    assert concurrent.json()["error"]["code"] == "CONFLICT"
    assert (_UPLOADS / "note.txt").read_text(encoding="utf-8") == "salut\n"

    # CSRF exigé, et audit présent.
    assert client.put(
        "/api/v1/files/content",
        json={"path": "note.txt", "content": "x", "expected_sha256": new_sha},
    ).status_code == 403
    actions = [a.action for a in db.query(AuditLog).filter_by(category="Fichiers").all()]
    assert "edit" in actions


def test_preview_rejects_large_binary_and_directory(auth):
    client = auth["client"]
    headers = auth["headers"]
    big = b"x" * (1024 * 1024)
    # Envoi désactivé par la taille max de test (1 Mo) : on écrit directement.
    (_UPLOADS / "big.txt").write_bytes(big)
    (_UPLOADS / "bin.dat").write_bytes(b"abc\x00def")
    (_UPLOADS / "bad-utf8.txt").write_bytes(b"\xff\xfe")
    (_UPLOADS / "folder").mkdir()

    assert client.get("/api/v1/files/content?path=big.txt").status_code == 422
    assert client.get("/api/v1/files/content?path=bin.dat").status_code == 422
    assert client.get("/api/v1/files/content?path=bad-utf8.txt").status_code == 422
    assert client.get("/api/v1/files/content?path=folder").status_code == 422
    assert client.get("/api/v1/files/content?path=missing.txt").status_code == 404

    # Contenu >= 1 Mo refusé en édition ; SHA invalide rejeté par le schéma.
    sha = client.get("/api/v1/files/content?path=bin.dat")
    assert sha.status_code == 422
    too_big = client.put(
        "/api/v1/files/content",
        json={"path": "bad-utf8.txt", "content": "y" * (1024 * 1024), "expected_sha256": "a" * 64},
        headers=headers,
    )
    assert too_big.status_code == 422
    assert client.put(
        "/api/v1/files/content",
        json={"path": "bad-utf8.txt", "content": "ok", "expected_sha256": "pas-un-sha"},
        headers=headers,
    ).status_code == 422


def test_search_refuses_symlink_and_outside_path(auth):
    client = auth["client"]
    outside = _UPLOADS.parent / "outside-search"
    outside.mkdir(exist_ok=True)
    (outside / "target.txt").write_text("x", encoding="utf-8")
    try:
        os.symlink(outside, _UPLOADS / "linked-dir")
        assert client.get("/api/v1/files/search?q=target").json()["data"] == []
        assert client.get("/api/v1/files/search?path=linked-dir&q=target").status_code == 403
        assert client.get("/api/v1/files/search?path=../outside-search&q=x").status_code == 403
    finally:
        outside.mkdir(exist_ok=True)
        (_UPLOADS / "linked-dir").unlink(missing_ok=True)
        (outside / "target.txt").unlink(missing_ok=True)
        outside.rmdir()


def test_new_file_routes_require_admin_and_session(auth):
    from fastapi.testclient import TestClient

    from app.main import app as fastapi_app

    # Sans session : 401 sur toutes les nouvelles routes.
    with TestClient(fastapi_app) as anonymous:
        assert anonymous.get("/api/v1/files/search?q=x").status_code == 401
        assert anonymous.get("/api/v1/files/content?path=x").status_code == 401
        assert anonymous.put(
            "/api/v1/files/content",
            json={"path": "x", "content": "y", "expected_sha256": "a" * 64},
        ).status_code == 401
        assert anonymous.post(
            "/api/v1/files/rename", json={"path": "x", "new_name": "y"}
        ).status_code == 401
    # Sans CSRF avec session admin : 403 CSRF_INVALID.
    rename = auth["client"].post("/api/v1/files/rename", json={"path": "x", "new_name": "y"})
    assert rename.status_code == 403
    assert rename.json()["error"]["code"] == "CSRF_INVALID"
    content = auth["client"].get("/api/v1/files/content?path=x")
    assert content.status_code == 404


def test_permission_errors_return_actionable_403(auth, monkeypatch):
    from pathlib import Path

    client = auth["client"]
    headers = auth["headers"]
    uploaded = _upload(client, headers, "", [("deny.txt", b"contenu\n")])
    assert uploaded.status_code == 201, uploaded.text

    def _guard(method_name):
        real = getattr(Path, method_name)

        def wrapped(self, *args, **kwargs):
            if self.name == "deny.txt":
                raise PermissionError(13, "Permission denied")
            return real(self, *args, **kwargs)

        return wrapped

    monkeypatch.setattr(Path, "read_bytes", _guard("read_bytes"))
    monkeypatch.setattr(Path, "open", _guard("open"))
    monkeypatch.setattr(Path, "unlink", _guard("unlink"))
    try:
        preview = client.get("/api/v1/files/content?path=deny.txt")
        assert preview.status_code == 403
        assert "setfacl" in preview.json()["error"]["message"]

        download = client.get("/api/v1/files/download?path=deny.txt")
        assert download.status_code == 403
        assert "setfacl" in download.json()["error"]["message"]

        delete = client.delete("/api/v1/files?path=deny.txt", headers=headers)
        assert delete.status_code == 403
        assert "setfacl" in delete.json()["error"]["message"]
    finally:
        monkeypatch.undo()

    # Dossier non vide : message conservé.
    assert client.post("/api/v1/files/folders", json={"path": "", "name": "plein"}, headers=headers).status_code == 201
    assert _upload(client, headers, "plein", [("a.txt", b"x")]).status_code == 201
    non_empty = client.delete("/api/v1/files?path=plein", headers=headers)
    assert non_empty.status_code == 409
    assert "pas vide" in non_empty.json()["error"]["message"]
