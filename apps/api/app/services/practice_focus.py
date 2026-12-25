"""Objective fullscreen/window-focus events for class-published practice tasks."""
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import select

from app.models.problem import ProblemClassPublication
from app.models.session import CodingSession


class PracticeFocusEvent(BaseModel):
    id: UUID
    kind: Literal["FULLSCREEN_ENTER", "FULLSCREEN_EXIT", "WINDOW_LEFT", "WINDOW_RETURNED", "FULLSCREEN_UNAVAILABLE"]
    occurred_at: AwareDatetime
    duration_ms: int = Field(default=0, ge=0, le=604800000)


class PracticeFocusBatch(BaseModel):
    events: list[PracticeFocusEvent] = Field(min_length=1, max_length=50)


def append_events(db, student, session_id: UUID, batch: PracticeFocusBatch):
    session = db.scalar(select(CodingSession).where(
        CodingSession.id == session_id, CodingSession.student_id == student.id).with_for_update())
    if not session or not session.assignment_class_id:
        raise HTTPException(404, "Assignment session not found")
    publication = db.scalar(select(ProblemClassPublication).where(
        ProblemClassPublication.class_id == session.assignment_class_id,
        ProblemClassPublication.problem_id == session.problem_id))
    if not publication or not publication.fullscreen_required:
        raise HTTPException(404, "Fullscreen monitoring is not enabled for this assignment")
    old = session.focus_events or []
    seen = {event["id"] for event in old}
    now = datetime.now(timezone.utc)
    incoming = []
    for event in batch.events:
        if str(event.id) in seen:
            continue
        if event.occurred_at < session.opened_at - timedelta(minutes=2) or event.occurred_at > now + timedelta(minutes=2):
            raise HTTPException(422, "Event time outside observed session")
        incoming.append({**event.model_dump(mode="json"), "received_at": now.isoformat()})
        seen.add(str(event.id))
    if len(old) + len(incoming) > 1000:
        raise HTTPException(409, "Focus event limit reached")
    session.focus_events = old + incoming
    db.flush()
    return {"accepted": len(batch.events)}
