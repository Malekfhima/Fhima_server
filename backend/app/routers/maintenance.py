"""Maintenance : nettoyage, sauvegarde, mise à jour de stack (tâches de fond)."""
from __future__ import annotations

import time

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DbSession

from app.config import get_settings
from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin
from app.errors import AppError
from app.integrations.sudo_runner import run_script
from app.models import BackupRun
from app.schemas.settings import ConfirmRequest, PruneRequest
from app.security.audit import write_audit
from app.services.jobs import job_public, start_job

router = APIRouter(prefix="/maintenance", tags=["maintenance"])

_PRUNE_ARGS = {
    "images": "prune-images",
    "cache": "prune-cache",
    "all": "prune-all",
}


class BackupRunRequest(BaseModel):
    confirm: bool = False
    repo: str | None = Field(default=None, max_length=128)


def _make_script_worker(script: str, args: list[str], fail_message: str, timeout: int = 600):
    def worker(db: DbSession, job, progress) -> dict:
        progress(10, "Exécution en cours…")
        proc = run_script(script, args, timeout=timeout)
        if proc.returncode != 0:
            raise AppError(
                502,
                "SOURCE_UNAVAILABLE",
                fail_message,
                {"exit_code": proc.returncode, "output": (proc.stderr or proc.stdout or "")[-1000:]},
            )
        progress(95, "Finalisation…")
        return {"exit_code": proc.returncode, "output": (proc.stdout or "")[-4000:]}

    return worker


def _resolve_backup_repo(payload: BackupRunRequest) -> tuple[str, str]:
    """Valide le dépôt demandé et retourne (repo, cible d'audit)."""
    allowed = get_settings().backup_repos_list
    if not allowed:
        raise AppError(409, "NOT_CONFIGURED", "Aucun dépôt de sauvegarde configuré.")
    repo = payload.repo
    if repo is None:
        if len(allowed) == 1:
            repo = allowed[0]
        else:
            raise AppError(422, "VALIDATION_ERROR", "Précisez le dépôt de sauvegarde.")
    if repo not in allowed:
        raise AppError(404, "NOT_FOUND", "Dépôt de sauvegarde inconnu.")
    return repo, repo


def _make_backup_worker(repo: str):
    def worker(db: DbSession, job, progress) -> dict:
        run = BackupRun(target=repo, status="running", message="Sauvegarde en cours…")
        db.add(run)
        db.commit()
        started = time.monotonic()
        progress(10, f"Sauvegarde de {repo} en cours…")
        try:
            proc = run_script("backup-run.sh", [repo], timeout=3600)
        except AppError as exc:
            run.status = "failed"
            run.duration_s = int(time.monotonic() - started)
            run.message = exc.message
            db.commit()
            raise
        run.duration_s = int(time.monotonic() - started)
        output = ((proc.stdout or "") + (proc.stderr or "")).strip()
        if proc.returncode != 0:
            run.status = "failed"
            run.message = (
                f"Dépôt « {repo} » non configuré sur le serveur (/etc/sentinel/backup.d/{repo}.conf absent)"
                if proc.returncode == 66
                else f"Code retour {proc.returncode}"
            )
            if output and proc.returncode != 66:
                run.message = f"{run.message} : {output[-500:]}"
            db.commit()
            raise AppError(
                502,
                "SOURCE_UNAVAILABLE",
                "Échec de la sauvegarde.",
                {"exit_code": proc.returncode, "output": output[-1000:]},
            )
        run.status = "success"
        run.message = "Sauvegarde terminée"
        db.commit()
        progress(95, "Sauvegarde terminée…")
        return {
            "repo": repo,
            "duration_s": run.duration_s,
            "output": (proc.stdout or "")[-4000:],
        }

    return worker


def _require_confirm(confirm: bool, message: str) -> None:
    if not confirm:
        raise AppError(422, "VALIDATION_ERROR", message)


def _ok_audit(db: DbSession, auth: AuthContext, request: Request, action: str, target: str) -> None:
    write_audit(
        db,
        category="Maintenance",
        action=action,
        target=target,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()


def _fail(db: DbSession, auth: AuthContext, request: Request, action: str, target: str, exc: AppError) -> None:
    write_audit(
        db,
        category="Maintenance",
        action=action,
        target=target,
        result="error",
        actor=auth.user.username,
        ip=client_ip(request),
        detail=exc.message,
        commit=True,
    )


@router.post("/docker/prune", status_code=status.HTTP_202_ACCEPTED)
def docker_prune(
    payload: PruneRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        _require_confirm(payload.confirm, "Confirmation requise pour nettoyer Docker.")
        job = start_job(
            db,
            type_="docker_prune",
            target=payload.scope,
            lock_key="docker_prune",
            actor=auth.user.username,
            worker=_make_script_worker(
                "docker-maintenance.sh",
                [_PRUNE_ARGS[payload.scope]],
                "Échec du nettoyage Docker.",
                timeout=1800,
            ),
        )
    except AppError as exc:
        _fail(db, auth, request, "docker_prune", payload.scope, exc)
        raise
    _ok_audit(db, auth, request, "docker_prune", payload.scope)
    return {"data": job_public(job)}


@router.post("/apt/purge", status_code=status.HTTP_202_ACCEPTED)
def apt_purge(
    payload: ConfirmRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        _require_confirm(payload.confirm, "Confirmation requise pour nettoyer le cache APT.")
        job = start_job(
            db,
            type_="apt_purge",
            target="apt",
            lock_key="apt_purge",
            actor=auth.user.username,
            worker=_make_script_worker("apt-purge.sh", [], "Échec du nettoyage APT."),
        )
    except AppError as exc:
        _fail(db, auth, request, "apt_purge", "apt", exc)
        raise
    _ok_audit(db, auth, request, "apt_purge", "apt")
    return {"data": job_public(job)}


@router.post("/journal/vacuum", status_code=status.HTTP_202_ACCEPTED)
def journal_vacuum(
    payload: ConfirmRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        _require_confirm(payload.confirm, "Confirmation requise pour réduire le journal.")
        job = start_job(
            db,
            type_="journal_vacuum",
            target="journal",
            lock_key="journal_vacuum",
            actor=auth.user.username,
            worker=_make_script_worker("journal-vacuum.sh", [], "Échec de la réduction du journal."),
        )
    except AppError as exc:
        _fail(db, auth, request, "journal_vacuum", "journal", exc)
        raise
    _ok_audit(db, auth, request, "journal_vacuum", "journal")
    return {"data": job_public(job)}


@router.post("/stacks/{stack}/update", status_code=status.HTTP_202_ACCEPTED)
def stack_update(
    stack: str,
    payload: ConfirmRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    try:
        if stack not in get_settings().updatable_stacks_list:
            raise AppError(404, "NOT_FOUND", "Stack inconnue ou non autorisée.")
        _require_confirm(payload.confirm, "Confirmation requise pour mettre à jour cette stack.")
        job = start_job(
            db,
            type_="stack_update",
            target=stack,
            lock_key=f"stack:{stack}",
            actor=auth.user.username,
            worker=_make_script_worker(
                "docker-maintenance.sh",
                ["stack-update", stack],
                f"Échec de la mise à jour de {stack}.",
                timeout=1800,
            ),
        )
    except AppError as exc:
        _fail(db, auth, request, "stack_update", stack, exc)
        raise
    _ok_audit(db, auth, request, "stack_update", stack)
    return {"data": job_public(job)}


@router.post("/backups/run", status_code=status.HTTP_202_ACCEPTED)
def backup_run(
    payload: BackupRunRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    target = payload.repo or ""
    try:
        repo, target = _resolve_backup_repo(payload)
        _require_confirm(payload.confirm, "Confirmation requise pour lancer une sauvegarde.")
        job = start_job(
            db,
            type_="backup_run",
            target=repo,
            lock_key=f"backup:{repo}",
            actor=auth.user.username,
            worker=_make_backup_worker(repo),
        )
    except AppError as exc:
        _fail(db, auth, request, "backup_run", target, exc)
        raise
    write_audit(
        db,
        category="Sauvegardes",
        action="backup_run",
        target=repo,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": job_public(job)}


@router.post("/backups/restore-test", status_code=status.HTTP_202_ACCEPTED)
def backup_restore_test(
    payload: BackupRunRequest,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    """Test de restauration d'un fichier témoin dans un dossier temporaire."""
    target = payload.repo or ""
    try:
        repo, target = _resolve_backup_repo(payload)
        _require_confirm(payload.confirm, "Confirmation requise pour tester la restauration.")
        job = start_job(
            db,
            type_="backup_restore_test",
            target=repo,
            lock_key=f"backup-restore-test:{repo}",
            actor=auth.user.username,
            worker=_make_script_worker(
                "backup-restore-test.sh",
                [repo],
                "Échec du test de restauration.",
                timeout=1800,
            ),
        )
    except AppError as exc:
        _fail(db, auth, request, "backup_restore_test", target, exc)
        raise
    write_audit(
        db,
        category="Sauvegardes",
        action="restore_test",
        target=repo,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
    )
    db.commit()
    return {"data": job_public(job)}
