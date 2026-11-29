"""Shared mock repository helpers for API routers."""

import os

from fastapi import HTTPException

from app.adapters.boards import BoardRepository, MockBoardRepository


def require_mock_mode() -> None:
    if os.getenv("APP_MODE") != "mock":
        raise HTTPException(
            status_code=503, detail="Backend integration is not configured."
        )


def get_board_repository() -> BoardRepository:
    require_mock_mode()
    return MockBoardRepository()
