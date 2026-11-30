from app.services.board_service import BoardService
from app.adapters.boards import BoardRepository
from app.adapters.mock_admin_audit import mock_admin_audit

MOCK_EMPLOYEE_IDS = {
    "user-1": "E001",
    "user-2": "E002",
    "user-3": "E003",
    "user-4": "E007",
}

MOCK_BOARD_ADMIN_IDS = {
    "project-1": {"user-1"},
    "project-2": {"user-2"},
    "team-1": {"user-1"},
    "team-2": {"user-2"},
}

APP_ADMIN_GROUP_ID = "G004"


def is_app_admin(user_id: str, service: BoardService) -> bool:
    employee_id = MOCK_EMPLOYEE_IDS.get(user_id)

    if employee_id is None:
        return False

    return any(
        group["id"] == APP_ADMIN_GROUP_ID
        and employee_id in group.get("memberIds", [])
        for group in service.groups.get_groups()
    )


def is_board_admin(board_id: str, user_id: str, service: BoardService) -> bool:
    if board_id in MOCK_BOARD_ADMIN_IDS:
        return user_id in MOCK_BOARD_ADMIN_IDS[board_id]

    board = service.get_board(board_id)
    return bool(board and user_id in board.get("adminUserIds", []))


def can_open_created_board(
    board: dict,
    user_id: str,
    service: BoardService,
) -> bool:
    if board.get("isArchived", False):
        return False

    employee_id = MOCK_EMPLOYEE_IDS.get(user_id)

    if employee_id is None:
        return False

    group_ids = {
        group["id"]
        for group in service.groups.get_groups()
        if employee_id in group.get("memberIds", [])
    }

    return any(
        (member["type"] == "user" and member["id"] == employee_id)
        or (member["type"] == "group" and member["id"] in group_ids)
        for member in board.get("members", [])
    )


def can_access_board(
    board_id: str,
    user_id: str,
    repository: BoardRepository,
    service: BoardService,
    allow_admin: bool = True,
) -> bool:
    for board in repository.list_boards():
        if board.id == board_id:
            if allow_admin and is_app_admin(user_id, service):
                record_admin_access(board_id, user_id, "access")
                return True

            allowed = not board.isArchived and user_id in board.memberIds

            if allowed and is_app_admin(user_id, service):
                record_admin_access(board_id, user_id, "access")

            return allowed

    created_board = service.get_board(board_id)

    if created_board is None:
        return False

    if allow_admin and is_app_admin(user_id, service):
        record_admin_access(board_id, user_id, "access")
        return True

    allowed = can_open_created_board(created_board, user_id, service)

    if allowed and is_app_admin(user_id, service):
        record_admin_access(board_id, user_id, "access")

    return allowed


def record_admin_access(board_id: str, user_id: str, action: str):
    mock_admin_audit.record_access(
        board_id=board_id,
        actor_id=user_id,
        action=action,
    )