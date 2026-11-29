import pytest

from app.adapters.mock_item_history import MockItemHistoryRepository
from app.services.item_history_service import item_history_service


@pytest.fixture(autouse=True)
def isolated_item_history(monkeypatch):
    # Give each test fresh history without adding a production delete operation.
    monkeypatch.setattr(
        item_history_service,
        "repository",
        MockItemHistoryRepository(),
    )


@pytest.fixture(autouse=True)
def isolated_board_roles():
    # AT-88: role, settings, archive and status-list changes made by one test
    # must not leak into the next.
    from copy import deepcopy

    from app.adapters.boards import SAMPLE_BOARDS
    from app.api.item_status import get_status_service

    original = deepcopy(SAMPLE_BOARDS)
    shared_statuses = get_status_service()
    original_statuses = deepcopy(shared_statuses.board_statuses)
    yield
    SAMPLE_BOARDS[:] = original
    shared_statuses.board_statuses = original_statuses
