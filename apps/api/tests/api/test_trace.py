"""Phase 06 — Digital Trace Test Suite."""
import os
import uuid
import datetime
from urllib.parse import urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

# --- MUST set DATABASE_URL before app import ---
PHASE06_DB_URL = os.environ.get("TEST_DATABASE_URL", "postgresql://spnc_test:spnc_test_password@localhost:5432/spnc_phase06_trace_test")
os.environ["DATABASE_URL"] = PHASE06_DB_URL

from app.main import app
from app.db.session import get_db
from app.core.security import get_password_hash
from app.models.user import User, AccountStatus
from app.models.trace import TraceEventType
from app.services.storage import StorageUnavailable, storage_adapter
from alembic.config import Config
from alembic import command

# ===========================================================================
# DB GUARD — No unsafe database names allowed
# ===========================================================================

EXPECTED_DB_NAME = "spnc_phase06_trace_test"

def _assert_safe_db(url: str) -> None:
    parsed = urlparse(url)
    db_name = parsed.path.lstrip("/")
    if db_name != EXPECTED_DB_NAME:
        raise ValueError(
            f"UNSAFE DATABASE: '{db_name}'. "
            f"Phase 06 tests require '{EXPECTED_DB_NAME}'."
        )

_assert_safe_db(PHASE06_DB_URL)

engine = create_engine(PHASE06_DB_URL)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)

@pytest.fixture(scope="session", autouse=True)
def setup_database():
    _assert_safe_db(PHASE06_DB_URL)
    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")

@pytest.fixture(autouse=True)
def clean_db():
    _assert_safe_db(PHASE06_DB_URL)
    with engine.connect() as conn:
        conn.execute(text("TRUNCATE TABLE users CASCADE;"))
        conn.commit()
    yield

@pytest.fixture
def db_session():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()

# ===========================================================================
# Helpers
# ===========================================================================

def _make_user(db, username: str, role: str) -> User:
    u = User(
        username=username,
        email=f"{username}@spnc.io",
        password_hash=get_password_hash("Password123!"),
        full_name=username,
        role=role,
        status=AccountStatus.ACTIVE.value,
        force_password_change=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u

def _login(username: str) -> str:
    r = client.post("/api/v1/auth/login", data={"username": username, "password": "Password123!"})
    assert r.status_code == 200
    return r.json()["access_token"]

def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}

def _create_trace_event(seq: int):
    return {
        "sequence_number": seq,
        "event_type": TraceEventType.EDITOR_CHANGED.value,
        "client_timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "payload": {"operation_type": "INSERT", "range_offset": 0, "range_length": 0,
                    "text": f"code changes {seq}", "editor_version": str(seq), "input_source": "typing"}
    }

def _setup_session(db):
    t = _make_user(db, "teacher1", "TEACHER")
    s = _make_user(db, "student1", "STUDENT")
    t_tok = _login("teacher1")
    s_tok = _login("student1")
    
    r = client.post("/api/v1/classes", headers=_auth(t_tok), json={"name": "C1", "academic_year": "2026"})
    cls_id = r.json()["id"]
    client.post(f"/api/v1/classes/{cls_id}/members", headers=_auth(t_tok), json={"student_id": str(s.id)})
    
    r = client.post("/api/v1/problems", headers=_auth(t_tok), json={
        "title": "P1", "description": "D1",
        "visibility": "PUBLIC", "supported_languages": ["PYTHON3"]
    })
    prob_id = r.json()["id"]
    
    r = client.post("/api/v1/my/practice/sessions", headers=_auth(s_tok), json={"problem_id": prob_id, "language": "PYTHON3"})
    assert r.status_code == 201, f"Failed to start session: {r.text}"
    session_id = r.json()["id"]
    
    return t, s, t_tok, s_tok, cls_id, prob_id, session_id

# ===========================================================================
# Tests
# ===========================================================================

def test_t01_ingest_batch(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    
    req = {"events": [_create_trace_event(1), _create_trace_event(2)]}
    r = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
    
    assert r.status_code == 200
    assert r.json()["accepted_count"] == 2
    assert r.json()["state"]["highest_contiguous_sequence"] == 2

def test_t02_trace_state(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    
    req = {"events": [_create_trace_event(1), _create_trace_event(3)]} # GAP!
    r = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
    assert r.status_code == 200, f"Batch post failed: {r.text}"
    
    r = client.get(f"/api/v1/my/coding-sessions/{session_id}/trace-state", headers=_auth(s_tok))
    assert r.status_code == 200
    assert r.json()["highest_contiguous_sequence"] == 1

def test_t03_concurrency_exact_duplicate(db_session):
    # This verifies idempotency constraint behavior
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    req = {"events": [_create_trace_event(1)]}
    
    r1 = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
    r2 = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
    
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["accepted_count"] == 1
    assert r2.json()["accepted_count"] == 0 # Duplicates ignored natively

def test_t04_concurrency_conflict(db_session):
    # This verifies all-or-nothing rollback on conflict
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    req1 = {"events": [_create_trace_event(1)]}
    
    req2 = {"events": [_create_trace_event(1)]}
    req2["events"][0]["payload"]["text"] = "DIFFERENT CONTENT"
    
    r1 = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req1)
    r2 = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req2)
    
    assert r1.status_code == 200
    assert r2.status_code == 409 # Conflict

def test_t05_threaded_concurrency(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    req = {"events": [_create_trace_event(1)]}
    
    import concurrent.futures
    
    def fire():
        return client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
        
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(fire) for _ in range(5)]
        responses = [f.result() for f in concurrent.futures.as_completed(futures)]
        
    status_codes = [r.status_code for r in responses]
    accepted = [r.json().get("accepted_count", 0) for r in responses if r.status_code == 200]
    
    # Due to idempotency, one might accept 1, others accept 0, but no 500 errors!
    assert all(c == 200 for c in status_codes)
    assert sum(accepted) == 1


def test_t05b_concurrent_retries_never_conflict(db_session):
    """docs/42 §7: identical batches racing (client retries) are all accepted, one inserts.
    Before the ON CONFLICT fix the loser of the race got 409 intermittently (seen in CI)."""
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    import concurrent.futures

    for round_no in range(1, 6):
        req = {"events": [_create_trace_event(round_no * 10 + k) for k in range(3)]}

        def fire():
            return client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)

        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
            responses = list(executor.map(lambda _: fire(), range(20)))
        assert [r.status_code for r in responses] == [200] * 20, [r.text for r in responses if r.status_code != 200][:2]
        assert sum(r.json()["accepted_count"] for r in responses) == 3


def test_t05c_conflicting_content_still_rejected(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    url = f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch"
    ev = _create_trace_event(1)
    assert client.post(url, headers=_auth(s_tok), json={"events": [ev]}).status_code == 200
    changed = {**ev, "payload": {**ev["payload"], "text": "different"}}
    assert client.post(url, headers=_auth(s_tok), json={"events": [changed]}).status_code == 409
    # Mixed batch: one new + one conflicting -> nothing from it is stored
    r = client.post(url, headers=_auth(s_tok), json={"events": [_create_trace_event(2), changed]})
    assert r.status_code == 409
    state = client.get(f"/api/v1/my/coding-sessions/{session_id}/trace-state", headers=_auth(s_tok)).json()
    assert state["highest_contiguous_sequence"] == 1

def test_r01_teacher_replay(db_session):
    _, s, t_tok, s_tok, cls_id, _, session_id = _setup_session(db_session)
    req = {"events": [_create_trace_event(1), _create_trace_event(2)]}
    client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
    
    r = client.get(f"/api/v1/classes/{cls_id}/students/{s.id}/sessions/{session_id}/trace-events", headers=_auth(t_tok))
    assert r.status_code == 200
    assert len(r.json()["items"]) == 2
    assert r.json()["state"]["highest_contiguous_sequence"] == 2

def test_s01_snapshot(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    req = {
        "reason": "RUN",
        "language": "PYTHON3",
        "source_code": "print('hello')",
        "line_count": 1
    }
    r = client.post(f"/api/v1/my/coding-sessions/{session_id}/snapshots", headers=_auth(s_tok), json=req)
    assert r.status_code == 200
    assert r.json()["reason"] == "RUN"
    assert r.json()["object_key"].startswith(f"snapshots/{session_id}")


def test_editor_changed_rejects_full_source_and_malformed_diffs(db_session):
    _, _, _, token, _, _, session_id = _setup_session(db_session)
    url = f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch"
    invalid = [
        {"content": "print(1)"},
        {**_create_trace_event(1)["payload"], "range_offset": -1},
        {**_create_trace_event(1)["payload"], "operation_type": "DELETE"},
        {**_create_trace_event(1)["payload"], "source_code": "print(1)"},
    ]
    for payload in invalid:
        event = {**_create_trace_event(1), "payload": payload}
        response = client.post(url, headers=_auth(token), json={"events": [event]})
        assert response.status_code == 422, response.text
        assert response.json()["error_code"] == "EDITOR_PAYLOAD_INVALID"
    assert client.get(f"/api/v1/my/coding-sessions/{session_id}/trace-state", headers=_auth(token)).json()["highest_contiguous_sequence"] == 0


def test_student_recovers_only_own_active_snapshot(db_session):
    _, _, _, token, _, _, session_id = _setup_session(db_session)
    url = f"/api/v1/my/coding-sessions/{session_id}/latest-snapshot"
    assert client.get(url, headers=_auth(token)).status_code == 404
    snapshot = client.post(f"/api/v1/my/coding-sessions/{session_id}/snapshots", headers=_auth(token), json={
        "reason": "CHECKPOINT", "language": "PYTHON3", "source_code": "print(42)\n", "line_count": 1,
    }).json()
    recovered = client.get(url, headers=_auth(token))
    assert recovered.status_code == 200, recovered.text
    assert recovered.json()["snapshot"]["id"] == snapshot["id"]
    assert recovered.json()["source_code"] == "print(42)\n"
    _make_user(db_session, "other_student", "STUDENT")
    assert client.get(url, headers=_auth(_login("other_student"))).status_code == 403
    end = client.post(f"/api/v1/my/practice/sessions/{session_id}/end", headers=_auth(token), json={})
    assert end.status_code == 200, end.text
    assert client.get(url, headers=_auth(token)).status_code == 409


def test_recovery_does_not_fabricate_missing_snapshot_content(db_session, monkeypatch):
    _, _, _, token, _, _, session_id = _setup_session(db_session)
    url = f"/api/v1/my/coding-sessions/{session_id}/latest-snapshot"
    snapshot = client.post(f"/api/v1/my/coding-sessions/{session_id}/snapshots", headers=_auth(token), json={
        "reason": "CHECKPOINT", "language": "PYTHON3", "source_code": "x = 1\n", "line_count": 1,
    }).json()
    storage_adapter.delete_code_snapshot(snapshot["object_key"])
    missing = client.get(url, headers=_auth(token))
    assert missing.status_code == 503
    assert missing.json()["error_code"] == "SNAPSHOT_CONTENT_MISSING"
    monkeypatch.setattr(storage_adapter, "exists_code_snapshot", lambda _: (_ for _ in ()).throw(StorageUnavailable("down")))
    unavailable = client.get(url, headers=_auth(token))
    assert unavailable.status_code == 503
    assert unavailable.json()["error_code"] == "STORAGE_UNAVAILABLE"


def test_session_recovery_replays_trace_without_snapshot_and_blocks_gaps(db_session):
    _, _, _, token, _, _, session_id = _setup_session(db_session)
    url = f"/api/v1/my/coding-sessions/{session_id}/recovery"
    assert client.get(url, headers=_auth(token)).json() == {
        "source_code": "", "source": "EMPTY", "last_sequence_number": 0,
    }
    events = [_create_trace_event(1), _create_trace_event(2)]
    events[0]["payload"].update(text="a = 1\n", range_offset=0)
    events[1]["payload"].update(text="print(a)\n", range_offset=6)
    response = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(token), json={"events": events})
    assert response.status_code == 200, response.text
    recovered = client.get(url, headers=_auth(token))
    assert recovered.status_code == 200, recovered.text
    assert recovered.json()["source_code"] == "a = 1\nprint(a)\n"
    assert recovered.json()["source"] == "TRACE"

    gap = _create_trace_event(4)
    assert client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(token), json={"events": [gap]}).status_code == 200
    blocked = client.get(url, headers=_auth(token))
    assert blocked.status_code == 409 and blocked.json()["error_code"] == "RECOVERY_TRACE_INCOMPLETE"
    saved = client.post(f"/api/v1/my/coding-sessions/{session_id}/snapshots", headers=_auth(token), json={
        "reason": "CHECKPOINT", "language": "PYTHON3", "source_code": "a = 1\nprint(a)\n", "line_count": 2,
    })
    assert saved.status_code == 200, saved.text
    blocked_with_snapshot = client.get(url, headers=_auth(token))
    assert blocked_with_snapshot.status_code == 409
    assert blocked_with_snapshot.json()["error_code"] == "RECOVERY_TRACE_INCOMPLETE"


def test_recovery_rejects_editor_diff_that_splits_utf16_pair():
    from app.services.trace import _apply_editor_diff
    assert _apply_editor_diff("😀", {"range_offset": 2, "range_length": 0, "text": "x"}) == "😀x"
    with pytest.raises(ValueError):
        _apply_editor_diff("😀", {"range_offset": 1, "range_length": 1, "text": "x"})


def test_session_recovery_replays_edits_after_checkpoint(db_session):
    _, _, _, token, _, _, session_id = _setup_session(db_session)
    url = f"/api/v1/my/coding-sessions/{session_id}/recovery"
    snapshot = client.post(f"/api/v1/my/coding-sessions/{session_id}/snapshots", headers=_auth(token), json={
        "reason": "CHECKPOINT", "language": "PYTHON3", "source_code": "print(1)\n", "line_count": 1,
    })
    assert snapshot.status_code == 200, snapshot.text
    checkpoint = {"sequence_number": 1, "event_type": "SESSION_CHECKPOINT",
                  "client_timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  "payload": {"code_snapshot_id": snapshot.json()["id"]}}
    edited = _create_trace_event(2)
    edited["payload"].update(operation_type="REPLACE", range_offset=6, range_length=1, text="42")
    response = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(token), json={"events": [checkpoint, edited]})
    assert response.status_code == 200, response.text
    recovered = client.get(url, headers=_auth(token))
    assert recovered.status_code == 200, recovered.text
    assert recovered.json()["source_code"] == "print(42)\n"
    assert recovered.json()["source"] == "TRACE"
    _make_user(db_session, "recovery_other", "STUDENT")
    assert client.get(url, headers=_auth(_login("recovery_other"))).status_code == 403

import pytest
import uuid
from app.models.session import SessionStatus

def test_N01_get_empty_scratchpad(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    resp = client.get(
        f"/api/v1/my/coding-sessions/{session_id}/scratchpad",
        headers=_auth(s_tok)
    )
    assert resp.status_code == 404
    data = resp.json()
    error_code = data.get("detail", {}).get("error_code") if "detail" in data else data.get("error_code")
    assert error_code == "NOT_FOUND"

def test_v1_scratchpad_is_disabled_for_students_and_teachers(db_session):
    from sqlalchemy import func, select
    from app.models.trace import ScratchpadRevision
    _, student, teacher_token, student_token, class_id, _, session_id = _setup_session(db_session)
    mine = f"/api/v1/my/coding-sessions/{session_id}/scratchpad"
    teacher = f"/api/v1/classes/{class_id}/students/{student.id}/sessions/{session_id}/scratchpad"
    before = db_session.scalar(select(func.count(ScratchpadRevision.id)))
    payload = {"content": "private notes", "client_timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat()}
    assert client.put(mine, headers=_auth(student_token), json=payload).status_code == 404
    assert client.get(mine, headers=_auth(student_token)).status_code == 404
    assert client.get(teacher, headers=_auth(teacher_token)).status_code == 404
    assert client.get(teacher + "/history", headers=_auth(teacher_token)).status_code == 404
    assert db_session.scalar(select(func.count(ScratchpadRevision.id))) == before


def test_X01_transaction_boundary_trace_service(db_session):
    _, _, _, s_tok, _, _, session_id = _setup_session(db_session)
    # create trace event 1
    req = {"events": [_create_trace_event(1)]}
    client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req)
    
    # attempt to insert event 2 and a conflicting event 1
    conflict_event = _create_trace_event(1)
    conflict_event["payload"]["text"] = "CONFLICTING CONTENT"
    req2 = {"events": [_create_trace_event(2), conflict_event]}
    resp = client.post(f"/api/v1/my/coding-sessions/{session_id}/trace-events/batch", headers=_auth(s_tok), json=req2)
    assert resp.status_code == 409
    
    # verify event 2 was NOT saved (because it rolled back the transaction)
    highest, _ = get_trace_state(db_session, session_id)
    assert highest == 1

def get_trace_state(db, session_id):
    from app.repositories.trace import get_trace_state
    return get_trace_state(db, session_id)
