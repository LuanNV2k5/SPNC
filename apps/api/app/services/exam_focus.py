from datetime import datetime, timezone, timedelta
from uuid import UUID
from typing import Literal
from pydantic import BaseModel, Field, AwareDatetime
from fastapi import HTTPException
from sqlalchemy import select
from app.models.exam import ExamParticipation, Exam
from app.models.user import User
from app.repositories.academic import student_assigned_to_exam

class FocusEvent(BaseModel):
    id: UUID
    kind: Literal["FULLSCREEN_ENTER", "FULLSCREEN_EXIT", "WINDOW_LEFT", "WINDOW_RETURNED", "FULLSCREEN_UNAVAILABLE", "EXAM_PAGE_LEFT", "EXAM_PAGE_RETURNED"]
    occurred_at: AwareDatetime
    duration_ms: int = Field(default=0, ge=0, le=604800000)

class FocusBatch(BaseModel):
    events: list[FocusEvent] = Field(min_length=1, max_length=50)

def append_events(db, student, exam_id, batch):
    exam = db.get(Exam, exam_id)
    if not exam or not student_assigned_to_exam(db, exam_id, student.id):
        raise HTTPException(404, "Participation not found")
    if not exam.observe_focus_events:
        return {"accepted": 0}
    participation = db.scalar(select(ExamParticipation).where(
        ExamParticipation.exam_id == exam_id, ExamParticipation.student_id == student.id,
    ).with_for_update())
    if not participation or not participation.started_at or not student_assigned_to_exam(db, exam_id, student.id):
        raise HTTPException(404, "Participation not found")
    old = participation.focus_events or []
    seen = {event["id"] for event in old}
    now = datetime.now(timezone.utc)
    incoming = []
    for event in batch.events:
        if str(event.id) in seen:
            continue
        if event.occurred_at < participation.started_at - timedelta(minutes=2) or event.occurred_at > now + timedelta(minutes=2):
            raise HTTPException(422, "Event time outside observed participation")
        incoming.append({**event.model_dump(mode="json"), "received_at": now.isoformat()})
        seen.add(str(event.id))
    if len(old) + len(incoming) > 5000:
        raise HTTPException(409, "Focus event limit reached")
    participation.focus_events = old + incoming
    db.flush()
    return {"accepted": len(batch.events)}

def teacher_events(db, teacher, exam_id):
    exam = db.get(Exam, exam_id)
    if not exam or exam.owner_id != teacher.id:
        raise HTTPException(404, "Exam not found")
    rows = db.execute(select(ExamParticipation, User).join(User, User.id == ExamParticipation.student_id).where(
        ExamParticipation.exam_id == exam_id,
    )).all()
    return {"items": [{"student_id": user.id, "full_name": user.full_name,
                       "events": participation.focus_events or []} for participation, user in rows]}
