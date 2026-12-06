import uuid
from datetime import datetime
from typing import Optional, Union

from pydantic import BaseModel


class AdminStatisticsSummary(BaseModel):
    entity_count: int
    student_scope_count: int
    session_count: int
    submission_count: int
    judged_submission_count: int
    accepted_submission_count: int
    accepted_ratio: Optional[float]


class AdminClassStatisticsItem(BaseModel):
    id: uuid.UUID
    name: str
    academic_year: str
    manager_name: str
    student_count: int
    session_count: int
    submission_count: int
    judged_submission_count: int
    accepted_submission_count: int
    accepted_ratio: Optional[float]
    latest_activity_at: Optional[datetime]


class AdminExamStatisticsItem(BaseModel):
    id: uuid.UUID
    title: str
    status: str
    manager_name: str
    assigned_class_count: int
    participant_count: int
    session_count: int
    submission_count: int
    judged_submission_count: int
    accepted_submission_count: int
    accepted_ratio: Optional[float]
    latest_activity_at: Optional[datetime]


class AdminSystemStatisticsResponse(BaseModel):
    group_by: str
    summary: AdminStatisticsSummary
    classes: list[AdminClassStatisticsItem] = []
    exams: list[AdminExamStatisticsItem] = []
    total: int
    page: int
    size: int
