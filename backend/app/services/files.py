"""Gestion des fichiers confinés à /srv/uploads."""
from __future__ import annotations

import os
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path

from fastapi import UploadFile

from app.config import get_settings
from app.errors import AppError
from app.utils import human_size, iso

NAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
CHUNK_SIZE = 256 * 1024


def uploads_root() -> Path:
    return Path(get_settings().uploads_root).resolve()


def validate_name(name: str | None) -> str:
    if not isinstance(name, str) or not NAME_RE.match(name) or name in (".", ".."):
        raise AppError(422, "VALIDATION_ERROR", "Nom de fichier ou de dossier invalide.")
    return name


def safe_resolve(user_path: str | None) -> Path:
    """Résout un chemin dans la racine autorisée. Refuse « .. » et les liens symboliques."""
    settings = get_settings()
    base = uploads_root()
    if user_path is None or str(user_path).strip() in ("", "/"):
        return base
    if "\x00" in user_path:
        raise AppError(403, "FORBIDDEN", "Chemin interdit.")
    raw = Path(user_path)
    if ".." in raw.parts:
        raise AppError(403, "FORBIDDEN", "Chemin interdit.")

    if raw.is_absolute():
        try:
            rel = raw.relative_to(Path(settings.uploads_root))
        except ValueError:
            try:
                rel = raw.resolve(strict=False).relative_to(base)
            except ValueError:
                raise AppError(403, "FORBIDDEN", "Chemin hors de l'espace autorisé.") from None
    else:
        rel = raw

    current = base
    for part in rel.parts:
        if part in ("", "."):
            continue
        if part == "..":
            raise AppError(403, "FORBIDDEN", "Chemin interdit.")
        candidate = current / part
        if candidate.is_symlink():
            raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
        current = candidate

    resolved = current.resolve(strict=False)
    if resolved != base and base not in resolved.parents:
        raise AppError(403, "FORBIDDEN", "Chemin hors de l'espace autorisé.")
    return current


def _kind(path: Path, is_dir: bool) -> str:
    if is_dir:
        return "folder"
    suffix = path.suffix.lower()
    if suffix in (".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".7z"):
        return "archive"
    if suffix in (".crt", ".pem", ".cer", ".key"):
        return "cert"
    if suffix in (".db", ".sqlite", ".sqlite3"):
        return "db"
    return "text"


def entry_for(path: Path) -> dict:
    stat = path.lstat()
    is_dir = path.is_dir() and not path.is_symlink()
    item = {
        "id": str(path),
        "name": path.name,
        "path": str(path.parent),
        "full_path": str(path),
        "is_folder": is_dir,
        "size_bytes": 0 if is_dir else int(stat.st_size),
        "size_label": "—" if is_dir else human_size(stat.st_size),
        "permissions": f"{stat.st_mode & 0o777:04o}",
        "modified": iso(datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).replace(tzinfo=None)),
        "kind": _kind(path, is_dir),
    }
    if is_dir:
        try:
            item["item_count"] = sum(1 for _ in path.iterdir())
        except OSError:
            item["item_count"] = None
    return item


def list_directory(user_path: str | None) -> dict:
    target = safe_resolve(user_path)
    if not target.exists():
        raise AppError(404, "NOT_FOUND", "Dossier introuvable.")
    if not target.is_dir():
        raise AppError(422, "VALIDATION_ERROR", "Le chemin n'est pas un dossier.")
    entries: list[dict] = []
    try:
        children = sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Lecture du dossier impossible.") from exc
    for child in children:
        if child.is_symlink():
            continue
        entries.append(entry_for(child))
    return {"path": str(target), "entries": entries}


def used_bytes(base: Path | None = None) -> int:
    base = base or uploads_root()
    total = 0
    for current, _dirs, files in os.walk(base, followlinks=False):
        for name in files:
            try:
                total += (Path(current) / name).lstat().st_size
            except OSError:
                continue
    return total


def create_folder(parent_path: str | None, name: str) -> dict:
    name = validate_name(name)
    parent = safe_resolve(parent_path)
    if not parent.exists():
        raise AppError(404, "NOT_FOUND", "Dossier parent introuvable.")
    if not parent.is_dir():
        raise AppError(422, "VALIDATION_ERROR", "Le chemin n'est pas un dossier.")
    destination = parent / name
    if destination.exists() or destination.is_symlink():
        raise AppError(409, "CONFLICT", "Un élément de ce nom existe déjà.")
    try:
        destination.mkdir()
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Création du dossier impossible.") from exc
    return entry_for(destination)


def save_uploads(files: list[UploadFile], dir_path: str | None) -> list[dict]:
    settings = get_settings()
    target_dir = safe_resolve(dir_path)
    if not target_dir.exists():
        raise AppError(404, "NOT_FOUND", "Dossier cible introuvable.")
    if not target_dir.is_dir():
        raise AppError(422, "VALIDATION_ERROR", "La cible n'est pas un dossier.")
    if not files:
        raise AppError(422, "VALIDATION_ERROR", "Aucun fichier fourni.")

    max_file = int(settings.max_upload_mb) * 1024 * 1024
    quota = int(settings.uploads_quota_gb) * 1024 * 1024 * 1024

    names: list[str] = []
    for upload in files:
        name = validate_name(upload.filename)
        destination = target_dir / name
        if destination.exists() or destination.is_symlink():
            raise AppError(409, "CONFLICT", f"Un fichier existe déjà : {name}")
        if name in names:
            raise AppError(409, "CONFLICT", "Fichier envoyé deux fois dans la même requête.")
        names.append(name)

    used = used_bytes()
    saved: list[dict] = []
    for upload, name in zip(files, names, strict=True):
        destination = target_dir / name
        temp_path = target_dir / f".part-{secrets.token_hex(12)}"
        size = 0
        try:
            with temp_path.open("xb") as handle:
                while True:
                    chunk = upload.file.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_file:
                        raise AppError(
                            413,
                            "PAYLOAD_TOO_LARGE",
                            f"Fichier trop volumineux : {name}.",
                            {"max_mb": settings.max_upload_mb},
                        )
                    handle.write(chunk)
            if used + size > quota:
                raise AppError(
                    413,
                    "QUOTA_EXCEEDED",
                    "Quota de stockage dépassé.",
                    {"quota_gb": settings.uploads_quota_gb},
                )
            os.replace(temp_path, destination)
        except AppError:
            temp_path.unlink(missing_ok=True)
            raise
        except OSError as exc:
            temp_path.unlink(missing_ok=True)
            raise AppError(502, "SOURCE_UNAVAILABLE", "Écriture du fichier impossible.") from exc
        used += size
        saved.append(entry_for(destination))
    return saved


def delete_path(user_path: str | None) -> dict:
    base = uploads_root()
    target = safe_resolve(user_path)
    if target == base:
        raise AppError(403, "FORBIDDEN", "Suppression de la racine interdite.")
    if not target.exists() and not target.is_symlink():
        raise AppError(404, "NOT_FOUND", "Élément introuvable.")
    if target.is_symlink():
        raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
    try:
        if target.is_dir():
            target.rmdir()
        else:
            target.unlink()
    except OSError as exc:
        raise AppError(409, "CONFLICT", "Suppression impossible (dossier non vide ?).") from exc
    return {"deleted": str(target)}
