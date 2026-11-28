from typing import Literal

from pydantic import BaseModel, Field


class RunRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=20_000)
    mode: Literal["quick", "normal", "deep"] = "normal"
    model_strategy: Literal["fast", "balanced", "smart"] = "smart"
    include_memory: bool = False


class MemoryReviewRequest(BaseModel):
    approved: bool
    external_allowed: bool = False


class SearchResult(BaseModel):
    title: str
    url: str
    content: str = ""
