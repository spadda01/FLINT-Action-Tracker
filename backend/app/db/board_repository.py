from abc import ABC, abstractmethod


class BoardRepository(ABC):
    @abstractmethod
    def save_board(self, board):
        pass

    @abstractmethod
    def get_board(self, board_id):
        pass

    @abstractmethod
    def list_boards(self):
        pass

    # AT-88: settings, roles and archive state change after creation.
    @abstractmethod
    def update_board(self, board_id, changes):
        pass

    @abstractmethod
    def restore_board(self, board_id):
        pass


# Temporary storage; boards are lost when the server restarts.
class InMemoryBoardRepository(BoardRepository):
    def __init__(self):
        self.boards = {}
        self.next_id = 1

    def save_board(self, board):
        board_id = "B" + str(self.next_id).zfill(3)
        self.next_id += 1

        saved = {**board, "id": board_id}
        self.boards[board_id] = saved

        return saved

    def get_board(self, board_id):
        return self.boards.get(board_id)

    def list_boards(self):
        return list(self.boards.values())

    def update_board(self, board_id, changes):
        board = self.boards.get(board_id)
        if board is None:
            return None
        board.update(changes)
        return board

    def restore_board(self, board_id):
        board = self.get_board(board_id)
        if board is None or not board.get("isArchived", False):
            return False
        self.update_board(board_id, {"isArchived": False})
        return True
