"""Board roles are enforced by the server on every board operation.

Mock data only: user-1 creates each board (admin), user-2 is an editor and
user-3 is made a viewer by the admin. Nothing is sent to OPC.
"""
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

from app.adapters.board_sections import MOCK_SECTIONS
from app.adapters.mock_action_items import MOCK_ACTION_ITEMS, MOCK_ARCHIVED_ACTION_ITEMS
from app.adapters.mock_board_roles import MOCK_BOARD_PERMISSION_SETTINGS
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
from app.services.board_roles import DEFAULT_PERMISSION_SETTINGS, allowed_actions
from app.services.board_service import BoardService
from app.services.status_service import DEFAULT_STATUSES, StatusService

ROLE_USERS = {"admin": "user-1", "editor": "user-2", "viewer": "user-3"}


@pytest.fixture
def roles(monkeypatch, request):
    """A fresh board of the requested kind with one admin, editor and viewer."""
    kind = getattr(request, "param", "team")
    monkeypatch.setenv("APP_MODE", "mock")
    monkeypatch.setenv("MOCK_USER_ID", "user-1")
    originals = (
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

    def act_as(role):
        monkeypatch.setenv("MOCK_USER_ID", ROLE_USERS[role])

    with TestClient(app) as client:
        board = client.post(
            f"/api/boards/{kind}",
            json={
                "name": f"Roles {kind}",
                "members": [
                    {"id": "E001", "type": "user"},
                    {"id": "E002", "type": "user"},
                    {"id": "E003", "type": "user"},
                ],
                "egnyteFolderUrl": "https://example.test/roles",
            },
        ).json()
        base = f"/api/boards/{board['id']}"
        made_viewer = client.put(base + "/members/user-3", json={"role": "viewer"})
        assert made_viewer.status_code == 200
        item = client.post(
            base + "/items", json={"title": "Seed item", "section": "General"}
        ).json()
        yield client, base, item, act_as

    app.dependency_overrides.clear()
    for store, original in zip(
        (MOCK_ACTION_ITEMS, MOCK_SECTIONS, MOCK_ARCHIVED_ACTION_ITEMS), originals
    ):
        store.clear()
        store.update(original)


def first_section(client, base):
    return client.get(base + "/sections").json()[0]


def item_operations(client, base, item):
    section = first_section(client, base)
    return [
        ("POST", "/items", {"title": "New item", "section": section["name"]}),
        ("PATCH", f"/items/{item['id']}", {"attention": True}),
        ("PATCH", f"/items/{item['id']}/status", {"status": "In Progress"}),
        ("PATCH", f"/items/{item['id']}/priority", {"priority": "High"}),
        ("POST", f"/items/{item['id']}/move", {"sectionId": section["id"]}),
    ]


def admin_operations(client, base):
    section = first_section(client, base)
    # Reorder runs before the add, while the board has only this section.
    return [
        ("PUT", "/sections/order", {"sectionIds": [section["id"]]}),
        ("PATCH", f"/sections/{section['id']}", {"name": "Renamed"}),
        ("POST", "/sections", {"name": "Admin section"}),
        ("PUT", "/statuses", {"statuses": DEFAULT_STATUSES + ["Blocked"]}),
        ("PATCH", "/settings", {"name": "Renamed board"}),
        ("PUT", "/members/user-2", {"role": "editor"}),
    ]


READ_PATHS = [
    "",
    "/items",
    "/sections",
    "/statuses",
    "/permissions",
    "/settings",
    "/members",
    "/items/archived",
]


# ---- Policy ---------------------------------------------------------------


def test_policy_matches_story():
    settings = dict(DEFAULT_PERMISSION_SETTINGS)
    admin = {a.value for a in allowed_actions("admin", settings)}
    editor = {a.value for a in allowed_actions("editor", settings)}
    viewer = {a.value for a in allowed_actions("viewer", settings)}

    assert {"manage_settings", "manage_statuses", "manage_members", "archive"} <= admin
    assert editor == {"view", "edit_items"}
    assert viewer == {"view"}
    assert allowed_actions("owner", settings) == set()


# ---- Authorized and unauthorized operations, on project and team boards ----


@pytest.mark.parametrize("roles", ["project", "team"], indirect=True)
@pytest.mark.parametrize("role", ["admin", "editor", "viewer"])
def test_every_role_can_read(roles, role):
    client, base, item, act_as = roles
    act_as(role)
    for path in READ_PATHS + [f"/items/{item['id']}/history"]:
        assert client.get(base + path).status_code == 200, path
    access = client.get(base + "/permissions").json()
    assert access["role"] == role


@pytest.mark.parametrize("roles", ["project", "team"], indirect=True)
@pytest.mark.parametrize("role,allowed", [("admin", True), ("editor", True), ("viewer", False)])
def test_item_operations_need_editor_or_admin(roles, role, allowed):
    client, base, item, act_as = roles
    act_as(role)
    for method, path, body in item_operations(client, base, item):
        response = client.request(method, base + path, json=body)
        if allowed:
            assert response.status_code in (200, 201), (path, response.json())
        else:
            assert response.status_code == 403, path
            assert response.json()["detail"] == (
                "Viewers cannot change action items on this board."
            )


@pytest.mark.parametrize("roles", ["project", "team"], indirect=True)
@pytest.mark.parametrize("role,allowed", [("admin", True), ("editor", False), ("viewer", False)])
def test_settings_statuses_members_sections_need_admin(roles, role, allowed):
    client, base, _item, act_as = roles
    act_as(role)
    for method, path, body in admin_operations(client, base):
        response = client.request(method, base + path, json=body)
        expected = {200, 201} if allowed else {403}
        assert response.status_code in expected, (role, path, response.json())


@pytest.mark.parametrize("roles", ["project", "team"], indirect=True)
@pytest.mark.parametrize("role,allowed", [("admin", True), ("editor", False), ("viewer", False)])
def test_archive_and_restore_need_admin(roles, role, allowed):
    client, base, item, act_as = roles
    act_as(role)
    archived = client.post(
        base + f"/items/{item['id']}/archive", json={"reason": "Duplicate"}
    )
    assert archived.status_code == (200 if allowed else 403)
    assert client.get(base + "/items/archived").json()["canRestore"] is allowed

    act_as("admin")
    if not allowed:
        assert client.post(
            base + f"/items/{item['id']}/archive", json={"reason": "Duplicate"}
        ).status_code == 200
    act_as(role)
    restored = client.post(base + f"/items/{item['id']}/restore")
    assert restored.status_code == (200 if allowed else 403)


@pytest.mark.parametrize("roles", ["project", "team"], indirect=True)
def test_failed_operations_change_nothing(roles):
    client, base, item, act_as = roles
    act_as("admin")
    items_before = client.get(base + "/items").json()
    sections_before = client.get(base + "/sections").json()
    statuses_before = client.get(base + "/statuses").json()
    settings_before = client.get(base + "/settings").json()
    members_before = client.get(base + "/members").json()

    for role in ["viewer", "editor"]:
        act_as(role)
        operations = admin_operations(client, base)
        if role == "viewer":
            operations += item_operations(client, base, item)
        operations.append(("POST", "/archive", None))
        for method, path, body in operations:
            assert client.request(method, base + path, json=body).status_code == 403

    act_as("admin")
    assert client.get(base + "/items").json() == items_before
    assert client.get(base + "/sections").json() == sections_before
    assert client.get(base + "/statuses").json() == statuses_before
    assert client.get(base + "/settings").json() == settings_before
    assert client.get(base + "/members").json() == members_before
    assert client.get(base).status_code == 200


def test_nonmember_gets_404_not_403(roles, monkeypatch):
    client, _base, _item, _act_as = roles
    # team-restricted is a sample board user-1 is not a member of.
    base = "/api/boards/team-restricted"
    for path in ["/permissions", "/settings", "/members"]:
        assert client.get(base + path).status_code == 404
    for method, path, body in [
        ("POST", "/items", {"title": "x"}),
        ("POST", "/sections", {"name": "x"}),
        ("PUT", "/statuses", {"statuses": ["Open"]}),
        ("PATCH", "/settings", {"name": "x"}),
        ("PUT", "/members/user-2", {"role": "viewer"}),
        ("POST", "/archive", None),
    ]:
        assert client.request(method, base + path, json=body).status_code == 404


def test_role_check_runs_before_body_validation(roles):
    client, base, _item, act_as = roles
    act_as("viewer")
    # Invalid bodies still get 403, so a viewer learns nothing about validity.
    assert client.patch(base + "/settings", json={"name": ""}).status_code == 403
    assert client.put(base + "/statuses", json={"statuses": []}).status_code == 403
    assert client.post(base + "/items", json={}).status_code == 403


def test_editor_cannot_create_a_section_through_an_item(roles):
    client, base, _item, act_as = roles
    act_as("editor")
    response = client.post(base + "/items", json={"title": "x", "section": "Brand new"})
    assert response.status_code == 403
    assert "sections" in response.json()["detail"]
    act_as("admin")
    assert "Brand new" not in {s["name"] for s in client.get(base + "/sections").json()}


# ---- Editor permission settings (awaiting decision, default off) ----------


def test_editor_section_and_status_settings_default_off_and_cannot_be_enabled(roles):
    client, base, _item, act_as = roles
    act_as("admin")
    settings = client.patch(
        base + "/settings",
        json={"name": "Still locked", "permissionSettings": {"editorsCanManageSections": True}},
    ).json()
    assert settings["permissionSettings"] == DEFAULT_PERMISSION_SETTINGS
    assert settings["permissionSettingsLocked"] is True

    act_as("editor")
    assert client.get(base + "/permissions").json()["permissions"]["canManageSections"] is False
    assert client.post(base + "/sections", json={"name": "Nope"}).status_code == 403


def test_permission_settings_are_honoured_when_switched_on(roles):
    client, base, _item, act_as = roles
    board_id = base.rsplit("/", 1)[1]
    MOCK_BOARD_PERMISSION_SETTINGS[board_id] = {"editorsCanManageSections": True}
    act_as("editor")
    assert client.post(base + "/sections", json={"name": "Editor section"}).status_code == 201
    # Statuses stay admin-only because their setting is still off.
    assert client.put(base + "/statuses", json={"statuses": ["Open"]}).status_code == 403
    act_as("viewer")
    assert client.post(base + "/sections", json={"name": "Viewer"}).status_code == 403


# ---- Members --------------------------------------------------------------


def test_member_role_changes_apply_immediately(roles):
    client, base, item, act_as = roles
    act_as("admin")
    members = {m["userId"]: m for m in client.get(base + "/members").json()}
    assert members["user-1"]["role"] == "admin"
    assert members["user-2"] == {"userId": "user-2", "name": "Sarah Lee", "role": "editor"}
    assert members["user-3"]["role"] == "viewer"

    assert client.put(base + "/members/user-2", json={"role": "viewer"}).status_code == 200
    act_as("editor")  # user-2, now a viewer
    assert client.patch(base + f"/items/{item['id']}", json={"attention": True}).status_code == 403

    act_as("admin")
    assert client.put(base + "/members/user-3", json={"role": "admin"}).status_code == 200
    act_as("viewer")  # user-3, now an admin
    assert client.patch(base + "/settings", json={"name": "Promoted"}).status_code == 200


@pytest.mark.parametrize(
    "member,body,status",
    [
        ("user-2", {"role": "owner"}, 422),
        ("user-2", {"role": ""}, 422),
        ("user-2", {}, 422),
        ("user-9", {"role": "viewer"}, 404),
        ("user-1", {"role": "editor"}, 422),  # last admin
    ],
)
def test_invalid_member_role_changes_are_rejected(roles, member, body, status):
    client, base, _item, act_as = roles
    act_as("admin")
    response = client.put(base + f"/members/{member}", json=body)
    assert response.status_code == status
    assert {m["userId"]: m["role"] for m in client.get(base + "/members").json()} == {
        "user-1": "admin",
        "user-2": "editor",
        "user-3": "viewer",
    }


def test_last_admin_message(roles):
    client, base, _item, act_as = roles
    act_as("admin")
    response = client.put(base + "/members/user-1", json={"role": "viewer"})
    assert response.json() == {"errors": {"role": "A board needs at least one admin."}}
    # With a second admin, the first may step down.
    client.put(base + "/members/user-2", json={"role": "admin"})
    assert client.put(base + "/members/user-1", json={"role": "viewer"}).status_code == 200
    assert client.get(base + "/permissions").json()["role"] == "viewer"


# ---- Statuses -------------------------------------------------------------


def test_admin_status_list_is_used_for_items(roles):
    client, base, item, act_as = roles
    act_as("admin")
    saved = client.put(base + "/statuses", json={"statuses": [" Open ", "Blocked", "Complete"]})
    assert saved.status_code == 200
    assert saved.json() == ["Open", "Blocked", "Complete"]
    assert client.get(base + "/statuses").json() == ["Open", "Blocked", "Complete"]

    act_as("editor")
    assert client.patch(base + f"/items/{item['id']}/status", json={"status": "Blocked"}).status_code == 200
    assert client.patch(base + f"/items/{item['id']}/status", json={"status": "In Progress"}).status_code == 422


@pytest.mark.parametrize(
    "statuses,message",
    [
        ([], "Keep at least one status on the board."),
        (["Open", "  "], "Status names cannot be blank."),
        (["Open", "open"], "Each status can appear only once."),
        (["Open", "x" * 51], "Status names must be 50 characters or fewer."),
        (["Complete"], "Move items off these statuses before removing them: Open."),
    ],
)
def test_invalid_status_lists_are_rejected(roles, statuses, message):
    client, base, _item, act_as = roles
    act_as("admin")
    response = client.put(base + "/statuses", json={"statuses": statuses})
    assert response.status_code == 422
    assert response.json() == {"errors": {"statuses": message}}
    assert client.get(base + "/statuses").json() == DEFAULT_STATUSES


# ---- Settings and archive -------------------------------------------------


@pytest.mark.parametrize(
    "body,errors",
    [
        ({"name": "  "}, {"name": "Board name is required."}),
        ({"name": "x" * 201}, {"name": "Board name must be 200 characters or fewer."}),
        ({"egnyteFolderUrl": "not a link"}, {"egnyteFolderUrl": "Egnyte folder link must be a full http or https link."}),
        ({"egnyteFolderUrl": ""}, {"egnyteFolderUrl": "Egnyte folder link is required."}),
    ],
)
def test_invalid_settings_are_rejected(roles, body, errors):
    client, base, _item, act_as = roles
    act_as("admin")
    before = client.get(base + "/settings").json()
    response = client.patch(base + "/settings", json=body)
    assert response.status_code == 422
    assert response.json() == {"errors": errors}
    assert client.get(base + "/settings").json() == before


def test_admin_settings_update_board(roles):
    client, base, _item, act_as = roles
    act_as("admin")
    saved = client.patch(
        base + "/settings",
        json={"name": " Renamed ", "egnyteFolderUrl": "https://example.test/new"},
    ).json()
    assert saved["name"] == "Renamed"
    assert saved["egnyteFolderUrl"] == "https://example.test/new"
    assert client.get(base).json()["name"] == "Renamed"


def test_archived_board_disappears_for_every_member(roles):
    client, base, _item, act_as = roles
    board_id = base.rsplit("/", 1)[1]
    act_as("admin")
    assert client.post(base + "/archive").json() == {"id": board_id, "isArchived": True}
    for role in ROLE_USERS:
        act_as(role)
        assert board_id not in {b["id"] for b in client.get("/api/boards").json()}
        assert client.get(base).status_code == 404
        assert client.post(base + "/items", json={"title": "x"}).status_code == 404


# ---- Sample boards ---------------------------------------------------------


def test_sample_board_roles(monkeypatch):
    monkeypatch.setenv("APP_MODE", "mock")
    with TestClient(app) as client:
        monkeypatch.setenv("MOCK_USER_ID", "user-1")
        assert client.get("/api/boards/project-1/permissions").json()["role"] == "admin"
        assert client.get("/api/boards/project-2/permissions").json()["role"] == "editor"
        assert client.patch("/api/boards/project-2/settings", json={"name": "x"}).status_code == 403
        assert client.post("/api/boards/team-2/archive").status_code == 403

        monkeypatch.setenv("MOCK_USER_ID", "user-2")
        assert client.get("/api/boards/project-2/permissions").json()["role"] == "admin"
        renamed = client.patch("/api/boards/project-2/settings", json={"name": "Renamed sample"})
        assert renamed.status_code == 200
        assert renamed.json()["egnyteFolderUrl"] is None
        names = {b["id"]: b["name"] for b in client.get("/api/boards").json()}
        assert names["project-2"] == "Renamed sample"
        assert client.patch(
            "/api/boards/project-2/settings",
            json={"egnyteFolderUrl": "https://example.test"},
        ).status_code == 422

        assert client.post("/api/boards/team-2/archive").status_code == 200
        monkeypatch.setenv("MOCK_USER_ID", "user-1")
        assert "team-2" not in {b["id"] for b in client.get("/api/boards").json()}


# ---- Identity and connection states ------------------------------------------


def test_backend_not_configured_and_unknown_user(monkeypatch):
    with TestClient(app) as client:
        monkeypatch.delenv("APP_MODE", raising=False)
        assert client.get("/api/boards/project-1/permissions").status_code == 503
        assert client.post("/api/boards/project-1/sections", json={"name": "x"}).status_code == 503

        monkeypatch.setenv("APP_MODE", "mock")
        monkeypatch.setenv("MOCK_USER_ID", "intruder")
        assert client.get("/api/boards/project-1/permissions").status_code == 401
        assert client.put("/api/boards/project-1/statuses", json={"statuses": ["Open"]}).status_code == 401
