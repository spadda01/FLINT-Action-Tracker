<p align="center">
  <img src="docs/images/flint-logo.webp" alt="FLINT logo" width="240">
</p>

# FLINT Action Tracker

**Shared actions. Clear ownership.**

*Sacramento State University | CSC 190–191 Senior Design Project | Client: FLINT Design Build*

## Project Synopsis

FLINT Action Tracker is a web application designed to replace the weekly spreadsheets used by FLINT to track project and department action items. It brings tasks, responsibilities, deadlines, and progress into a shared workspace, helping teams coordinate work and prepare for meetings without relying on separate spreadsheets.

The application provides project and team boards where users can create and organize action items, assign multiple owners, set priorities and targets, track statuses, and review change history. Board-level permissions support accountability by controlling who can view, edit, or administer each board.

During CSC 190, the team developed a working application using synthetic data and in-memory mock storage. CSC 191 will build on this foundation with remaining backlog features, including meeting tools, reporting, external integrations, and production readiness.

## Key Features

The following features are available in the CSC 190 development application:

- **Shared boards:** Create and access project and team boards through a centralized dashboard.
- **Action-item management:** Create and edit items, assign internal and external owners, and manage priorities, targets, hard dates, and statuses.
- **Workspace organization:** Create, rename, reorder, and collapse sections; move action items between sections; and customize visible columns.
- **Search and filtering:** Find action items, filter by priority or attention, hide completed items, and sort by target or priority.
- **Meeting preparation:** Flag items requiring attention and reset attention flags at the start of a new week.
- **Change history and archiving:** Review recorded changes, archive items with a reason, and restore archived items without deleting their history.
- **Board permissions:** Enforce administrator, editor, and viewer roles with configurable board settings.
- **Mock authentication:** Use synthetic accounts and session-based access for local development.

## Technology Stack

### Current development stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript | Interactive user interface and board workspace |
| Frontend tooling | Vite, Node.js, npm | Local development, dependency management, and production builds |
| Backend | Python, FastAPI, Uvicorn | REST API and application services |
| Data validation | Pydantic | Backend request and response validation |
| Development storage | In-memory mock repositories | Synthetic data for development without live client systems |
| Testing | pytest, HTTPX, Vitest, React Testing Library | Backend API and frontend component testing |
| Code quality | ESLint, TypeScript compiler | Frontend linting and type checking |
| Collaboration | Git, GitHub, Jira | Version control, pull requests, and sprint planning |

### Planned production technologies and integrations

| Technology | Intended role | Status |
| --- | --- | --- |
| PostgreSQL | Persistent application data | Planned |
| Microsoft Entra ID | FLINT employee authentication | Pending client configuration and authorization |
| Microsoft Azure | Potential application hosting | Pending client approval and deployment decisions |
| Palantir Foundry | Target client platform integration | Planned; architecture to be validated |
| Egnyte | Document and attachment storage integration | Planned |

> The current application uses mock storage and authentication. Production persistence, live integrations, and hosting are not yet represented as completed deployments.

## Application Preview

The following screenshots show the working CSC 190 application in mock mode using synthetic data.

### Dashboard

Access project and team boards from a shared dashboard.

![FLINT Action Tracker dashboard](docs/images/dashboard.png)

### Board Workspace

Organize action items into sections and manage owners, targets, priorities, statuses, and attention flags.

![Action-item board workspace](docs/images/board-workspace.png)

### Additional Features

<table>
  <tr>
    <th width="50%">Mock Sign-in</th>
    <th width="50%">Create Action Item</th>
  </tr>
  <tr>
    <td><a href="docs/images/sign-in.png"><img src="docs/images/sign-in.png" alt="Mock sign-in page" width="100%"></a></td>
    <td><a href="docs/images/create-item.png"><img src="docs/images/create-item.png" alt="Create action item dialog" width="100%"></a></td>
  </tr>
  <tr>
    <td>Access the development application using a synthetic account.</td>
    <td>Create an action item and assign its details.</td>
  </tr>
  <tr>
    <th>Item History</th>
    <th>Board Settings</th>
  </tr>
  <tr>
    <td><a href="docs/images/item-history.png"><img src="docs/images/item-history.png" alt="Action item change history" width="100%"></a></td>
    <td><a href="docs/images/board-settings.png"><img src="docs/images/board-settings.png" alt="Board settings dialog" width="100%"></a></td>
  </tr>
  <tr>
    <td>Review recorded changes to an action item.</td>
    <td>Manage board configuration and permissions.</td>
  </tr>
</table>

## System Architecture

### Current architecture — CSC 190

The working application uses a React frontend and a Python FastAPI backend. During local development, Vite proxies API requests to the backend. Backend routes apply authentication, board permissions, validation, and business logic before accessing mock repositories and services.

```mermaid
flowchart TD
    U["User / Web browser"] --> UI["React + TypeScript frontend"]
    UI <-->|"/api requests and responses"| V["Vite development proxy"]
    V <-->|"HTTP — port 8000"| API["FastAPI backend"]
    API --> AUTH["Mock authentication and board access checks"]
    API --> LOGIC["Application services and validation"]
    AUTH --> MOCK["In-memory mock data and sessions"]
    LOGIC --> MOCK
    LOGIC --> ADAPTER["Mock directory adapters"]
    ADAPTER --> DATA["Synthetic projects, employees, groups and companies"]
    UI <--> LOCAL["Browser preferences"]
```

The current mock data is reset when the backend restarts. Browser preferences such as section collapse state are stored separately in the browser.

### Proposed production architecture — CSC 191

The following diagram represents the intended integration boundaries, not an operational deployment. Hosting and the final division of responsibilities between Azure and Palantir Foundry remain subject to client approval and technical validation.

```mermaid
flowchart TD
    U["FLINT employee"] --> UI["React + TypeScript web application"]
    U -.-> ID["Microsoft Entra ID"]
    UI -.->|"Sign-in integration"| ID
    UI <-->|"Authenticated API requests"| API["Application API / business logic"]
    API -.->|"Identity and token validation"| ID
    API -.-> DB[("PostgreSQL — persistent storage")]
    API -.-> F["Palantir Foundry — client data integration"]
    API -.-> E["Egnyte — document storage"]
    HOST["Microsoft Azure — potential hosting"] -.-> UI
    HOST -.-> API
```

Solid arrows show the intended core application communication; dashed arrows show proposed integrations or hosting relationships that require implementation or confirmation. Production authentication, data persistence, hosting, and external service connections are planned work, not completed functionality.

**Implementation references:** [Vite proxy configuration](frontend/vite.config.ts), [FastAPI entry point](backend/app/main.py), and [adapter interfaces](backend/app/adapters/interfaces.py).

## Entity Relationship Diagram (ERD)

The following is a proposed logical relational model for CSC 191, derived from the existing CSC 190 backend schemas and mock repositories. It is not an implemented PostgreSQL schema or a migration specification. Directory entities may ultimately be supplied by FLINT systems rather than stored locally.

```mermaid
erDiagram
    PROJECT |o..o{ BOARD : "optionally links to"
    BOARD ||--o{ SECTION : contains
    BOARD ||--o{ BOARD_STATUS : defines
    BOARD ||--o{ ACTION_ITEM : tracks
    SECTION ||..o{ ACTION_ITEM : organizes
    BOARD_STATUS ||..o{ ACTION_ITEM : classifies
    ACTION_ITEM ||--o{ ITEM_OWNER : assigns
    EMPLOYEE |o..o{ ITEM_OWNER : "optionally identifies"
    COMPANY |o..o{ ITEM_OWNER : "optionally represents"
    ACTION_ITEM ||--o{ ITEM_HISTORY : records
    USER_ACCOUNT ||..o{ ITEM_HISTORY : authors
    ACTION_ITEM ||--o{ ITEM_ARCHIVE : archives
    USER_ACCOUNT ||..o{ ITEM_ARCHIVE : archives
    EMPLOYEE ||..o| USER_ACCOUNT : identifies
    BOARD ||--o{ BOARD_MEMBER : grants
    USER_ACCOUNT ||--o{ BOARD_MEMBER : receives
    BOARD ||--o{ BOARD_GROUP : permits
    DIRECTORY_GROUP ||--o{ BOARD_GROUP : accesses
    DIRECTORY_GROUP ||--o{ GROUP_MEMBER : contains
    EMPLOYEE ||--o{ GROUP_MEMBER : joins
    BOARD ||--o{ BOARD_COLUMN : configures

    PROJECT {
        string id PK
        string name
    }
    BOARD {
        string id PK
        string project_id FK "nullable"
        string name
        string type
        string egnyte_folder_url
        timestamp created_at
        boolean is_archived
        boolean editors_can_manage_sections
        boolean editors_can_manage_statuses
    }
    SECTION {
        string board_id PK, FK
        string id PK
        string name
        int display_order
    }
    BOARD_STATUS {
        string board_id PK, FK
        string name PK
        int display_order
    }
    ACTION_ITEM {
        string board_id PK, FK
        int id PK
        string section_id FK
        string status_name FK
        string title
        string priority
        jsonb target
        date hard_date "nullable"
        boolean attention
        int display_order
    }
    ITEM_OWNER {
        string id PK
        string board_id FK
        int item_id FK
        string name
        boolean is_external
        string employee_id FK "nullable"
        string organization_id FK "nullable"
    }
    EMPLOYEE {
        string id PK
        string name
        string department
        boolean active
    }
    COMPANY {
        string id PK
        string name
    }
    USER_ACCOUNT {
        string id PK
        string employee_id FK, UK
    }
    ITEM_HISTORY {
        string id PK
        string board_id FK
        int item_id FK
        string actor_id FK
        timestamp changed_at
        string field
        jsonb old_value
        jsonb new_value
    }
    ITEM_ARCHIVE {
        string id PK
        string board_id FK
        int item_id FK
        string archived_by FK
        timestamp archived_at
        string reason
        boolean is_archived
        string restored_by FK "nullable"
        timestamp restored_at "nullable"
    }
    BOARD_MEMBER {
        string board_id PK, FK
        string user_id PK, FK
        string role
    }
    DIRECTORY_GROUP {
        string id PK
        string name
    }
    BOARD_GROUP {
        string board_id PK, FK
        string group_id PK, FK
    }
    GROUP_MEMBER {
        string group_id PK, FK
        string employee_id PK, FK
    }
    BOARD_COLUMN {
        string board_id PK, FK
        string column_id PK
        boolean visible
        int display_order
    }
```

### Relationship and design notes

- Project and team boards share a common structure; a board may exist without a linked project.
- Action-item IDs are currently unique only within a board. The proposed composite key `(board_id, id)` preserves that behavior. Owner, history, and archive references must include both fields.
- Sections and statuses belong to a board. Proposed composite foreign keys `(board_id, section_id)` and `(board_id, status_name)` prevent cross-board references. Current mock items store section and status names rather than relational foreign keys.
- An action item may have multiple owners, including unlinked free-text owners. Employee and company references are optional; company links are permitted only for external owners.
- Board access may be granted directly or through directory groups. Roles are assigned per user and board; the proposed BOARD_MEMBER relation represents direct grants or per-user role records, with group-derived access resolved separately. The exact persistence strategy for role overrides and directory synchronization remains to be finalized.
- Change history stores the actor, timestamp, field, and old/new JSON values. Archive records preserve the item and the reason for archival, and may record restoration; archived items must retain their identity and history.
- Targets support text or dates. A proposed JSONB representation can preserve both forms; the final database encoding and validation constraints are subject to implementation.
- Explicit ordering fields, surrogate owner/archive keys, and normalized membership tables are proposed database design choices, not existing database columns. Browser-only preferences and transient sessions are excluded.
- The diagram focuses on the current core domain. CSC 191 features such as attachments, comments, meetings, and notifications will extend the model as their requirements are finalized. Project-team allocation, administrative audit events, and separate status-history storage are also outside this overview.

**Source models:** [Action items and owners](backend/app/schemas/action_item.py), [target values](backend/app/schemas/action_items.py), [boards and members](backend/app/schemas/boards.py), [board records](backend/app/schemas/board.py), [employee records](backend/app/schemas/employee.py), [item history](backend/app/schemas/item_history.py), [sections](backend/app/adapters/board_sections.py), [item storage and archiving](backend/app/adapters/mock_action_items.py), [column configuration](backend/app/adapters/mock_board_columns.py), [board access](backend/app/services/board_access.py), [board roles](backend/app/services/board_roles.py), and [status configuration](backend/app/services/status_service.py).

## CSC 191 Project Timeline

The following roadmap covers Sprints 5–8 and is based on the Jira backlog exported December 9, 2026. Milestones follow the existing sprint assignments. Each sprint is planned as a two-week development cycle; exact calendar dates will be confirmed in CSC 191.

Estimates are team planning targets approved for this README, using the convention of one story point per estimated development hour. They account for AI-assisted coding, reuse of existing components and services, debugging, and testing. They are proposed backlog estimates rather than values already recorded in Jira, and are subject to refinement as implementation and client integration requirements become clearer. Parent-story estimates include their subtasks to avoid double counting.

| Sprint | Key milestone | User stories | Estimated points / hours | Average hours per teammate |
| --- | --- | ---: | ---: | ---: |
| 5 | Application reliability and item details | 9 | 41 | 6.8 |
| 6 | Meeting and board management | 11 | 46 | 7.7 |
| 7 | Excel imports and external integrations | 7 | 52 | 8.7 |
| 8 | Personal workspace and optimization | 6 | 36 | 6.0 |
| **Total** | **CSC 191 scheduled backlog** | **33** | **175** | **29.2** |

### Sprint 5 — Application reliability and item details

| Jira story | Planned deliverable | Estimated hours |
| --- | --- | ---: |
| AT-5 | Full action-item details panel | 7 |
| AT-55 | Item comments | 4 |
| AT-56 | File attachments | 6 |
| AT-94 | Egnyte attachment storage | 8 |
| AT-95 | Plain-language error messages | 2 |
| AT-96 | Required-field validation | 2 |
| AT-97 | Loading failure notices and retry | 2 |
| AT-98 | Visible failed-save states and edit protection | 6 |
| AT-99 | Last-updated time and connection warnings | 4 |
| | **Sprint total** | **41** |

### Sprint 6 — Meeting and board management

| Jira story | Planned deliverable | Estimated hours |
| --- | --- | ---: |
| AT-49 | Archive and restore boards | 2 |
| AT-53 | Copy board sections without items | 4 |
| AT-65 | Bulk owner replacement | 5 |
| AT-67 | Optional dates behind text targets and overdue checks | 2 |
| AT-69 | Add, rename, recolor and reorder board statuses | 2 |
| AT-76 | Read-only meeting view | 6 |
| AT-77 | Meeting PDF export | 6 |
| AT-78 | Record completed meetings | 3 |
| AT-79 | Changes since last meeting | 6 |
| AT-80 | Board-wide activity log | 4 |
| AT-81 | Restore items and revert field changes | 6 |
| | **Sprint total** | **46** |

### Sprint 7 — Excel imports and external integrations

| Jira story | Planned deliverable | Estimated hours |
| --- | --- | ---: |
| AT-82 | Excel upload and column mapping | 10 |
| AT-83 | Convert heading rows into sections | 4 |
| AT-84 | Split and match multiple owners | 6 |
| AT-85 | Preserve imported values | 8 |
| AT-86 | Import summary and verification | 4 |
| AT-92 | FLINT OS project, employee and organization integration | 10 |
| AT-93 | Microsoft Teams owner notifications and weekly digest | 10 |
| | **Sprint total** | **52** |

### Sprint 8 — Personal workspace and optimization

| Jira story | Planned deliverable | Estimated hours |
| --- | --- | ---: |
| AT-4 | Status board and card dragging | 10 |
| AT-72 | My Items across accessible boards | 6 |
| AT-73 | Group personal items by urgency | 4 |
| AT-74 | Update status or open item details from My Items | 4 |
| AT-75 | Filter personal items by board, project or status | 4 |
| AT-100 | Accessibility, usability and performance | 8 |
| | **Sprint total** | **36** |

### Planning assumptions and dependencies

- The six-person team targets at least four hours of work per teammate per sprint (24 team hours). All four sprint totals exceed this threshold; individual assignments will be balanced during sprint planning.
- AT-87 (Microsoft Entra ID sign-in) is unfinished CSC 190 carryover and is explicitly excluded from the 175-hour estimate. Its completion depends on client configuration and authorization.
- Other unfinished statuses associated with completed CSC 190 work are treated as completed based on team confirmation; Jira status cleanup is separate from this roadmap.
- Egnyte, FLINT OS and Microsoft Teams integrations depend on client access, requirements and verification. External waiting time is not included in coding estimates.
- PostgreSQL implementation, migration and production deployment work not represented by these stories will be scoped separately. Continuous hosting is not yet approved.
- Estimates exclude routine meetings and academic documentation. They are planning estimates, not guarantees of actual effort.

## Run the integrated application

Use `frontend/` for the shared dashboard, board sidebar, board creation, and action-item workspace. The board workspace uses Max’s `Action_Tracker/` section-table layout with shared backend data and the existing status, target, and priority services. `Action_Tracker/` and `Project_Board/` are standalone reference apps; starting their dev servers does not launch the integrated app.

From the repository root, install and start the mock backend:

```bash
python -m pip install -r backend/requirements.txt
```

Windows Command Prompt:

```bat
set APP_MODE=mock
python -m uvicorn app.main:app --app-dir backend --reload
```

macOS/Linux:

```bash
APP_MODE=mock python -m uvicorn app.main:app --app-dir backend --reload
```

In a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. The frontend proxies `/api` to `127.0.0.1:8000`.

### Mock sign-in and session behavior

Use **Mock sign in** to open the workspace as the server-selected synthetic account, and **Sign out** to revoke that browser's session. No identity fields or credentials are required. The mock provider supplies a fixed synthetic account and tenant, and the backend checks both before issuing an opaque session cookie. Board membership and admin checks still apply to that account.

Run this mode on a local loopback address with synthetic data only. Sessions live in backend memory and expire after 15 minutes of inactivity or on backend restart. Workspace requests and keyboard or pointer interaction renew the session. Passive status checks do not renew it. Existing API tests use an isolated dependency override for `MOCK_USER_ID`. The running app requires a valid session cookie.

Real Microsoft Entra ID integration remains pending configuration and authorization. Real tenant verification, token validation, and identity-provider sign-out require that integration.

Project and team board creation use the same board repository and access checks. Project suggestions come from `/api/projects`; a project board may also be created without a linked project. Mock folder paths are not full web URLs, so enter a valid Egnyte folder URL. To reopen a newly created board, the current mock employee (`user-1` maps to `E001`) must be a selected member or belong to a selected group.

Board and item data use in-memory mock storage and reset on backend restart. Recent-board history is stored per user in the browser. Dashboard manual ordering is not implemented in this integration.

### Board workspace controls

- Click a title, owners, target, hard date, or priority to edit it. Save confirms the change; failed saves keep the draft and offer Retry. Text targets preserve whitespace and line breaks.
- In the owners editor, **Add FLINT staff** searches the mock employee records by name and links the person to their record. People who have left FLINT are marked Inactive: they stay on items they already own but can't be newly assigned. Free-text owners still work for people outside FLINT.
- Status and attention controls save to the shared item store. Complete items remain in place with a struck-through title; use Filters → Hide completed to hide them without deleting them. The add-item dialog saves all entered fields; title-only quick entry starts with Open status and Medium priority.
- Tick an item's Attention box to flag it for this week's meeting; flagged rows are highlighted and Filters → Attention items only shows just those. **Start new week** clears every flag on the board, including items hidden by search or filters, after a confirmation that shows the count. Status is not changed, and setting, clearing or resetting a flag is recorded in the item's History. Archived items keep their flag.
- Board admins use an item's Archive action for a mistaken entry and provide a reason. Archived item details and status history are retained; every board member can review the archive record, while only a board admin can archive or restore an item. There is no delete action. (Editors and viewers do not see the Archive button; see **Board roles** below.)
- Drag a row's move handle to another row or an empty section. Keyboard users can open the handle's Move dialog, or use Alt+Up/Down to reorder within a section. Clear search, filters and sorting before moving items so the saved order is unambiguous.
- Add, rename and order sections with the controls beside their headings. Quick entry is available in each section and keeps focus after Enter.
- Click a section name or focus it and press Enter or Space to collapse or expand it on project and team boards. The header shows matching items out of the section total and how many items in the whole section are flagged for attention, even when collapsed.
- **Columns** chooses which columns appear and their order (Space toggles a column, the ↑/↓ buttons move it). Item, the deliverable or action, is always shown, and only the built-in columns are offered. Apply saves the layout for that board, shared by its members, and it loads when the board is reopened. If saving fails, the board keeps its last saved layout and the dialog offers Try again; if the saved layout can't be loaded, the board opens with all columns. The Archive button sits under History in the Item column so it stays available when columns are hidden.
- Filters apply attention/completed/priority filtering and target/priority sorting. Search and filter selections are temporary view state and reset on page refresh.
- Team-board creation uses a keyboard-accessible modal styled from `Project_Board/` with the shared member adapters and save service.
- Status Board and Meeting remain disabled until those views are implemented. The old standalone apps are retained as reference implementations.

Item edits, item ordering, section changes and column layouts survive browser refresh while the mock backend runs. Mock storage is still in memory and resets on backend restart. The earlier acceptance audit in `docs/testing/` records the specific commit it tested; it is a historical snapshot rather than certification of newer changes.

Section collapse preferences are stored in the current browser by signed-in user, board and section ID. They survive reopening a board in that browser. If browser storage is unavailable, the controls still work and a warning appears when a preference cannot be saved.

Validation:

```bash
python -m pytest backend/tests -q -o pythonpath=backend
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

### Board roles (AT-88)

Story: as a board admin, I want roles on each board so that people can only do what they should do.

| Role | Can do |
|---|---|
| **Admin** | Board settings (name, Egnyte link, editor permissions), the board's status list, member roles, archiving items and the board, restoring archived items, plus everything an editor can do |
| **Editor** | Add, edit, move and change the status of items. Sections (add, rename, reorder) and the status list follow the board's editor permission settings |
| **Viewer** | Read only: items, sections, item history and the archive record |

Whether editors may change sections and statuses awaits a stakeholder decision, so each is a per-board setting under **Board settings → Editor permissions**. Defaults: editors **can** manage sections, and **cannot** change the status list.

**User guide.** Your role is shown beside the board toolbar ("Your role: …"). Viewers see item values as plain text, with no add, edit, move, archive or section controls. Admins (and editors allowed to manage statuses) get a **Board settings** button that opens:
- **Board details**: rename the board; created boards can also change their Egnyte folder link.
- **Editor permissions**: the two settings above.
- **Statuses**: add, reorder (↑/↓) and remove statuses, then **Save statuses**. *Complete* must stay, and a status still used by an item (including archived items) can't be removed.
- **Member roles**: choose a role per member and press **Save role**. A board always keeps at least one admin.
- **Archive board**: tick the confirmation, then **Archive board**. The board leaves everyone's board list; its data is kept.

Keyboard: every control is a native button, checkbox, select or text field. Tab moves between them, Enter/Space activates, arrow keys change a role select, Enter in **New status** adds it, and Escape closes the dialog when nothing is saving.

**Error states.** If your role can't be loaded, the workspace shows "Unable to load this board workspace" with **Retry** (it never guesses a role). If board settings or members can't be loaded, the dialog shows the reason and **Retry loading settings**. Failed saves keep your draft and show the server's reason with **Retry save**; with no connection the message says the server can't be reached. If your role changed after the page loaded, the server refuses the change (403) and the message is shown beside the control.

**Architecture / runbook.**
- Rules live in `backend/app/services/board_roles.py` (`allowed_actions`, `BoardRoles`). Routes use `require_action(...)` from `backend/app/api/board_roles.py`. Non-members get **404** (the board's existence isn't revealed); members whose role doesn't allow an action get **403** with a reason. Checks run before request validation, so viewers learn nothing from validation messages.
- Guarded writes: item create/edit/status/priority/move (`editItems`); section add/rename/reorder and creating an item in a new section (`manageSections`); `PUT /statuses` (`manageStatuses`); `PATCH /settings` (`manageSettings`); `PUT /members/{userId}` (`manageMembers`); item archive/restore and `POST /archive` (`manageArchive`).
- New endpoints under `/api/boards/{boardId}`: `GET /access` (role, permissions, allowed actions), `GET|PATCH /settings`, `GET /members`, `PUT /members/{userId}`, `PUT /statuses`, `POST /archive`.
- Roles are kept per board and user. Sample boards keep them in `SAMPLE_BOARDS` (`backend/app/adapters/boards.py`); created boards keep them on the board record, and the creator is the admin. Members without an assigned role are editors, which matches the editing everyone had before roles. All of this is in memory and resets on backend restart.
- Frontend: `services/boardRoleService.ts` and `components/BoardSettingsDialog.tsx`. `BoardWorkspace` loads `/access` with the board and passes `canEdit`/`canArchive` to each `BoardItemRow`. Hiding a control is a convenience; the server check is what enforces the rule.
- Mock users for trying each role on **Sample Office Renovation** (`project-2`): `user-2` admin, `user-1` editor, `user-3` viewer. Restart the backend with a different `MOCK_USER_ID` to switch.

Test results and the Friday demo script: [docs/testing/AT-88-board-roles-test-results.md](docs/testing/AT-88-board-roles-test-results.md).

### Assigning an organization to an external owner

Story: a curator picks a known company so the same engineer or vendor is spelled consistently across boards.

**User guide.** On any project or team board, tick **External** on an owner (in the Add item dialog or by clicking the Owners cell) and choose the company from the **Organization** dropdown. The company name then appears beside the owner, and board search matches it. Choosing "No organization" is allowed. Unticking External clears the organization. Keyboard: Tab to the dropdown, use the arrow keys or type to choose; Ctrl+Enter saves the inline editor and Escape cancels it.

**Error states.** If the company list cannot be loaded, the dropdown is disabled and shows "Unable to load organizations" with a **Retry** button; the rest of the board keeps working. If a save is rejected (for example the company is no longer in the list), the message is shown, the draft is kept and **Retry save** is offered. A saved organization that is missing from the list is kept and labelled "(not in list)".

**Architecture / runbook.**
- Backend: `CompanyAdapter` (`backend/app/adapters/interfaces.py`) with `MockCompanyService` (`mock_companies.py`) registered as `services["companies"]`. `GET /api/companies` returns `[{id, name}]`. Tests or a future real adapter replace it through the `get_company_adapter` dependency in `backend/app/main.py`.
- Owners gain an optional `organizationId`. Create and update reject unknown IDs, and IDs on non-external owners, with 422. Existing owners without one return `organizationId: null`.
- Frontend: `services/organizationService.ts` loads the list, and `components/OrganizationSelect.tsx` is the shared dropdown used by `BoardItemDialog` and `BoardItemRow`. `BoardWorkspace` loads the list once per board, separately from board data.
- Data: the companies in `mock_companies.py` are fictional placeholders. The real FLINT list will be supplied later as a new `CompanyAdapter`; do not commit real company data or credentials.
- Oracle Primavera Cloud (OPC) has no connection to this feature and receives no writes.

### maxgrot branch
- Project Board creation
- Allowing for "no project" specifically

#### AT-34 subtask AT-35
- The Team Create board is now visible and contains empty fields to be edited by the user.
#### AT-34 subtask AT-36
- The Team Create board is now functional with drop downs, multiple field entries, and individual text entries.

### sorey AT-66 branch
- Set a target as text or a date

#### AT-66 subtask AT-152
- On an accessible board, action-item targets can be entered as text or selected with a native calendar date input.
- Target changes are saved through the configured mock API. Dates are validated as calendar dates. Text is saved and displayed exactly as entered.

#### AT-66 subtask AT-153
- Edits preserve the target's text or date type and value.
- **Sort by target** places dated targets first in chronological order, followed by text targets.

#### AT-66 subtask AT-154
- The target table provides loading, empty, retry, invalid-input, and save-failure states. Its native controls and sort/save actions are keyboard accessible.
- Automated tests use mock data and cover text/date editing, exact text preservation, sorting, denied access, invalid dates, load failures, save failures, and connection failures.
- Demo checklist:
  1. Open an authorized board and wait for its action items to load.
  2. Enter text with leading/trailing spaces or a line break, save it, and verify it remains unchanged.
  3. Select and save a calendar date.
  4. Sort by target; verify dates appear first chronologically and text targets follow.
  5. Use Tab and Enter to operate the sort and save controls. Automated tests cover the relevant error and empty states.

  ### sorey AT-58 branch
  - Complete an item without deleting it

  #### AT-58 subtask AT-128
  - Completed items are struck through
  - Toggle to hide completed items

  #### AT-58 subtask AT-129
  - Items are archived instead of deleted
  - Archived items retain history and reason for archival
  - Archived items can be restored by board admins
