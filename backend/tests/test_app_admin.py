import pytest
from fastapi.testclient import TestClient

from app.main import app, get_board_repository
from app.adapters.mock_admin_audit import mock_admin_audit


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("APP_MODE", "mock")
    monkeypatch.setenv("MOCK_USER_ID", "user-4")
    return TestClient(app)


def test_app_admin_can_view_all_boards(client):
    response = client.get("/api/boards")

    assert response.status_code == 200

    board_ids = {board["id"] for board in response.json()}

    assert "project-1" in board_ids
    assert "team-restricted" in board_ids
    assert "project-archived" in board_ids


def test_app_admin_access_is_logged(client):
    response = client.get("/api/boards/team-restricted")

    assert response.status_code == 200

    assert any(
        entry["boardId"] == "team-restricted"
        and entry["actorId"] == "user-4"
        and entry["action"] == "access"
        for entry in mock_admin_audit.list_entries()
    )


def test_app_admin_can_restore_board(client):
    repository = get_board_repository()
    board = next(board for board in repository.list_boards() if board.id == "project-archived")
    original_state = board.isArchived

    try:
        repository.update_board("project-archived", isArchived=True)

        response = client.post(
            "/api/boards/project-archived/restore"
        )

        assert response.status_code == 200
        assert next(board for board in repository.list_boards() if board.id == "project-archived").isArchived is False

        assert any(
            entry["boardId"] == "project-archived"
            and entry["actorId"] == "user-4"
            and entry["action"] == "restore"
            for entry in mock_admin_audit.list_entries()
        )
    finally:
        repository.update_board("project-archived", isArchived=original_state)


def test_regular_user_cannot_restore_board(client, monkeypatch):
    monkeypatch.setenv("MOCK_USER_ID", "user-1")

    response = client.post(
        "/api/boards/project-archived/restore"
    )

    assert response.status_code == 403


def test_app_admin_cannot_edit_without_membership(client):
    response = client.post(
        "/api/boards/team-restricted/items",
        json={"title": "Unauthorized item"}
    )

    assert response.status_code == 403


def test_app_admin_has_read_only_board_role_without_membership(client):
    access = client.get("/api/boards/team-restricted/access")
    assert access.status_code == 200
    assert access.json()["role"] == "viewer"
    assert access.json()["can"]["editItems"] is False

    statuses = client.get("/api/boards/team-restricted/statuses")
    assert statuses.status_code == 200

    edit = client.patch(
        "/api/boards/team-restricted/items/1/status",
        json={"status": "Complete"},
    )
    assert edit.status_code == 403
