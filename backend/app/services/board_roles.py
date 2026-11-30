"""AT-88: board roles and the actions each role may take.

Every write route asks this module whether the signed-in user may perform an
action, so the rules hold even when the screen is bypassed.

    Admin   settings, statuses, members, archive, plus everything an editor can do
    Editor  items, and sections unless an admin turns that off
    Viewer  read only

Whether editors may manage sections and statuses is still awaiting a
stakeholder decision, so each is a per-board permission setting.
"""
from dataclasses import dataclass, field

from app.services.board_access import (
    MOCK_EMPLOYEE_IDS, can_open_created_board, is_app_admin, record_admin_access,
)

ADMIN = "admin"
EDITOR = "editor"
VIEWER = "viewer"
ROLES = (ADMIN, EDITOR, VIEWER)
# Board members without an assigned role keep the editing they had before roles.
DEFAULT_MEMBER_ROLE = EDITOR

EDIT_ITEMS = "editItems"
MANAGE_SECTIONS = "manageSections"
MANAGE_STATUSES = "manageStatuses"
MANAGE_SETTINGS = "manageSettings"
MANAGE_MEMBERS = "manageMembers"
MANAGE_ARCHIVE = "manageArchive"
ACTIONS = (
    EDIT_ITEMS,
    MANAGE_SECTIONS,
    MANAGE_STATUSES,
    MANAGE_SETTINGS,
    MANAGE_MEMBERS,
    MANAGE_ARCHIVE,
)

EDITORS_CAN_MANAGE_SECTIONS = "editorsCanManageSections"
EDITORS_CAN_MANAGE_STATUSES = "editorsCanManageStatuses"
# Defaults follow the acceptance criteria: editors work on sections and items;
# statuses stay with the admin until the stakeholders decide otherwise.
DEFAULT_PERMISSIONS = {
    EDITORS_CAN_MANAGE_SECTIONS: True,
    EDITORS_CAN_MANAGE_STATUSES: False,
}

DENIED_MESSAGES = {
    EDIT_ITEMS: "Viewers can't change action items on this board.",
    MANAGE_SECTIONS: "Your board role doesn't allow changing sections.",
    MANAGE_STATUSES: "Your board role doesn't allow changing the board's statuses.",
    MANAGE_SETTINGS: "Only a board admin can change board settings.",
    MANAGE_MEMBERS: "Only a board admin can change member roles.",
    MANAGE_ARCHIVE: "Only a board admin can archive or restore.",
}


class RoleChangeError(Exception):
    def __init__(self, message, status_code=422):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def permissions_with_defaults(saved: dict | None) -> dict[str, bool]:
    return {**DEFAULT_PERMISSIONS, **{
        key: bool(value)
        for key, value in (saved or {}).items()
        if key in DEFAULT_PERMISSIONS
    }}


def allowed_actions(role: str, permissions: dict | None = None) -> frozenset[str]:
    permissions = permissions_with_defaults(permissions)
    if role == ADMIN:
        return frozenset(ACTIONS)
    if role == EDITOR:
        actions = {EDIT_ITEMS}
        if permissions[EDITORS_CAN_MANAGE_SECTIONS]:
            actions.add(MANAGE_SECTIONS)
        if permissions[EDITORS_CAN_MANAGE_STATUSES]:
            actions.add(MANAGE_STATUSES)
        return frozenset(actions)
    # Viewers, and any unrecognized role, can only read.
    return frozenset()


@dataclass
class BoardAccess:
    board_id: str
    user_id: str
    role: str
    permissions: dict[str, bool]
    actions: frozenset[str] = field(default_factory=frozenset)

    def can(self, action: str) -> bool:
        return action in self.actions


class BoardRoles:
    """Reads and changes roles for sample boards and created boards alike."""

    def __init__(self, repository, service):
        # repository: MockBoardRepository (sample boards)
        # service: BoardService (boards created in the app)
        self.repository = repository
        self.service = service

    # -- lookups ---------------------------------------------------------

    def _sample(self, board_id):
        get_record = getattr(self.repository, "get_record", None)
        if get_record is not None:
            return get_record(board_id)
        return next((b for b in self.repository.list_boards() if b.id == board_id), None)

    def _created(self, board_id):
        return self.service.get_board(board_id)

    def member_user_ids(self, board_id) -> list[str]:
        """Signed-in users who can open the board, in a stable order."""
        sample = self._sample(board_id)
        if sample is not None:
            return [] if sample.isArchived else list(sample.memberIds)
        created = self._created(board_id)
        if created is None:
            return []
        return [
            user_id for user_id in MOCK_EMPLOYEE_IDS
            if can_open_created_board(created, user_id, self.service)
        ]

    def role_of(self, board_id, user_id) -> str | None:
        """The user's role, or None when they can't open the board."""
        if user_id not in self.member_user_ids(board_id):
            return None
        sample = self._sample(board_id)
        if sample is not None:
            return sample.roles.get(user_id, DEFAULT_MEMBER_ROLE)
        created = self._created(board_id)
        roles = created.get("roles") or {}
        if user_id in roles:
            return roles[user_id]
        if user_id in created.get("adminUserIds", []):
            return ADMIN
        return DEFAULT_MEMBER_ROLE

    def permissions(self, board_id) -> dict[str, bool]:
        sample = self._sample(board_id)
        if sample is not None:
            return permissions_with_defaults(sample.permissions)
        created = self._created(board_id)
        return permissions_with_defaults(created.get("permissions") if created else None)

    def access(self, board_id, user_id) -> BoardAccess | None:
        role = self.role_of(board_id, user_id)
        if role is None and is_app_admin(user_id, self.service):
            # App administrators can inspect any existing board, including
            # archived ones, but do not gain a board member's write rights.
            if self._sample(board_id) is None and self._created(board_id) is None:
                return None
            record_admin_access(board_id, user_id, "access")
            role = VIEWER
        if role is None:
            return None
        permissions = self.permissions(board_id)
        return BoardAccess(
            board_id=board_id,
            user_id=user_id,
            role=role,
            permissions=permissions,
            actions=allowed_actions(role, permissions),
        )

    def is_sample(self, board_id) -> bool:
        return self._sample(board_id) is not None

    def settings(self, board_id) -> dict:
        sample = self._sample(board_id)
        if sample is not None:
            return {
                "name": sample.name,
                "egnyteFolderUrl": None,
                "permissions": permissions_with_defaults(sample.permissions),
            }
        created = self._created(board_id)
        return {
            "name": created["name"],
            "egnyteFolderUrl": created.get("egnyteFolderUrl"),
            "permissions": permissions_with_defaults(created.get("permissions")),
        }

    # -- changes ---------------------------------------------------------

    def _all_roles(self, board_id) -> dict[str, str]:
        return {
            user_id: self.role_of(board_id, user_id)
            for user_id in self.member_user_ids(board_id)
        }

    def set_role(self, board_id, member_id, role):
        if role not in ROLES:
            raise RoleChangeError(f"Choose one of: {', '.join(ROLES)}.")
        roles = self._all_roles(board_id)
        if member_id not in roles:
            raise RoleChangeError("That person is not a member of this board.", 404)
        roles[member_id] = role
        if ADMIN not in roles.values():
            raise RoleChangeError(
                "A board needs at least one admin. Make another member an admin first."
            )
        self._save(board_id, roles=roles)
        return roles

    def update_settings(self, board_id, *, name=None, egnyte_folder_url=None, permissions=None):
        changes = {}
        if name is not None:
            changes["name"] = name
        if egnyte_folder_url is not None:
            changes["egnyteFolderUrl"] = egnyte_folder_url
        if permissions is not None:
            changes["permissions"] = permissions_with_defaults(
                {**self.permissions(board_id), **permissions}
            )
        self._save(board_id, **changes)
        return self.settings(board_id)

    def archive_board(self, board_id):
        self._save(board_id, isArchived=True)

    def _save(self, board_id, **changes):
        if self.is_sample(board_id):
            if "egnyteFolderUrl" in changes:
                raise RoleChangeError("Sample boards don't have an Egnyte folder to change.")
            self.repository.update_board(board_id, **changes)
            return
        self.service.repository.update_board(board_id, changes)
