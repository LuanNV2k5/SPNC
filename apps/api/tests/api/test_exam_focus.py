from datetime import datetime, timezone
from uuid import uuid4
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from app.db.session import SessionLocal
from app.models.user import User
from app.models.exam import Exam, ExamParticipation
from app.services.exam_focus import FocusBatch, FocusEvent, append_events, teacher_events

def test_payload_validation():
    with pytest.raises(ValidationError):
        FocusEvent(id=uuid4(), kind="UNTRUSTED", occurred_at=datetime.now(timezone.utc))
    with pytest.raises(ValidationError):
        FocusBatch(events=[])
    with pytest.raises(ValidationError):
        FocusEvent(id=uuid4(), kind="WINDOW_LEFT", occurred_at=datetime.now(timezone.utc), duration_ms=-1)

def test_demo_permissions_and_retry():
    db = SessionLocal()
    try:
        student = db.scalar(select(User).where(User.username == "studentMS001"))
        other = db.scalar(select(User).where(User.username == "studentMS002"))
        teacher = db.scalar(select(User).where(User.username == "teacherMS001"))
        exam = db.scalar(select(Exam).where(Exam.title == "Demo · Tổng hai số · Còn hạn"))
        if not all((student, other, teacher, exam)):
            pytest.skip("Local demo fixture required")
        p = db.scalar(select(ExamParticipation).where(ExamParticipation.exam_id == exam.id, ExamParticipation.student_id == student.id))
        if not p:
            p = ExamParticipation(exam_id=exam.id, student_id=student.id, status="IN_PROGRESS", started_at=datetime.now(timezone.utc))
            db.add(p)
            db.flush()
        before = len(p.focus_events)
        batch = FocusBatch(events=[FocusEvent(id=uuid4(), kind="WINDOW_LEFT", occurred_at=datetime.now(timezone.utc))])
        append_events(db, student, exam.id, batch)
        append_events(db, student, exam.id, batch)
        assert len(p.focus_events) == before + 1
        assert teacher_events(db, teacher, exam.id)["items"]
        with pytest.raises(HTTPException) as error:
            teacher_events(db, SimpleNamespace(id=uuid4()), exam.id)
        assert error.value.status_code == 404
        with pytest.raises(HTTPException) as error:
            append_events(db, other, exam.id, batch)
        assert error.value.status_code == 404
    finally:
        db.rollback()
        db.close()
