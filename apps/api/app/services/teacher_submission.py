"""Teacher-only, class-scoped submission detail (no grader behavior changes)."""
import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.problem import Problem, ProblemTestCase
from app.models.run_submit import Submission
from app.models.trace import TraceEvent, TraceEventType
from app.models.user import User
from app.services import observation_auth
from app.services.storage import storage_adapter


def get_detail(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID,
               submission_id: uuid.UUID) -> dict:
    submission = db.get(Submission, submission_id)
    if not submission:
        raise HTTPException(status_code=404, detail={"error_code": "SUBMISSION_NOT_FOUND", "message": "Submission not found"})

    # Reuse the same class/student/session visibility checks as session observation.
    session = observation_auth.authorize_session(
        db, teacher, class_id, student_id, submission.session_id,
    )
    if submission.student_id != student_id or session.problem_id != submission.problem_id:
        raise HTTPException(status_code=404, detail={"error_code": "SUBMISSION_NOT_FOUND", "message": "Submission not found for this student/session"})

    problem = db.get(Problem, submission.problem_id)
    student = db.get(User, submission.student_id)
    snapshot = submission.snapshot
    code_available = bool(snapshot and storage_adapter.exists_code_snapshot(snapshot.object_key))
    source_code = storage_adapter.download_code_snapshot(snapshot.object_key) if code_available else None

    # Bind the description to the submission's trace point, so later edits do not
    # rewrite what the student had recorded when submitting.
    trace_events = db.scalars(
        select(TraceEvent).where(TraceEvent.session_id == session.id)
        .order_by(TraceEvent.sequence_number)
    ).all()
    submission_sequence = next((event.sequence_number for event in trace_events
                                if event.event_type == TraceEventType.SUBMISSION_CREATED.value
                                and str(event.payload.get("submission_id")) == str(submission.id)), None)
    description_events = [event for event in trace_events
                          if event.event_type == TraceEventType.STUDENT_IO_DESCRIPTION_SAVED.value
                          and (submission_sequence is None or event.sequence_number < submission_sequence)]
    last_description = description_events[-1] if description_events else None

    judge_result = submission.judge_result or {}
    result_by_id = {str(item.get("testcase_id")): item for item in judge_result.get("testcases", [])
                    if isinstance(item, dict) and item.get("testcase_id")}
    test_cases = db.scalars(
        select(ProblemTestCase).where(ProblemTestCase.problem_id == submission.problem_id)
        .order_by(ProblemTestCase.order_index)
    ).all()
    cases = []
    for test_case in test_cases:
        stored = result_by_id.get(str(test_case.id), {})
        is_sample = not test_case.is_hidden
        item = {
            "testcase_id": test_case.id,
            "order_index": test_case.order_index,
            "is_sample": is_sample,
            "verdict": stored.get("verdict"),
            "passed": stored.get("passed"),
            "execution_time_ms": stored.get("execution_time_ms"),
            "memory_used_kb": stored.get("memory_used_kb"),
            "input": stored.get("input", test_case.input_data) if is_sample else test_case.input_data,
            "expected_output": stored.get("expected_output", test_case.expected_output) if is_sample else test_case.expected_output,
            "stdout": stored.get("stdout") if is_sample else None,
            "stderr": stored.get("stderr") if is_sample else None,
            "actual_output_note": None if is_sample else "Chưa lưu output thực tế của test ẩn.",
        }
        cases.append(item)

    return {
        "id": submission.id,
        "student_id": submission.student_id,
        "student_name": student.full_name if student else "",
        "problem_id": submission.problem_id,
        "problem_title": problem.title if problem else "",
        "session_id": submission.session_id,
        "snapshot_id": submission.snapshot_id,
        "source_code": source_code,
        "code_available": code_available,
        "source": getattr(submission.source, "value", submission.source),
        "status": getattr(submission.status, "value", submission.status),
        "verdict": getattr(submission.verdict, "value", submission.verdict),
        "score": submission.score,
        "compile_error_message": judge_result.get("compile_error_message"),
        "input_description": str(last_description.payload.get("input_description", "")) if last_description else "",
        "output_description": str(last_description.payload.get("output_description", "")) if last_description else "",
        "description_saved_at": last_description.server_timestamp if last_description else None,
        "cases": cases,
        "created_at": submission.created_at,
    }
