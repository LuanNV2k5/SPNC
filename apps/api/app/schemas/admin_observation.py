import uuid
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel


class AdminObservedSession(BaseModel):
    id: uuid.UUID
    student_id: uuid.UUID
    student_name: str
    username: str
    class_names: list[str]
    problem_id: uuid.UUID
    problem_title: str
    context: str
    exam_title: Optional[str] = None
    status: str
    opened_at: datetime
    ended_at: Optional[datetime] = None
    latest_activity_at: Optional[datetime] = None
    latest_submission_verdict: Optional[str] = None
    signal_count: int


class AdminSessionList(BaseModel):
    items: list[AdminObservedSession]
    total: int
    page: int
    size: int


class AdminSignalItem(BaseModel):
    id: uuid.UUID
    session_id: uuid.UUID
    student_id: uuid.UUID
    student_name: str
    username: str
    class_names: list[str]
    problem_title: str
    signal_type: str
    status: str
    detected_at: datetime
    evidence: dict[str, Any]


class AdminSignalList(BaseModel):
    items: list[AdminSignalItem]
    total: int
    page: int
    size: int


class AdminTraceEvent(BaseModel):
    id: uuid.UUID
    session_id: uuid.UUID
    sequence_number: int
    event_type: str
    client_timestamp: datetime
    server_timestamp: datetime
    payload: dict[str, Any]


class AdminTimeline(BaseModel):
    session: AdminObservedSession
    events: list[AdminTraceEvent]
    total_events: int
    skip: int
    limit: int
    state: dict[str, int]
    signals: list[AdminSignalItem]
    snapshots: list[dict[str, Any]]
