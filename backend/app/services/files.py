"""Gestion des fichiers confinés à UPLOADS_ROOT (par défaut /home/fhima).

Règles de sécurité :
  - tout élément commençant par « . » est caché et refusé (liste, recherche,
    téléchargement, envoi, renommage, suppression, aperçu, édition) ;
  - « .. » et les liens symboliques sont refusés ;
  - aucun chemin ne peut sortir de la racine.
"""
from __future__ import annotations

import errno
import hashlib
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
MAX_TEXT_BYTES = 1024 * 1024  # 1 Mo : l'aperçu et l'édition exigent moins de 1 Mo.
MAX_SEARCH_LIMIT = 200
MAX_UPLOAD_DEPTH = 16


def uploads_root() -> Path:
    return Path(get_settings().uploads_root).resolve()


def permission_error() -> AppError:
    """Erreur explicite quand le service n'a pas les droits sur la racine."""
    root = uploads_root()
    return AppError(
        403,
        "FORBIDDEN",
        "Droits insuffisants du service sur UPLOADS_ROOT. "
        f"Exécuter en root : setfacl -R -m u:dashboard:rwX -m d:u:dashboard:rwX {root}",
    )


def validate_name(name: str | None) -> str:
    if (
        not isinstance(name, str)
        or not NAME_RE.match(name)
        or name in (".", "..")
        or name.startswith(".")
    ):
        raise AppError(422, "VALIDATION_ERROR", "Nom de fichier ou de dossier invalide.")
    return name


def _validate_relative_upload_path(raw: str) -> list[str]:
    """Valide un chemin relatif d'envoi (dossier + nom de fichier)."""
    if not isinstance(raw, str) or not raw or len(raw) > 1024 or "\x00" in raw:
        raise AppError(422, "VALIDATION_ERROR", "Chemin d'envoi invalide.")
    normalized = raw.replace("\\", "/")
    if normalized.startswith("/"):
        raise AppError(422, "VALIDATION_ERROR", "Chemin d'envoi invalide.")
    parts = normalized.split("/")
    if not parts or len(parts) > MAX_UPLOAD_DEPTH:
        raise AppError(422, "VALIDATION_ERROR", "Chemin d'envoi invalide.")
    for part in parts:
        if part in ("", ".", "..") or part.startswith("."):
            raise AppError(422, "VALIDATION_ERROR", "Nom ou dossier caché interdit.")
        validate_name(part)
    return parts


def safe_resolve(user_path: str | None) -> Path:
    """Résout un chemin dans la racine autorisée.

    Refuse « .. », tout élément commençant par « . », les liens symboliques et
    tout chemin hors de la racine.
    """
    settings = get_settings()
    base = uploads_root()
    if user_path is None or str(user_path).strip() in ("", "/"):
        return base
    raw_text = str(user_path).strip()
    if "\x00" in raw_text:
        raise AppError(403, "FORBIDDEN", "Chemin interdit.")
    raw = Path(raw_text)
    if ".." in raw.parts:
        raise AppError(403, "FORBIDDEN", "Chemin interdit.")

    if raw.is_absolute():
        rel: Path | None = None
        for root_candidate in (Path(settings.uploads_root), base):
            try:
                rel = raw.relative_to(root_candidate)
                break
            except ValueError:
                continue
        if rel is None:
            raise AppError(403, "FORBIDDEN", "Chemin hors de l'espace autorisé.")
    else:
        rel = raw

    current = base
    for part in rel.parts:
        if part == "":
            continue
        if part.startswith("."):
            raise AppError(403, "FORBIDDEN", "Élément caché interdit.")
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
            item["item_count"] = sum(
                1 for child in path.iterdir() if not child.name.startswith(".") and not child.is_symlink()
            )
        except OSError:
            item["item_count"] = None
    return item


def _is_hidden_name(name: str) -> bool:
    return name.startswith(".") or name in (".", "..")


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
        if _is_hidden_name(child.name) or child.is_symlink():
            continue
        entries.append(entry_for(child))
    return {"path": str(target), "entries": entries}


def used_bytes(base: Path | None = None) -> int:
    base = base or uploads_root()
    total = 0
    for current, dirs, files in os.walk(base, followlinks=False):
        dirs[:] = [
            d
            for d in dirs
            if not _is_hidden_name(d) and not (Path(current) / d).is_symlink()
        ]
        for name in files:
            if _is_hidden_name(name):
                continue
            path = Path(current) / name
            if path.is_symlink():
                continue
            try:
                total += path.lstat().st_size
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
    except PermissionError as exc:
        raise permission_error() from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Création du dossier impossible.") from exc
    return entry_for(destination)


def _ensure_subdirs(base_dir: Path, parts: list[str]) -> Path:
    """Crée les sous-dossiers d'un envoi de dossier, sans lien symbolique."""
    base = uploads_root()
    current = base_dir
    for part in parts:
        candidate = current / part
        if candidate.is_symlink():
            raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
        if candidate.exists():
            if not candidate.is_dir():
                raise AppError(409, "CONFLICT", f"Un fichier existe déjà : {part}")
        else:
            try:
                candidate.mkdir()
            except PermissionError as exc:
                raise permission_error() from exc
            except OSError as exc:
                raise AppError(502, "SOURCE_UNAVAILABLE", "Création du dossier impossible.") from exc
        resolved = candidate.resolve(strict=False)
        if resolved != base and base not in resolved.parents:
            raise AppError(403, "FORBIDDEN", "Chemin hors de l'espace autorisé.")
        current = candidate
    return current


def save_uploads(
    files: list[UploadFile],
    dir_path: str | None,
    relative_paths: list[str] | None = None,
) -> list[dict]:
    settings = get_settings()
    target_dir = safe_resolve(dir_path)
    if not target_dir.exists():
        raise AppError(404, "NOT_FOUND", "Dossier cible introuvable.")
    if not target_dir.is_dir():
        raise AppError(422, "VALIDATION_ERROR", "La cible n'est pas un dossier.")
    if not files:
        raise AppError(422, "VALIDATION_ERROR", "Aucun fichier fourni.")
    if relative_paths is not None and len(relative_paths) != len(files):
        raise AppError(422, "VALIDATION_ERROR", "Chemins d'envoi incohérents.")

    max_file = int(settings.max_upload_mb) * 1024 * 1024
    quota = int(settings.uploads_quota_gb) * 1024 * 1024 * 1024

    plans: list[tuple[UploadFile, list[str], Path]] = []
    seen: set[str] = set()
    for index, upload in enumerate(files):
        if relative_paths is None:
            # Envoi simple : le nom du fichier est un seul segment.
            parts = [validate_name(upload.filename)]
        else:
            parts = _validate_relative_upload_path(relative_paths[index])
        key = "/".join(parts)
        if key in seen:
            raise AppError(409, "CONFLICT", "Fichier envoyé deux fois dans la même requête.")
        seen.add(key)
        destination = target_dir.joinpath(*parts)
        if destination.exists() or destination.is_symlink():
            raise AppError(409, "CONFLICT", f"Un élément existe déjà : {key}")
        # Vérifie qu'aucun dossier intermédiaire existant n'est un lien.
        probe = target_dir
        for part in parts[:-1]:
            probe = probe / part
            if probe.is_symlink():
                raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
        plans.append((upload, parts, destination))

    used = used_bytes()
    saved: list[dict] = []
    for upload, parts, destination in plans:
        parent_dir = _ensure_subdirs(target_dir, parts[:-1])
        destination = parent_dir / parts[-1]
        if destination.exists() or destination.is_symlink():
            raise AppError(409, "CONFLICT", f"Un élément existe déjà : {'/'.join(parts)}")
        temp_path = parent_dir / f".part-{secrets.token_hex(12)}"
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
                            f"Fichier trop volumineux : {parts[-1]}.",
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
        except PermissionError as exc:
            temp_path.unlink(missing_ok=True)
            raise permission_error() from exc
        except OSError as exc:
            temp_path.unlink(missing_ok=True)
            raise AppError(502, "SOURCE_UNAVAILABLE", "Écriture du fichier impossible.") from exc
        used += size
        saved.append(entry_for(destination))
    return saved


def rename_path(user_path: str | None, new_name: str) -> dict:
    name = validate_name(new_name)
    target = safe_resolve(user_path)
    base = uploads_root()
    if target == base:
        raise AppError(403, "FORBIDDEN", "Renommage de la racine interdit.")
    if not target.exists():
        raise AppError(404, "NOT_FOUND", "Élément introuvable.")
    if target.is_symlink():
        raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
    destination = target.parent / name
    if destination.exists() or destination.is_symlink():
        raise AppError(409, "CONFLICT", "Un élément de ce nom existe déjà.")
    if destination.resolve(strict=False) != destination.absolute():
        raise AppError(403, "FORBIDDEN", "Chemin hors de l'espace autorisé.")
    try:
        target.rename(destination)
    except PermissionError as exc:
        raise permission_error() from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Renommage impossible.") from exc
    return entry_for(destination)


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
    except PermissionError as exc:
        raise permission_error() from exc
    except OSError as exc:
        if exc.errno in (errno.ENOTEMPTY, errno.EEXIST):
            raise AppError(409, "CONFLICT", "Suppression impossible : le dossier n'est pas vide.") from exc
        raise AppError(502, "SOURCE_UNAVAILABLE", "Suppression impossible.") from exc
    return {"deleted": str(target)}


def search_entries(user_path: str | None, query: str, limit: int = 100) -> list[dict]:
    """Recherche récursive par nom, sans jamais traverser les éléments cachés ni les liens."""
    target = safe_resolve(user_path)
    if not target.exists():
        raise AppError(404, "NOT_FOUND", "Dossier introuvable.")
    if not target.is_dir():
        raise AppError(422, "VALIDATION_ERROR", "Le chemin n'est pas un dossier.")
    needle = (query or "").strip().lower()
    if not needle or len(needle) > 128 or "\x00" in needle:
        return []
    limit = max(1, min(int(limit), MAX_SEARCH_LIMIT))
    results: list[dict] = []
    base = uploads_root()
    for current, dirs, files in os.walk(target, followlinks=False):
        current_path = Path(current)
        dirs[:] = sorted(
            d
            for d in dirs
            if not _is_hidden_name(d) and not (current_path / d).is_symlink()
        )
        for name in sorted(dirs) + sorted(files):
            if _is_hidden_name(name):
                continue
            child = current_path / name
            if child.is_symlink():
                continue
            try:
                rel = child.relative_to(base).as_posix()
            except ValueError:
                continue
            if needle in name.lower() or needle in rel.lower():
                if len(results) >= limit:
                    return results
                results.append(entry_for(child))
    return results


def _validate_text_target(user_path: str | None) -> Path:
    target = safe_resolve(user_path)
    if not target.exists():
        raise AppError(404, "NOT_FOUND", "Fichier introuvable.")
    if target.is_symlink():
        raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
    if not target.is_file():
        raise AppError(422, "VALIDATION_ERROR", "Le chemin n'est pas un fichier.")
    return target


def read_text_file(user_path: str | None) -> dict:
    target = _validate_text_target(user_path)
    try:
        size = target.lstat().st_size
    except PermissionError as exc:
        raise permission_error() from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Lecture du fichier impossible.") from exc
    if size >= MAX_TEXT_BYTES:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Fichier trop volumineux pour l'aperçu (moins de 1 Mo requis).",
        )
    try:
        raw = target.read_bytes()
    except PermissionError as exc:
        raise permission_error() from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Lecture du fichier impossible.") from exc
    if b"\x00" in raw:
        raise AppError(422, "VALIDATION_ERROR", "Le fichier n'est pas un fichier texte.")
    try:
        content = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise AppError(422, "VALIDATION_ERROR", "Le fichier n'est pas un fichier texte UTF-8.") from exc
    entry = entry_for(target)
    entry["content"] = content
    entry["sha256"] = hashlib.sha256(raw).hexdigest()
    return entry


def write_text_file(user_path: str | None, content: str, expected_sha256: str) -> dict:
    if not isinstance(content, str):
        raise AppError(422, "VALIDATION_ERROR", "Contenu invalide.")
    encoded = content.encode("utf-8")
    if len(encoded) >= MAX_TEXT_BYTES:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Fichier trop volumineux pour l'édition (moins de 1 Mo requis).",
        )
    target = _validate_text_target(user_path)
    try:
        current = target.read_bytes()
        mode = target.lstat().st_mode & 0o777
    except PermissionError as exc:
        raise permission_error() from exc
    except OSError as exc:
        raise AppError(502, "SOURCE_UNAVAILABLE", "Lecture du fichier impossible.") from exc
    current_sha = hashlib.sha256(current).hexdigest()
    if current_sha != expected_sha256.lower():
        raise AppError(
            409,
            "CONFLICT",
            "Le fichier a été modifié par une autre action. Rechargez-le avant d'enregistrer.",
            {"current_sha256": current_sha},
        )
    temp_path = target.parent / f".part-{secrets.token_hex(12)}"
    try:
        temp_path.write_bytes(encoded)
        os.chmod(temp_path, mode)
        if target.is_symlink():
            raise AppError(403, "FORBIDDEN", "Lien symbolique interdit.")
        os.replace(temp_path, target)
    except AppError:
        temp_path.unlink(missing_ok=True)
        raise
    except PermissionError as exc:
        temp_path.unlink(missing_ok=True)
        raise permission_error() from exc
    except OSError as exc:
        temp_path.unlink(missing_ok=True)
        raise AppError(502, "SOURCE_UNAVAILABLE", "Écriture du fichier impossible.") from exc
    entry = entry_for(target)
    entry["sha256"] = hashlib.sha256(encoded).hexdigest()
    return entry
