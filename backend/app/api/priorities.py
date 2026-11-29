# AT-165: Mock priority API for action items.

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.adapters.boards import BoardRepository, MockBoardRepository
from app.api.boards import get_board_service
from app.services.board_access import can_access_board
from app.services.board_roles import DENIED_MESSAGES, EDIT_ITEMS, BoardRoles
from app.services.board_service import BoardService
from app.adapters.mock_action_items import MOCK_ACTION_ITEMS, MockActionItemRepository
from app.services.priority_service import PriorityService
from app.adapters.board_sections import WORKSPACE_LOCK
from app.services.item_history_service import item_history_service

router = APIRouter(prefix="/api", tags=["Priorities"])

priority_service = PriorityService()
item_repository = MockActionItemRepository(MOCK_ACTION_ITEMS)


class PriorityUpdate(BaseModel):
    priority: str


def get_mock_user():
    import os

    if os.getenv("APP_MODE") != "mock":
        raise HTTPException(
            status_code=503, detail="Backend integration is not configured."
        )

    user_id = os.getenv("MOCK_USER_ID", "user-1")

    if user_id not in ("user-1", "user-2", "user-3"):
        raise HTTPException(status_code=401, detail="The mock user is not recognized.")

    return user_id


@router.get("/priorities")
def get_priorities():
    return priority_service.get_levels()


@router.get("/boards/{board_id}/priorities")
def list_items(
    board_id: str,
    priority: str | None = None,
    sort: bool = False,
    user_id: str = Depends(get_mock_user),
    repository: BoardRepository = Depends(MockBoardRepository),
    service: BoardService = Depends(get_board_service),
):
    if not can_access_board(board_id, user_id, repository, service):
        raise HTTPException(status_code=403, detail="Access denied")

    items = item_repository.list_items(board_id)

    if priority is not None:
        try:
            items = priority_service.filter_items(items, priority)
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid priority")

    if sort:
        items = priority_service.sort_items(items)

    return items


@router.patch("/boards/{board_id}/items/{item_id}/priority")
def update_item_priority(
    board_id: str,
    item_id: int,
    data: PriorityUpdate,
    user_id: str = Depends(get_mock_user),
    repository: BoardRepository = Depends(MockBoardRepository),
    service: BoardService = Depends(get_board_service),
):
    if not can_access_board(board_id, user_id, repository, service):
        raise HTTPException(status_code=403, detail="Access denied")

    # AT-88: only roles that may edit items can change a priority.
    access = BoardRoles(repository, service).access(board_id, user_id)
    if access is None or not access.can(EDIT_ITEMS):
        raise HTTPException(status_code=403, detail=DENIED_MESSAGES[EDIT_ITEMS])

    try:
        priority_service.validate_priority(data.priority)

        with WORKSPACE_LOCK:
            original = next(
                (
                    item
                    for item in item_repository.list_items(board_id)
                    if item["id"] == item_id
                ),
                None,
            )
            if original is None:
                raise ValueError("Action item not found")
            saved = item_repository.save_priority(board_id, item_id, data.priority)
            item_history_service.record_changes(
                board_id=board_id,
                item_id=item_id,
                actor_id=user_id,
                before={"priority": original["priority"]},
                after={"priority": saved["priority"]},
            )
            return saved
    except ValueError as error:
        if str(error) == "Invalid priority":
            raise HTTPException(status_code=422, detail=str(error))
        raise HTTPException(status_code=404, detail=str(error))
