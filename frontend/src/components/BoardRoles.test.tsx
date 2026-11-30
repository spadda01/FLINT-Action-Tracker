import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BoardWorkspace from './BoardWorkspace'
import type { ActionItem } from '../services/actionItemService'
import type {
  BoardAccess,
  BoardMemberRole,
  BoardPermissions,
  BoardRole,
} from '../services/boardRoleService'
import { accessFor } from '../test/boardAccess'

// AT-88: role-aware controls. fetch stands in for the server, which applies
// the same rules (see backend/tests/test_board_roles.py).

const ITEM: ActionItem = {
  id: 1,
  title: 'Order glazing',
  section: 'Design',
  owners: [{ name: 'Jim', isExternal: true }],
  target: 'Before job walk',
  hardDate: null,
  status: 'Open',
  priority: 'High',
  attention: false,
}
const DEFAULT_STATUSES = ['Open', 'In Progress', 'Complete']

let access: BoardAccess
let items: ActionItem[]
let statuses: string[]
let members: BoardMemberRole[]
let settings: { name: string; egnyteFolderUrl: string | null; permissions: BoardPermissions }
// Queue of one-off failures by request key, e.g. 'PATCH /settings'.
let failures: Record<string, Response | 'offline'>
let fetchMock: ReturnType<typeof vi.fn>

function setRole(role: BoardRole, permissions: Partial<BoardPermissions> = {}) {
  access = accessFor(role, permissions)
  settings.permissions = access.permissions
}

beforeEach(() => {
  localStorage.clear()
  items = [structuredClone(ITEM)]
  statuses = [...DEFAULT_STATUSES]
  members = [
    { userId: 'user-2', name: 'Sarah Lee', role: 'admin', isCurrentUser: true },
    { userId: 'user-1', name: 'John Smith', role: 'editor', isCurrentUser: false },
    { userId: 'user-3', name: 'Mike Chen', role: 'viewer', isCurrentUser: false },
  ]
  settings = {
    name: 'Sample Office Renovation',
    egnyteFolderUrl: null,
    permissions: { editorsCanManageSections: true, editorsCanManageStatuses: false },
  }
  failures = {}
  setRole('admin')
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.removeAttribute('open')
    },
  })
  fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const route = path.replace('/api/boards/project-1', '')
    const key = `${method} ${route}`
    const failure = failures[key]
    if (failure) {
      delete failures[key]
      if (failure === 'offline') throw new TypeError('Failed to fetch')
      return failure
    }
    const body = init?.body ? JSON.parse(String(init.body)) : null
    if (path === '/api/priorities') return Response.json([{ name: 'High', rank: 1 }])
    if (key === 'GET /access') return Response.json(access)
    if (key === 'GET /statuses') return Response.json(statuses)
    if (key === 'GET /sections') return Response.json([{ id: 's1', name: 'Design' }])
    if (key === 'GET /items') return Response.json(items)
    if (key === 'GET /items/archived')
      return Response.json({ archivedItems: [], canRestore: access.can.manageArchive })
    if (key === 'GET /settings') return Response.json(settings)
    if (key === 'GET /members') return Response.json(members)
    if (key === 'PATCH /settings') {
      settings = {
        ...settings,
        name: body.name ?? settings.name,
        permissions: {
          editorsCanManageSections: body.editorsCanManageSections,
          editorsCanManageStatuses: body.editorsCanManageStatuses,
        },
      }
      return Response.json(settings)
    }
    if (key === 'PUT /statuses') {
      statuses = body.statuses
      return Response.json(statuses)
    }
    if (method === 'PUT' && route.startsWith('/members/')) {
      const userId = route.split('/').pop()
      members = members.map((m) => (m.userId === userId ? { ...m, role: body.role } : m))
      return Response.json(members)
    }
    if (key === 'POST /archive') return Response.json({ id: 'project-1', isArchived: true })
    if (key === 'POST /items') {
      const created = { ...ITEM, id: 2, title: body.title }
      items.push(created)
      return Response.json(created, { status: 201 })
    }
    return Response.json({ detail: `Unexpected ${key}` }, { status: 500 })
  })
  vi.stubGlobal('fetch', fetchMock)
})

async function openWorkspace(props: Partial<Parameters<typeof BoardWorkspace>[0]> = {}) {
  render(<BoardWorkspace boardId="project-1" userId="user-1" {...props} />)
  await screen.findByRole('table', { name: 'Design action items' })
}

function requests(key: string) {
  return fetchMock.mock.calls.filter(
    ([path, init]) =>
      `${init?.method ?? 'GET'} ${String(path).replace('/api/boards/project-1', '')}` === key,
  )
}

// -- viewer ----------------------------------------------------------------

test('a viewer sees the board read only, with no editing controls', async () => {
  setRole('viewer')
  await openWorkspace()

  expect(screen.getByText('Your role: Viewer')).toBeInTheDocument()
  expect(screen.getByText(/You can view this board but not change it/)).toBeInTheDocument()
  // Item content is shown as text, not as edit buttons.
  expect(screen.getByText('Order glazing')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Move Order glazing' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Archive Order glazing' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Status for|Change status/i })).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Attention for Order glazing' })).toBeDisabled()
  // No adding, section management or settings.
  expect(screen.queryByRole('button', { name: '+ Add item' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('New action item in Design')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '+ Add section' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Rename Design' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Board settings' })).not.toBeInTheDocument()
  // Reading history and the archive record is still allowed.
  expect(screen.getByRole('button', { name: 'View history for Order glazing' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Archived items' })).toBeEnabled()
})

test('a viewer sees a read-only empty state', async () => {
  setRole('viewer')
  items = []
  await openWorkspace()
  expect(screen.getByText('No action items on this board yet.')).toBeInTheDocument()
  expect(screen.getByText('No items in this section.')).toBeInTheDocument()
})

test('a viewer reviewing archived items is told only an admin can restore', async () => {
  const user = userEvent.setup()
  setRole('viewer')
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Archived items' }))
  expect(await screen.findByText('No archived items.')).toBeInTheDocument()
})

// -- editor ----------------------------------------------------------------

test('an editor works on items and sections but has no admin controls', async () => {
  setRole('editor')
  await openWorkspace()

  expect(screen.getByText('Your role: Editor')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit title for Order glazing' })).toBeEnabled()
  expect(
    screen.getByRole('button', { name: /Change status for Order glazing/ }),
  ).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Move Order glazing' })).toBeEnabled()
  expect(screen.getByRole('checkbox', { name: 'Attention for Order glazing' })).toBeEnabled()
  expect(screen.getByRole('button', { name: '+ Add item' })).toBeEnabled()
  expect(screen.getByLabelText('New action item in Design')).toBeEnabled()
  expect(screen.getByRole('button', { name: '+ Add section' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Rename Design' })).toBeEnabled()
  // Archive and settings belong to the admin.
  expect(screen.queryByRole('button', { name: 'Archive Order glazing' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Board settings' })).not.toBeInTheDocument()
})

test('an editor without section permission keeps item controls only', async () => {
  setRole('editor', { editorsCanManageSections: false })
  await openWorkspace()
  expect(screen.getByRole('button', { name: '+ Add item' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: '+ Add section' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Rename Design' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Move Design section up' })).not.toBeInTheDocument()
})

test('an editor allowed to manage statuses sees only the status list in settings', async () => {
  const user = userEvent.setup()
  setRole('editor', { editorsCanManageStatuses: true })
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  expect(within(dialog).getByRole('heading', { name: 'Statuses' })).toBeInTheDocument()
  expect(within(dialog).queryByLabelText('Board name')).not.toBeInTheDocument()
  expect(within(dialog).queryByRole('heading', { name: 'Member roles' })).not.toBeInTheDocument()
  expect(within(dialog).queryByRole('button', { name: 'Archive board' })).not.toBeInTheDocument()
  expect(requests('GET /settings')).toHaveLength(0)
  expect(requests('GET /members')).toHaveLength(0)
})

test('a refusal from the server is shown when the screen is out of date', async () => {
  const user = userEvent.setup()
  setRole('editor')
  await openWorkspace()
  // An admin demoted this user after the page loaded.
  failures['POST /items'] = Response.json(
    { detail: "Viewers can't change action items on this board." },
    { status: 403 },
  )
  await user.type(screen.getByLabelText('New action item in Design'), 'Late change{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent(
    "Viewers can't change action items on this board.",
  )
  expect(screen.getByLabelText('New action item in Design')).toHaveValue('Late change')
})

// -- admin -----------------------------------------------------------------

test('an admin opens settings by keyboard and saves name and editor permissions', async () => {
  const user = userEvent.setup()
  const onBoardRenamed = vi.fn()
  await openWorkspace({ onBoardRenamed })

  expect(screen.getByRole('button', { name: 'Archive Order glazing' })).toBeInTheDocument()
  screen.getByRole('button', { name: 'Board settings' }).focus()
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  const name = await within(dialog).findByLabelText('Board name')
  expect(name).toHaveValue('Sample Office Renovation')
  // Sample boards have no Egnyte folder field.
  expect(within(dialog).queryByLabelText('Egnyte folder link')).not.toBeInTheDocument()

  await user.clear(name)
  await user.type(name, 'Office Renovation')
  const sections = within(dialog).getByRole('checkbox', { name: /Editors can add, rename/ })
  const statusesBox = within(dialog).getByRole('checkbox', { name: /Editors can change the board's status list/ })
  expect(sections).toBeChecked()
  expect(statusesBox).not.toBeChecked()
  sections.focus()
  await user.keyboard(' ')
  statusesBox.focus()
  await user.keyboard(' ')
  await user.click(within(dialog).getByRole('button', { name: 'Save settings' }))

  expect(await within(dialog).findByText('Board settings saved.')).toBeInTheDocument()
  expect(JSON.parse(String(requests('PATCH /settings')[0][1]!.body))).toEqual({
    name: 'Office Renovation',
    editorsCanManageSections: false,
    editorsCanManageStatuses: true,
  })
  expect(onBoardRenamed).toHaveBeenCalledWith('Office Renovation')
  // The user's own access is re-read after a permission change.
  await waitFor(() => expect(requests('GET /access').length).toBe(2))
})

test('a blank board name is refused before saving', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  const name = await within(dialog).findByLabelText('Board name')
  await user.clear(name)
  await user.type(name, '   ')
  await user.click(within(dialog).getByRole('button', { name: 'Save settings' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Board name is required.')
  expect(requests('PATCH /settings')).toHaveLength(0)
})

test('a failed settings save keeps the draft and offers retry', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  const name = await within(dialog).findByLabelText('Board name')
  await user.clear(name)
  await user.type(name, 'Draft name')
  failures['PATCH /settings'] = 'offline'
  await user.click(within(dialog).getByRole('button', { name: 'Save settings' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent("The server can't be reached")
  expect(name).toHaveValue('Draft name')
  await user.click(within(dialog).getByRole('button', { name: 'Retry save' }))
  expect(await within(dialog).findByText('Board settings saved.')).toBeInTheDocument()
  expect(settings.name).toBe('Draft name')
})

test('settings that fail to load can be retried', async () => {
  const user = userEvent.setup()
  failures['GET /members'] = Response.json({}, { status: 500 })
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('error 500')
  await user.click(within(dialog).getByRole('button', { name: 'Retry loading settings' }))
  expect(await within(dialog).findByRole('combobox', { name: 'Role for Mike Chen' })).toBeInTheDocument()
})

test('an admin edits the status list with the keyboard and saves it', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  await within(dialog).findByLabelText('Board name')

  // Duplicate names are refused locally.
  const input = within(dialog).getByLabelText('New status')
  await user.type(input, 'open{Enter}')
  expect(within(dialog).getByRole('alert')).toHaveTextContent('open is already on the list.')
  await user.clear(input)
  await user.type(input, 'On Hold{Enter}')
  within(dialog).getByRole('button', { name: 'Move On Hold up' }).focus()
  await user.keyboard('{Enter}')
  // Focus follows the moved status.
  expect(within(dialog).getByRole('button', { name: 'Move On Hold up' })).toHaveFocus()
  await user.click(within(dialog).getByRole('button', { name: 'Remove In Progress' }))
  await user.click(within(dialog).getByRole('button', { name: 'Save statuses' }))

  expect(await within(dialog).findByText('Statuses saved.')).toBeInTheDocument()
  expect(statuses).toEqual(['Open', 'On Hold', 'Complete'])
})

test('a status list the server refuses keeps the draft and shows why', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  await within(dialog).findByLabelText('Board name')
  await user.click(within(dialog).getByRole('button', { name: 'Remove Open' }))
  failures['PUT /statuses'] = Response.json(
    { detail: 'Open is still used by items on this board. Change those items first.' },
    { status: 422 },
  )
  await user.click(within(dialog).getByRole('button', { name: 'Save statuses' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Open is still used')
  expect(within(dialog).queryByRole('button', { name: 'Remove Open' })).not.toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Undo changes' }))
  expect(within(dialog).getByRole('button', { name: 'Remove Open' })).toBeInTheDocument()
})

test('an admin changes a member role with the keyboard, with retry on failure', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  const select = await within(dialog).findByRole('combobox', { name: 'Role for Mike Chen' })
  expect(select).toHaveValue('viewer')
  expect(within(dialog).getByText('Sarah Lee (you)')).toBeInTheDocument()
  const save = within(dialog).getByRole('button', { name: 'Save role for Mike Chen' })
  expect(save).toBeDisabled()

  await user.selectOptions(select, 'editor')
  failures['PUT /members/user-3'] = Response.json(
    { detail: 'A board needs at least one admin.' },
    { status: 422 },
  )
  save.focus()
  await user.keyboard('{Enter}')
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('at least one admin')
  expect(select).toHaveValue('editor')
  await user.click(within(dialog).getByRole('button', { name: 'Save role for Mike Chen' }))
  expect(await within(dialog).findByText('Mike Chen is now editor.')).toBeInTheDocument()
  expect(members.find((m) => m.userId === 'user-3')?.role).toBe('editor')
})

test('an admin archives the board only after confirming', async () => {
  const user = userEvent.setup()
  const onBoardArchived = vi.fn()
  await openWorkspace({ onBoardArchived })
  await user.click(screen.getByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  const archive = await within(dialog).findByRole('button', { name: 'Archive board' })
  expect(archive).toBeDisabled()

  failures['POST /archive'] = Response.json({ detail: 'Archive failed.' }, { status: 500 })
  await user.click(within(dialog).getByRole('checkbox', { name: /no longer be able to open/ }))
  await user.click(archive)
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Archive failed.')
  expect(onBoardArchived).not.toHaveBeenCalled()

  await user.click(archive)
  await waitFor(() => expect(onBoardArchived).toHaveBeenCalledTimes(1))
})

// -- loading ---------------------------------------------------------------

test('if the role cannot be loaded the workspace offers retry instead of guessing', async () => {
  const user = userEvent.setup()
  failures['GET /access'] = 'offline'
  render(<BoardWorkspace boardId="project-1" userId="user-1"  />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load this board workspace')
  expect(screen.queryByRole('button', { name: '+ Add item' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry loading workspace' }))
  expect(await screen.findByText('Your role: Admin')).toBeInTheDocument()
})
