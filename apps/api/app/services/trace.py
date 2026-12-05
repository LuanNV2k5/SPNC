import uuid
import hashlib
import json
import time
from datetime import datetime, timezone
from typing import Tuple, List
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core import metrics
from app.models.user import User, RoleEnum
from app.models.session import CodingSession, SessionStatus
from app.models.trace import TraceEventType
from app.schemas.trace import TraceBatchRequest, SnapshotCreate
from app.repositories import trace as repo
from app.repositories import academic as academic_repo
from app.services.exam_access import assert_session_writable
from app.services.storage import StorageUnavailable, storage_adapter

def _error(code: str, msg: str) -> dict:
    return {"error_code": code, "message": msg}

RESERVED_EVENT_TYPES = {TraceEventType.SESSION_ENDED.value, TraceEventType.SUBMISSION_CREATED.value}


def _validate_editor_changes(req: TraceBatchRequest) -> None:
    """Accept only the documented Monaco diff shape, never a full source payload."""
    fields = {"operation_type", "range_offset", "range_length", "text", "editor_version", "input_source"}
    for event in req.events:
        if event.event_type != TraceEventType.EDITOR_CHANGED:
            continue
        payload = event.payload
        op = payload.get("operation_type")
        offset = payload.get("range_offset")
        length = payload.get("range_length")
        content = payload.get("text")
        valid = (
            set(payload) == fields
            and op in {"INSERT", "DELETE", "REPLACE"}
            and type(offset) is int and offset >= 0
            and type(length) is int and length >= 0
            and isinstance(content, str)
            and isinstance(payload.get("editor_version"), str)
            and bool(payload["editor_version"].strip())
            and payload.get("input_source") in {"typing", "paste", "other"}
            and ((op == "INSERT" and length == 0 and bool(content))
                 or (op == "DELETE" and length > 0 and not content)
                 or (op == "REPLACE" and length > 0 and bool(content)))
        )
        if not valid:
            raise HTTPException(status_code=422, detail=_error(
                "EDITOR_PAYLOAD_INVALID", f"EDITOR_CHANGED #{event.sequence_number} must contain one valid diff"))


def _validate_student_io_descriptions(req: TraceBatchRequest) -> None:
    fields = {"input_description", "output_description"}
    for event in req.events:
        if event.event_type != TraceEventType.STUDENT_IO_DESCRIPTION_SAVED:
            continue
        payload = event.payload
        if (set(payload) != fields
                or not isinstance(payload.get("input_description"), str)
                or not isinstance(payload.get("output_description"), str)
                or len(payload["input_description"]) > 10_000
                or len(payload["output_description"]) > 10_000):
            raise HTTPException(status_code=422, detail=_error(
                "IO_DESCRIPTION_PAYLOAD_INVALID",
                f"STUDENT_IO_DESCRIPTION_SAVED #{event.sequence_number} must include input and output descriptions (max 10000 characters each)"))


def _validate_checkpoints(db: Session, session_id: uuid.UUID, req: TraceBatchRequest) -> None:
    """REQ-TRACE-013, docs/39 D5: a SESSION_CHECKPOINT must reference a CHECKPOINT snapshot of this session."""
    from app.models.trace import CodeSnapshot, SnapshotReason
    for e in req.events:
        if e.event_type != TraceEventType.SESSION_CHECKPOINT:
            continue
        snapshot = None
        try:
            snapshot = db.get(CodeSnapshot, uuid.UUID(str((e.payload or {}).get("code_snapshot_id"))))
        except (ValueError, TypeError):
            pass
        if (snapshot is None or snapshot.session_id != session_id
                or getattr(snapshot.reason, "value", snapshot.reason) != SnapshotReason.CHECKPOINT.value):
            raise HTTPException(status_code=422, detail=_error(
                "CHECKPOINT_SNAPSHOT_INVALID",
                f"SESSION_CHECKPOINT #{e.sequence_number} must reference a CHECKPOINT snapshot of this session"))


def _get_student_session(db: Session, student: User, session_id: uuid.UUID) -> CodingSession:
    session = academic_repo.get_session_by_id(db, session_id)
    if not session:
        raise HTTPException(status_code=404, detail=_error("SESSION_NOT_FOUND", "Session not found"))
    if session.student_id != student.id:
        raise HTTPException(status_code=403, detail=_error("FORBIDDEN_RESOURCE", "Not your session"))
    return session

def _generate_fingerprint(event_type: str, payload: dict) -> str:
    """Generates a canonical fingerprint to detect conflicting duplicates."""
    data = f"{event_type}:{json.dumps(payload, sort_keys=True)}"
    return hashlib.sha256(data.encode("utf-8")).hexdigest()

def ingest_trace_batch(db: Session, student: User, session_id: uuid.UUID, req: TraceBatchRequest) -> int:
    # docs/43 §3.1: accepted = something new stored; duplicate = whole batch already stored (retry)
    started = time.perf_counter()
    try:
        accepted = _ingest_trace_batch(db, student, session_id, req)
    except HTTPException as e:
        metrics.TRACE_BATCHES.labels(outcome="rejected").inc()
        metrics.TRACE_BATCH_REJECTED.inc()
        if isinstance(e.detail, dict) and e.detail.get("error_code") == "TRACE_SEQUENCE_CONFLICT":
            metrics.TRACE_CONFLICTS.inc()
        raise
    finally:
        metrics.TRACE_LATENCY.observe(time.perf_counter() - started)
    if accepted:
        metrics.TRACE_BATCHES.labels(outcome="accepted").inc()
    else:
        metrics.TRACE_BATCHES.labels(outcome="duplicate").inc()
        metrics.TRACE_RETRIES.inc()
    return accepted


def _ingest_trace_batch(db: Session, student: User, session_id: uuid.UUID, req: TraceBatchRequest) -> int:
    session = _get_student_session(db, student, session_id)
    # docs/38 D8: exam sessions accept nothing after the participant's deadline
    assert_session_writable(db, session, datetime.now(timezone.utc))

    # D4: server-authored types; docs/38 D11 adds SUBMISSION_CREATED (written by the submit transaction)
    reserved = sorted({e.event_type.value for e in req.events} & RESERVED_EVENT_TYPES)
    if reserved:
        raise HTTPException(status_code=422, detail=_error(
            "TRACE_EVENT_TYPE_RESERVED", f"{', '.join(reserved)} is recorded by the server, not by clients"))

    _validate_editor_changes(req)
    _validate_student_io_descriptions(req)
    _validate_checkpoints(db, session_id, req)

    # Serialize against finalization so no client event lands after SESSION_ENDED (docs/34 S5)
    session = repo.lock_session_for_ingest(db, session_id)

    if session.status != SessionStatus.ACTIVE.value:
        raise HTTPException(status_code=403, detail=_error("SESSION_NOT_ACTIVE", "Cannot append trace to an inactive session unless exact duplicate (which this endpoint checks natively by sequence but we reject new). Wait, requirements say: 'ENDED rejects new non-duplicate trace'. Exact retry semantics after end explicitly tested."))
    # To support exact duplicates after ENDED, we must let them through to the repo which checks fingerprint.
    # However, if it's a NEW event, it will fail. We can't know if it's new until the DB check.
    # So we MUST pass the batch to the repository layer. The repository will check if they are exact duplicates.
    # If there are any inserts (new events) and session is not ACTIVE, we should reject.
    # Let's pass session.status to the repo, or just check the result.
    
    # Actually, simpler:
    events_data = []
    for e in req.events:
        fp = _generate_fingerprint(e.event_type.value, e.payload)
        events_data.append({
            "session_id": session_id,
            "sequence_number": e.sequence_number,
            "event_type": e.event_type.value,
            "client_timestamp": e.client_timestamp,
            "payload": e.payload,
            "canonical_fingerprint": fp
        })
    
    try:
        # We will modify repo to raise an error if trying to insert NEW events into non-active session.
        # But we can just do the check here if we change the repo to return to_insert list instead of inserting directly.
        # Or we can just check after: if session != ACTIVE and accepted_count > 0 -> Rollback!
        
        # We use a nested transaction so we can rollback if we try to insert new into ended
        with db.begin_nested():
            accepted_count = repo.bulk_insert_events(db, session_id, events_data)
            
            if accepted_count > 0 and session.status != SessionStatus.ACTIVE.value:
                raise HTTPException(status_code=403, detail=_error("SESSION_NOT_ACTIVE", "Cannot append new trace to an inactive session."))

            # docs/38 D10 (REQ-TRACE-002): first code input = first EDITOR_CHANGED, server clock, set once
            if accepted_count > 0 and any(e.event_type == TraceEventType.EDITOR_CHANGED for e in req.events):
                repo.mark_first_code(db, session_id, datetime.now(timezone.utc))

            if accepted_count > 0:
                io_events = [e for e in req.events if e.event_type == TraceEventType.STUDENT_IO_DESCRIPTION_SAVED]
                if io_events:
                    latest = max(io_events, key=lambda e: e.sequence_number)
                    session.student_input_description = latest.payload["input_description"]
                    session.student_output_description = latest.payload["output_description"]
                
        db.commit()
        return accepted_count
    except repo.TraceConflictError as e:
        raise HTTPException(status_code=409, detail=_error("TRACE_SEQUENCE_CONFLICT", e.message))

def get_trace_state(db: Session, student: User, session_id: uuid.UUID) -> Tuple[int, int]:
    session = _get_student_session(db, student, session_id)
    return repo.get_trace_state(db, session_id)

def _authorize_teacher_session(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID) -> CodingSession:
    # Phase 09 D2: class-context session visibility (docs/35 §3)
    from app.services.observation_auth import authorize_session
    return authorize_session(db, teacher, class_id, student_id, session_id)

def get_teacher_trace_history(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID, skip: int, limit: int):
    session = _authorize_teacher_session(db, teacher, class_id, student_id, session_id)
    return repo.get_paginated_history(db, session_id, skip, limit)

def get_teacher_trace_state(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID):
    session = _authorize_teacher_session(db, teacher, class_id, student_id, session_id)
    return repo.get_trace_state(db, session_id)

def create_snapshot(db: Session, student: User, session_id: uuid.UUID, req: SnapshotCreate):
    session = _get_student_session(db, student, session_id)
    # docs/38 D8: exam sessions accept nothing after the participant's deadline
    assert_session_writable(db, session, datetime.now(timezone.utc))
    
    # Note: explicit checkpoint can only happen if active (for runs/submits logic applies elsewhere, but explicit checkpoints for trace logic should probably require active, but we can just allow it if needed, wait - L10 says final checkpoint semantics preserved. Just allow).
    
    # 1. Upload immutable blob first
    source_hash, object_key = storage_adapter.upload_code_snapshot(
        session_id=str(session_id),
        sequence=0, # sequence is not part of SnapshotCreate directly, object_key relies on hash mostly.
        content=req.source_code
    )
    
    # 2. Write PG metadata
    from app.models.trace import CodeSnapshot
    snapshot = CodeSnapshot(
        session_id=session_id,
        reason=req.reason.value,
        language=req.language,
        source_hash=source_hash,
        object_key=object_key,
        line_count=req.line_count
    )
    
    try:
        snapshot = repo.create_snapshot_metadata(db, snapshot)
        db.commit()
        return snapshot
    except Exception as e:
        db.rollback()
        # Orphan object may exist temporarily, this is documented.
        raise HTTPException(status_code=500, detail=_error("INTERNAL_ERROR", "Failed to save snapshot metadata. Object may be orphaned."))
        
    return snapshot


def get_latest_student_snapshot(db: Session, student: User, session_id: uuid.UUID):
    session = _get_student_session(db, student, session_id)
    if session.status != SessionStatus.ACTIVE.value:
        raise HTTPException(status_code=409, detail=_error("SESSION_NOT_ACTIVE", "Session is not active"))
    snapshot = repo.get_latest_snapshot(db, session_id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail=_error("SNAPSHOT_NOT_FOUND", "No saved snapshot"))
    try:
        if not storage_adapter.exists_code_snapshot(snapshot.object_key):
            raise HTTPException(status_code=503, detail=_error("SNAPSHOT_CONTENT_MISSING", "Saved snapshot content is unavailable"))
        source_code = storage_adapter.download_code_snapshot(snapshot.object_key)
    except StorageUnavailable:
        raise HTTPException(status_code=503, detail=_error("STORAGE_UNAVAILABLE", "Snapshot storage is unavailable"))
    return {"snapshot": snapshot, "source_code": source_code}


def _snapshot_source(snapshot) -> str:
    try:
        if not storage_adapter.exists_code_snapshot(snapshot.object_key):
            raise HTTPException(status_code=503, detail=_error("SNAPSHOT_CONTENT_MISSING", "Saved snapshot content is unavailable"))
        return storage_adapter.download_code_snapshot(snapshot.object_key)
    except StorageUnavailable:
        raise HTTPException(status_code=503, detail=_error("STORAGE_UNAVAILABLE", "Snapshot storage is unavailable"))


def _apply_editor_diff(source: str, payload: dict) -> str:
    """Monaco offsets count UTF-16 code units, including surrogate pairs."""
    offset, length, replacement = payload.get("range_offset"), payload.get("range_length"), payload.get("text")
    if type(offset) is not int or type(length) is not int or offset < 0 or length < 0 or not isinstance(replacement, str):
        raise ValueError("Invalid editor diff")
    units = source.encode("utf-16-le", errors="surrogatepass")
    start, end = offset * 2, (offset + length) * 2
    if end > len(units):
        raise ValueError("Editor diff exceeds source length")
    updated = units[:start] + replacement.encode("utf-16-le", errors="surrogatepass") + units[end:]
    # A diff that splits a surrogate pair cannot become valid editor content.
    return updated.decode("utf-16-le")


def recover_student_session(db: Session, student: User, session_id: uuid.UUID):
    session = _get_student_session(db, student, session_id)
    if session.status != SessionStatus.ACTIVE.value:
        raise HTTPException(status_code=409, detail=_error("SESSION_NOT_ACTIVE", "Session is not active"))
    events = repo.get_session_events(db, session_id)
    latest = repo.get_latest_snapshot(db, session_id)
    last_sequence = events[-1].sequence_number if events else 0
    if any(event.sequence_number != index for index, event in enumerate(events, start=1)):
        raise HTTPException(status_code=409, detail=_error("RECOVERY_TRACE_INCOMPLETE", "Accepted trace has a sequence gap"))
    last_edit_at = max((event.server_timestamp for event in events if event.event_type == TraceEventType.EDITOR_CHANGED.value), default=None)

    # A snapshot uploaded after every accepted edit also covers edits still waiting in a trace queue.
    if latest and (last_edit_at is None or latest.created_at >= last_edit_at):
        return {"source_code": _snapshot_source(latest), "source": "SNAPSHOT", "last_sequence_number": last_sequence}

    # Start at the newest referenced checkpoint/run. An earlier device may have
    # recovered from a snapshot, so replaying its later diffs from empty would be wrong.
    anchor_index = -1
    anchor = None
    from app.models.trace import CodeSnapshot
    for index, event in enumerate(events):
        if event.event_type not in {TraceEventType.SESSION_CHECKPOINT.value, TraceEventType.RUN_REQUESTED.value}:
            continue
        try:
            candidate = db.get(CodeSnapshot, uuid.UUID(str(event.payload.get("code_snapshot_id"))))
        except (TypeError, ValueError, AttributeError):
            candidate = None
        if candidate is not None and candidate.session_id == session_id:
            anchor_index, anchor = index, candidate
    if latest and anchor is None:
        raise HTTPException(status_code=409, detail=_error("RECOVERY_TRACE_INCOMPLETE", "Saved code and later editor changes cannot be linked safely"))
    source = _snapshot_source(anchor) if anchor else ""
    expected = events[anchor_index].sequence_number + 1 if anchor else 1
    try:
        for event in events[anchor_index + 1:]:
            if event.sequence_number != expected:
                raise ValueError("Trace sequence has a gap")
            expected += 1
            if event.event_type == TraceEventType.EDITOR_CHANGED.value:
                source = _apply_editor_diff(source, event.payload)
    except ValueError:
        raise HTTPException(status_code=409, detail=_error("RECOVERY_TRACE_INCOMPLETE", "Accepted editor history cannot be replayed safely"))
    return {"source_code": source, "source": "TRACE" if anchor or last_edit_at else "EMPTY", "last_sequence_number": last_sequence}

from app.schemas.trace import ScratchpadRequest

def get_student_scratchpad(db: Session, student: User, session_id: uuid.UUID):
    session = _get_student_session(db, student, session_id)
    return repo.get_current_scratchpad(db, session_id)

def save_student_scratchpad(db: Session, student: User, session_id: uuid.UUID, req: ScratchpadRequest):
    session = _get_student_session(db, student, session_id)
    # docs/38 D8: exam sessions accept nothing after the participant's deadline
    assert_session_writable(db, session, datetime.now(timezone.utc))
    if session.status != SessionStatus.ACTIVE.value:
        raise HTTPException(status_code=403, detail=_error("SESSION_NOT_ACTIVE", "Cannot mutate scratchpad for an inactive session."))
        
    fp = _generate_fingerprint("SCRATCHPAD", {"content": req.content})
    rev = repo.save_scratchpad_revision(db, session_id, req.content, req.client_timestamp, fp)
    db.commit()
    # If it was an exact duplicate, rev is None. Return the current one.
    if rev is None:
        return repo.get_current_scratchpad(db, session_id)
    return rev

def get_teacher_scratchpad(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID):
    session = _authorize_teacher_session(db, teacher, class_id, student_id, session_id)
    return repo.get_current_scratchpad(db, session_id)

def get_teacher_scratchpad_history(db: Session, teacher: User, class_id: uuid.UUID, student_id: uuid.UUID, session_id: uuid.UUID, skip: int, limit: int):
    session = _authorize_teacher_session(db, teacher, class_id, student_id, session_id)
    return repo.get_scratchpad_history(db, session_id, skip, limit)
