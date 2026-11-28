"""Server-side role checks shared by every board route.

Order of checks for each request:
1. Mock identity (503 outside mock mode, 401 for an unknown user).
2. Board access (404, so non-members cannot tell the board exists).
3. Role permission for the requested operation (403).
Body validation runs after these, so a viewer never learns whether a
change would have been valid.
"""
from dataclasses import dataclass

from fastapi import Depends, HTTPException

from app.api.boards import get_board_service
from app.services.board_roles import (
    BoardAction,
    allowed_actions,
    board_role,
    denied_message,
    permission_settings,
)


@dataclass(frozen=True)
class BoardContext:
    board_id: str
    user_id: str
    role: str
    settings: dict
    actions: frozenset

    def can(self, action: BoardAction) -> bool:
        return action in self.actions


def context_for(board_id: str, user_id: str, service) -> BoardContext:
    role = board_role(board_id, user_id, service)
    settings = permission_settings(board_id)
    return BoardContext(
        board_id=board_id,
        user_id=user_id,
        role=role,
        settings=settings,
        actions=frozenset(allowed_actions(role, settings)),
    )


def check_permission(context: BoardContext, action: BoardAction) -> None:
    if not context.can(action):
        raise HTTPException(
            status_code=403, detail=denied_message(context.role, action)
        )


def board_context(
    board_id: str,
    board_service=Depends(get_board_service),
) -> BoardContext:
    # Imported here because app.main imports the routers that use this.
    from app.main import get_board_repository, get_current_user_id, require_board_access

    user_id = get_current_user_id()
    require_board_access(board_id, user_id, get_board_repository(), board_service)
    return context_for(board_id, user_id, board_service)


def require_board_permission(action: BoardAction):
    def dependency(context: BoardContext = Depends(board_context)) -> BoardContext:
        check_permission(context, action)
        return context

    dependency.__name__ = f"require_{action.value}"
    return dependency
