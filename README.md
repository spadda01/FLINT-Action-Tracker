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

### Board permissions (AT-88)

| Role | Permissions |
| --- | --- |
| Admin | Manage board settings, member roles, statuses, board archiving, and item archiving/restoration, in addition to editor permissions |
| Editor | Create, edit, move, and update action items; manage sections and statuses when permitted by board settings |
| Viewer | Read action items, sections, item history, and archive records without editing |

By default, editors can manage sections but cannot manage the board's status list. Board administrators can configure these permissions. Access restrictions are enforced by the backend, not just by hiding frontend controls.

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

## Developer Instructions

> **CSC 191 Placeholder:** Additional developer instructions for production configuration, persistent storage, integration credentials, and developer onboarding will be documented during CSC 191. The following instructions apply to the current CSC 190 mock application.

### Prerequisites

- Git and access to this repository
- Python 3.11 (development environment used by the team)
- Node.js 24 and npm (development environment used by the team)

Clone the repository and open its root directory:

```bash
git clone https://github.com/spadda01/FLINT-Action-Tracker.git
cd FLINT-Action-Tracker
```

### 1. Start the backend

From the repository root, create a virtual environment if one does not already exist:

```bash
python -m venv .venv
```

Windows Command Prompt:

```bat
.venv\Scripts\activate
python -m pip install -r backend/requirements.txt
set APP_MODE=mock
python -m uvicorn app.main:app --app-dir backend --reload
```

macOS/Linux:

```bash
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
APP_MODE=mock python -m uvicorn app.main:app --app-dir backend --reload
```

The backend runs locally at `http://127.0.0.1:8000`.

While the backend is running, open [FastAPI interactive API documentation](http://127.0.0.1:8000/docs) to inspect endpoints and request/response schemas. Protected endpoints still require a valid application session.

### 2. Start the frontend

Open a second terminal at the repository root:

```bash
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). Vite proxies `/api` requests to the local backend.

### 3. Sign in and explore

Select **Mock sign in**. No real credentials are required. Use synthetic data only and keep the mock application on local loopback addresses. Board and action-item data reset when the backend restarts; mock sessions also expire after 15 minutes of inactivity or on restart.

Use the integrated `frontend/` application, not the standalone `Action_Tracker/` or `Project_Board/` reference applications.

### 4. Development workflow

Create a feature branch for each Jira task, make and test changes, then open a pull request for team review before merging. Keep real client data, credentials, and local environment files out of version control.

See [Testing](#testing) for automated tests and validation commands.

### Additional developer documentation

- [Item history](docs/AT-57-item-history.md)
- [Multiple owners](docs/AT-60-multiple-owners.md)
- [Application administration](docs/AT-90-app-administration.md)
- [Existing testing documentation](docs/testing/)

## Testing

> **CSC 191 Placeholder:** The formal testing plan, integration and system testing procedures, client acceptance criteria, and final test results will be documented during CSC 191. The following instructions describe the current CSC 190 testing workflow.

### Current testing approach

| Area | Tools / approach | Purpose |
| --- | --- | --- |
| Backend | pytest, HTTPX | Verify API behavior, business rules, permissions, validation, and error handling using mock data |
| Frontend | Vitest, React Testing Library | Verify component behavior, user interactions, and application states |
| Code quality | ESLint, TypeScript, Vite build | Check frontend code quality, types, and build compatibility |
| Manual testing | Local application in mock mode | Verify end-to-end user workflows, accessibility controls, and visible error states |

### Run automated tests and validation

Run the following commands from the repository root after installing backend and frontend dependencies. Activate the backend virtual environment before running the Python command.

**Backend tests:**

```bash
python -m pytest backend/tests -q -o pythonpath=backend
```

**Frontend tests:**

```bash
npm --prefix frontend test
```

**Lint and build checks:**

```bash
npm --prefix frontend run lint
npm --prefix frontend run build
```

### Test different board roles

Use the **Sample Office Renovation** board (`project-2`) to verify role-specific behavior:

| Mock user ID | Board role |
| --- | --- |
| `user-2` | Admin |
| `user-1` | Editor |
| `user-3` | Viewer |

Stop the backend before switching accounts. In Windows Command Prompt, from the repository root with the virtual environment active:

```bat
set APP_MODE=mock
set MOCK_USER_ID=user-2
python -m uvicorn app.main:app --app-dir backend --reload
```

On macOS/Linux:

```bash
APP_MODE=mock MOCK_USER_ID=user-2 python -m uvicorn app.main:app --app-dir backend --reload
```

Replace `user-2` with the desired mock user ID, then sign in again. Restarting the backend resets in-memory data and sessions. These roles apply to the specified sample board, not necessarily every board.

### Existing test documentation

- [Sprint 1–2 acceptance audit](docs/testing/sprint-1-2-acceptance-audit.md)
- [Team board test results (AT-37)](docs/testing/AT-37-team-board-test-results.md)
- [Status test results (AT-68)](docs/testing/AT-68-status-test-results.md)
- [Board roles test results (AT-88)](docs/testing/AT-88-board-roles-test-results.md)
- [All testing documentation](docs/testing/)

These reports document historical test runs and are not a certification of the current commit. Run the automated checks again after application changes.

### Planned CSC 191 testing

- Regression testing for existing features and newly implemented user stories.
- Integration testing for persistent storage, authentication, and external services once available.
- End-to-end testing of complete board, meeting, import, and personal workspace workflows.
- Accessibility, performance, security, and client acceptance testing.

Detailed test cases, acceptance criteria, and results are to be completed during CSC 191.

## Deployment

> **CSC 191 Placeholder:** The production deployment procedure, environment configuration, infrastructure requirements, release process, and maintenance instructions will be documented during CSC 191 once the hosting architecture and client requirements have been confirmed.

### Current deployment status

The application currently runs locally in mock mode for development, testing, and demonstrations. It is not deployed to a production environment, and continuous hosting has not been approved by FLINT due to ongoing infrastructure costs. See [Developer Instructions](#developer-instructions) for local startup procedures.

### Proposed deployment environment

| Component | Proposed technology or approach | Status |
| --- | --- | --- |
| Frontend | React and TypeScript production build | Hosting configuration pending |
| Backend | Python application services and FastAPI for the current development API | Production runtime and hosting to be confirmed |
| Database | PostgreSQL | Persistent storage and migration pending |
| Authentication | Microsoft Entra ID | Client configuration and authorization pending |
| Hosting | Microsoft Azure | Potential hosting option; client approval pending |
| Client platform | Palantir Foundry | Integration and supported execution model to be validated |
| Document storage | Egnyte | Integration and access pending |

The final deployment design must account for Foundry's supported execution environment. The current FastAPI development server is not assumed to run inside Foundry. The division of responsibilities between Azure and Foundry will be confirmed with FLINT before deployment.

### Planned deployment activities

- Confirm the production architecture, hosting approval, and infrastructure costs with FLINT.
- Configure development, testing, and production environments, including secure management of credentials and configuration.
- Implement persistent storage, database migrations, and backup and recovery procedures.
- Configure production authentication, access controls, and approved external integrations.
- Validate the production build, security configuration, and client acceptance criteria before release.
- Document release, rollback, monitoring, and maintenance procedures for the client handoff.

Production URLs, infrastructure configuration, and deployment commands will be added when the deployment environment is approved and validated. No production credentials or confidential client data should be committed to this repository.
