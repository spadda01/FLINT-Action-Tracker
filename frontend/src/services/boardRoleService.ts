// Board roles and admin board management. The server decides and enforces
// every permission; the screen only uses these values to choose which
// controls to show.

export type BoardRole = 'admin' | 'editor' | 'viewer'

export type BoardPermissions = {
  canEditItems: boolean
  canManageSections: boolean
  canManageStatuses: boolean
  canManageSettings: boolean
  canManageMembers: boolean
  canArchive: boolean
}

export type PermissionSettings = {
  editorsCanManageSections: boolean
  editorsCanManageStatuses: boolean
}

export type BoardAccess = {
  boardId: string
  userId: string
  role: BoardRole
  permissions: BoardPermissions
  permissionSettings: PermissionSettings
}

export type BoardSettings = {
  name: string
  egnyteFolderUrl: string | null
  permissionSettings: PermissionSettings
  permissionSettingsLocked: boolean
}

export type BoardMemberRole = {
  userId: string
  name: string
  role: BoardRole
}

export const ROLE_LABELS: Record<BoardRole, string> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
}

export const ROLE_SUMMARIES: Record<BoardRole, string> = {
  admin: 'You can manage settings, statuses, members and archiving, and edit items.',
  editor: 'You can add, edit and move action items.',
  viewer: 'You have view-only access to this board.',
}

// Used when nothing more is known, for example when the role cannot load.
export const READ_ONLY_PERMISSIONS: BoardPermissions = {
  canEditItems: false,
  canManageSections: false,
  canManageStatuses: false,
  canManageSettings: false,
  canManageMembers: false,
  canArchive: false,
}

// A failed request, with field messages when the server sent them.
export class BoardRoleError extends Error {
  status: number
  fieldErrors: Record<string, string>

  constructor(message: string, status: number, fieldErrors = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

async function request<T>(
  path: string,
  method?: string,
  body?: unknown,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(
      path,
      method
        ? {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
          }
        : undefined,
    )
  } catch {
    throw new BoardRoleError(
      'The server cannot be reached. Check your connection and try again.',
      0,
    )
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    const fieldErrors: Record<string, string> =
      error?.errors && typeof error.errors === 'object' ? error.errors : {}
    const detail =
      typeof error?.detail === 'string'
        ? error.detail
        : Object.values(fieldErrors)[0]
    const fallback: Record<number, string> = {
      403: 'Your role does not allow this change.',
      404: 'This board is unavailable or you do not have access.',
    }
    throw new BoardRoleError(
      detail ??
        fallback[response.status] ??
        `The change could not be saved (error ${response.status}). Try again.`,
      response.status,
      fieldErrors,
    )
  }
  return response.json() as Promise<T>
}

const base = (id: string) => `/api/boards/${encodeURIComponent(id)}`

export const loadBoardAccess = (boardId: string) =>
  request<BoardAccess>(`${base(boardId)}/permissions`)

export const loadBoardSettings = (boardId: string) =>
  request<BoardSettings>(`${base(boardId)}/settings`)

export const updateBoardSettings = (
  boardId: string,
  changes: { name?: string; egnyteFolderUrl?: string },
) => request<BoardSettings>(`${base(boardId)}/settings`, 'PATCH', changes)

export const saveBoardStatuses = (boardId: string, statuses: string[]) =>
  request<string[]>(`${base(boardId)}/statuses`, 'PUT', { statuses })

export const loadBoardMembers = (boardId: string) =>
  request<BoardMemberRole[]>(`${base(boardId)}/members`)

export const updateMemberRole = (
  boardId: string,
  userId: string,
  role: BoardRole,
) =>
  request<BoardMemberRole>(
    `${base(boardId)}/members/${encodeURIComponent(userId)}`,
    'PUT',
    { role },
  )

export const archiveBoard = (boardId: string) =>
  request<{ id: string; isArchived: boolean }>(
    `${base(boardId)}/archive`,
    'POST',
  )
