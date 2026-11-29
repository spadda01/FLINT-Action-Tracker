import type {
  BoardAccess,
  BoardPermissions,
  BoardRole,
} from '../services/boardRoleService'

// AT-88: the /access response the server would send for each role, using the
// same rules as backend/app/services/board_roles.py.
export function accessFor(
  role: BoardRole,
  permissions: Partial<BoardPermissions> = {},
  boardId = 'project-1',
): BoardAccess {
  const settings: BoardPermissions = {
    editorsCanManageSections: true,
    editorsCanManageStatuses: false,
    ...permissions,
  }
  const admin = role === 'admin'
  const editor = role === 'editor'
  return {
    boardId,
    role,
    permissions: settings,
    can: {
      editItems: admin || editor,
      manageSections: admin || (editor && settings.editorsCanManageSections),
      manageStatuses: admin || (editor && settings.editorsCanManageStatuses),
      manageSettings: admin,
      manageMembers: admin,
      manageArchive: admin,
    },
  }
}
