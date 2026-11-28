"""Board roles and what each role may do.

Admin:  board settings, status list, member roles, archive (items and board),
        plus everything an editor can do.
Editor: create, edit and move action items (including an item's status).
Viewer: read only.

Whether editors may also change sections and the status list is awaiting a
decision. Both are permission settings that default to off. They are
enforced here, but cannot be switched on from the API yet.
"""
from enum import Enum

from app.adapters.mock_board_roles import (
    MOCK_BOARD_PERMISSION_SETTINGS,
    MOCK_BOARD_ROLES,
    ROLE_LOCK,
)

ROLES = ("admin", "editor", "viewer")
ROLE_LABELS = {"admin": "Admin", "editor": "Editor", "viewer": "Viewer"}

DEFAULT_PERMISSION_SETTINGS = {
    "editorsCanManageSections": False,
    "editorsCanManageStatuses": False,
}


class BoardAction(str, Enum):
    VIEW = "view"
    EDIT_ITEMS = "edit_items"
    MANAGE_SECTIONS = "manage_sections"
    MANAGE_STATUSES = "manage_statuses"
    MANAGE_SETTINGS = "manage_settings"
    MANAGE_MEMBERS = "manage_members"
    ARCHIVE = "archive"


# Wording for "<Role>s cannot ... on this board."
ACTION_DESCRIPTIONS = {
    BoardAction.VIEW: "open this board",
    BoardAction.EDIT_ITEMS: "change action items",
    BoardAction.MANAGE_SECTIONS: "add, rename or reorder sections",
    BoardAction.MANAGE_STATUSES: "change the status list",
    BoardAction.MANAGE_SETTINGS: "change board settings",
    BoardAction.MANAGE_MEMBERS: "change member roles",
    BoardAction.ARCHIVE: "archive or restore",
}


def permission_settings(board_id: str) -> dict[str, bool]:
    with ROLE_LOCK:
        return {
            **DEFAULT_PERMISSION_SETTINGS,
            **MOCK_BOARD_PERMISSION_SETTINGS.get(board_id, {}),
        }


def allowed_actions(role: str, settings: dict[str, bool]) -> set[BoardAction]:
    if role == "admin":
        return set(BoardAction)
    if role == "editor":
        actions = {BoardAction.VIEW, BoardAction.EDIT_ITEMS}
        if settings.get("editorsCanManageSections"):
            actions.add(BoardAction.MANAGE_SECTIONS)
        if settings.get("editorsCanManageStatuses"):
            actions.add(BoardAction.MANAGE_STATUSES)
        return actions
    if role == "viewer":
        return {BoardAction.VIEW}
    # An unknown role gets nothing rather than a guess.
    return set()


def board_role(board_id: str, user_id: str, service) -> str:
    """Role of a user who already has access to the board."""
    with ROLE_LOCK:
        explicit = MOCK_BOARD_ROLES.get(board_id, {}).get(user_id)
    if explicit:
        return explicit
    board = service.get_board(board_id)
    if board and user_id in board.get("adminUserIds", []):
        return "admin"
    return "editor"


def set_board_role(board_id: str, user_id: str, role: str) -> None:
    if role not in ROLES:
        raise ValueError(f"Choose a role: {', '.join(ROLE_LABELS.values())}.")
    with ROLE_LOCK:
        MOCK_BOARD_ROLES.setdefault(board_id, {})[user_id] = role


def denied_message(role: str, action: BoardAction) -> str:
    label = ROLE_LABELS.get(role, "This role")
    subject = f"{label}s" if role in ROLE_LABELS else label
    return f"{subject} cannot {ACTION_DESCRIPTIONS[action]} on this board."


def permissions_summary(role: str, settings: dict[str, bool]) -> dict[str, bool]:
    actions = allowed_actions(role, settings)
    return {
        "canEditItems": BoardAction.EDIT_ITEMS in actions,
        "canManageSections": BoardAction.MANAGE_SECTIONS in actions,
        "canManageStatuses": BoardAction.MANAGE_STATUSES in actions,
        "canManageSettings": BoardAction.MANAGE_SETTINGS in actions,
        "canManageMembers": BoardAction.MANAGE_MEMBERS in actions,
        "canArchive": BoardAction.ARCHIVE in actions,
    }
