from typing import Protocol

from app.schemas.board import BoardRecord


class BoardRepository(Protocol):
    def list_boards(self) -> list[BoardRecord]:
        ...

    def restore_board(self, board_id: str) -> bool:
        ...


# Sample boards stand in for real FLINT boards. Roles, permission settings,
# names and archive state can change while the server runs (AT-88), so they
# are kept at module level and reset when the server restarts.
SAMPLE_BOARDS: list[BoardRecord] = [
    BoardRecord(
        id="project-1", name="Sample Project", type="Project", openItemCount=5,
        memberIds=["user-1"], roles={"user-1": "admin"},
    ),
    BoardRecord(
        id="project-2", name="Sample Office Renovation", type="Project",
        openItemCount=12, memberIds=["user-1", "user-2", "user-3"],
        # One board with every role, for demonstrating role-aware controls.
        roles={"user-2": "admin", "user-1": "editor", "user-3": "viewer"},
    ),
    BoardRecord(
        id="team-1", name="Sample A&E Team", type="Team", openItemCount=8,
        memberIds=["user-1"], roles={"user-1": "admin"},
    ),
    BoardRecord(
        id="team-2", name="Sample Operations Team", type="Team", openItemCount=3,
        memberIds=["user-1", "user-2"], roles={"user-2": "admin", "user-1": "editor"},
    ),
    BoardRecord(
        id="project-archived", name="Sample Archived Project", type="Project",
        openItemCount=0, isArchived=True, memberIds=["user-1"],
        roles={"user-1": "admin"},
    ),
    BoardRecord(
        id="team-restricted", name="Sample Restricted Team", type="Team",
        openItemCount=4, memberIds=["user-2"], roles={"user-2": "admin"},
    ),
]


class MockBoardRepository:
    def list_boards(self) -> list[BoardRecord]:
        # Copies, so callers can't change a board without update_board.
        return [board.model_copy(deep=True) for board in SAMPLE_BOARDS]

    def get_record(self, board_id: str) -> BoardRecord | None:
        return next(
            (board.model_copy(deep=True) for board in SAMPLE_BOARDS if board.id == board_id),
            None,
        )

    def update_board(self, board_id: str, **changes) -> BoardRecord | None:
        for index, board in enumerate(SAMPLE_BOARDS):
            if board.id == board_id:
                SAMPLE_BOARDS[index] = board.model_copy(update=changes, deep=True)
                return SAMPLE_BOARDS[index].model_copy(deep=True)
        return None

    def restore_board(self, board_id: str) -> bool:
        record = self.get_record(board_id)
        if record is None or not record.isArchived:
            return False
        return self.update_board(board_id, isArchived=False) is not None
