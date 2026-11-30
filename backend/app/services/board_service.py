from datetime import datetime, timezone
from urllib.parse import urlparse
from app.schemas.boards import BoardMemberInput

MAX_NAME_LENGTH = 200


# Carries every failed field at once so the user can fix them all in one pass.
class BoardValidationError(Exception):
    def __init__(self, errors):
        super().__init__("Board information is not valid")
        self.errors = errors


class BoardService:
    def __init__(self, repository, employees, groups):
        self.repository = repository
        self.employees = employees
        self.groups = groups

    def create_team_board(self, data, creator_id=None):
        return self._create_board(data, "Team", creator_id)

    def create_project_board(self, data, projects, creator_id=None):
        if data.projectId is not None and data.projectId not in {
            str(project["id"]) for project in projects
        }:
            raise BoardValidationError(
                {"projectId": "Select a known project or no project."}
            )

        if data.projectId is not None and not data.members:
            from app.services.board_access import MOCK_EMPLOYEE_IDS

            employees = self.employees.get_employees()
            assigned = [
                employee["id"]
                for employee in employees
                if employee.get("active", True)
                and data.projectId in employee.get("projectIds", [])
            ]
            # The creator must be able to administer the board even if their
            # employee record isn't allocated to this project.
            creator_employee_id = MOCK_EMPLOYEE_IDS.get(creator_id)
            if (creator_employee_id is not None
                    and creator_employee_id not in assigned
                    and any(e["id"] == creator_employee_id for e in employees)):
                assigned.append(creator_employee_id)
            data = data.model_copy(
                update={
                    "members": [BoardMemberInput(id=id, type="user") for id in assigned]
                }
            )

        return self._create_board(data, "Project", creator_id)

    def _create_board(self, data, board_type, creator_id=None):
        errors = {}

        name = data.name.strip()
        if not name:
            errors["name"] = "Board name is required."
        elif len(name) > MAX_NAME_LENGTH:
            errors["name"] = (
                f"Board name must be {MAX_NAME_LENGTH} characters or fewer."
            )

        members, member_error = self._resolve_members(data.members)
        if member_error:
            errors["members"] = member_error

        egnyte_url = data.egnyteFolderUrl.strip()
        if not egnyte_url:
            errors["egnyteFolderUrl"] = "Egnyte folder link is required."
        elif not _is_web_link(egnyte_url):
            errors["egnyteFolderUrl"] = (
                "Egnyte folder link must be a full http or https link."
            )

        if board_type == "Team" and data.projectId is not None:
            errors["projectId"] = "A team board cannot be linked to a project."

        if errors:
            raise BoardValidationError(errors)

        return self.repository.save_board({
            "name": name,
            "type": board_type,
            "projectId": data.projectId,
            "members": members,
            "egnyteFolderUrl": egnyte_url,
            "createdAt": datetime.now(timezone.utc).isoformat(),
            "adminUserIds": [creator_id] if creator_id else [],
        })

    def get_board(self, board_id):
        return self.repository.get_board(board_id)

    def update_members(self, board_id, selected):
        board = self.repository.get_board(board_id)

        if board is None:
            return None

        members, member_error = self._resolve_members(selected)

        if member_error:
            raise BoardValidationError({"members": member_error})

        # Keep at least one existing administrator able to open the board.
        # Otherwise the board would become impossible to administer.
        from app.adapters.boards import MockBoardRepository
        from app.services.board_access import can_open_created_board
        from app.services.board_roles import ADMIN, BoardRoles

        roles = BoardRoles(MockBoardRepository(), self)
        admins = [
            user_id
            for user_id in roles.member_user_ids(board_id)
            if roles.role_of(board_id, user_id) == ADMIN
        ]
        proposed = {**board, "members": members}
        if not any(can_open_created_board(proposed, user_id, self) for user_id in admins):
            raise BoardValidationError(
                {"members": "Keep at least one board admin as a member."}
            )

        return self.repository.update_board(
            board_id,
            {"members": members},
        )

    def _resolve_members(self, selected):
        if not selected:
            return [], "Add at least one member or group."

        known = {
            "user": {
                employee["id"]: employee["name"]
                for employee in self.employees.get_employees()
            },
            "group": {
                group["id"]: group["name"]
                for group in self.groups.get_groups()
            },
        }

        members = []
        seen = set()

        for member in selected:
            if member.type not in known:
                return [], "Each member must be a user or a group."

            name = known[member.type].get(member.id)

            if name is None:
                return [], f"Unknown {member.type}: {member.id or '(blank)'}."

            key = (member.type, member.id)

            if key in seen:
                return [], f"{name} was selected more than once."

            seen.add(key)

            members.append({
                "id": member.id,
                "type": member.type,
                "name": name,
            })

        return members, None


def _is_web_link(value):
    parsed = urlparse(value)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)
