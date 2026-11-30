from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from app.api.auth import get_current_user_id
from app.adapters.boards import MockBoardRepository
from app.db.board_repository import InMemoryBoardRepository
from app.schemas.boards import Board, TeamBoardCreate, BoardMemberInput
from app.services.board_service import BoardService, BoardValidationError
from app.services.service_factory import create_services
from app.services.board_roles import MANAGE_MEMBERS, BoardRoles
from pydantic import BaseModel

router = APIRouter(prefix="/api")

_services = create_services()
_board_service = BoardService(
    InMemoryBoardRepository(),
    _services["employees"],
    _services["groups"],
)


# Tests replace this with a fresh service through app.dependency_overrides.
def get_board_service():
    return _board_service

class BoardMembersUpdate(BaseModel):
    members: list[BoardMemberInput]


def require_membership_admin(
    board_id: str,
    user_id: str = Depends(get_current_user_id),
    service: BoardService = Depends(get_board_service),
):
    access = BoardRoles(MockBoardRepository(), service).access(board_id, user_id)
    if access is None:
        raise HTTPException(status_code=404, detail="Board not found.")
    if not access.can(MANAGE_MEMBERS):
        raise HTTPException(status_code=403, detail="Only a board admin can manage board members.")


@router.post("/boards/team", response_model=Board, status_code=201)
def create_team_board(
    data: TeamBoardCreate,
    user_id: str = Depends(get_current_user_id),
    service: BoardService = Depends(get_board_service),
):
    try:
        return service.create_team_board(data, user_id)
    except BoardValidationError as error:
        # {"errors": {field: message}} lets the form show each message beside its field.
        return JSONResponse(status_code=422, content={"errors": error.errors})


@router.post("/boards/project", response_model=Board, status_code=201)
def create_project_board(
    data: TeamBoardCreate,
    user_id: str = Depends(get_current_user_id),
    service: BoardService = Depends(get_board_service),
):
    try:
        return service.create_project_board(
            data, _services["projects"].get_projects(), user_id
        )
    except BoardValidationError as error:
        return JSONResponse(status_code=422, content={"errors": error.errors})

@router.patch("/boards/{board_id}/membership", response_model=Board)
def update_board_members(
    board_id: str,
    data: BoardMembersUpdate,
    _access=Depends(require_membership_admin),
    service: BoardService = Depends(get_board_service),
):
    board = service.get_board(board_id)
    if board is None:
        return JSONResponse(
            status_code=404,
            content={"detail": "Board not found."},
        )

    try:
        updated = service.update_members(board_id, data.members)

        if updated is None:
            return JSONResponse(
                status_code=404,
                content={"detail": "Board not found."},
            )

        return updated

    except BoardValidationError as error:
        return JSONResponse(
            status_code=422,
            content={"errors": error.errors},
        )


@router.get("/boards/{board_id}/membership")
def get_board_members(
    board_id: str,
    _access=Depends(require_membership_admin),
    service: BoardService = Depends(get_board_service),
):
    board = service.get_board(board_id)

    if board is None:
        return JSONResponse(
            status_code=404,
            content={"detail": "Board not found."},
        )

    return board["members"]
