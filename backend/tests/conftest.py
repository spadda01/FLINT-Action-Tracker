import pytest

from app.adapters.mock_board_roles import reset_mock_board_roles
from app.adapters.mock_item_history import MockItemHistoryRepository
from app.services.item_history_service import item_history_service


@pytest.fixture(autouse=True)
def isolated_board_roles():
    # Created board ids repeat across tests (B001...), so roles must not leak.
    reset_mock_board_roles()
    yield
    reset_mock_board_roles()


@pytest.fixture(autouse=True)
def isolated_item_history(monkeypatch):
    # Give each test fresh history without adding a production delete operation.
    monkeypatch.setattr(
        item_history_service,
        "repository",
        MockItemHistoryRepository(),
    )
