from typing import Protocol

from app.schemas.board import BoardRecord


class BoardRepository(Protocol):
    def list_boards(self) -> list[BoardRecord]:
        ...

    def restore_board(self, board_id: str) -> bool:
        ...


class MockBoardRepository:
    def __init__(self):
        self.boards = [
            BoardRecord(id="project-1", name="Sample Project", type="Project", openItemCount=5, memberIds=["user-1"]),
            BoardRecord(id="project-2", name="Sample Office Renovation", type="Project", openItemCount=12, memberIds=["user-1", "user-2"]),
            BoardRecord(id="team-1", name="Sample A&E Team", type="Team", openItemCount=8, memberIds=["user-1"]),
            BoardRecord(id="team-2", name="Sample Operations Team", type="Team", openItemCount=3, memberIds=["user-1", "user-2"]),
            BoardRecord(id="project-archived", name="Sample Archived Project", type="Project", openItemCount=0, isArchived=True, memberIds=["user-1"]),
            BoardRecord(id="team-restricted", name="Sample Restricted Team", type="Team", openItemCount=4, memberIds=["user-2"]),
        ]

    def list_boards(self) -> list[BoardRecord]:
        return self.boards

    def restore_board(self, board_id: str) -> bool:
        for board in self.boards:
            if board.id == board_id and board.isArchived:
                board.isArchived = False
                return True

        return False