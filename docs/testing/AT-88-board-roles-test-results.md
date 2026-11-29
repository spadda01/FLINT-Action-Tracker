# AT-88 — Use board roles: test results

Story: AT-88 Use Board Roles · Subtasks: role settings and role-aware controls, server enforcement on every action, tests and demo
Date: 2026-11-29 · Branch: `at-88` · Data: mocks only (no FLINT OS, Entra or OPC connection)
Pull request: _link the reviewed PR here once it is opened and approved_

## Summary

| Area | Tests | Passed | Failed |
|---|---|---|---|
| Role rules and server enforcement (backend, pytest, `tests/test_board_roles.py`) | 93 | 93 | 0 |
| Role-aware controls and settings dialog (frontend, Vitest, `BoardRoles.test.tsx`) | 16 | 16 | 0 |
| **Total for this story** | **109** | **109** | **0** |

Full suites on the branch: backend 340 passed, frontend 220 passed. Frontend lint and build are clean. Existing workspace tests now include an admin `/access` response; `test_boards.py` now expects user-3 (the sample viewer) to see `project-2`.

Server enforcement was also checked against a running backend with `curl`, as `user-3` (viewer on `project-2`). Reads returned 200. Creating an item, adding a section, changing settings and archiving the board each returned 403 with a reason. `/access` on a board user-3 isn't a member of returned 404.

## How to run

```bash
cd backend && APP_MODE=mock python -m pytest tests/test_board_roles.py -v
```
```bash
cd frontend && npx vitest run src/components/BoardRoles.test.tsx
```

On Windows, start the frontend tests from a path with an upper-case drive letter (`C:\...`). From `c:\...`, Vitest can load twice and every file fails with "failed to find the current suite".

## Mock data

Sample board **Sample Office Renovation** (`project-2`) has one member of each role: `user-2` (Sarah Lee) admin, `user-1` (John Smith) editor, `user-3` (Mike Chen) viewer. Other users are outsiders on boards they aren't members of: for example, `user-3` on `project-1`. The tests also create a team board, where the creator becomes admin and group members become editors.

## Results by acceptance criterion

**Status:** Pass · Partial · Blocked

### 1. Admin: settings, statuses, members, archive

| # | Check | Expected | Status | Evidence |
|---|---|---|---|---|
| 1.1 | Admin can make every board write | 200/201 for all 13 writes | Pass | `test_admin_can_make_every_write` (×13) |
| 1.2 | Rename board; blank or too-long name refused | Saved and trimmed; 422 with reason | Pass | `test_admin_renames_board`, `test_invalid_settings_are_rejected` |
| 1.3 | Status list edit; items must use the new list | Saved order; old status refused | Pass | `test_admin_changes_status_list_and_items_follow_it` |
| 1.4 | Invalid status lists refused (blank, duplicate, no Complete, in use, too long, used by archived item) | 422, list unchanged | Pass | `test_invalid_status_lists_are_rejected` (×5), `test_status_of_an_archived_item_cannot_be_removed` |
| 1.5 | Change member roles; last admin kept; bad member/role refused | 200; 422/404 | Pass | `test_admin_promotes_viewer_…`, `test_admin_demotes_editor_…`, `test_board_keeps_at_least_one_admin`, `test_invalid_role_changes_are_rejected` |
| 1.6 | Archive board closes it to all roles | Gone from list; 404 | Pass | `test_archived_board_is_closed_to_everyone` |
| 1.7 | Only admins restore archived items | 403 editor/viewer, 200 admin | Pass | `test_only_admin_may_restore_archived_items` |
| 1.8 | Settings dialog: keyboard open, rename, permissions saved | PATCH body as chosen | Pass | `an admin opens settings by keyboard…` |
| 1.9 | Statuses edited with keyboard; server refusal shown, draft kept, undo | As described | Pass | `an admin edits the status list…`, `a status list the server refuses…` |
| 1.10 | Member role saved by keyboard, failure retry | As described | Pass | `an admin changes a member role…` |
| 1.11 | Board archive needs confirmation; failure shown | Disabled until ticked; error kept | Pass | `an admin archives the board only after confirming` |

### 2. Editor: sections and items

| # | Check | Expected | Status | Evidence |
|---|---|---|---|---|
| 2.1 | Editor writes allowed exactly as configured | Items and sections 2xx; admin writes 403 | Pass | `test_editor_gets_exactly_the_editor_writes` (×13) |
| 2.2 | Editor controls on screen | Edit, status, move, attention, add, sections; no archive/settings | Pass | `an editor works on items and sections…` |

### 3. Viewer: read only

| # | Check | Expected | Status | Evidence |
|---|---|---|---|---|
| 3.1 | Every write refused and nothing changes | 403 for all 13 writes; data unchanged | Pass | `test_viewer_is_refused_every_write` (×13) |
| 3.2 | Viewer can read items, sections, statuses, members, settings, archive record, history | 200 | Pass | `test_viewer_can_read_everything` (×7), `test_viewer_can_read_item_history` |
| 3.3 | Invalid requests are refused before validation | 403, not 422 | Pass | `test_invalid_requests_are_still_refused_before_validation` |
| 3.4 | Screen shows values as text, no edit/add/move/archive/section/settings controls | As described | Pass | `a viewer sees the board read only…` |
| 3.5 | Empty board and archive states for a viewer | Read-only wording | Pass | `a viewer sees a read-only empty state`, `a viewer reviewing archived items…` |

### 4. Editor sections and statuses are a permission setting (pending stakeholder decision)

| # | Check | Expected | Status | Evidence |
|---|---|---|---|---|
| 4.1 | All four setting combinations | Correct editor actions; viewer/admin unaffected | Pass | `test_editor_permission_settings` (×4) |
| 4.2 | Turning off editor sections | Section writes 403; new section via item 403; existing section OK | Pass | `test_turning_off_editor_sections` |
| 4.3 | Turning on editor statuses | Editor can save statuses but not settings | Pass | `test_turning_on_editor_statuses` |
| 4.4 | Settings apply to one board only | Other board unchanged | Pass | `test_permission_settings_are_per_board` |
| 4.5 | Screen follows the settings | Section controls hidden; settings shows only Statuses | Pass | `an editor without section permission…`, `an editor allowed to manage statuses…` |

### 5. Role checks run on the server, not only in the screen

| # | Check | Expected | Status | Evidence |
|---|---|---|---|---|
| 5.1 | Requests sent straight to the API (no UI) are checked | 403/404 as above | Pass | All backend tests; `curl` check above |
| 5.2 | Non-members get 404, not 403 | 404 (priority route keeps its earlier 403) | Pass | `test_non_members_get_not_found_not_forbidden` (×13) |
| 5.3 | Stale screen: server refusal is shown, draft kept | 403 message beside the control | Pass | `a refusal from the server is shown when the screen is out of date` |
| 5.4 | Created boards: creator admin, group member editor, outsider 404 | As described | Pass | `test_created_board_creator_is_admin_and_group_members_are_editors` |

### Required states

| State | Covered by |
|---|---|
| Empty | `a viewer sees a read-only empty state`; "No members can open this board yet." in the members table |
| Invalid | blank board name (client and server), invalid status lists, invalid roles, bad Egnyte link |
| Load failure | `if the role cannot be loaded…` (workspace Retry), `settings that fail to load can be retried` |
| Save failure | `a failed settings save…`, `a status list the server refuses…`, member role failure, board archive failure |
| Connection | `a failed settings save…` (offline → "server can't be reached", then Retry save), role load offline |

## Friday demonstration script

The mock user is chosen when the backend starts, and a restart resets all mock data. So each role gets a fresh backend, in this order:

```bat
set APP_MODE=mock
set MOCK_USER_ID=user-3
python -m uvicorn app.main:app --app-dir backend
```

(macOS/Linux: `APP_MODE=mock MOCK_USER_ID=user-3 python -m uvicorn app.main:app --app-dir backend`.)

Then run `npm run dev` in `frontend/`, and open **Sample Office Renovation**.

1. **Viewer (`user-3`).**
   - The toolbar shows "Your role: Viewer", along with the read-only notice. Cells are plain text and the attention box is disabled.
   - There are no Add, Move, Archive, section or Board settings controls. History and **Archived items** still open.
   - **Server enforcement:** while this backend runs, run the command below. It returns 403 with "Viewers can't change action items on this board." The same request would succeed for an editor.
     ```bash
     curl -X POST -H "Content-Type: application/json" -d '{"title":"x"}' http://127.0.0.1:8000/api/boards/project-2/items
     ```
2. **Editor (`user-1`).** Restart the backend with `MOCK_USER_ID=user-1`.
   - Show item editing, the status menu, quick entry (focus stays after Enter), and moving an item by keyboard (Alt+↑/↓).
   - Section controls are present, which is the default setting. There is no Archive or Board settings button.
3. **Admin (`user-2`).** Restart the backend with `MOCK_USER_ID=user-2`. Tab to **Board settings** and press Enter.
   - Rename the board. The heading updates.
   - Untick *Editors can add, rename and reorder sections*, then **Save settings**.
   - Add "On Hold", move it with ↑, and **Save statuses**. Then try to remove *Open* while an item uses it, and show the error message.
   - Change Mike Chen's role and **Save role**. Then try to make Sarah Lee (the only admin) an editor, and show the "at least one admin" message.
   - Archive an item with a reason, then open **Archived items** and **Restore** it.
4. **Effect of the permission settings on editors.** A restart would undo step 3's setting, so show this with the automated checks:
   ```bash
   cd backend && APP_MODE=mock python -m pytest tests/test_board_roles.py -v -k "permission or turning or viewer_is_refused"
   ```
5. **Failure states.** With Board settings open, stop the backend and press **Save settings**. Show the "server can't be reached" message, and that the draft is kept. Restart the backend; the reload resets data, so re-enter the change and **Retry save**.
6. **Archive board (admin).** Tick the confirmation and **Archive board**. The app returns to the board list, and the board is gone.

## Known limits

- Roles can be changed but members can't be added or removed after a board is created (membership still comes from board creation, Entra groups in future).
- Archiving a board can't be undone from the screen yet; restart the mock backend to reset.
- Mock identity comes from `MOCK_USER_ID`; switching users means restarting the backend until Entra ID sign-in is connected.
