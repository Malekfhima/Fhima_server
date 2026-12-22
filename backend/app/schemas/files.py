from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class FolderCreateRequest(BaseModel):
    path: str = Field(default="", max_length=1024)
    name: str = Field(min_length=1, max_length=64)


class CommandRunRequest(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    params: dict[str, Any] = Field(default_factory=dict)
