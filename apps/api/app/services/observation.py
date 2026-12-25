"""Phase 09A — Teacher Observation read service (docs/35 §4 09A).

Every function authorizes through app.services.observation_auth before reading.
Read-only: nothing here mutates data.
"""
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import and_, exists, select
from sqlalchemy.orm import Session

from app.core import metrics
from app.models.exam import Exam, ExamAssignment, ExamParticipation, ExamProblem, ExamStatus, ParticipationStatus
from app.models.class_org import Class, ClassMembership
from app.models.problem import Problem
from app.models.run_submit import Run, Submission
from app.models.trace import CodeSnapshot, TraceEvent
from app.models.session import CodingSession, SessionStatus
from app.models.user import User
from app.repositories import observation as repo
from app.repositories import trace as trace_repo
from app.services import observation_auth as auth
from app.services.storage import storage_adapter


def _error(code: str, msg: str) -> dict:
    return {"error_code": code, "message": msg}


def _value(v):
    return getattr(v, "value", v)


def _session_item(s: CodingSession, d: dict) -> dict:
    opened, clicked = d["opened_client_at"], d["first_click_client_at"]
    opened_clock, click_clock = d["opened_clock"], d["click_clock"]
    if not clicked:
        reason = "MISSING_CLICK" if d["has_run"] else "NO_CLICK"
    elif not opened:
        reason = "MISSING_OPEN"
    elif not opened_clock or not click_clock:
        reason = "CLOCK_MISSING"
    elif opened_clock != click_clock:
        reason = "CLOCK_MISMATCH"
    elif clicked < opened:
        reason = "CLOCK_REVERSED"
    else:
        reason = None
    return {
        "id": s.id,
        "problem_id": s.problem_id,
        "problem_title": d["problem_title"],
        "context": "EXAM" if s.is_exam_context else "PRACTICE",
        "exam_id": d["exam_id"],
        "exam_title": d["exam_title"],
        "opened_at": s.opened_at,
        "first_code_at": s.first_code_at,
        "first_run_delay_seconds": (clicked - opened).total_seconds() if reason is None else None,
        "first_run_delay_reason": reason,
        "consecutive_run_failures": d["consecutive_run_failures"],
        "ended_at": s.ended_at,
        "status": _value(s.status),
        "termination_source": _value(s.termination_source),
        "latest_meaningful_event_at": d["latest_meaningful_event_at"],
        "latest_submission_verdict": _value(d["latest_submission_verdict"]),
        "signal_count": d["signal_count"],
        "final_loc": s.final_loc,
        "working_time_seconds": s.working_time_seconds,
        "trace_purged_at": s.trace_purged_at,
    }


def list_attention(db: Session, teacher: User, class_id: uuid.UUID, skip: int, limit: int):
    """REQ-OBS-001: students with NEW signals on sessions visible in this class."""
    auth.authorize_class(db, teacher, class_id)
    per_student = defaultdict(lambda: {"counts_by_type": {}, "new_signal_count": 0, "latest_detected_at": None})
    for student_id, signal_type, count, latest in repo.attention_rows(db, class_id, teacher.id):
        entry = per_student[student_id]
        entry["counts_by_type"][_value(signal_type)] = count
        entry["new_signal_count"] += count
        if entry["latest_detected_at"] is None or latest > entry["latest_detected_at"]:
            entry["latest_detected_at"] = latest

    ordered = sorted(per_student.items(), key=lambda kv: (kv[1]["latest_detected_at"], str(kv[0])), reverse=True)
    page = ordered[skip:skip + limit]
    users = repo.get_users(db, [sid for sid, _ in page])
    items = [{
        "student_id": sid,
        "username": users[sid].username,
        "full_name": users[sid].full_name,
        **entry,
    } for sid, entry in page]
    return items, len(ordered)


def list_student_sessions(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, skip: int, limit: int):
    """REQ-OBS-002."""
    auth.authorize_student(db, teacher, class_id, student_id)
    sessions, total = repo.visible_sessions_for_student(db, class_id, teacher.id, student_id, skip, limit)
    details = repo.session_details(db, [s.id for s in sessions])
    return [_session_item(s, details[s.id]) for s in sessions], total


def list_student_timeline(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, skip: int, limit: int):
    auth.authorize_student(db, teacher, class_id, student_id)
    return repo.student_timeline(db, class_id, teacher.id, student_id, skip, limit)


def get_timeline(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID, skip: int, limit: int):
    """REQ-OBS-003 (order per D3: sequence_number, server_timestamp on every event)."""
    session = auth.authorize_session(db, teacher, class_id, student_id, session_id)
    events, total = trace_repo.get_paginated_history(db, session_id, skip, limit)
    highest, next_expected = trace_repo.get_trace_state(db, session_id)
    details = repo.session_details(db, [session.id])
    return {
        "session": _session_item(session, details[session.id]),
        "events": events,
        "total_events": total,
        "skip": skip,
        "limit": limit,
        "state": {"highest_contiguous_sequence": highest, "next_expected_sequence": next_expected},
        "signals": repo.signals_for_session(db, session_id),
        "snapshots": repo.snapshots_for_session(db, session_id),
        "runs": repo.runs_for_session(db, session_id),
    }


def get_snapshot(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID, snapshot_id: uuid.UUID):
    """REQ-OBS-004."""
    auth.authorize_session(db, teacher, class_id, student_id, session_id)
    snap = repo.get_snapshot_in_session(db, session_id, snapshot_id)
    if not snap:
        raise HTTPException(status_code=404, detail=_error("SNAPSHOT_NOT_FOUND", "Snapshot not found in this session"))
    available = storage_adapter.exists_code_snapshot(snap.object_key)
    if not available:
        metrics.SNAPSHOT_BLOB_MISSING.labels(reader="observation").inc()
    return {
        "id": snap.id,
        "session_id": snap.session_id,
        "reason": _value(snap.reason),
        "language": snap.language,
        "line_count": snap.line_count,
        "created_at": snap.created_at,
        "source_code": storage_adapter.download_code_snapshot(snap.object_key) if available else None,
        "content_available": available,
    }


def list_session_runs(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID):
    """RBAC Run READ OWN_CLASS (replaces the unscoped teacher branch removed from RunService, docs/35 F1)."""
    auth.authorize_session(db, teacher, class_id, student_id, session_id)
    runs = repo.runs_for_session(db, session_id)
    return runs, len(runs)


def list_student_signals(
    db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID,
    status: Optional[str], session_id: Optional[uuid.UUID], signal_type: Optional[str], skip: int, limit: int,
):
    auth.authorize_student(db, teacher, class_id, student_id)
    return repo.visible_signals_for_student(db, class_id, teacher.id, student_id, status, session_id, signal_type, skip, limit)


def _derived_participation_status(exam, participation, now: datetime) -> str:
    """docs/36 10B: the stored participation state is authoritative (D8 enum). The docs/35 D6
    derivation remains only for students who never joined, so they read CANCELLED/EXPIRED."""
    if participation is not None:
        return _value(participation.status)
    if _value(exam.status) == ExamStatus.CANCELLED.value:
        return ParticipationStatus.CANCELLED.value
    if now >= exam.end_time:
        return ParticipationStatus.EXPIRED.value
    return ParticipationStatus.NOT_STARTED.value


def get_exam_observation(db: Session, teacher: User, exam_id: uuid.UUID, skip: int, limit: int):
    """REQ-OBS-008."""
    exam = auth.authorize_exam(db, teacher, exam_id)
    students, total = repo.exam_observed_students(db, exam_id, teacher.id, skip, limit)
    participations = repo.exam_participations(db, exam_id, [u.id for u in students])
    sessions_by_part = repo.exam_sessions_by_participation(db, [p.id for p in participations.values()])
    all_session_ids = [s.id for ss in sessions_by_part.values() for s in ss]
    submitted = repo.submitted_problems(db, all_session_ids)
    problem_definitions = repo.exam_problems(db, exam_id)
    judged_submissions = repo.judged_exam_submissions(db, all_session_ids)
    latest_judged = {}
    for submission in judged_submissions:
        latest_judged[(submission.student_id, submission.problem_id)] = submission
    signals = repo.signal_counts(db, all_session_ids)
    runs = repo.run_counts(db, all_session_ids)
    activity = repo.latest_activity(db, all_session_ids)
    io_description_counts: dict[uuid.UUID, int] = {}
    if all_session_ids:
        session_students = {}
        for student_id, participation in participations.items():
            for session in sessions_by_part.get(participation.id, []):
                session_students[session.id] = student_id
        io_events = db.execute(select(TraceEvent.session_id).where(and_(
            TraceEvent.session_id.in_(all_session_ids),
            TraceEvent.event_type == "STUDENT_IO_DESCRIPTION_SAVED",
        ))).all()
        for (session_id,) in io_events:
            student_id = session_students.get(session_id)
            if student_id is not None:
                io_description_counts[student_id] = io_description_counts.get(student_id, 0) + 1
    now = datetime.now(timezone.utc)

    items = []
    for u in students:
        p = participations.get(u.id)
        sessions = sessions_by_part.get(p.id, []) if p else []
        active = next((s for s in sessions if _value(s.status) == SessionStatus.ACTIVE.value), None)
        problem_progress = []
        for problem in problem_definitions:
            latest = latest_judged.get((u.id, problem.problem_id))
            problem_progress.append({
                "problem_id": problem.problem_id,
                "opened": any(session.problem_id == problem.problem_id for session in sessions),
                "latest_score": latest.score if latest else None,
                "max_score": problem.max_score,
                "judged_at": latest.created_at if latest else None,
            })
        items.append({
            "student_id": u.id,
            "username": u.username,
            "full_name": u.full_name,
            "participation_status": _derived_participation_status(exam, p, now),
            "started_at": p.started_at if p else None,
            "completed_at": p.completed_at if p else None,
            "latest_activity_at": max((activity[s.id] for s in sessions if activity.get(s.id) is not None), default=None),
            "run_count": sum(runs.get(s.id, 0) for s in sessions),
            "submitted_problem_count": len(set().union(*(submitted.get(s.id, set()) for s in sessions))),
            "problem_progress": problem_progress,
            "current_session": {
                "id": active.id,
                "problem_id": active.problem_id,
                "opened_at": active.opened_at,
                "latest_activity_at": activity.get(active.id),
                "run_count": runs.get(active.id, 0),
            } if active else None,
            "signal_count": sum(signals.get(s.id, 0) for s in sessions),
            "io_description_save_count": io_description_counts.get(u.id, 0),
        })
    return exam, items, total


def get_exam_student_problem_detail(db: Session, teacher: User, exam_id: uuid.UUID,
                                    student_id: uuid.UUID, problem_id: uuid.UUID) -> dict:
    """Exam-owner view of one assigned student's problem activity and latest run/submission."""
    exam = auth.authorize_exam(db, teacher, exam_id)
    enrolled = db.scalar(select(exists(select(ClassMembership.id)
        .join(Class, Class.id == ClassMembership.class_id)
        .join(ExamAssignment, ExamAssignment.class_id == Class.id)
        .where(and_(ExamAssignment.exam_id == exam_id, Class.owner_id == teacher.id,
                    ClassMembership.student_id == student_id, ClassMembership.is_active == True)))))
    if not enrolled:
        raise HTTPException(status_code=404, detail=_error("STUDENT_NOT_IN_EXAM", "Student is not enrolled in this exam"))
    attached = db.scalar(select(exists(select(ExamProblem.id).where(
        ExamProblem.exam_id == exam_id, ExamProblem.problem_id == problem_id))))
    if not attached:
        raise HTTPException(status_code=404, detail=_error("PROBLEM_NOT_IN_EXAM", "Problem is not part of this exam"))
    participation = db.scalar(select(ExamParticipation).where(
        ExamParticipation.exam_id == exam_id, ExamParticipation.student_id == student_id))
    if not participation:
        return {"exam_id": exam_id, "student_id": student_id, "problem_id": problem_id,
                "session_ids": [], "timeline": [], "runs": [], "latest_run": None, "latest_submission": None,
                "input_description": "", "output_description": "", "description_saved_at": None}

    sessions = list(db.scalars(select(CodingSession).where(
        CodingSession.exam_participation_id == participation.id, CodingSession.problem_id == problem_id
    ).order_by(CodingSession.opened_at, CodingSession.id)).all())
    session_ids = [session.id for session in sessions]
    problem_runs = list(db.scalars(select(Run).where(Run.session_id.in_(session_ids))
                                   .order_by(Run.created_at, Run.id)).all()) if session_ids else []
    events = list(db.scalars(select(TraceEvent).where(TraceEvent.session_id.in_(session_ids))
                             .order_by(TraceEvent.server_timestamp.desc(), TraceEvent.sequence_number.desc())
                             .limit(300)).all()) if session_ids else []
    events.reverse()
    timeline = [{"id": event.id, "session_id": event.session_id, "event_type": _value(event.event_type),
                 "occurred_at": event.server_timestamp,
                 "verdict": (event.payload or {}).get("verdict")}
                for event in events]
    latest_event = db.scalar(select(TraceEvent).where(and_(
        TraceEvent.session_id.in_(session_ids),
        TraceEvent.event_type == "STUDENT_IO_DESCRIPTION_SAVED",
    )).order_by(TraceEvent.server_timestamp.desc(), TraceEvent.sequence_number.desc()).limit(1)) if session_ids else None
    input_description = (latest_event.payload or {}).get("input_description", "") if latest_event else ""
    output_description = (latest_event.payload or {}).get("output_description", "") if latest_event else ""

    latest_run = db.scalar(select(Run).where(Run.session_id.in_(session_ids))
                            .order_by(Run.created_at.desc(), Run.id.desc()).limit(1)) if session_ids else None
    run_detail = None
    if latest_run:
        snapshot = db.get(CodeSnapshot, latest_run.snapshot_id)
        available = bool(snapshot and storage_adapter.exists_code_snapshot(snapshot.object_key))
        run_detail = {
            "id": latest_run.id, "session_id": latest_run.session_id,
            "created_at": latest_run.created_at, "status": _value(latest_run.status),
            "verdict": _value(latest_run.verdict) if latest_run.verdict else None,
            "execution_time_ms": latest_run.execution_time_ms,
            "execution_memory_kb": latest_run.execution_memory_kb,
            "testcase_results": latest_run.testcase_results or {},
            "source_code": storage_adapter.download_code_snapshot(snapshot.object_key) if available else None,
            "code_available": available,
        }
    latest_submission = db.scalar(select(Submission).where(Submission.session_id.in_(session_ids))
                                  .order_by(Submission.created_at.desc(), Submission.id.desc()).limit(1)) if session_ids else None
    submission_detail = None
    if latest_submission:
        judged = latest_submission.judge_result or {}
        cases = judged.get("testcases", []) if isinstance(judged, dict) else []
        submission_detail = {
            "created_at": latest_submission.created_at,
            "status": _value(latest_submission.status),
            "verdict": _value(latest_submission.verdict) if latest_submission.verdict else None,
            "score": latest_submission.score,
            "passed_count": judged.get("passed_count"),
            "total_count": judged.get("total_count"),
            "testcases": [{"passed": case.get("passed"), "verdict": case.get("verdict"),
                           "execution_time_ms": case.get("execution_time_ms"),
                           "memory_used_kb": case.get("memory_used_kb")} for case in cases if isinstance(case, dict)],
        }
    problem = db.get(Problem, problem_id)
    return {"exam_id": exam.id, "student_id": student_id, "problem_id": problem_id,
            "problem_title": problem.title if problem else "", "session_ids": session_ids,
            "timeline": timeline,
            "runs": [{"id": run.id, "created_at": run.created_at, "status": _value(run.status),
                      "verdict": _value(run.verdict) if run.verdict else None,
                      "execution_time_ms": run.execution_time_ms} for run in problem_runs],
            "latest_run": run_detail, "latest_submission": submission_detail,
            "input_description": input_description, "output_description": output_description,
            "description_saved_at": latest_event.server_timestamp if latest_event else None}


def get_exam_student_run_detail(db: Session, teacher: User, exam_id: uuid.UUID,
                                student_id: uuid.UUID, problem_id: uuid.UUID,
                                run_id: uuid.UUID) -> dict:
    """Read one run only when it belongs to this student's assigned exam problem."""
    auth.authorize_exam(db, teacher, exam_id)
    enrolled = db.scalar(select(exists(select(ClassMembership.id)
        .join(Class, Class.id == ClassMembership.class_id)
        .join(ExamAssignment, ExamAssignment.class_id == Class.id)
        .where(and_(ExamAssignment.exam_id == exam_id, Class.owner_id == teacher.id,
                    ClassMembership.student_id == student_id, ClassMembership.is_active == True)))))
    if not enrolled:
        raise HTTPException(status_code=404, detail=_error("STUDENT_NOT_IN_EXAM", "Student is not enrolled in this exam"))
    row = db.execute(select(Run, CodingSession).join(CodingSession, CodingSession.id == Run.session_id)
        .join(ExamParticipation, ExamParticipation.id == CodingSession.exam_participation_id)
        .where(and_(Run.id == run_id, CodingSession.student_id == student_id,
                    CodingSession.problem_id == problem_id, CodingSession.is_exam_context == True,
                    ExamParticipation.exam_id == exam_id))).first()
    if not row:
        raise HTTPException(status_code=404, detail=_error("RUN_NOT_FOUND", "Run does not belong to this exam student and problem"))
    run, _session = row
    snapshot = db.get(CodeSnapshot, run.snapshot_id)
    available = bool(snapshot and storage_adapter.exists_code_snapshot(snapshot.object_key))
    return {
        "id": run.id, "session_id": run.session_id, "created_at": run.created_at,
        "status": _value(run.status), "verdict": _value(run.verdict) if run.verdict else None,
        "execution_time_ms": run.execution_time_ms, "execution_memory_kb": run.execution_memory_kb,
        "testcase_results": run.testcase_results or {},
        "source_code": storage_adapter.download_code_snapshot(snapshot.object_key) if available else None,
        "code_available": available,
    }
