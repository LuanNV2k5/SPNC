from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from app.services.student_tasks import exam_task_state

def test_deadline_is_exclusive_even_when_scheduler_is_late():
    now = datetime.now(timezone.utc)
    exam = SimpleNamespace(status="ONGOING", start_time=now-timedelta(hours=1), end_time=now, duration_minutes=None)
    assert exam_task_state(exam, None, now)[0] == "EXPIRED"

def test_personal_duration_and_completion():
    now = datetime.now(timezone.utc)
    exam = SimpleNamespace(status="SCHEDULED", start_time=now-timedelta(hours=1), end_time=now+timedelta(hours=1), duration_minutes=10)
    participant = SimpleNamespace(status="IN_PROGRESS", started_at=now-timedelta(minutes=10))
    assert exam_task_state(exam, participant, now)[0] == "EXPIRED"
    participant.started_at = now
    assert exam_task_state(exam, participant, now)[0] == "OPEN"
    participant.status = "COMPLETED"
    assert exam_task_state(exam, participant, now)[0] == "CLOSED"

def test_future_exam_and_early_close():
    now = datetime.now(timezone.utc)
    exam = SimpleNamespace(status="SCHEDULED", start_time=now+timedelta(hours=1), end_time=now+timedelta(hours=2), duration_minutes=None)
    assert exam_task_state(exam, None, now)[0] == "UPCOMING"
    exam.status = "ENDED"
    assert exam_task_state(exam, None, now)[0] == "EXPIRED"

def test_class_counts_on_demo_database():
    import uuid
    from sqlalchemy import select
    from app.db.session import SessionLocal
    from app.models.user import User
    from app.models.class_org import Class, ClassMembership
    from app.models.problem import Problem, ProblemClassPublication
    from app.models.exam import Exam, ExamAssignment, ExamProblem
    from app.services.student_tasks import student_tasks
    from app.models.run_submit import Submission
    db = SessionLocal()
    try:
        student = db.scalar(select(User).where(User.username == "studentMS001"))
        teacher = db.scalar(select(User).where(User.username == "teacherMS001"))
        if not student or not teacher:
            import pytest
            pytest.skip("Requires the local demo accounts")
        cls = Class(name="QA tasks " + str(uuid.uuid4()), owner_id=teacher.id, academic_year="2026")
        other = Class(name="QA inaccessible", owner_id=teacher.id, academic_year="2026")
        db.add_all([cls, other])
        db.flush()
        membership = ClassMembership(class_id=cls.id, student_id=student.id)
        problem = Problem(title="QA practice", description="QA", owner_id=teacher.id, visibility="CLASS")
        db.add_all([membership, problem])
        db.flush()
        db.add(ProblemClassPublication(class_id=cls.id, problem_id=problem.id))
        now = datetime.now(timezone.utc)
        for state, start, end in [("ONGOING", -1, 1), ("SCHEDULED", 1, 2), ("ENDED", -2, -1)]:
            exam = Exam(title="QA " + state, owner_id=teacher.id, status=state,
                        start_time=now+timedelta(hours=start), end_time=now+timedelta(hours=end))
            db.add(exam)
            db.flush()
            db.add_all([ExamAssignment(class_id=cls.id, exam_id=exam.id),
                        ExamProblem(exam_id=exam.id, problem_id=problem.id, order_index=0)])
        # An earlier practice submission must not count as an exam submission.
        existing = db.scalar(select(Submission).where(Submission.student_id == student.id,
                             Submission.exam_id.is_(None), Submission.source == "STUDENT"))
        if existing:
            db.add(ProblemClassPublication(class_id=cls.id, problem_id=existing.problem_id))
        db.flush()
        response = student_tasks(db, student)
        group = next(item for item in response["classes"] if item["class_id"] == cls.id)
        assert group["counts"]["EXPIRED"] == 1
        assert group["counts"]["UPCOMING"] == 1
        assert sum(group["counts"].values()) == 4
        assert all(item["class_id"] != other.id for item in response["classes"])
        assert all("description" not in item for item in group["items"])
        membership.is_active = False
        db.flush()
        assert all(item["class_id"] != cls.id for item in student_tasks(db, student)["classes"])
    finally:
        db.rollback()
        db.close()
