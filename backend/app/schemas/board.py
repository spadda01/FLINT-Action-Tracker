from typing import Literal

from pydantic import BaseModel, Field


class BoardSummary(BaseModel):
    id: str
    name: str
    type: Literal["Project", "Team"]
    openItemCount: int = Field(ge=0)


class AdminBoardSummary(BoardSummary):
    isArchived: bool = False


class BoardRecord(BoardSummary):
    isArchived: bool = False
    memberIds: list[str] = Field(default_factory=list)