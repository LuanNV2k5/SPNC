from pydantic import BaseModel, EmailStr, ConfigDict, Field, field_validator

from typing import Optional

import uuid



class Token(BaseModel):

    access_token: str

    token_type: str = "bearer"



class TokenPayload(BaseModel):

    sub: Optional[str] = None

    role: Optional[str] = None

    status: Optional[str] = None

    mcp: Optional[bool] = None



class LoginResponse(Token):

    refresh_token: str



class RefreshRequest(BaseModel):

    refresh_token: str



class PasswordChangeRequest(BaseModel):

    current_password: str

    new_password: str


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=255)
    avatar_data: Optional[str] = Field(default=None, max_length=175000)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Tên không được để trống")
        return value

    @field_validator("avatar_data")
    @classmethod
    def validate_avatar(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        import base64
        import binascii
        prefix = "data:image/jpeg;base64,"
        if not value.startswith(prefix):
            raise ValueError("Ảnh đại diện phải là JPEG")
        try:
            data = base64.b64decode(value[len(prefix):], validate=True)
        except (ValueError, binascii.Error):
            raise ValueError("Ảnh đại diện không hợp lệ")
        if len(data) > 128 * 1024 or not data.startswith(b"\xff\xd8\xff") or not data.endswith(b"\xff\xd9"):
            raise ValueError("Ảnh đại diện không hợp lệ hoặc quá lớn")
        return value



class UserResponse(BaseModel):

    id: uuid.UUID

    username: str

    email: EmailStr

    full_name: str

    avatar_data: Optional[str] = None

    role: str

    status: str

    force_password_change: bool



    model_config = ConfigDict(from_attributes=True)
