"""Class-scoped student workload, using server deadlines and submission history."""
from datetime import datetime, timezone
from sqlalchemy import select
from app.models.class_org import Class, ClassMembership
from app.models.problem import Problem, ProblemClassPublication
from app.models.exam import Exam, ExamAssignment, ExamProblem, ExamParticipation
from app.models.run_submit import Submission
from app.repositories.academic import get_active_exam_participation_for_student
from app.services.exam_access import participant_deadline


def exam_task_state(exam, participation, now):
    deadline = participant_deadline(exam, participation)
    if exam.status == "ENDED" or now >= deadline or (participation and participation.status == "EXPIRED"):
        return "EXPIRED", deadline
    if participation and participation.status in ("COMPLETED", "CANCELLED"):
        return "CLOSED", deadline
    if now < exam.start_time:
        return "UPCOMING", deadline
    return "OPEN", deadline


def student_tasks(db, student):
    now = datetime.now(timezone.utc)
    classes = db.scalars(select(Class).join(ClassMembership).where(
        ClassMembership.student_id == student.id,
        ClassMembership.is_active.is_(True), Class.is_active.is_(True),
    ).order_by(Class.name)).all()
    class_ids = [item.id for item in classes]
    groups = {item.id: {"class_id": item.id, "class_name": item.name, "items": []} for item in classes}
    submitted = set(db.execute(select(Submission.exam_id, Submission.problem_id).where(
        Submission.student_id == student.id, Submission.source == "STUDENT",
    )).all())
    blocked = get_active_exam_participation_for_student(db, student.id) is not None
    publications = db.execute(select(ProblemClassPublication.class_id, Problem, ProblemClassPublication).join(
        Problem, Problem.id == ProblemClassPublication.problem_id,
    ).where(ProblemClassPublication.class_id.in_(class_ids), Problem.deleted_at.is_(None),
            Problem.visibility.in_(["CLASS", "PUBLIC"]))).all()
    for class_id, problem, publication in publications:
        if (None, problem.id) not in submitted:
            state = "EXPIRED" if publication.due_at and now >= publication.due_at else "OPEN"
            groups[class_id]["items"].append({
                "id": str(problem.id), "title": problem.title, "kind": "PRACTICE",
                "state": "BLOCKED" if blocked else state, "deadline": publication.due_at,
                "count": 1, "href": "/practice/problems/" + str(problem.id) + "?class_id=" + str(class_id),
            })
    assignments = db.execute(select(ExamAssignment.class_id, Exam).join(
        Exam, Exam.id == ExamAssignment.exam_id,
    ).where(ExamAssignment.class_id.in_(class_ids),
            Exam.status.in_(["SCHEDULED", "ONGOING", "ENDED"]))).all()
    exam_ids = {exam.id for _, exam in assignments}
    participations = {item.exam_id: item for item in db.scalars(select(ExamParticipation).where(
        ExamParticipation.student_id == student.id, ExamParticipation.exam_id.in_(exam_ids),
    )).all()}
    problems = {}
    for exam_id, problem_id in db.execute(select(ExamProblem.exam_id, ExamProblem.problem_id).join(
        Problem, Problem.id == ExamProblem.problem_id,
    ).where(ExamProblem.exam_id.in_(exam_ids), Problem.deleted_at.is_(None))).all():
        problems.setdefault(exam_id, set()).add(problem_id)
    for class_id, exam in assignments:
        remaining = sum((exam.id, problem_id) not in submitted for problem_id in problems.get(exam.id, set()))
        if not remaining:
            continue
        state, deadline = exam_task_state(exam, participations.get(exam.id), now)
        # Only exam metadata is exposed before participation, never statements or tests.
        groups[class_id]["items"].append({
            "id": str(exam.id), "title": exam.title, "kind": "EXAM", "state": state,
            "deadline": deadline, "count": remaining, "href": "/student/exams/" + str(exam.id),
        })
    for group in groups.values():
        group["counts"] = {state: sum(item["count"] for item in group["items"] if item["state"] == state)
                           for state in ("OPEN", "EXPIRED", "UPCOMING", "CLOSED", "BLOCKED")}
        group["items"].sort(key=lambda item: (item["deadline"] is None, item["deadline"] or now, item["title"]))
    return {"as_of": now, "classes": list(groups.values())}
