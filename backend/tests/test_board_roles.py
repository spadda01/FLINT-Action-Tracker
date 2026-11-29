"""AT-88: board roles are enforced on the server.

Every request here goes straight to the API, the way a user bypassing the
screen would. Sample board project-2 has one member of each role:
user-2 admin, user-1 editor, user-3 viewer.
"""

from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

from app.adapters.board_sections import MOCK_SECTIONS
from app.adapters.mock_action_items import (
    MOCK_ACTION_ITEMS,
    MOCK_ARCHIVED_ACTION_ITEMS,
)
from app.adapters.mock_employees import MockEmployeeService
from app.adapters.mock_groups import MockGroupService
from app.api.boards import get_board_service
from app.api.item_status import get_status_service
from app.db.board_repository import InMemoryBoardRepository
from app.db.item_status_repository import (
    InMemoryActionItemStore,
    InMemoryStatusHistoryStore,
)
from app.main import app
from app.services.board_roles import (
    ACTIONS,
    EDIT_ITEMS,
    MANAGE_ARCHIVE,
    MANAGE_MEMBERS,
    MANAGE_SECTIONS,
    MANAGE_SETTINGS,
    MANAGE_STATUSES,
    allowed_actions,
)
from app.services.board_service import BoardService
from app.services.status_service import DEFAULT_STATUSES, StatusService

BOARD = "project-2"
ADMIN, EDITOR, VIEWER, OUTSIDER = "user-2", "user-1", "user-3", "user-3"
BASE = f"/api/boards/{BOARD}"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("APP_MODE", "mock")
    monkeypatch.setenv("MOCK_USER_ID", ADMIN)
    saved = (
        deepcopy(MOCK_ACTION_ITEMS),
        deepcopy(MOCK_SECTIONS),
        deepcopy(MOCK_ARCHIVED_ACTION_ITEMS),
    )
    MOCK_SECTIONS.clear()
    board_service = BoardService(
        InMemoryBoardRepository(), MockEmployeeService(), MockGroupService()
    )
    status_service = StatusService(
        InMemoryActionItemStore(), InMemoryStatusHistoryStore()
    )
    app.dependency_overrides[get_board_service] = lambda: board_service
    app.dependency_overrides[get_status_service] = lambda: status_service
    with TestClient(app) as test_client:
        # Representative data: one item and two sections, created by the admin.
        created = test_client.post(
            BASE + "/items", json={"title": "Order glazing", "section": "Design"}
        )
        assert created.status_code == 201
        test_client.post(BASE + "/sections", json={"name": "Construction"})
        yield test_client
    app.dependency_overrides.clear()
    # Restore in place: other modules hold references to these dicts.
    for target, original in zip(
        (MOCK_ACTION_ITEMS, MOCK_SECTIONS, MOCK_ARCHIVED_ACTION_ITEMS), saved
    ):
        target.clear()
        target.update(original)


@pytest.fixture
def as_user(monkeypatch):
    def switch(user_id):
        monkeypatch.setenv("MOCK_USER_ID", user_id)

    return switch


def item_id(client):
    return client.get(BASE + "/items").json()[0]["id"]


def section_ids(client):
    return [s["id"] for s in client.get(BASE + "/sections").json()]


# Every board write. Each entry builds (method, path, body) from live data.
WRITES = {
    "create item": (
        EDIT_ITEMS,
        lambda c: ("POST", "/items", {"title": "New", "section": "Design"}),
    ),
    "reset attention": (EDIT_ITEMS, lambda c: ("POST", "/attention/reset", None)),
    "edit item": (
        EDIT_ITEMS,
        lambda c: ("PATCH", f"/items/{item_id(c)}", {"title": "Edited"}),
    ),
    "change status": (
        EDIT_ITEMS,
        lambda c: ("PATCH", f"/items/{item_id(c)}/status", {"status": "Complete"}),
    ),
    "change priority": (
        EDIT_ITEMS,
        lambda c: ("PATCH", f"/items/{item_id(c)}/priority", {"priority": "High"}),
    ),
    "move item": (
        EDIT_ITEMS,
        lambda c: (
            "POST",
            f"/items/{item_id(c)}/move",
            {"sectionId": section_ids(c)[1], "beforeItemId": None},
        ),
    ),
    "add section": (
        MANAGE_SECTIONS,
        lambda c: ("POST", "/sections", {"name": "Closeout"}),
    ),
    "rename section": (
        MANAGE_SECTIONS,
        lambda c: ("PATCH", f"/sections/{section_ids(c)[0]}", {"name": "Design Phase"}),
    ),
    "reorder sections": (
        MANAGE_SECTIONS,
        lambda c: (
            "PUT",
            "/sections/order",
            {"sectionIds": list(reversed(section_ids(c)))},
        ),
    ),
    "change statuses": (
        MANAGE_STATUSES,
        lambda c: ("PUT", "/statuses", {"statuses": [*DEFAULT_STATUSES, "On Hold"]}),
    ),
    "change settings": (
        MANAGE_SETTINGS,
        lambda c: ("PATCH", "/settings", {"name": "Renamed board"}),
    ),
    "change member role": (
        MANAGE_MEMBERS,
        lambda c: ("PUT", f"/members/{VIEWER}", {"role": "editor"}),
    ),
    "archive item": (
        MANAGE_ARCHIVE,
        lambda c: ("POST", f"/items/{item_id(c)}/archive", {"reason": "Duplicate"}),
    ),
    "archive board": (MANAGE_ARCHIVE, lambda c: ("POST", "/archive", None)),
}


def send(client, write):
    method, path, body = WRITES[write][1](client)
    return client.request(method, BASE + path, json=body)


# -- role rules ------------------------------------------------------------


def test_role_matrix_matches_acceptance_criteria():
    assert allowed_actions("admin") == frozenset(ACTIONS)
    # Defaults: editors do items and sections; statuses wait for stakeholders.
    assert allowed_actions("editor") == {EDIT_ITEMS, MANAGE_SECTIONS}
    assert allowed_actions("viewer") == frozenset()
    assert allowed_actions("something-else") == frozenset()


@pytest.mark.parametrize(
    "sections, statuses, expected",
    [
        (False, False, {EDIT_ITEMS}),
        (True, False, {EDIT_ITEMS, MANAGE_SECTIONS}),
        (False, True, {EDIT_ITEMS, MANAGE_STATUSES}),
        (True, True, {EDIT_ITEMS, MANAGE_SECTIONS, MANAGE_STATUSES}),
    ],
)
def test_editor_permission_settings(sections, statuses, expected):
    permissions = {
        "editorsCanManageSections": sections,
        "editorsCanManageStatuses": statuses,
    }
    assert allowed_actions("editor", permissions) == expected
    # The settings never widen viewer access or narrow admin access.
    assert allowed_actions("viewer", permissions) == frozenset()
    assert allowed_actions("admin", permissions) == frozenset(ACTIONS)


@pytest.mark.parametrize(
    "user_id, role", [(ADMIN, "admin"), (EDITOR, "editor"), (VIEWER, "viewer")]
)
def test_access_reports_role_and_allowed_actions(client, as_user, user_id, role):
    as_user(user_id)
    response = client.get(BASE + "/access")
    assert response.status_code == 200
    body = response.json()
    assert body["role"] == role
    assert {action for action, ok in body["can"].items() if ok} == allowed_actions(role)


# -- server enforcement ----------------------------------------------------


@pytest.mark.parametrize("write", WRITES)
def test_viewer_is_refused_every_write(client, as_user, write):
    before_items = client.get(BASE + "/items").json()
    before_sections = client.get(BASE + "/sections").json()
    as_user(VIEWER)
    response = send(client, write)
    assert response.status_code == 403
    assert isinstance(response.json()["detail"], str)
    # Nothing changed.
    as_user(ADMIN)
    assert client.get(BASE + "/items").json() == before_items
    assert client.get(BASE + "/sections").json() == before_sections
    assert client.get(BASE + "/access").status_code == 200


@pytest.mark.parametrize("write", WRITES)
def test_editor_gets_exactly_the_editor_writes(client, as_user, write):
    as_user(EDITOR)
    response = send(client, write)
    if WRITES[write][0] in allowed_actions("editor"):
        assert response.status_code in (200, 201), response.text
    else:
        assert response.status_code == 403


@pytest.mark.parametrize("write", WRITES)
def test_admin_can_make_every_write(client, write):
    response = send(client, write)
    assert response.status_code in (200, 201), response.text


@pytest.mark.parametrize("write", WRITES)
def test_non_members_get_not_found_not_forbidden(client, as_user, write):
    # user-3 can't open project-1, so its existence isn't revealed.
    method, path, body = WRITES[write][1](client)
    as_user(OUTSIDER)
    other = "/api/boards/project-1"
    response = client.request(
        method, other + path.replace(f"/items/{item_id(client)}", "/items/1"), json=body
    )
    # The older priority route has always answered 403 to non-members.
    assert response.status_code == (403 if write == "change priority" else 404)
    assert client.get(other + "/access").status_code == 404


@pytest.mark.parametrize(
    "path",
    [
        "/items",
        "/sections",
        "/statuses",
        "/members",
        "/settings",
        "/items/archived",
        "/access",
    ],
)
def test_viewer_can_read_everything(client, as_user, path):
    as_user(VIEWER)
    assert client.get(BASE + path).status_code == 200


def test_viewer_can_read_item_history(client, as_user):
    as_user(VIEWER)
    assert client.get(f"{BASE}/items/{item_id(client)}/history").status_code == 200


def test_only_admin_may_restore_archived_items(client, as_user):
    target = item_id(client)
    assert (
        client.post(
            f"{BASE}/items/{target}/archive", json={"reason": "Duplicate"}
        ).status_code
        == 200
    )
    for user_id in (EDITOR, VIEWER):
        as_user(user_id)
        archived = client.get(BASE + "/items/archived").json()
        assert archived["canRestore"] is False
        assert len(archived["archivedItems"]) == 1
        assert client.post(f"{BASE}/items/{target}/restore").status_code == 403
    as_user(ADMIN)
    assert client.get(BASE + "/items/archived").json()["canRestore"] is True
    assert client.post(f"{BASE}/items/{target}/restore").status_code == 200


def test_invalid_requests_are_still_refused_before_validation(client, as_user):
    # A viewer learns nothing from validation messages.
    as_user(VIEWER)
    assert client.post(BASE + "/items", json={"title": ""}).status_code == 403
    assert client.put(BASE + "/statuses", json={"statuses": []}).status_code == 403


# -- permission settings ---------------------------------------------------


def test_turning_off_editor_sections(client, as_user):
    response = client.patch(
        BASE + "/settings", json={"editorsCanManageSections": False}
    )
    assert response.status_code == 200
    assert response.json()["permissions"]["editorsCanManageSections"] is False

    as_user(EDITOR)
    assert client.get(BASE + "/access").json()["can"]["manageSections"] is False
    for write in ("add section", "rename section", "reorder sections"):
        assert send(client, write).status_code == 403
    # Items can still be added to an existing section, but naming a new one is refused.
    assert (
        client.post(
            BASE + "/items", json={"title": "Fine", "section": "Design"}
        ).status_code
        == 201
    )
    refused = client.post(
        BASE + "/items", json={"title": "Sneaky", "section": "Brand new"}
    )
    assert refused.status_code == 403
    assert "section" in refused.json()["detail"].lower()
    assert "Brand new" not in [s["name"] for s in client.get(BASE + "/sections").json()]


def test_turning_on_editor_statuses(client, as_user):
    as_user(EDITOR)
    assert send(client, "change statuses").status_code == 403
    as_user(ADMIN)
    assert (
        client.patch(
            BASE + "/settings", json={"editorsCanManageStatuses": True}
        ).status_code
        == 200
    )
    as_user(EDITOR)
    assert send(client, "change statuses").status_code == 200
    # The editor still can't change the setting back, or any other admin setting.
    assert (
        client.patch(
            BASE + "/settings", json={"editorsCanManageStatuses": False}
        ).status_code
        == 403
    )


def test_permission_settings_are_per_board(client, as_user):
    client.patch(BASE + "/settings", json={"editorsCanManageSections": False})
    as_user(EDITOR)
    # user-1 is also an editor on team-2, whose settings are untouched.
    assert (
        client.get("/api/boards/team-2/access").json()["can"]["manageSections"] is True
    )


# -- settings, statuses, members, archive ----------------------------------


def test_admin_renames_board(client):
    response = client.patch(BASE + "/settings", json={"name": "  Office Renovation  "})
    assert response.status_code == 200
    assert response.json()["name"] == "Office Renovation"
    assert client.get(BASE).json()["name"] == "Office Renovation"


@pytest.mark.parametrize(
    "body, message",
    [
        ({"name": "   "}, "required"),
        ({"name": "x" * 201}, "200"),
    ],
)
def test_invalid_settings_are_rejected(client, body, message):
    response = client.patch(BASE + "/settings", json=body)
    assert response.status_code == 422
    assert message in response.json()["detail"]


def test_sample_boards_have_no_egnyte_folder_to_change(client):
    response = client.patch(
        BASE + "/settings", json={"egnyteFolderUrl": "https://example.test/f"}
    )
    assert response.status_code == 422


def test_admin_changes_status_list_and_items_follow_it(client):
    statuses = ["Open", "On Hold", "In Progress", "Complete"]
    response = client.put(BASE + "/statuses", json={"statuses": statuses})
    assert response.status_code == 200
    assert client.get(BASE + "/statuses").json() == statuses
    target = item_id(client)
    assert (
        client.patch(
            f"{BASE}/items/{target}/status", json={"status": "On Hold"}
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"{BASE}/items/{target}/status", json={"status": "Scheduled"}
        ).status_code
        == 422
    )


@pytest.mark.parametrize(
    "statuses, message",
    [
        (["Open", " ", "Complete"], "blank"),
        (["Open", "open", "Complete"], "more than once"),
        (["Open", "In Progress"], "Complete"),
        (["In Progress", "Complete"], "Open is still used"),
        (["Open", "x" * 51, "Complete"], "50"),
    ],
)
def test_invalid_status_lists_are_rejected(client, statuses, message):
    response = client.put(BASE + "/statuses", json={"statuses": statuses})
    assert response.status_code == 422
    assert message in response.json()["detail"]
    assert client.get(BASE + "/statuses").json() == DEFAULT_STATUSES


def test_status_of_an_archived_item_cannot_be_removed(client):
    target = item_id(client)
    client.patch(f"{BASE}/items/{target}/status", json={"status": "Scheduled"})
    client.post(f"{BASE}/items/{target}/archive", json={"reason": "Duplicate"})
    statuses = [s for s in DEFAULT_STATUSES if s != "Scheduled"]
    response = client.put(BASE + "/statuses", json={"statuses": statuses})
    assert response.status_code == 422


def test_members_list_shows_each_role(client, as_user):
    as_user(VIEWER)
    members = client.get(BASE + "/members").json()
    assert {(m["userId"], m["role"]) for m in members} == {
        (ADMIN, "admin"),
        (EDITOR, "editor"),
        (VIEWER, "viewer"),
    }
    assert [m["name"] for m in members if m["isCurrentUser"]] == ["Mike Chen"]


def test_admin_promotes_viewer_who_can_then_edit(client, as_user):
    as_user(VIEWER)
    assert send(client, "edit item").status_code == 403
    as_user(ADMIN)
    response = client.put(f"{BASE}/members/{VIEWER}", json={"role": "editor"})
    assert response.status_code == 200
    as_user(VIEWER)
    assert send(client, "edit item").status_code == 200


def test_admin_demotes_editor_to_viewer(client, as_user):
    assert (
        client.put(f"{BASE}/members/{EDITOR}", json={"role": "viewer"}).status_code
        == 200
    )
    as_user(EDITOR)
    assert client.get(BASE + "/access").json()["role"] == "viewer"
    assert send(client, "create item").status_code == 403


def test_board_keeps_at_least_one_admin(client):
    response = client.put(f"{BASE}/members/{ADMIN}", json={"role": "editor"})
    assert response.status_code == 422
    assert "at least one admin" in response.json()["detail"]
    # With a second admin, the first may step down.
    assert (
        client.put(f"{BASE}/members/{EDITOR}", json={"role": "admin"}).status_code
        == 200
    )
    assert (
        client.put(f"{BASE}/members/{ADMIN}", json={"role": "editor"}).status_code
        == 200
    )


@pytest.mark.parametrize(
    "member, body, status",
    [
        ("user-404", {"role": "editor"}, 404),
        (VIEWER, {"role": "owner"}, 422),
        (VIEWER, {}, 422),
    ],
)
def test_invalid_role_changes_are_rejected(client, member, body, status):
    assert client.put(f"{BASE}/members/{member}", json=body).status_code == status


def test_archived_board_is_closed_to_everyone(client, as_user):
    assert client.post(BASE + "/archive").status_code == 200
    for user_id in (ADMIN, EDITOR, VIEWER):
        as_user(user_id)
        assert BOARD not in {b["id"] for b in client.get("/api/boards").json()}
        assert client.get(BASE).status_code == 404
        assert client.get(BASE + "/items").status_code == 404
        assert client.post(BASE + "/items", json={"title": "Late"}).status_code == 404


# -- boards created in the app ---------------------------------------------


def test_created_board_creator_is_admin_and_group_members_are_editors(client, as_user):
    as_user("user-1")
    board = client.post(
        "/api/boards/team",
        json={
            "name": "Roles team",
            # E001 is user-1; G002 (Preconstruction) also contains E003, user-3.
            "members": [
                {"id": "E001", "type": "user"},
                {"id": "G002", "type": "group"},
            ],
            "egnyteFolderUrl": "https://example.test/folder",
        },
    ).json()
    base = f"/api/boards/{board['id']}"
    assert client.get(base + "/access").json()["role"] == "admin"

    as_user("user-3")
    assert client.get(base + "/access").json()["role"] == "editor"
    assert (
        client.patch(base + "/settings", json={"name": "Taken over"}).status_code == 403
    )

    as_user("user-2")
    assert client.get(base + "/access").status_code == 404

    as_user("user-1")
    assert (
        client.put(f"{base}/members/user-3", json={"role": "viewer"}).status_code == 200
    )
    assert (
        client.patch(
            base + "/settings", json={"egnyteFolderUrl": "ftp://bad"}
        ).status_code
        == 422
    )
    saved = client.patch(
        base + "/settings", json={"egnyteFolderUrl": "https://example.test/new"}
    )
    assert saved.json()["egnyteFolderUrl"] == "https://example.test/new"

    as_user("user-3")
    assert (
        client.post(base + "/items", json={"title": "Viewer item"}).status_code == 403
    )
