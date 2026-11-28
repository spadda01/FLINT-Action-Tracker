"""Board roles: the caller's permissions, and admin-only board management.

All state is in memory (mock mode). Nothing is written to OPC.
"""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.adapters.board_sections import WORKSPACE_LOCK
from app.adapters.mock_action_items import get_mock_action_items
from app.adapters.mock_board_roles import MOCK_BOARD_OVERRIDES, ROLE_LOCK
from app.api.board_permissions import (
    BoardContext,
    board_context,
    require_board_permission,
)
from app.api.boards import get_board_service
from app.api.item_status import get_status_service
from app.services.board_access import MOCK_EMPLOYEE_IDS, can_open_created_board
from app.services.board_roles import (
    ROLES,
    BoardAction,
    board_role,
    permissions_summary,
    set_board_role,
)
from app.services.board_service import MAX_NAME_LENGTH, BoardService, _is_web_link
from app.services.status_service import StatusService, StatusValidationError

router = APIRouter(prefix="/api/boards/{board_id}", tags=["Board roles"])


class SettingsUpdate(BaseModel):
    name: str | None = None
    egnyteFolderUrl: str | None = None


class StatusListUpdate(BaseModel):
    statuses: list[str]


class RoleUpdate(BaseModel):
    role: str = ""


def _sample_board(board_id: str):
    from app.main import get_board_repository

    return next(
        (b for b in get_board_repository().list_boards() if b.id == board_id), None
    )


def _members(board_id: str, service: BoardService) -> list[dict]:
    """Users who can sign in (mock ids) and can open the board, with roles."""
    names = {e["id"]: e["name"] for e in service.employees.get_employees()}
    sample = _sample_board(board_id)
    if sample is not None:
        user_ids = list(sample.memberIds)
    else:
        board = service.get_board(board_id)
        user_ids = [
            user_id
            for user_id in MOCK_EMPLOYEE_IDS
            if board and can_open_created_board(board, user_id, service)
        ]
    return [
        {
            "userId": user_id,
            "name": names.get(MOCK_EMPLOYEE_IDS.get(user_id, ""), user_id),
            "role": board_role(board_id, user_id, service),
        }
        for user_id in user_ids
    ]


def _settings(board_id: str, context: BoardContext, service: BoardService) -> dict:
    sample = _sample_board(board_id)
    if sample is not None:
        name, egnyte = sample.name, None
    else:
        board = service.get_board(board_id)
        name, egnyte = board["name"], board.get("egnyteFolderUrl")
    return {
        "name": name,
        "egnyteFolderUrl": egnyte,
        "permissionSettings": dict(context.settings),
        # The editor settings exist but stay off until the decision is made.
        "permissionSettingsLocked": True,
    }


@router.get("/permissions")
def get_permissions(context: BoardContext = Depends(board_context)):
    return {
        "boardId": context.board_id,
        "userId": context.user_id,
        "role": context.role,
        "permissions": permissions_summary(context.role, context.settings),
        "permissionSettings": dict(context.settings),
    }


@router.get("/settings")
def get_settings(
    board_id: str,
    context: BoardContext = Depends(board_context),
    service: BoardService = Depends(get_board_service),
):
    return _settings(board_id, context, service)


@router.patch("/settings")
def update_settings(
    board_id: str,
    data: SettingsUpdate,
    context: BoardContext = Depends(
        require_board_permission(BoardAction.MANAGE_SETTINGS)
    ),
    service: BoardService = Depends(get_board_service),
):
    errors = {}
    sample = _sample_board(board_id)
    name = data.name.strip() if data.name is not None else None
    if name is not None:
        if not name:
            errors["name"] = "Board name is required."
        elif len(name) > MAX_NAME_LENGTH:
            errors["name"] = f"Board name must be {MAX_NAME_LENGTH} characters or fewer."
    egnyte = data.egnyteFolderUrl.strip() if data.egnyteFolderUrl is not None else None
    if egnyte is not None:
        if sample is not None:
            errors["egnyteFolderUrl"] = "Sample boards do not have an Egnyte folder."
        elif not egnyte:
            errors["egnyteFolderUrl"] = "Egnyte folder link is required."
        elif not _is_web_link(egnyte):
            errors["egnyteFolderUrl"] = "Egnyte folder link must be a full http or https link."
    if errors:
        return JSONResponse(status_code=422, content={"errors": errors})

    with ROLE_LOCK:
        if sample is not None:
            if name is not None:
                MOCK_BOARD_OVERRIDES.setdefault(board_id, {})["name"] = name
        else:
            board = service.get_board(board_id)
            if name is not None:
                board["name"] = name
            if egnyte is not None:
                board["egnyteFolderUrl"] = egnyte
    return _settings(board_id, context, service)


@router.put("/statuses", response_model=list[str])
def update_statuses(
    board_id: str,
    data: StatusListUpdate,
    _context: BoardContext = Depends(
        require_board_permission(BoardAction.MANAGE_STATUSES)
    ),
    status_service: StatusService = Depends(get_status_service),
):
    with WORKSPACE_LOCK:
        in_use = {item.status for item in get_mock_action_items(board_id)}
        try:
            return status_service.set_statuses(board_id, data.statuses, in_use)
        except StatusValidationError as error:
            return JSONResponse(
                status_code=422, content={"errors": {"statuses": error.message}}
            )


@router.get("/members")
def get_members(
    board_id: str,
    _context: BoardContext = Depends(board_context),
    service: BoardService = Depends(get_board_service),
):
    return _members(board_id, service)


@router.put("/members/{member_id}")
def update_member_role(
    board_id: str,
    member_id: str,
    data: RoleUpdate,
    _context: BoardContext = Depends(
        require_board_permission(BoardAction.MANAGE_MEMBERS)
    ),
    service: BoardService = Depends(get_board_service),
):
    if data.role not in ROLES:
        return JSONResponse(
            status_code=422,
            content={"errors": {"role": "Choose a role: Admin, Editor or Viewer."}},
        )
    with ROLE_LOCK:
        members = _members(board_id, service)
        member = next((m for m in members if m["userId"] == member_id), None)
        if member is None:
            raise HTTPException(status_code=404, detail="Member not found on this board.")
        admins = [m for m in members if m["role"] == "admin"]
        if member["role"] == "admin" and data.role != "admin" and len(admins) == 1:
            return JSONResponse(
                status_code=422,
                content={"errors": {"role": "A board needs at least one admin."}},
            )
        set_board_role(board_id, member_id, data.role)
        return {**member, "role": data.role}


@router.post("/archive")
def archive_board(
    board_id: str,
    _context: BoardContext = Depends(require_board_permission(BoardAction.ARCHIVE)),
    service: BoardService = Depends(get_board_service),
):
    with ROLE_LOCK:
        if _sample_board(board_id) is not None:
            MOCK_BOARD_OVERRIDES.setdefault(board_id, {})["isArchived"] = True
        else:
            service.get_board(board_id)["isArchived"] = True
    return {"id": board_id, "isArchived": True}
