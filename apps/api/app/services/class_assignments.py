"""Teacher-owned, class-scoped progress for published practice assignments."""
import uuid

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.class_org import ClassMembership
from app.models.exam import Exam, ExamAssignment, ExamProblem
from app.models.problem import Problem, ProblemClassPublication
from app.models.run_submit import Run, Submission
from app.models.session import CodingSession, SessionStatus
from app.models.user import User
from app.services.observation_auth import authorize_class


def _publication(db: Session, teacher: User, class_id: uuid.UUID, problem_id: uuid.UUID):
    authorize_class(db, teacher, class_id)
    row = db.execute(
        select(ProblemClassPublication, Problem)
        .join(Problem, Problem.id == ProblemClassPublication.problem_id)
        .where(ProblemClassPublication.class_id == class_id,
               ProblemClassPublication.problem_id == problem_id,
               Problem.deleted_at.is_(None))
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail={"error_code": "ASSIGNMENT_NOT_FOUND", "message": "Published assignment not found"})
    return row[0], row[1]


def update_settings(db: Session, teacher: User, class_id: uuid.UUID, problem_id: uuid.UUID, request):
    publication, problem = _publication(db, teacher, class_id, problem_id)
    for field in ("due_at", "points_possible", "prevent_paste", "fullscreen_required",
                  "allow_failed_submission", "allow_submit_without_run"):
        if field in request.model_fields_set:
            setattr(publication, field, getattr(request, field))
    db.flush()
    return {"class_id": class_id, "problem_id": problem_id, "title": problem.title,
            "due_at": publication.due_at, "points_possible": publication.points_possible,
            "prevent_paste": publication.prevent_paste, "fullscreen_required": publication.fullscreen_required,
            "allow_failed_submission": publication.allow_failed_submission,
            "allow_submit_without_run": publication.allow_submit_without_run}


def settings(db: Session, teacher: User, class_id: uuid.UUID, problem_id: uuid.UUID):
    publication, problem = _publication(db, teacher, class_id, problem_id)
    return {"class_id": class_id, "problem_id": problem_id, "title": problem.title,
            "due_at": publication.due_at, "points_possible": publication.points_possible,
            "prevent_paste": publication.prevent_paste, "fullscreen_required": publication.fullscreen_required,
            "allow_failed_submission": publication.allow_failed_submission,
            "allow_submit_without_run": publication.allow_submit_without_run}


def student_settings(db: Session, student: User, class_id: uuid.UUID, problem_id: uuid.UUID):
    from app.models.class_org import ClassMembership
    membership = db.scalar(select(ClassMembership).where(
        ClassMembership.class_id == class_id, ClassMembership.student_id == student.id,
        ClassMembership.is_active.is_(True)))
    if not membership:
        raise HTTPException(status_code=404, detail={"error_code": "ASSIGNMENT_NOT_FOUND", "message": "Assignment not found"})
    row = db.execute(select(ProblemClassPublication, Problem).join(
        Problem, Problem.id == ProblemClassPublication.problem_id).where(
            ProblemClassPublication.class_id == class_id, ProblemClassPublication.problem_id == problem_id,
            Problem.deleted_at.is_(None))).first()
    if not row:
        raise HTTPException(status_code=404, detail={"error_code": "ASSIGNMENT_NOT_FOUND", "message": "Assignment not found"})
    publication, problem = row
    return {"class_id": class_id, "problem_id": problem_id, "title": problem.title,
            "due_at": publication.due_at, "points_possible": publication.points_possible,
            "prevent_paste": publication.prevent_paste, "fullscreen_required": publication.fullscreen_required,
            "allow_failed_submission": publication.allow_failed_submission,
            "allow_submit_without_run": publication.allow_submit_without_run}


def session_publication(db: Session, session):
    if session.assignment_class_id is None:
        return None
    publication = db.scalar(select(ProblemClassPublication).where(
        ProblemClassPublication.class_id == session.assignment_class_id,
        ProblemClassPublication.problem_id == session.problem_id))
    if not publication:
        raise HTTPException(status_code=403, detail={"error_code": "ASSIGNMENT_REVOKED", "message": "This class assignment is no longer available"})
    return publication


def progress(db: Session, teacher: User, class_id: uuid.UUID, problem_id: uuid.UUID):
    publication, problem = _publication(db, teacher, class_id, problem_id)
    users = db.scalars(
        select(User).join(ClassMembership, ClassMembership.student_id == User.id)
        .where(ClassMembership.class_id == class_id, ClassMembership.is_active.is_(True))
        .order_by(User.full_name, User.username)
    ).all()
    user_ids = [user.id for user in users]
    sessions = db.scalars(
        select(CodingSession).where(CodingSession.problem_id == problem_id,
                                    CodingSession.is_exam_context.is_(False),
                                    CodingSession.student_id.in_(user_ids))
        .order_by(CodingSession.opened_at.desc())
    ).all() if user_ids else []
    sessions_by_student: dict[uuid.UUID, list[CodingSession]] = {}
    for session in sessions:
        sessions_by_student.setdefault(session.student_id, []).append(session)
    session_ids = [session.id for session in sessions]
    submissions = db.scalars(
        select(Submission).where(Submission.problem_id == problem_id, Submission.exam_id.is_(None),
                                 Submission.student_id.in_(user_ids))
        .order_by(Submission.created_at.desc())
    ).all() if user_ids else []
    submissions_by_student: dict[uuid.UUID, list[Submission]] = {}
    for submission in submissions:
        submissions_by_student.setdefault(submission.student_id, []).append(submission)
    run_counts = dict(db.execute(
        select(Run.session_id, func.count(Run.id)).where(Run.session_id.in_(session_ids))
        .group_by(Run.session_id)
    ).all()) if session_ids else {}

    rows = []
    submitted_count = passed_all_count = in_progress_count = 0
    for user in users:
        student_sessions = sessions_by_student.get(user.id, [])
        student_submissions = submissions_by_student.get(user.id, [])
        latest_session = student_sessions[0] if student_sessions else None
        latest_submission = student_submissions[0] if student_submissions else None
        state = "NOT_STARTED"
        if latest_submission:
            submitted_count += 1
            state = "SUBMITTED_PENDING" if latest_submission.status in ("PENDING", "RUNNING") else "SUBMITTED"
            if latest_submission.verdict == "ACCEPTED":
                passed_all_count += 1
        elif latest_session and str(latest_session.status) == SessionStatus.ACTIVE.value:
            state = "IN_PROGRESS"
            in_progress_count += 1
        judge = (latest_submission.judge_result or {}) if latest_submission else {}
        cases = judge.get("testcases", []) if isinstance(judge, dict) else []
        rows.append({
            "student_id": user.id, "username": user.username, "full_name": user.full_name,
            "state": state,
            "submission_id": latest_submission.id if latest_submission else None,
            "session_id": (latest_submission.session_id if latest_submission else latest_session.id if latest_session else None),
            "submitted_at": latest_submission.created_at if latest_submission else None,
            "score": latest_submission.score if latest_submission else None,
            "score_possible": publication.points_possible,
            "passed_tests": sum(1 for case in cases if case.get("passed")),
            "total_tests": len(cases),
            "run_count": sum(run_counts.get(session.id, 0) for session in student_sessions),
            "fullscreen_exit_count": sum(1 for session in student_sessions for event in (session.focus_events or []) if event.get("kind") == "FULLSCREEN_EXIT"),
        })
    return {
        "problem_id": problem_id, "title": problem.title, "due_at": publication.due_at,
        "points_possible": publication.points_possible, "student_count": len(users),
        "submitted_count": submitted_count, "passed_all_count": passed_all_count,
        "in_progress_count": in_progress_count,
        "not_started_count": len(users) - submitted_count - in_progress_count,
        "students": rows,
    }


def list_progress(db: Session, teacher: User, class_id: uuid.UUID):
    authorize_class(db, teacher, class_id)
    problem_ids = db.scalars(
        select(ProblemClassPublication.problem_id)
        .join(Problem, Problem.id == ProblemClassPublication.problem_id)
        .where(ProblemClassPublication.class_id == class_id, Problem.deleted_at.is_(None))
        .order_by(Problem.title)
    ).all()
    exam_items = db.execute(
        select(Exam.id, Exam.title, Exam.status, Exam.start_time, Exam.end_time,
               ExamProblem.problem_id, Problem.title, ExamProblem.order_index)
        .join(ExamAssignment, ExamAssignment.exam_id == Exam.id)
        .join(ExamProblem, ExamProblem.exam_id == Exam.id)
        .join(Problem, Problem.id == ExamProblem.problem_id)
        .where(ExamAssignment.class_id == class_id,
               Exam.status.in_(["SCHEDULED", "ONGOING", "ENDED"]),
               Problem.deleted_at.is_(None))
        .order_by(Exam.start_time.desc(), Exam.title, ExamProblem.order_index)
    ).all()
    return {
        "items": [progress(db, teacher, class_id, problem_id) for problem_id in problem_ids],
        "exam_items": [{
            "exam_id": row[0], "exam_title": row[1], "exam_status": row[2],
            "start_time": row[3], "end_time": row[4], "problem_id": row[5],
            "problem_title": row[6], "order_index": row[7],
        } for row in exam_items],
    }
