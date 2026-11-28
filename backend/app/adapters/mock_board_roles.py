"""In-memory board roles, permission settings and board overrides (mock mode).

Nothing here is sent to OPC. OPC has no direct connection and receives no
writes; all of this state is lost when the server restarts.
"""
from copy import deepcopy
from threading import RLock

ROLE_LOCK = RLock()

# Seeded roles for the sample boards. Any other member of a sample board is
# an editor until a board admin changes their role.
SEED_BOARD_ROLES: dict[str, dict[str, str]] = {
    "project-1": {"user-1": "admin"},
    "project-2": {"user-2": "admin"},
    "team-1": {"user-1": "admin"},
    "team-2": {"user-2": "admin"},
    "team-restricted": {"user-2": "admin"},
}

# Explicit role per board and user id. Created boards start empty here and
# fall back to their adminUserIds (admin) or editor.
MOCK_BOARD_ROLES: dict[str, dict[str, str]] = deepcopy(SEED_BOARD_ROLES)

# Per-board permission settings. Boards not listed use the defaults in
# app.services.board_roles.DEFAULT_PERMISSION_SETTINGS.
MOCK_BOARD_PERMISSION_SETTINGS: dict[str, dict[str, bool]] = {}

# Name and archive changes for the fixed sample boards, which are rebuilt on
# every read by MockBoardRepository.
MOCK_BOARD_OVERRIDES: dict[str, dict] = {}


def reset_mock_board_roles() -> None:
    with ROLE_LOCK:
        MOCK_BOARD_ROLES.clear()
        MOCK_BOARD_ROLES.update(deepcopy(SEED_BOARD_ROLES))
        MOCK_BOARD_PERMISSION_SETTINGS.clear()
        MOCK_BOARD_OVERRIDES.clear()
