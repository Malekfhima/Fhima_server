from __future__ import annotations

from pydantic import BaseModel, Field


class UserCreateRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
    password: str = Field(min_length=1, max_length=256)
    role: str = Field(default="readonly", pattern=r"^(admin|readonly)$")


class UserUpdateRequest(BaseModel):
    role: str | None = Field(default=None, pattern=r"^(admin|readonly)$")
    is_active: bool | None = None


class PasswordResetRequest(BaseModel):
    new_password: str = Field(min_length=1, max_length=256)
