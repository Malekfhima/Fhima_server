"""Sessions actives : consultation et révocation, réservées aux administrateurs."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from app.db import get_db
from app.deps import AuthContext, client_ip, require_admin
from app.errors import AppError
from app.models import Session as SessionRow
from app.models import User
from app.security.audit import write_audit
from app.security.sessions import live_session_filter, revoke_session
from app.utils import iso

router = APIRouter(prefix="/sessions", tags=["sessions"], dependencies=[Depends(require_admin)])


@router.get("")
def list_sessions(
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    rows = db.execute(
        select(SessionRow, User)
        .join(User, User.id == SessionRow.user_id)
        .where(*live_session_filter())
        .order_by(SessionRow.created_at.desc(), SessionRow.id.desc())
    ).all()
    # Ni le jeton ni son empreinte ne sont renvoyés.
    return {
        "data": [
            {
                "id": session.id,
                "username": user.username,
                "role": user.role,
                "ip": session.ip,
                "user_agent": session.user_agent,
                "created_at": iso(session.created_at),
                "expires_at": iso(session.expires_at),
                "is_current": session.id == auth.session.id,
            }
            for session, user in rows
        ]
    }


@router.post("/revoke-others")
def revoke_my_other_sessions(
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> dict:
    """Ferme les autres sessions du compte connecté, sans toucher aux autres comptes."""
    rows = db.scalars(
        select(SessionRow).where(
            *live_session_filter(),
            SessionRow.user_id == auth.user.id,
            SessionRow.id != auth.session.id,
        )
    ).all()
    for row in rows:
        revoke_session(db, row)
    write_audit(
        db,
        category="Authentification",
        action="sessions_revoke_others",
        target=auth.user.username,
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
        detail=f"{len(rows)} session(s) fermée(s)",
    )
    db.commit()
    return {"data": {"revoked": len(rows)}}


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_one_session(
    session_id: int,
    request: Request,
    auth: AuthContext = Depends(require_admin),
    db: DbSession = Depends(get_db),
) -> Response:
    if session_id == auth.session.id:
        raise AppError(409, "CONFLICT", "Utilisez « Déconnexion » pour fermer votre session actuelle.")
    session = db.scalar(select(SessionRow).where(*live_session_filter(), SessionRow.id == session_id))
    if session is None:
        raise AppError(404, "NOT_FOUND", "Session introuvable ou déjà fermée.")
    user = db.get(User, session.user_id)
    revoke_session(db, session)
    write_audit(
        db,
        category="Authentification",
        action="session_revoke",
        target=user.username if user else str(session.user_id),
        result="success",
        actor=auth.user.username,
        ip=client_ip(request),
        detail=f"session {session.id}, IP {session.ip or 'inconnue'}",
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
