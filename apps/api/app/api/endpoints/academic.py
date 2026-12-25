"""Phase 05 — Academic domain API endpoints.

Covers:
    - Teacher: Class CRUD + membership management
    - Teacher: Problem CRUD + class publication
    - Teacher: Exam CRUD + problem association + class assignment
    - Student: Exam access (via assignment + authoritative timing)
    - Student: ExamParticipation (start-exam)
    - Student: Practice CodingSession (with active-exam guard)
    - Student: Exam CodingSession
    - Session lifecycle (ACTIVE → ENDED | ABANDONED)
    - Submission foundation (list / get; judge deferred to Phase 07)
    - Full authorization matrix per PROJECT_RULES / RBAC_MATRIX
"""
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_teacher, require_student, get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services import academic as svc
from app.services.practice_focus import PracticeFocusBatch
from app.schemas.academic import (
    # Class
    ClassCreateRequest, ClassUpdateRequest, ClassResponse, ClassListResponse,
    StudentClassListResponse, JoinClassRequest,
    # ClassMembership
    EnrollRequest, MemberResponse, MemberListResponse,
    # Problem
    ProblemCreateRequest, ProblemUpdateRequest, ProblemResponse, ProblemListResponse,
    PublishToCLassRequest, PublicationResponse, PublicationListResponse,
    ClassAssignmentSettingsUpdate, ClassAssignmentSettingsResponse, ClassAssignmentProgressResponse, ClassAssignmentListResponse,
    # Exam
    ExamCreateRequest, ExamUpdateRequest, ExamResponse, ExamListResponse,
    AttachProblemRequest, ExamProblemResponse,
    StudentExamProblemListResponse,
    AssignClassRequest, ExamAssignmentResponse,
    # Participation
    ParticipationResponse,
    # Session
    StartPracticeSessionRequest, StartExamSessionRequest, EndSessionRequest,
    SessionResponse, SessionListResponse,
    # Submission
    SubmissionResponse, SubmissionListResponse,
)
from app.schemas.ai_tutor import AIChatAskRequest, AIChatExchangeResponse, AIChatHistoryResponse

router = APIRouter()


@router.get("/classes/{class_id}/assignments", response_model=ClassAssignmentListResponse,
            tags=["assignments"], summary="List published practice assignments with class progress")
def class_assignments(class_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(require_teacher)):
    from app.services.class_assignments import list_progress
    return list_progress(db, current_user, class_id)


@router.get("/classes/{class_id}/assignments/{problem_id}/settings",
            response_model=ClassAssignmentSettingsResponse, tags=["assignments"],
            summary="Read settings for a published class assignment")
def get_class_assignment_settings(class_id: uuid.UUID, problem_id: uuid.UUID,
                                 db: Session = Depends(get_db), current_user: User = Depends(require_teacher)):
    from app.services.class_assignments import settings
    return settings(db, current_user, class_id, problem_id)


@router.get("/classes/{class_id}/assignments/{problem_id}/progress",
            response_model=ClassAssignmentProgressResponse, tags=["assignments"],
            summary="Teacher view of one published assignment's class progress")
def class_assignment_progress(class_id: uuid.UUID, problem_id: uuid.UUID,
                              db: Session = Depends(get_db), current_user: User = Depends(require_teacher)):
    from app.services.class_assignments import progress
    return progress(db, current_user, class_id, problem_id)


@router.patch("/classes/{class_id}/assignments/{problem_id}/settings",
              response_model=ClassAssignmentSettingsResponse, tags=["assignments"],
              summary="Update settings for a published class assignment")
def update_class_assignment_settings(class_id: uuid.UUID, problem_id: uuid.UUID,
                                     req: ClassAssignmentSettingsUpdate,
                                     db: Session = Depends(get_db), current_user: User = Depends(require_teacher)):
    from app.services.class_assignments import update_settings
    result = update_settings(db, current_user, class_id, problem_id, req)
    db.commit()
    return result

def _paginate(page: int, size: int):
    page = max(page, 1)
    size = min(max(size, 1), 100)
    return page, size, (page - 1) * size

# ============================================================
# CLASS endpoints  (Teacher only)
# ============================================================

@router.post(
    "/classes",
    response_model=ClassResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["classes"],
    summary="[P05-C01] Create a new class (Teacher)",
)
def create_class(
    req: ClassCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    cls = svc.create_class(db, owner=current_user, req=req)
    db.commit()
    db.refresh(cls)
    return cls


@router.get(
    "/classes",
    response_model=ClassListResponse,
    tags=["classes"],
    summary="[P05-C02] List own classes (Teacher)",
)
def list_classes(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_classes(db, owner=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/classes/{class_id}",
    response_model=ClassResponse,
    tags=["classes"],
    summary="[P05-C03] Get class detail (Teacher owner only)",
)
def get_class(
    class_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    return svc.get_class(db, owner=current_user, class_id=class_id)


@router.patch(
    "/classes/{class_id}",
    response_model=ClassResponse,
    tags=["classes"],
    summary="[P05-C04] Update class (Teacher owner only)",
)
def update_class(
    class_id: uuid.UUID,
    req: ClassUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    cls = svc.update_class(db, owner=current_user, class_id=class_id, req=req)
    db.commit()
    db.refresh(cls)
    return cls


# ============================================================
# CLASS MEMBERSHIP endpoints  (Teacher only)
# ============================================================

@router.post(
    "/classes/{class_id}/members",
    response_model=MemberResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["classes"],
    summary="[P05-C05] Enroll student into class (Teacher owner only)",
)
def enroll_student(
    class_id: uuid.UUID,
    req: EnrollRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    m = svc.enroll_student(db, owner=current_user, class_id=class_id, req=req)
    db.commit()
    db.refresh(m)
    return m


@router.get(
    "/classes/{class_id}/members",
    response_model=MemberListResponse,
    tags=["classes"],
    summary="[P05-C06] List class members (Teacher owner only)",
)
def list_class_members(
    class_id: uuid.UUID,
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_class_members(db, owner=current_user, class_id=class_id, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/classes/{class_id}/members/{student_id}",
    response_model=MemberResponse,
    tags=["classes"],
    summary="Get one class member (Teacher owner only)",
)
def get_class_member(
    class_id: uuid.UUID,
    student_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    return svc.get_class_member(db, owner=current_user, class_id=class_id, student_id=student_id)


@router.delete(
    "/classes/{class_id}/members/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["classes"],
    summary="[P05-C07] Remove student from class (Teacher owner only)",
)
def remove_student(
    class_id: uuid.UUID,
    student_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    svc.remove_student(db, owner=current_user, class_id=class_id, student_id=student_id)
    db.commit()


@router.get(
    "/my/classes",
    response_model=StudentClassListResponse,
    tags=["classes"],
    summary="[P05-C08] List my enrolled classes (Student)",
)
def student_list_classes(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_student_classes(db, student=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.post(
    "/my/classes/join",
    response_model=MemberResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["classes"],
    summary="[P12-C01] Join a class with its invite code (Student)",
)
def join_class(
    req: JoinClassRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    m = svc.join_class(db, student=current_user, invite_code=req.invite_code)
    db.commit()
    db.refresh(m)
    return m


@router.post(
    "/classes/{class_id}/invite-code/rotate",
    response_model=ClassResponse,
    tags=["classes"],
    summary="[P12-C02] Replace the class invite code (Teacher owner)",
)
def rotate_invite_code(
    class_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    cls = svc.rotate_invite_code(db, owner=current_user, class_id=class_id)
    db.commit()
    db.refresh(cls)
    return cls


# ============================================================
# PROBLEM endpoints  (Teacher)
# ============================================================

@router.post(
    "/problems",
    response_model=ProblemResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["problems"],
    summary="[P05-P01] Create problem (Teacher)",
)
def create_problem(
    req: ProblemCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    p = svc.create_problem(db, owner=current_user, req=req)
    db.commit()
    db.refresh(p)
    return p


@router.get(
    "/problems",
    response_model=ProblemListResponse,
    tags=["problems"],
    summary="[P05-P02] List own problems (Teacher)",
)
def list_problems(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    difficulty: Optional[Literal["EASY", "MEDIUM", "HARD"]] = Query(None),
    language: Optional[Literal["CPP17", "PYTHON3"]] = Query(None),
    visibility: Optional[Literal["PRIVATE", "CLASS", "PUBLIC"]] = Query(None),
    search: Optional[str] = Query(None, max_length=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_problems(db, owner=current_user, skip=skip, limit=size,
                                     difficulty=difficulty, language=language, visibility=visibility, search=search)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/problems/{problem_id}",
    response_model=ProblemResponse,
    tags=["problems"],
    summary="[P05-P03] Get problem (Teacher owner; or Student via access rules)",
)
def get_problem(
    problem_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return svc.get_problem(db, user=current_user, problem_id=problem_id)


@router.patch(
    "/problems/{problem_id}",
    response_model=ProblemResponse,
    tags=["problems"],
    summary="[P05-P04] Update problem (Teacher owner only)",
)
def update_problem(
    problem_id: uuid.UUID,
    req: ProblemUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    p = svc.update_problem(db, owner=current_user, problem_id=problem_id, req=req)
    db.commit()
    db.refresh(p)
    return p


@router.delete(
    "/problems/{problem_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["problems"],
    summary="[P12-P01] Delete problem (soft; Teacher owner; not while in a scheduled/ongoing exam)",
)
def delete_problem(
    problem_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    svc.delete_problem(db, owner=current_user, problem_id=problem_id)
    db.commit()


@router.get(
    "/problems/public/bank",
    response_model=ProblemListResponse,
    tags=["problems"],
    summary="[P05-P05] Browse public problem bank (Student)",
)
def list_public_problems(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_public_problems(db, user=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.post(
    "/problems/{problem_id}/publish",
    response_model=PublicationResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["problems"],
    summary="[P05-P06] Publish problem to class (Teacher owner only)",
)
def publish_to_class(
    problem_id: uuid.UUID,
    req: PublishToCLassRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    pub = svc.publish_to_class(db, owner=current_user, problem_id=problem_id, req=req)
    db.commit()
    db.refresh(pub)
    return pub


@router.get(
    "/problems/{problem_id}/publications",
    response_model=PublicationListResponse,
    tags=["problems"],
    summary="[P20C-P01] List classes a problem is published to (Teacher owner only)",
)
def list_problem_publications(
    problem_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    items = svc.list_problem_publications(db, owner=current_user, problem_id=problem_id)
    return {"items": items, "total": len(items)}


@router.delete(
    "/problems/{problem_id}/publish/{class_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["problems"],
    summary="[P05-P07] Unpublish problem from class (Teacher owner only)",
)
def unpublish_from_class(
    problem_id: uuid.UUID,
    class_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    svc.unpublish_from_class(db, owner=current_user, problem_id=problem_id, class_id=class_id)
    db.commit()


# ============================================================
# EXAM endpoints  (Teacher)
# ============================================================

@router.post(
    "/exams",
    response_model=ExamResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["exams"],
    summary="[P05-E01] Create exam (Teacher)",
)
def create_exam(
    req: ExamCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    e = svc.create_exam(db, owner=current_user, req=req)
    db.commit()
    db.refresh(e)
    return e


@router.get(
    "/exams",
    response_model=ExamListResponse,
    tags=["exams"],
    summary="[P05-E02] List own exams (Teacher)",
)
def list_exams(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_exams(db, owner=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/exams/{exam_id}",
    response_model=ExamResponse,
    tags=["exams"],
    summary="[P05-E03] Get exam detail (Teacher owner)",
)
def get_exam(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    return svc.get_exam(db, owner=current_user, exam_id=exam_id)


@router.patch(
    "/exams/{exam_id}",
    response_model=ExamResponse,
    tags=["exams"],
    summary="[P05-E04] Update exam (Teacher owner only)",
)
def update_exam(
    exam_id: uuid.UUID,
    req: ExamUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    e = svc.update_exam(db, owner=current_user, exam_id=exam_id, req=req)
    db.commit()
    db.refresh(e)
    return e


@router.delete(
    "/exams/{exam_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["exams"],
    summary="Delete an unused draft exam (Teacher owner only)",
)
def delete_exam(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    svc.delete_draft_exam(db, owner=current_user, exam_id=exam_id)
    db.commit()


@router.post(
    "/exams/{exam_id}/problems",
    response_model=ExamProblemResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["exams"],
    summary="[P05-E05] Attach problem to exam (Teacher owner)",
)
def attach_problem(
    exam_id: uuid.UUID,
    req: AttachProblemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    ep = svc.attach_problem(db, owner=current_user, exam_id=exam_id, req=req)
    db.commit()
    db.refresh(ep)
    return ep


@router.get(
    "/exams/{exam_id}/problems",
    response_model=list,
    tags=["exams"],
    summary="[P05-E06] List exam problems (Teacher owner)",
)
def list_exam_problems(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    eps = svc.list_exam_problems(db, owner=current_user, exam_id=exam_id)
    return [
        {"id": str(ep.id), "exam_id": str(ep.exam_id), "problem_id": str(ep.problem_id),
         "order_index": ep.order_index, "max_score": ep.max_score}
        for ep in eps
    ]


@router.delete(
    "/exams/{exam_id}/problems/{problem_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["exams"],
    summary="[P05-E07] Detach problem from exam (Teacher owner)",
)
def detach_problem(
    exam_id: uuid.UUID,
    problem_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    svc.detach_problem(db, owner=current_user, exam_id=exam_id, problem_id=problem_id)
    db.commit()


@router.post(
    "/exams/{exam_id}/classes",
    response_model=ExamAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["exams"],
    summary="[P05-E08] Assign class to exam (Teacher owner)",
)
def assign_class(
    exam_id: uuid.UUID,
    req: AssignClassRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    ea = svc.assign_class(db, owner=current_user, exam_id=exam_id, req=req)
    db.commit()
    db.refresh(ea)
    return ea


@router.get(
    "/exams/{exam_id}/classes",
    response_model=list,
    tags=["exams"],
    summary="[P05-E09] List assigned classes (Teacher owner)",
)
def list_exam_classes(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    ea_list = svc.list_exam_classes(db, owner=current_user, exam_id=exam_id)
    return [
        {"id": str(ea.id), "exam_id": str(ea.exam_id), "class_id": str(ea.class_id), "created_at": ea.created_at.isoformat()}
        for ea in ea_list
    ]


@router.delete(
    "/exams/{exam_id}/classes/{class_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["exams"],
    summary="[P05-E10] Unassign class from exam (Teacher owner)",
)
def unassign_class(
    exam_id: uuid.UUID,
    class_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_teacher),
):
    svc.unassign_class(db, owner=current_user, exam_id=exam_id, class_id=class_id)
    db.commit()


# ============================================================
# STUDENT: Exam access + participation
# ============================================================

@router.get(
    "/my/exams",
    response_model=ExamListResponse,
    tags=["exams"],
    summary="[P05-E11] List accessible exams (Student via class assignment)",
)
def student_list_exams(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.student_list_exams(db, student=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.post(
    "/my/exams/{exam_id}/start",
    response_model=ParticipationResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["exams"],
    summary="[P05-E12] Start exam / create ExamParticipation (Student)",
)
def start_exam(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    p = svc.start_exam_participation(db, student=current_user, exam_id=exam_id)
    db.commit()
    db.refresh(p)
    return p


@router.get(
    "/my/exams/{exam_id}/participation",
    response_model=ParticipationResponse,
    tags=["exams"],
    summary="[P05-E13] Get my participation for an exam (Student)",
)
def get_my_participation(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return svc.get_my_participation(db, student=current_user, exam_id=exam_id)


@router.get(
    "/my/exams/{exam_id}/problems",
    response_model=StudentExamProblemListResponse,
    tags=["exams"],
    summary="List student-visible problems for an active exam participation",
)
def student_exam_problems(
    exam_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return {"items": svc.list_student_exam_problems(db, student=current_user, exam_id=exam_id)}


# ============================================================
# PRACTICE SESSIONS  (Student)
# ============================================================

@router.post(
    "/my/practice/sessions",
    response_model=SessionResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["practice"],
    summary="[P05-S01] Start practice coding session (Student)",
)
def start_practice_session(
    req: StartPracticeSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    s = svc.start_practice_session(db, student=current_user, req=req)
    db.commit()
    db.refresh(s)
    return s


@router.get(
    "/my/practice/problems",
    response_model=ProblemListResponse,
    tags=["sessions"],
    summary="[P13-S01] Practice problems I can access: PUBLIC + my classes' CLASS problems (Student)",
)
def list_practice_problems(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    difficulty: Optional[Literal["EASY", "MEDIUM", "HARD"]] = Query(None),
    language: Optional[Literal["CPP17", "PYTHON3"]] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_practice_problems(db, student=current_user, skip=skip, limit=size,
                                              difficulty=difficulty, language=language)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/my/practice/sessions",
    response_model=SessionListResponse,
    tags=["practice"],
    summary="[P05-S02] List my practice sessions (Student)",
)
def list_practice_sessions(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_practice_sessions(db, student=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/my/practice/sessions/{session_id}",
    response_model=SessionResponse,
    tags=["practice"],
    summary="[P05-S03] Get practice session detail (Student owner only)",
)
def get_practice_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return svc.get_practice_session(db, student=current_user, session_id=session_id)


@router.post(
    "/my/practice/sessions/{session_id}/end",
    response_model=SessionResponse,
    tags=["practice"],
    summary="[P05-S04] End practice session (Student)",
)
def end_practice_session(
    session_id: uuid.UUID,
    req: EndSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    s = svc.end_practice_session(db, student=current_user, session_id=session_id, req=req)
    db.commit()
    db.refresh(s)
    return s


# ============================================================
# EXAM SESSIONS  (Student)
# ============================================================

@router.post(
    "/my/exam-sessions",
    response_model=SessionResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["sessions"],
    summary="[P05-S05] Start exam coding session (Student with active participation)",
)
def start_exam_session(
    req: StartExamSessionRequest,
    response: Response,
    participation_id: uuid.UUID = Query(..., description="ExamParticipation ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    s, created = svc.start_exam_session(db, student=current_user, participation_id=participation_id, req=req)
    db.commit()
    db.refresh(s)
    if not created:
        response.status_code = status.HTTP_200_OK   # resumed the active session (docs/41 R4)
    return s


@router.get(
    "/my/exam-sessions/{session_id}",
    response_model=SessionResponse,
    tags=["sessions"],
    summary="[P05-S06] Get exam session detail (Student owner only)",
)
def get_exam_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return svc.get_exam_session(db, student=current_user, session_id=session_id)


@router.post(
    "/my/exam-sessions/{session_id}/end",
    response_model=SessionResponse,
    tags=["sessions"],
    summary="[P05-S07] End exam session (Student)",
)
def end_exam_session(
    session_id: uuid.UUID,
    req: EndSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    s = svc.end_exam_session(db, student=current_user, session_id=session_id, req=req)
    db.commit()
    db.refresh(s)
    return s


@router.get("/my/exam-sessions/{session_id}/ai-chat", response_model=AIChatHistoryResponse,
            tags=["student-ai"], summary="Read the student's AI hint history for an allowed practice exam session")
def ai_chat_history(session_id: uuid.UUID, db: Session = Depends(get_db),
                    current_user: User = Depends(require_student)):
    from app.services.ai_tutor import get_history
    return {"items": get_history(db, current_user, session_id)}


@router.post("/my/exam-sessions/{session_id}/ai-chat", response_model=AIChatExchangeResponse,
             status_code=status.HTTP_201_CREATED, tags=["student-ai"],
             summary="Ask the practice-only AI tutor for a hint; never sends code or hidden tests")
def ai_chat_ask(session_id: uuid.UUID, req: AIChatAskRequest, db: Session = Depends(get_db),
                current_user: User = Depends(require_student)):
    from app.services.ai_tutor import ask
    exchange = ask(db, current_user, session_id, req.question)
    db.commit()
    db.refresh(exchange)
    return exchange


# ============================================================
# SUBMISSIONS  (Student — foundation; Judge is Phase 07)
# ============================================================

@router.get(
    "/my/submissions",
    response_model=SubmissionListResponse,
    tags=["submissions"],
    summary="[P05-A01] List my submissions (Student)",
)
def list_submissions(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    page, size, skip = _paginate(page, size)
    items, total = svc.list_submissions(db, student=current_user, skip=skip, limit=size)
    return {"items": items, "total": total, "page": page, "size": size}


@router.get(
    "/my/submissions/{submission_id}",
    response_model=SubmissionResponse,
    tags=["submissions"],
    summary="[P05-A02] Get submission detail (Student owner only)",
)
def get_submission(
    submission_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_student),
):
    return svc.get_submission(db, student=current_user, submission_id=submission_id)


@router.get("/my/tasks", tags=["student"])
def my_tasks(db: Session = Depends(get_db), current_user: User = Depends(require_student)):
    from app.services.student_tasks import student_tasks
    return student_tasks(db, current_user)


@router.get("/my/classes/{class_id}/assignments/{problem_id}", response_model=ClassAssignmentSettingsResponse,
            tags=["student"], summary="Get settings of an assignment in a student's class")
def my_class_assignment_settings(class_id: uuid.UUID, problem_id: uuid.UUID,
                                 db: Session = Depends(get_db), current_user: User = Depends(require_student)):
    from app.services.class_assignments import student_settings
    return student_settings(db, current_user, class_id, problem_id)


@router.post("/my/practice/sessions/{session_id}/focus-events", tags=["student"],
             summary="Record fullscreen and window-focus events for a published practice assignment")
def record_practice_focus(session_id: uuid.UUID, body: PracticeFocusBatch,
                          db: Session = Depends(get_db), current_user: User = Depends(require_student)):
    from app.services.practice_focus import append_events
    batch = PracticeFocusBatch.model_validate(body)
    result = append_events(db, current_user, session_id, batch)
    db.commit()
    return result


from app.services.exam_focus import FocusBatch, append_events, teacher_events

@router.post("/my/exams/{exam_id}/focus-events", tags=["student"])
def record_exam_focus(exam_id: uuid.UUID, body: FocusBatch,
                      db: Session = Depends(get_db), current_user: User = Depends(require_student)):
    result = append_events(db, current_user, exam_id, body)
    db.commit()
    return result

@router.get("/exams/{exam_id}/focus-events", tags=["teacher"])
def read_exam_focus(exam_id: uuid.UUID,
                    db: Session = Depends(get_db), current_user: User = Depends(require_teacher)):
    return teacher_events(db, current_user, exam_id)
