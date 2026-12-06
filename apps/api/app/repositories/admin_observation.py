"""System-wide, read-only observation queries for administrators."""
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.orm import Session

from app.models.class_org import Class, ClassMembership
from app.models.exam import Exam, ExamParticipation
from app.models.observation import AttentionSignal
from app.models.problem import Problem
from app.models.run_submit import Submission
from app.models.session import CodingSession
from app.models.trace import CodeSnapshot, TraceEvent
from app.models.user import User


def _class_names(db: Session, student_ids: list):
    if not student_ids:
        return {}
    rows = db.execute(select(ClassMembership.student_id, Class.name)
        .join(Class, Class.id == ClassMembership.class_id)
        .where(ClassMembership.student_id.in_(student_ids), ClassMembership.is_active.is_(True))
        .order_by(Class.name)).all()
    result = {}
    for student_id, name in rows:
        result.setdefault(student_id, []).append(name)
    return result


def list_sessions(db: Session, *, page: int, size: int, search: str | None, class_id, status: str | None):
    stmt = select(CodingSession, User, Problem).join(User, User.id == CodingSession.student_id).join(Problem, Problem.id == CodingSession.problem_id)
    if class_id:
        stmt = stmt.join(ClassMembership, and_(ClassMembership.student_id == CodingSession.student_id,
            ClassMembership.is_active.is_(True), ClassMembership.class_id == class_id))
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.username.ilike(term), User.full_name.ilike(term), Problem.title.ilike(term)))
    if status:
        stmt = stmt.where(CodingSession.status == status)
    count = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.execute(stmt.order_by(desc(CodingSession.opened_at), desc(CodingSession.id)).offset((page - 1) * size).limit(size)).all()
    ids = [row[0].id for row in rows]
    classes = _class_names(db, [row[1].id for row in rows])
    signal_counts = dict(db.execute(select(AttentionSignal.session_id, func.count(AttentionSignal.id))
        .where(AttentionSignal.session_id.in_(ids)).group_by(AttentionSignal.session_id)).all()) if ids else {}
    activity = dict(db.execute(select(TraceEvent.session_id, func.max(TraceEvent.server_timestamp))
        .where(TraceEvent.session_id.in_(ids)).group_by(TraceEvent.session_id)).all()) if ids else {}
    exams = dict(db.execute(select(CodingSession.id, Exam.title).join(ExamParticipation, ExamParticipation.id == CodingSession.exam_participation_id)
        .join(Exam, Exam.id == ExamParticipation.exam_id).where(CodingSession.id.in_(ids))).all()) if ids else {}
    latest_sub = (select(Submission.session_id, Submission.verdict,
        func.row_number().over(partition_by=Submission.session_id, order_by=(desc(Submission.created_at), desc(Submission.id))).label("rn"))
        .where(Submission.session_id.in_(ids)).subquery()) if ids else None
    verdicts = dict(db.execute(select(latest_sub.c.session_id, latest_sub.c.verdict).where(latest_sub.c.rn == 1)).all()) if latest_sub is not None else {}
    items = []
    for session, student, problem in rows:
        items.append(dict(id=session.id, student_id=student.id, student_name=student.full_name, username=student.username,
            class_names=classes.get(student.id, []), problem_id=problem.id, problem_title=problem.title,
            context="EXAM" if session.is_exam_context else "PRACTICE", exam_title=exams.get(session.id),
            status=str(getattr(session.status, "value", session.status)), opened_at=session.opened_at, ended_at=session.ended_at,
            latest_activity_at=activity.get(session.id), latest_submission_verdict=verdicts.get(session.id), signal_count=signal_counts.get(session.id, 0)))
    return items, count


def list_signals(db: Session, *, page: int, size: int, search: str | None, class_id, status: str | None, signal_type: str | None):
    stmt = select(AttentionSignal, User, Problem).join(User, User.id == AttentionSignal.student_id).join(CodingSession, CodingSession.id == AttentionSignal.session_id).join(Problem, Problem.id == CodingSession.problem_id)
    if class_id:
        stmt = stmt.join(ClassMembership, and_(ClassMembership.student_id == AttentionSignal.student_id, ClassMembership.is_active.is_(True), ClassMembership.class_id == class_id))
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.username.ilike(term), User.full_name.ilike(term), Problem.title.ilike(term)))
    if status:
        stmt = stmt.where(AttentionSignal.status == status)
    if signal_type:
        stmt = stmt.where(AttentionSignal.signal_type == signal_type)
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.execute(stmt.order_by(desc(AttentionSignal.detected_at), desc(AttentionSignal.id)).offset((page - 1) * size).limit(size)).all()
    names = _class_names(db, [row[1].id for row in rows])
    items = [dict(id=signal.id, session_id=signal.session_id, student_id=student.id, student_name=student.full_name,
        username=student.username, class_names=names.get(student.id, []), problem_title=problem.title,
        signal_type=str(getattr(signal.signal_type, "value", signal.signal_type)), status=str(getattr(signal.status, "value", signal.status)),
        detected_at=signal.detected_at, evidence=signal.evidence or {}) for signal, student, problem in rows]
    return items, total


def timeline(db: Session, session_id, skip: int, limit: int):
    session = db.get(CodingSession, session_id)
    if not session:
        return None
    items = list(db.scalars(select(TraceEvent).where(TraceEvent.session_id == session_id).order_by(TraceEvent.sequence_number).offset(skip).limit(limit)).all())
    total = db.scalar(select(func.count(TraceEvent.id)).where(TraceEvent.session_id == session_id)) or 0
    latest_activity = db.scalar(select(func.max(TraceEvent.server_timestamp)).where(TraceEvent.session_id == session_id))
    student = db.get(User, session.student_id)
    problem = db.get(Problem, session.problem_id)
    exams = db.execute(select(Exam.title).join(ExamParticipation, ExamParticipation.exam_id == Exam.id).where(ExamParticipation.id == session.exam_participation_id)).scalar_one_or_none() if session.exam_participation_id else None
    names = _class_names(db, [session.student_id]).get(session.student_id, [])
    signals = list_signals_for_session(db, session_id)
    snapshots = list(db.execute(select(CodeSnapshot.id, CodeSnapshot.reason, CodeSnapshot.language, CodeSnapshot.line_count, CodeSnapshot.created_at)
        .where(CodeSnapshot.session_id == session_id).order_by(CodeSnapshot.created_at)).all())
    session_item = dict(id=session.id, student_id=student.id, student_name=student.full_name, username=student.username,
        class_names=names, problem_id=problem.id, problem_title=problem.title,
        context="EXAM" if session.is_exam_context else "PRACTICE", exam_title=exams,
        status=str(getattr(session.status, "value", session.status)), opened_at=session.opened_at, ended_at=session.ended_at,
        latest_activity_at=latest_activity, latest_submission_verdict=None, signal_count=len(signals))
    from app.repositories.trace import get_trace_state
    highest, next_expected = get_trace_state(db, session_id)
    return dict(session=session_item, events=items, total_events=total, skip=skip, limit=limit,
        state={"highest_contiguous_sequence": highest, "next_expected_sequence": next_expected}, signals=signals,
        snapshots=[dict(id=row[0], reason=row[1], language=row[2], line_count=row[3], created_at=row[4]) for row in snapshots])


def list_signals_for_session(db: Session, session_id):
    rows = db.execute(select(AttentionSignal, User, Problem)
        .join(User, User.id == AttentionSignal.student_id)
        .join(CodingSession, CodingSession.id == AttentionSignal.session_id)
        .join(Problem, Problem.id == CodingSession.problem_id)
        .where(AttentionSignal.session_id == session_id)
        .order_by(AttentionSignal.detected_at, AttentionSignal.id)).all()
    names = _class_names(db, [row[1].id for row in rows])
    return [dict(id=signal.id, session_id=signal.session_id, student_id=student.id, student_name=student.full_name,
        username=student.username, class_names=names.get(student.id, []), problem_title=problem.title,
        signal_type=str(getattr(signal.signal_type, "value", signal.signal_type)),
        status=str(getattr(signal.status, "value", signal.status)), detected_at=signal.detected_at,
        evidence=signal.evidence or {}) for signal, student, problem in rows]
