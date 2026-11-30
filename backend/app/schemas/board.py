from typing import Literal

from pydantic import BaseModel, Field


class BoardSummary(BaseModel):
    id: str
    name: str
    type: Literal["Project", "Team"]
    openItemCount: int = Field(ge=0) # prevents negative


class AdminBoardSummary(BoardSummary):
    isArchived: bool = False


class BoardRecord(BoardSummary):
    isArchived: bool = False
    memberIds: list[str] = Field(default_factory=list)
    # AT-88: board role per member user id. Members without an entry are editors.
    roles: dict[str, str] = Field(default_factory=dict)
    # AT-88: editor permission settings; missing keys use the board defaults.
    permissions: dict[str, bool] = Field(default_factory=dict)
