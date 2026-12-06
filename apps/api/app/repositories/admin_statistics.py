"""Aggregated class/exam statistics across the system for ADMIN reporting."""
from datetime import datetime

from sqlalchemy import and_, case, distinct, func, or_, select
from sqlalchemy.orm import Session

from app.models.class_org import Class, ClassMembership
from app.models.exam import Exam, ExamAssignment, ExamParticipation
from app.models.run_submit import RunStatus, RunVerdict, Submission
from app.models.session import CodingSession
from app.models.trace import TraceEvent
from app.models.user import User
from app.services.observation_auth import session_visible_in_class_clause


def _activity_subquery(date_from: datetime | None, date_to_exclusive: datetime | None):
    return (select(TraceEvent.session_id.label("session_id"),
                   func.max(TraceEvent.server_timestamp).label("latest_activity_at"))
            .where(*_date_conditions(TraceEvent.server_timestamp, date_from, date_to_exclusive))
            .group_by(TraceEvent.session_id).subquery("session_activity"))


def _date_conditions(column, date_from: datetime | None, date_to_exclusive: datetime | None):
    conditions = []
    if date_from is not None:
        conditions.append(column >= date_from)
    if date_to_exclusive is not None:
        conditions.append(column < date_to_exclusive)
    return conditions


def _summary_from_rows(db: Session, grouped, total: int):
    sums = db.execute(select(
        func.coalesce(func.sum(grouped.c.student_scope_count), 0),
        func.coalesce(func.sum(grouped.c.session_count), 0),
        func.coalesce(func.sum(grouped.c.submission_count), 0),
        func.coalesce(func.sum(grouped.c.judged_submission_count), 0),
        func.coalesce(func.sum(grouped.c.accepted_submission_count), 0),
    ).select_from(grouped)).one()
    students, sessions, submissions, judged, accepted = (int(value or 0) for value in sums)
    return {"entity_count": total, "student_scope_count": students, "session_count": sessions,
            "submission_count": submissions, "judged_submission_count": judged,
            "accepted_submission_count": accepted,
            "accepted_ratio": round(accepted / judged, 4) if judged else None}


def class_statistics(db: Session, *, page: int, size: int, search: str | None, class_id,
                     date_from: datetime | None, date_to_exclusive: datetime | None):
    activity = _activity_subquery(date_from, date_to_exclusive)
    judged_predicate = and_(Submission.status == RunStatus.COMPLETED.value, Submission.score.is_not(None))
    accepted_predicate = and_(judged_predicate, Submission.verdict == RunVerdict.ACCEPTED.value)
    stmt = (select(
        Class.id.label("id"), Class.name.label("name"), Class.academic_year.label("academic_year"),
        User.full_name.label("manager_name"),
        func.count(distinct(ClassMembership.student_id)).label("student_scope_count"),
        func.count(distinct(case((and_(True, *_date_conditions(CodingSession.opened_at, date_from, date_to_exclusive)),
                                  CodingSession.id)))).label("session_count"),
        func.count(distinct(Submission.id)).label("submission_count"),
        func.count(distinct(case((judged_predicate, Submission.id)))).label("judged_submission_count"),
        func.count(distinct(case((accepted_predicate, Submission.id)))).label("accepted_submission_count"),
        func.max(func.coalesce(activity.c.latest_activity_at,
            case((and_(True, *_date_conditions(CodingSession.opened_at, date_from, date_to_exclusive)), CodingSession.opened_at)))).label("latest_activity_at"),
    ).select_from(Class).join(User, User.id == Class.owner_id)
        .outerjoin(ClassMembership, and_(ClassMembership.class_id == Class.id, ClassMembership.is_active.is_(True)))
        .outerjoin(CodingSession, and_(CodingSession.student_id == ClassMembership.student_id,
                                       session_visible_in_class_clause(Class.id, Class.owner_id)))
        .outerjoin(activity, activity.c.session_id == CodingSession.id)
        .outerjoin(Submission, and_(Submission.session_id == CodingSession.id,
                                    *_date_conditions(Submission.created_at, date_from, date_to_exclusive)))
    )
    if class_id:
        stmt = stmt.where(Class.id == class_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(Class.name.ilike(term), Class.academic_year.ilike(term), User.full_name.ilike(term), User.username.ilike(term)))
    grouped = stmt.group_by(Class.id, Class.name, Class.academic_year, User.full_name).subquery("class_statistics")
    total = int(db.scalar(select(func.count()).select_from(grouped)) or 0)
    summary = _summary_from_rows(db, grouped, total)
    page_rows = db.execute(select(grouped).order_by(grouped.c.submission_count.desc(),
        grouped.c.latest_activity_at.desc().nulls_last(), grouped.c.name).offset((page - 1) * size).limit(size)).mappings().all()
    items = []
    for row in page_rows:
        judged, accepted = int(row["judged_submission_count"] or 0), int(row["accepted_submission_count"] or 0)
        items.append({"id": row["id"], "name": row["name"], "academic_year": row["academic_year"],
            "manager_name": row["manager_name"], "student_count": int(row["student_scope_count"] or 0),
            "session_count": int(row["session_count"] or 0), "submission_count": int(row["submission_count"] or 0),
            "judged_submission_count": judged, "accepted_submission_count": accepted,
            "accepted_ratio": round(accepted / judged, 4) if judged else None,
            "latest_activity_at": row["latest_activity_at"]})
    return summary, items, total


def exam_statistics(db: Session, *, page: int, size: int, search: str | None, exam_id,
                    date_from: datetime | None, date_to_exclusive: datetime | None):
    activity = _activity_subquery(date_from, date_to_exclusive)
    session_query = (select(ExamParticipation.exam_id.label("exam_id"),
        func.count(distinct(CodingSession.id)).label("session_count"),
        func.max(func.coalesce(activity.c.latest_activity_at, CodingSession.opened_at)).label("latest_activity_at"))
        .join(CodingSession, CodingSession.exam_participation_id == ExamParticipation.id)
        .outerjoin(activity, activity.c.session_id == CodingSession.id)
        .where(*_date_conditions(CodingSession.opened_at, date_from, date_to_exclusive))
        .group_by(ExamParticipation.exam_id).subquery("exam_sessions"))
    judged_predicate = and_(Submission.status == RunStatus.COMPLETED.value, Submission.score.is_not(None))
    accepted_predicate = and_(judged_predicate, Submission.verdict == RunVerdict.ACCEPTED.value)
    submission_query = (select(Submission.exam_id.label("exam_id"),
        func.count(distinct(Submission.id)).label("submission_count"),
        func.count(distinct(case((judged_predicate, Submission.id)))).label("judged_submission_count"),
        func.count(distinct(case((accepted_predicate, Submission.id)))).label("accepted_submission_count"))
        .where(Submission.exam_id.is_not(None),
               *_date_conditions(Submission.created_at, date_from, date_to_exclusive))
        .group_by(Submission.exam_id).subquery("exam_submissions"))
    participant_query = (select(ExamParticipation.exam_id.label("exam_id"),
        func.count(distinct(ExamParticipation.id)).label("participant_count"))
        .group_by(ExamParticipation.exam_id).subquery("exam_participants"))
    assignment_query = (select(ExamAssignment.exam_id.label("exam_id"),
        func.count(distinct(ExamAssignment.class_id)).label("assigned_class_count"))
        .group_by(ExamAssignment.exam_id).subquery("exam_assignments"))
    stmt = (select(Exam.id.label("id"), Exam.title.label("title"), Exam.status.label("status"),
        User.full_name.label("manager_name"),
        func.coalesce(assignment_query.c.assigned_class_count, 0).label("assigned_class_count"),
        func.coalesce(participant_query.c.participant_count, 0).label("student_scope_count"),
        func.coalesce(session_query.c.session_count, 0).label("session_count"),
        func.coalesce(submission_query.c.submission_count, 0).label("submission_count"),
        func.coalesce(submission_query.c.judged_submission_count, 0).label("judged_submission_count"),
        func.coalesce(submission_query.c.accepted_submission_count, 0).label("accepted_submission_count"),
        session_query.c.latest_activity_at.label("latest_activity_at"))
        .join(User, User.id == Exam.owner_id)
        .outerjoin(assignment_query, assignment_query.c.exam_id == Exam.id)
        .outerjoin(participant_query, participant_query.c.exam_id == Exam.id)
        .outerjoin(session_query, session_query.c.exam_id == Exam.id)
        .outerjoin(submission_query, submission_query.c.exam_id == Exam.id))
    if exam_id:
        stmt = stmt.where(Exam.id == exam_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(Exam.title.ilike(term), User.full_name.ilike(term), User.username.ilike(term)))
    grouped = stmt.subquery("exam_statistics")
    total = int(db.scalar(select(func.count()).select_from(grouped)) or 0)
    summary = _summary_from_rows(db, grouped, total)
    page_rows = db.execute(select(grouped).order_by(grouped.c.submission_count.desc(),
        grouped.c.latest_activity_at.desc().nulls_last(), grouped.c.title).offset((page - 1) * size).limit(size)).mappings().all()
    items = []
    for row in page_rows:
        judged, accepted = int(row["judged_submission_count"] or 0), int(row["accepted_submission_count"] or 0)
        items.append({"id": row["id"], "title": row["title"], "status": row["status"],
            "manager_name": row["manager_name"], "assigned_class_count": int(row["assigned_class_count"] or 0),
            "participant_count": int(row["student_scope_count"] or 0), "session_count": int(row["session_count"] or 0),
            "submission_count": int(row["submission_count"] or 0), "judged_submission_count": judged,
            "accepted_submission_count": accepted, "accepted_ratio": round(accepted / judged, 4) if judged else None,
            "latest_activity_at": row["latest_activity_at"]})
    return summary, items, total
