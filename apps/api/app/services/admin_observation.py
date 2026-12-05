import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.repositories import admin_observation as repo


def sessions(db: Session, page: int, size: int, search: str | None, class_id: uuid.UUID | None, status: str | None):
    items, total = repo.list_sessions(db, page=page, size=size, search=search, class_id=class_id, status=status)
    return {"items": items, "total": total, "page": page, "size": size}


def signals(db: Session, page: int, size: int, search: str | None, class_id: uuid.UUID | None,
            status: str | None, signal_type: str | None):
    items, total = repo.list_signals(db, page=page, size=size, search=search, class_id=class_id,
                                     status=status, signal_type=signal_type)
    return {"items": items, "total": total, "page": page, "size": size}


def timeline(db: Session, session_id: uuid.UUID, skip: int, limit: int):
    result = repo.timeline(db, session_id, skip, limit)
    if result is None:
        raise HTTPException(status_code=404, detail={"error_code": "SESSION_NOT_FOUND", "message": "Session not found"})
    return result
