from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse

from app.api.auth import get_current_user_id
from app.api.boards import get_board_service
from app.db.item_status_repository import (
    InMemoryActionItemStore,
    InMemoryStatusHistoryStore,
)
from app.schemas.item_status import (
    StatusChangeRequest,
    StatusChangeResult,
    StatusHistoryEntry,
)
from app.services.status_service import (
    ItemNotFoundError,
    StatusService,
    StatusValidationError,
)
from app.adapters.board_sections import WORKSPACE_LOCK
from app.schemas.item_history import ItemHistoryEntry
from app.services.item_history_service import item_history_service

router = APIRouter(prefix="/api", tags=["Item status"])

_status_service = StatusService(InMemoryActionItemStore(), InMemoryStatusHistoryStore())


# Tests replace this with a fresh service through app.dependency_overrides.
def get_status_service():
    return _status_service


# Returns the signed-in user if they can open the board. Uses the same
# identity and board access rules as GET /api/boards/{board_id}, so a user
# who can't see a board can't read or change its items either (404).
def require_board_member(
    board_id: str,
    user_id: str = Depends(get_current_user_id),
    board_service=Depends(get_board_service),
) -> str:
    # Imported here because app.main imports this router.
    from app.main import get_board, get_board_repository

    get_board(board_id, user_id, get_board_repository(), board_service)
    return user_id


def _item_not_found():
    return HTTPException(status_code=404, detail="Action item not found.")


@router.get("/boards/{board_id}/statuses", response_model=list[str])
def get_board_statuses(
    board_id: str,
    _user_id: str = Depends(require_board_member),
    service: StatusService = Depends(get_status_service),
):
    return service.statuses_for_board(board_id)


@router.patch(
    "/boards/{board_id}/items/{item_id}/status",
    response_model=StatusChangeResult,
)
def change_item_status(
    board_id: str,
    item_id: int,
    data: StatusChangeRequest,
    user_id: str = Depends(require_board_member),
    service: StatusService = Depends(get_status_service),
    board_service=Depends(get_board_service),
):
    # AT-88: changing an item's status is item editing, so viewers get 403.
    # Imported here because app.api.board_roles imports this module.
    from app.api.board_roles import check_action
    from app.api.identity import get_board_repository
    from app.services.board_roles import EDIT_ITEMS, BoardRoles

    check_action(
        board_id,
        user_id,
        EDIT_ITEMS,
        BoardRoles(get_board_repository(), board_service),
    )
    try:
        with WORKSPACE_LOCK:
            result = service.change_status(board_id, item_id, data.status, user_id)
            change = result["change"]

            # an unchanged status produces no history entry
            if change is not None:
                item_history_service.record_changes(
                    board_id=board_id,
                    item_id=item_id,
                    actor_id=user_id,
                    before={"status": change["oldStatus"]},
                    after={"status": change["newStatus"]},
                )
        return result

    except StatusValidationError as error:
        # Same {"errors": {field: message}} shape as the team board form uses.
        return JSONResponse(
            status_code=422, content={"errors": {"status": error.message}}
        )
    except ItemNotFoundError:
        raise _item_not_found()


@router.get(
    "/boards/{board_id}/items/{item_id}/status-history",
    response_model=list[StatusHistoryEntry],
)
def get_item_status_history(
    board_id: str,
    item_id: int,
    _user_id: str = Depends(require_board_member),
    service: StatusService = Depends(get_status_service),
):
    try:
        return service.get_history(board_id, item_id)
    except ItemNotFoundError:
        raise _item_not_found()


@router.get(
    "/boards/{board_id}/items/{item_id}/history",
    response_model=list[ItemHistoryEntry],
)
def get_item_history(
    board_id: str,
    item_id: int,
    _user_id: str = Depends(require_board_member),
    service: StatusService = Depends(get_status_service),
):
    with WORKSPACE_LOCK:
        try:
            # Confirm the item exists before returning its history.
            service.get_item(board_id, item_id)
        except ItemNotFoundError:
            raise _item_not_found()

        return item_history_service.get_history(board_id, item_id)
