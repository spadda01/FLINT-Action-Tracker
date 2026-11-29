"""Mock identity shared by every router.

Kept apart from app.main so routers can use it without a circular import.
"""
import os

from fastapi import HTTPException

from app.adapters.boards import BoardRepository, MockBoardRepository
from app.services.board_access import MOCK_EMPLOYEE_IDS


def require_mock_mode() -> None:
    if os.getenv("APP_MODE") != "mock":
        raise HTTPException(
            status_code=503, detail="Backend integration is not configured."
        )


def get_current_user_id() -> str:
    require_mock_mode()
    user_id = os.getenv("MOCK_USER_ID", "user-1")
    if user_id not in MOCK_EMPLOYEE_IDS:
        raise HTTPException(status_code=401, detail="The mock user is not recognized.")
    return user_id


def get_board_repository() -> BoardRepository:
    require_mock_mode()
    return MockBoardRepository()
