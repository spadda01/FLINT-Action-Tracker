// AT-88: board roles. The server decides what each role may do and enforces
// it on every change; the screen uses the same answers to show only the
// controls that will work.

export type BoardRole = 'admin' | 'editor' | 'viewer'

export type BoardAction =
  | 'editItems'
  | 'manageSections'
  | 'manageStatuses'
  | 'manageSettings'
  | 'manageMembers'
  | 'manageArchive'

export type BoardPermissions = {
  editorsCanManageSections: boolean
  editorsCanManageStatuses: boolean
}

export type BoardAccess = {
  boardId: string
  role: BoardRole
  permissions: BoardPermissions
  can: Record<BoardAction, boolean>
}

export type BoardSettings = {
  name: string
  // Sample boards have no Egnyte folder.
  egnyteFolderUrl: string | null
  permissions: BoardPermissions
}

export type BoardSettingsUpdate = Partial<
  { name: string; egnyteFolderUrl: string } & BoardPermissions
>

export type BoardMemberRole = {
  userId: string
  name: string
  role: BoardRole
  isCurrentUser: boolean
}

export const ROLE_LABELS: Record<BoardRole, string> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
}

export const ROLE_DESCRIPTIONS: Record<BoardRole, string> = {
  admin: 'Settings, statuses, members and archive, plus everything editors can do.',
  editor: 'Adds and edits items. Sections and statuses follow the board permission settings.',
  viewer: 'Read only.',
}

// A viewer, with nothing allowed: used until the server says otherwise.
export const READ_ONLY_ACCESS: BoardAccess = {
  boardId: '',
  role: 'viewer',
  permissions: { editorsCanManageSections: false, editorsCanManageStatuses: false },
  can: {
    editItems: false,
    manageSections: false,
    manageStatuses: false,
    manageSettings: false,
    manageMembers: false,
    manageArchive: false,
  },
}

export class BoardRoleRequestError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'BoardRoleRequestError'
    this.status = status
  }
}

const FALLBACK: Record<number, string> = {
  401: 'Your sign-in could not be confirmed. Refresh the page and try again.',
  403: "Your board role doesn't allow this change.",
  404: 'This board is unavailable or you do not have access.',
}

async function request<T>(path: string, method?: string, body?: unknown): Promise<T> {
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
    // status 0: the request never reached the server.
    throw new BoardRoleRequestError(
      "The server can't be reached. Check your connection and try again.",
      0,
    )
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    const detail = typeof error?.detail === 'string' ? error.detail : null
    throw new BoardRoleRequestError(
      detail ??
        FALLBACK[response.status] ??
        `Something went wrong on the server (error ${response.status}). Try again.`,
      response.status,
    )
  }
  return (await response.json()) as T
}

const base = (boardId: string) => `/api/boards/${encodeURIComponent(boardId)}`

export const loadBoardAccess = (boardId: string) =>
  request<BoardAccess>(`${base(boardId)}/access`)

export const loadBoardSettings = (boardId: string) =>
  request<BoardSettings>(`${base(boardId)}/settings`)

export const updateBoardSettings = (boardId: string, update: BoardSettingsUpdate) =>
  request<BoardSettings>(`${base(boardId)}/settings`, 'PATCH', update)

export const loadBoardMembers = (boardId: string) =>
  request<BoardMemberRole[]>(`${base(boardId)}/members`)

export const setMemberRole = (boardId: string, userId: string, role: BoardRole) =>
  request<BoardMemberRole[]>(
    `${base(boardId)}/members/${encodeURIComponent(userId)}`,
    'PUT',
    { role },
  )

export const saveBoardStatuses = (boardId: string, statuses: string[]) =>
  request<string[]>(`${base(boardId)}/statuses`, 'PUT', { statuses })

export const archiveBoard = (boardId: string) =>
  request<{ id: string; isArchived: boolean }>(`${base(boardId)}/archive`, 'POST')

// True when the role has any of the admin-area actions, so the
// settings dialog has something to show.
export function canOpenBoardSettings(access: BoardAccess): boolean {
  return (
    access.can.manageSettings ||
    access.can.manageStatuses ||
    access.can.manageMembers ||
    access.can.manageArchive
  )
}
