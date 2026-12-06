import uuid
from typing import List, Optional
from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

class AdminUserListResponse(BaseModel):
    items: List["AdminUserDetailResponse"]
    total: int
    page: int
    size: int

class AdminUserDetailResponse(BaseModel):
    id: uuid.UUID
    username: str
    email: EmailStr
    full_name: str
    role: str
    status: str
    force_password_change: bool
    created_at: datetime
    updated_at: datetime

class AdminUserCreateRequest(BaseModel):
    username: str
    email: EmailStr
    password: str
    full_name: str
    role: str

class AdminUserPatchRequest(BaseModel):
    role: Optional[str] = None
    status: Optional[str] = None

class AdminUserPasswordResetRequest(BaseModel):
    temporary_password: str = Field(..., min_length=12, max_length=72)

    @field_validator("temporary_password")
    @classmethod
    def bcrypt_password_length(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Temporary password must be at most 72 UTF-8 bytes")
        return value

class AdminClassDetailResponse(BaseModel):
    id: uuid.UUID
    name: str
    academic_year: str
    owner_id: uuid.UUID
    is_active: bool
    created_at: datetime
    owner_full_name: Optional[str] = None
    owner_username: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def owner_name(cls, value):
        owner = getattr(value, "owner", None)
        if owner is None:
            return value
        return {"id": value.id, "name": value.name, "academic_year": value.academic_year,
                "owner_id": value.owner_id, "is_active": value.is_active, "created_at": value.created_at,
                "owner_full_name": owner.full_name, "owner_username": owner.username}

class AdminClassListResponse(BaseModel):
    items: List[AdminClassDetailResponse]
    total: int
    page: int
    size: int

class AdminExamDetailResponse(BaseModel):
    id: uuid.UUID
    title: str
    owner_id: uuid.UUID
    status: str
    start_time: datetime
    end_time: datetime
    retention_hold: bool = False   # docs/45 D4

class AdminRetentionHoldRequest(BaseModel):
    hold: bool
    reason: str = Field(..., min_length=1, max_length=500)

    @field_validator("reason")
    @classmethod
    def non_blank_reason(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Reason is required")
        return trimmed

class AdminExamListResponse(BaseModel):
    items: List[AdminExamDetailResponse]
    total: int
    page: int
    size: int

class AdminAuditLogResponse(BaseModel):
    id: uuid.UUID
    actor_id: Optional[uuid.UUID]
    action: str
    target_type: Optional[str]
    target_id: Optional[str]
    timestamp: datetime
    request_id: Optional[str]
    actor_full_name: Optional[str] = None
    actor_username: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def actor_name(cls, value):
        actor = getattr(value, "actor", None)
        if actor is None:
            return value
        return {"id": value.id, "actor_id": value.actor_id, "action": value.action,
                "target_type": value.target_type, "target_id": value.target_id,
                "timestamp": value.timestamp, "request_id": value.request_id,
                "actor_full_name": actor.full_name, "actor_username": actor.username}

class AdminAuditLogListResponse(BaseModel):
    items: List[AdminAuditLogResponse]
    total: int
    page: int
    size: int

class AdminDashboardSummaryResponse(BaseModel):
    total_users: int
    users_by_role: dict
    users_by_status: dict
    total_classes: int
    total_exams: int
    recent_audit_count: int

class AdminSettingsPatchRequest(BaseModel):
    retention_days: Optional[int] = None
    idle_threshold_minutes: Optional[int] = None   # REQ-USER-007: 1-60, applies to new sessions

class AdminSettingsResponse(BaseModel):
    retention_days: int
    idle_threshold_minutes: int

AdminUserListResponse.model_rebuild()
