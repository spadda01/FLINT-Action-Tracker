"""AT-88: board role checks and the admin endpoints they protect.

Use ``require_action(...)`` as a dependency on any route that changes a
board. It answers 404 to people who can't open the board (so its existence
isn't revealed) and 403 to members whose role doesn't allow the action.
"""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.adapters.board_sections import WORKSPACE_LOCK
from app.adapters.mock_action_items import (
    get_mock_action_items,
    list_mock_archived_action_items,
)
from app.api.boards import get_board_service
from app.api.auth import get_current_user_id
from app.api.identity import get_board_repository
from app.api.item_status import get_status_service
from app.services.board_access import MOCK_EMPLOYEE_IDS
from app.services.board_roles import (
    ACTIONS,
    DENIED_MESSAGES,
    EDITORS_CAN_MANAGE_SECTIONS,
    EDITORS_CAN_MANAGE_STATUSES,
    MANAGE_ARCHIVE,
    MANAGE_MEMBERS,
    MANAGE_SETTINGS,
    MANAGE_STATUSES,
    BoardAccess,
    BoardRoles,
    RoleChangeError,
)
from app.services.board_service import MAX_NAME_LENGTH, _is_web_link
from app.services.status_service import StatusService, StatusValidationError


def get_board_roles(board_service=Depends(get_board_service)) -> BoardRoles:
    return BoardRoles(get_board_repository(), board_service)


def current_board_access(
    board_id: str,
    user_id: str = Depends(get_current_user_id),
    roles: BoardRoles = Depends(get_board_roles),
) -> BoardAccess:
    access = roles.access(board_id, user_id)
    if access is None:
        raise HTTPException(status_code=404, detail="Board not found.")
    return access


def require_action(action: str):
    """Dependency factory: the signed-in member must be allowed ``action``."""
    if action not in ACTIONS:
        raise ValueError(f"Unknown board action: {action}")

    def dependency(access: BoardAccess = Depends(current_board_access)) -> BoardAccess:
        if not access.can(action):
            raise HTTPException(status_code=403, detail=DENIED_MESSAGES[action])
        return access

    dependency.__name__ = f"require_{action}"
    return dependency


def check_action(
    board_id: str, user_id: str, action: str, roles: BoardRoles
) -> BoardAccess:
    """The same check as require_action, for code that isn't a route dependency."""
    access = roles.access(board_id, user_id)
    if access is None:
        raise HTTPException(status_code=404, detail="Board not found.")
    if not access.can(action):
        raise HTTPException(status_code=403, detail=DENIED_MESSAGES[action])
    return access


router = APIRouter(prefix="/api/boards/{board_id}", tags=["Board roles"])


class AccessResponse(BaseModel):
    boardId: str
    role: Literal["admin", "editor", "viewer"]
    permissions: dict[str, bool]
    can: dict[str, bool]


class SettingsResponse(BaseModel):
    name: str
    egnyteFolderUrl: str | None
    permissions: dict[str, bool]


# All fields optional: only the ones sent are changed.
class SettingsUpdate(BaseModel):
    name: str | None = None
    egnyteFolderUrl: str | None = None
    editorsCanManageSections: bool | None = None
    editorsCanManageStatuses: bool | None = None


class MemberRole(BaseModel):
    userId: str
    name: str
    role: Literal["admin", "editor", "viewer"]
    isCurrentUser: bool


class RoleUpdate(BaseModel):
    role: Literal["admin", "editor", "viewer"]


class StatusListUpdate(BaseModel):
    statuses: list[str]


def _access_response(access: BoardAccess) -> AccessResponse:
    return AccessResponse(
        boardId=access.board_id,
        role=access.role,
        permissions=access.permissions,
        can={action: access.can(action) for action in ACTIONS},
    )


@router.get("/access", response_model=AccessResponse)
def get_board_access(access: BoardAccess = Depends(current_board_access)):
    return _access_response(access)


@router.get("/settings", response_model=SettingsResponse)
def get_board_settings(
    board_id: str,
    _access: BoardAccess = Depends(current_board_access),
    roles: BoardRoles = Depends(get_board_roles),
):
    return roles.settings(board_id)


@router.patch("/settings", response_model=SettingsResponse)
def update_board_settings(
    board_id: str,
    data: SettingsUpdate,
    _access: BoardAccess = Depends(require_action(MANAGE_SETTINGS)),
    roles: BoardRoles = Depends(get_board_roles),
):
    name = None
    if data.name is not None:
        name = data.name.strip()
        if not name:
            raise HTTPException(status_code=422, detail="Board name is required.")
        if len(name) > MAX_NAME_LENGTH:
            raise HTTPException(
                status_code=422,
                detail=f"Board name must be {MAX_NAME_LENGTH} characters or fewer.",
            )

    url = None
    if data.egnyteFolderUrl is not None:
        url = data.egnyteFolderUrl.strip()
        if not _is_web_link(url):
            raise HTTPException(
                status_code=422,
                detail="Egnyte folder link must be a full http or https link.",
            )

    permissions = {
        key: value
        for key, value in {
            EDITORS_CAN_MANAGE_SECTIONS: data.editorsCanManageSections,
            EDITORS_CAN_MANAGE_STATUSES: data.editorsCanManageStatuses,
        }.items()
        if value is not None
    }

    with WORKSPACE_LOCK:
        try:
            return roles.update_settings(
                board_id,
                name=name,
                egnyte_folder_url=url,
                permissions=permissions or None,
            )
        except RoleChangeError as error:
            raise HTTPException(status_code=error.status_code, detail=error.message)


def _member_list(board_id: str, user_id: str, roles: BoardRoles) -> list[MemberRole]:
    names = {
        employee["id"]: employee["name"]
        for employee in roles.service.employees.get_employees()
    }
    return [
        MemberRole(
            userId=member_id,
            name=names.get(MOCK_EMPLOYEE_IDS.get(member_id, ""), member_id),
            role=roles.role_of(board_id, member_id),
            isCurrentUser=member_id == user_id,
        )
        for member_id in roles.member_user_ids(board_id)
    ]


@router.get("/members", response_model=list[MemberRole])
def list_board_members(
    board_id: str,
    access: BoardAccess = Depends(current_board_access),
    roles: BoardRoles = Depends(get_board_roles),
):
    return _member_list(board_id, access.user_id, roles)


@router.put("/members/{member_id}", response_model=list[MemberRole])
def set_member_role(
    board_id: str,
    member_id: str,
    data: RoleUpdate,
    access: BoardAccess = Depends(require_action(MANAGE_MEMBERS)),
    roles: BoardRoles = Depends(get_board_roles),
):
    with WORKSPACE_LOCK:
        try:
            roles.set_role(board_id, member_id, data.role)
        except RoleChangeError as error:
            raise HTTPException(status_code=error.status_code, detail=error.message)
        return _member_list(board_id, access.user_id, roles)


@router.put("/statuses", response_model=list[str])
def replace_board_statuses(
    board_id: str,
    data: StatusListUpdate,
    _access: BoardAccess = Depends(require_action(MANAGE_STATUSES)),
    service: StatusService = Depends(get_status_service),
):
    with WORKSPACE_LOCK:
        in_use = {item.status for item in get_mock_action_items(board_id)}
        # Archived items can be restored, so their statuses must stay valid too.
        in_use |= {
            record["item"].status
            for record in list_mock_archived_action_items(board_id)
        }
        try:
            return service.set_board_statuses(board_id, data.statuses, in_use)
        except StatusValidationError as error:
            raise HTTPException(status_code=422, detail=error.message)


@router.post("/archive")
def archive_board(
    board_id: str,
    _access: BoardAccess = Depends(require_action(MANAGE_ARCHIVE)),
    roles: BoardRoles = Depends(get_board_roles),
):
    with WORKSPACE_LOCK:
        roles.archive_board(board_id)
    return {"id": board_id, "isArchived": True}
