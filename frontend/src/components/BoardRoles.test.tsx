// Board roles in the screen: each role sees only the controls it may use,
// controls work from the keyboard, and empty, invalid, load-failure,
// save-failure and connection states are explained. Mock data only.
import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BoardWorkspace from './BoardWorkspace'
import BoardPage from './BoardPage'
import type { ActionItem } from '../services/actionItemService'
import type {
  BoardMemberRole,
  BoardPermissions,
  BoardRole,
} from '../services/boardRoleService'

const ADMIN: BoardPermissions = {
  canEditItems: true,
  canManageSections: true,
  canManageStatuses: true,
  canManageSettings: true,
  canManageMembers: true,
  canArchive: true,
}
const EDITOR: BoardPermissions = {
  ...ADMIN,
  canManageSections: false,
  canManageStatuses: false,
  canManageSettings: false,
  canManageMembers: false,
  canArchive: false,
}
const VIEWER: BoardPermissions = { ...EDITOR, canEditItems: false }
const BY_ROLE: Record<BoardRole, BoardPermissions> = {
  admin: ADMIN,
  editor: EDITOR,
  viewer: VIEWER,
}

const seedItem: ActionItem = {
  id: 1,
  title: 'Confirm equipment',
  section: 'General',
  owners: [],
  target: 'Before job walk',
  hardDate: null,
  status: 'Open',
  priority: 'High',
  attention: false,
}

type Failure = 'network' | { status: number; body?: unknown }

let items: ActionItem[]
let statuses: string[]
let members: BoardMemberRole[]
let settings: { name: string; egnyteFolderUrl: string | null }
let role: BoardRole
// One-time failures by "METHOD suffix", e.g. "PATCH /settings".
let failures: Record<string, Failure>
let fetchMock: ReturnType<typeof vi.fn>

function respond(key: string, ok: () => Response): Response {
  const failure = failures[key]
  if (!failure) return ok()
  delete failures[key]
  if (failure === 'network') throw new TypeError('Failed to fetch')
  return Response.json(failure.body ?? {}, { status: failure.status })
}

beforeEach(() => {
  items = [structuredClone(seedItem)]
  statuses = ['Open', 'In Progress', 'Complete']
  members = [
    { userId: 'user-1', name: 'John Smith', role: 'admin' },
    { userId: 'user-2', name: 'Sarah Lee', role: 'editor' },
    { userId: 'user-3', name: 'Mike Chen', role: 'viewer' },
  ]
  settings = { name: 'Roles board', egnyteFolderUrl: 'https://example.test/f' }
  role = 'admin'
  failures = {}
  for (const name of ['showModal', 'close'] as const)
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        if (name === 'showModal') this.setAttribute('open', '')
        else this.removeAttribute('open')
      },
    })

  fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    const data = init?.body ? JSON.parse(String(init.body)) : null
    const suffix = path.replace('/api/boards/b1', '')
    const key = `${method} ${suffix}`
    if (path === '/api/priorities')
      return Response.json([
        { name: 'High', rank: 1 },
        { name: 'Low', rank: 3 },
      ])
    if (path === '/api/companies') return Response.json([])
    if (key === 'GET ')
      return respond(key, () =>
        Response.json({ id: 'b1', name: settings.name, type: 'Team', openItemCount: 1 }),
      )
    if (key === 'GET /permissions')
      return respond(key, () =>
        Response.json({
          boardId: 'b1',
          userId: 'user-1',
          role,
          permissions: BY_ROLE[role],
          permissionSettings: {
            editorsCanManageSections: false,
            editorsCanManageStatuses: false,
          },
        }),
      )
    if (key === 'GET /items') return Response.json(items)
    if (key === 'GET /sections') return Response.json([{ id: 's1', name: 'General' }])
    if (key === 'GET /statuses') return Response.json(statuses)
    if (key === 'POST /items')
      return respond(key, () => {
        const item = { ...seedItem, id: items.length + 1, ...data }
        items.push(item)
        return Response.json(item, { status: 201 })
      })
    if (key === 'GET /settings')
      return respond(key, () =>
        Response.json({
          ...settings,
          permissionSettings: {
            editorsCanManageSections: false,
            editorsCanManageStatuses: false,
          },
          permissionSettingsLocked: true,
        }),
      )
    if (key === 'PATCH /settings')
      return respond(key, () => {
        settings = { ...settings, ...data }
        return Response.json({
          ...settings,
          permissionSettings: {
            editorsCanManageSections: false,
            editorsCanManageStatuses: false,
          },
          permissionSettingsLocked: true,
        })
      })
    if (key === 'PUT /statuses')
      return respond(key, () => {
        statuses = data.statuses
        return Response.json(statuses)
      })
    if (key === 'GET /members') return respond(key, () => Response.json(members))
    if (method === 'PUT' && suffix.startsWith('/members/')) {
      const userId = suffix.split('/').pop()!
      return respond('PUT /members', () => {
        members = members.map((m) => (m.userId === userId ? { ...m, role: data.role } : m))
        return Response.json(members.find((m) => m.userId === userId))
      })
    }
    if (key === 'POST /archive')
      return respond(key, () => Response.json({ id: 'b1', isArchived: true }))
    return Response.json({}, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
})

function calls(method: string, suffix: string) {
  return fetchMock.mock.calls.filter(
    ([path, init]) =>
      String(path) === `/api/boards/b1${suffix}` && (init?.method ?? 'GET') === method,
  )
}

async function renderWorkspace(
  permissions: BoardPermissions,
  callbacks: Partial<{
    onBoardRenamed: (name: string) => void
    onBoardArchived: () => void
    onAccessChanged: () => void
  }> = {},
) {
  render(
    <BoardWorkspace
      boardId="b1"
      currentUserId="user-1"
      permissions={permissions}
      {...callbacks}
    />,
  )
  await screen.findByRole('region', { name: 'General section' })
}

async function openSettingsWithKeyboard() {
  const user = userEvent.setup()
  const button = screen.getByRole('button', { name: 'Board settings' })
  button.focus()
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  return { user, dialog }
}

// ---- Role-aware controls ----------------------------------------------------

test('viewer sees values but no controls that change the board', async () => {
  await renderWorkspace(VIEWER)

  expect(screen.getByText('View only. Your role on this board cannot change items.')).toBeTruthy()
  expect(screen.getByText('Confirm equipment')).toBeTruthy()
  for (const name of [
    '+ Add item',
    '+ Add section',
    'Board settings',
    'Rename General',
    'Move Confirm equipment',
    'Archive Confirm equipment',
    'Edit title for Confirm equipment',
    'Edit priority for Confirm equipment',
  ])
    expect(screen.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByRole('textbox', { name: 'New action item in General' })).toBeNull()
  expect(
    (screen.getByRole('checkbox', { name: 'Attention for Confirm equipment' }) as HTMLInputElement)
      .disabled,
  ).toBe(true)
  // Reading stays available.
  expect(screen.getByRole('button', { name: 'View history for Confirm equipment' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Archived items' })).toBeTruthy()
})

test('viewer empty board does not invite adding items', async () => {
  items = []
  await renderWorkspace(VIEWER)
  expect(screen.getByText('No action items on this board yet.')).toBeTruthy()
  expect(screen.getByText('No items in this section.')).toBeTruthy()
})

test('editor can add and edit items but not manage sections, settings or archive', async () => {
  await renderWorkspace(EDITOR)

  expect(screen.getByRole('button', { name: '+ Add item' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Edit title for Confirm equipment' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Move Confirm equipment' })).toBeTruthy()
  for (const name of [
    '+ Add section',
    'Rename General',
    'Move General section up',
    'Board settings',
    'Archive Confirm equipment',
  ])
    expect(screen.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByText(/View only/)).toBeNull()
})

test('editor adds an item with the keyboard', async () => {
  const user = userEvent.setup()
  await renderWorkspace(EDITOR)
  const input = screen.getByRole('textbox', { name: 'New action item in General' })
  input.focus()
  await user.keyboard('Order lift{Enter}')
  expect(await screen.findByText('Order lift')).toBeTruthy()
  expect(calls('POST', '/items')).toHaveLength(1)
})

test('a server refusal is shown when the role changed after the page loaded', async () => {
  const user = userEvent.setup()
  failures['POST /items'] = {
    status: 403,
    body: { detail: 'Viewers cannot change action items on this board.' },
  }
  await renderWorkspace(EDITOR)
  await user.type(
    screen.getByRole('textbox', { name: 'New action item in General' }),
    'Stale role{Enter}',
  )
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Viewers cannot change action items on this board.',
  )
  expect(items).toHaveLength(1)
})

test('admin sees every control, including board settings', async () => {
  await renderWorkspace(ADMIN)
  for (const name of [
    '+ Add item',
    '+ Add section',
    'Rename General',
    'Board settings',
    'Archive Confirm equipment',
  ])
    expect(screen.getByRole('button', { name })).toBeTruthy()
})

// ---- Settings dialog: load ------------------------------------------------

test('settings load failure offers a retry', async () => {
  failures['GET /settings'] = { status: 500 }
  await renderWorkspace(ADMIN)
  const { user, dialog } = await openSettingsWithKeyboard()

  expect((await within(dialog).findByRole('alert')).textContent).toContain('error 500')
  await user.click(within(dialog).getByRole('button', { name: 'Retry loading settings' }))
  expect(await within(dialog).findByRole('textbox', { name: 'Board name' })).toBeTruthy()
})

test('settings connection failure is explained', async () => {
  failures['GET /members'] = 'network'
  await renderWorkspace(ADMIN)
  const { dialog } = await openSettingsWithKeyboard()
  expect((await within(dialog).findByRole('alert')).textContent).toBe(
    'The server cannot be reached. Check your connection and try again.',
  )
})

// ---- Settings dialog: general ------------------------------------------------

test('board name is required before anything is sent', async () => {
  await renderWorkspace(ADMIN)
  const { user, dialog } = await openSettingsWithKeyboard()
  const name = await within(dialog).findByRole('textbox', { name: 'Board name' })
  await user.clear(name)
  await user.type(name, '   {Enter}')
  expect(within(dialog).getByText('Board name is required.')).toBeTruthy()
  expect(name.getAttribute('aria-invalid')).toBe('true')
  expect(calls('PATCH', '/settings')).toHaveLength(0)
})

test('server field errors and save failures keep the entry for another try', async () => {
  const onBoardRenamed = vi.fn()
  await renderWorkspace(ADMIN, { onBoardRenamed })
  const { user, dialog } = await openSettingsWithKeyboard()
  const egnyte = await within(dialog).findByRole('textbox', { name: 'Egnyte folder link' })

  failures['PATCH /settings'] = {
    status: 422,
    body: { errors: { egnyteFolderUrl: 'Egnyte folder link must be a full http or https link.' } },
  }
  await user.clear(egnyte)
  await user.type(egnyte, 'ftp://x{Enter}')
  expect(
    await within(dialog).findByText('Egnyte folder link must be a full http or https link.'),
  ).toBeTruthy()

  const name = within(dialog).getByRole('textbox', { name: 'Board name' })
  await user.clear(egnyte)
  await user.type(egnyte, 'https://example.test/new')
  failures['PATCH /settings'] = { status: 500 }
  await user.clear(name)
  await user.type(name, 'Renamed{Enter}')
  expect((await within(dialog).findByRole('alert')).textContent).toContain('error 500')
  expect((name as HTMLInputElement).value).toBe('Renamed')
  expect(onBoardRenamed).not.toHaveBeenCalled()

  await user.keyboard('{Enter}')
  await waitFor(() => expect(onBoardRenamed).toHaveBeenCalledWith('Renamed'))
  expect(settings.name).toBe('Renamed')
})

// ---- Settings dialog: statuses --------------------------------------------

test('admin edits the status list with the keyboard', async () => {
  await renderWorkspace(ADMIN)
  const { user, dialog } = await openSettingsWithKeyboard()
  await within(dialog).findByRole('textbox', { name: 'Status 1' })

  within(dialog).getByRole('button', { name: '+ Add status' }).focus()
  await user.keyboard('{Enter}')
  await waitFor(() =>
    expect(document.activeElement).toBe(within(dialog).getByRole('textbox', { name: 'Status 4' })),
  )
  await user.keyboard('Blocked')
  within(dialog).getByRole('button', { name: 'Move Blocked up' }).focus()
  await user.keyboard('{Enter}')
  within(dialog).getByRole('button', { name: 'Save statuses' }).focus()
  await user.keyboard('{Enter}')

  await waitFor(() => expect(calls('PUT', '/statuses')).toHaveLength(1))
  expect(JSON.parse(String(calls('PUT', '/statuses')[0][1]!.body))).toEqual({
    statuses: ['Open', 'In Progress', 'Blocked', 'Complete'],
  })
})

test('invalid status lists are explained and not sent', async () => {
  await renderWorkspace(ADMIN)
  const { user, dialog } = await openSettingsWithKeyboard()
  const second = await within(dialog).findByRole('textbox', { name: 'Status 2' })

  await user.clear(second)
  await user.type(second, 'open{Enter}')
  expect((await within(dialog).findByRole('alert')).textContent).toBe(
    'Each status can appear only once.',
  )
  await user.clear(second)
  await user.keyboard('{Enter}')
  expect(within(dialog).getByRole('alert').textContent).toBe('Status names cannot be blank.')

  for (const label of ['Remove status 2', 'Remove Open', 'Remove Complete'])
    await user.click(within(dialog).getByRole('button', { name: label }))
  expect(within(dialog).getByText('No statuses. Add at least one before saving.')).toBeTruthy()
  await user.click(within(dialog).getByRole('button', { name: 'Save statuses' }))
  expect(within(dialog).getByRole('alert').textContent).toBe(
    'Keep at least one status on the board.',
  )
  expect(calls('PUT', '/statuses')).toHaveLength(0)
})

test('the server refusing to remove an in-use status is shown', async () => {
  failures['PUT /statuses'] = {
    status: 422,
    body: { errors: { statuses: 'Move items off these statuses before removing them: Open.' } },
  }
  await renderWorkspace(ADMIN)
  const { user, dialog } = await openSettingsWithKeyboard()
  await user.click(await within(dialog).findByRole('button', { name: 'Remove Open' }))
  await user.click(within(dialog).getByRole('button', { name: 'Save statuses' }))
  expect((await within(dialog).findByRole('alert')).textContent).toBe(
    'Move items off these statuses before removing them: Open.',
  )
})

// ---- Settings dialog: members ---------------------------------------------

test('admin changes a member role; a refused change keeps the saved role', async () => {
  await renderWorkspace(ADMIN)
  const { user, dialog } = await openSettingsWithKeyboard()
  const sarah = (await within(dialog).findByRole('combobox', {
    name: 'Role for Sarah Lee',
  })) as HTMLSelectElement

  await user.selectOptions(sarah, 'viewer')
  await waitFor(() => expect(members[1].role).toBe('viewer'))
  expect(sarah.value).toBe('viewer')

  failures['PUT /members'] = {
    status: 422,
    body: { errors: { role: 'A board needs at least one admin.' } },
  }
  const john = within(dialog).getByRole('combobox', { name: 'Role for John Smith' }) as HTMLSelectElement
  await user.selectOptions(john, 'editor')
  expect((await within(dialog).findByRole('alert')).textContent).toBe(
    'John Smith: A board needs at least one admin.',
  )
  expect(john.value).toBe('admin')
})

test('changing your own role reloads your access', async () => {
  const onAccessChanged = vi.fn()
  members.push({ userId: 'user-4', name: 'Second Admin', role: 'admin' })
  await renderWorkspace(ADMIN, { onAccessChanged })
  const { user, dialog } = await openSettingsWithKeyboard()
  await user.selectOptions(
    await within(dialog).findByRole('combobox', { name: 'Role for John Smith' }),
    'editor',
  )
  await waitFor(() => expect(onAccessChanged).toHaveBeenCalledTimes(1))
})

test('member list has an empty state', async () => {
  members = []
  await renderWorkspace(ADMIN)
  const { dialog } = await openSettingsWithKeyboard()
  expect(await within(dialog).findByText('No members can sign in to this board yet.')).toBeTruthy()
})

test('editor section and status permissions are shown off and locked', async () => {
  await renderWorkspace(ADMIN)
  const { dialog } = await openSettingsWithKeyboard()
  for (const name of [
    'Editors can add, rename and reorder sections',
    'Editors can change the status list',
  ]) {
    const box = (await within(dialog).findByRole('checkbox', { name })) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.disabled).toBe(true)
  }
  expect(within(dialog).getByText('Awaiting a decision. These stay off for now.')).toBeTruthy()
})

// ---- Settings dialog: archive ---------------------------------------------

test('archiving the board asks first and recovers from a failure', async () => {
  const onBoardArchived = vi.fn()
  await renderWorkspace(ADMIN, { onBoardArchived })
  const { user, dialog } = await openSettingsWithKeyboard()

  await user.click(await within(dialog).findByRole('button', { name: 'Archive board…' }))
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(calls('POST', '/archive')).toHaveLength(0)

  await user.click(within(dialog).getByRole('button', { name: 'Archive board…' }))
  failures['POST /archive'] = 'network'
  const confirm = within(dialog).getByRole('button', { name: 'Archive board' })
  expect(document.activeElement).toBe(confirm)
  await user.keyboard('{Enter}')
  expect((await within(dialog).findByRole('alert')).textContent).toBe(
    'The server cannot be reached. Check your connection and try again.',
  )
  expect(onBoardArchived).not.toHaveBeenCalled()

  await user.click(within(dialog).getByRole('button', { name: 'Archive board' }))
  await waitFor(() => expect(onBoardArchived).toHaveBeenCalledTimes(1))
})

// ---- Board page: role loading ------------------------------------------------

test('board page shows the role and the matching controls', async () => {
  role = 'editor'
  render(<BoardPage boardId="b1" onOpened={() => {}} />)
  expect(await screen.findByText('Your role: Editor')).toBeTruthy()
  expect(await screen.findByRole('button', { name: '+ Add item' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Board settings' })).toBeNull()
})

test('if the role cannot load, the board opens read-only with a retry', async () => {
  failures['GET /permissions'] = 'network'
  render(<BoardPage boardId="b1" onOpened={() => {}} />)

  expect((await screen.findByRole('alert')).textContent).toContain(
    'Unable to load your role for this board.',
  )
  await screen.findByRole('region', { name: 'General section' })
  expect(screen.queryByRole('button', { name: '+ Add item' })).toBeNull()
  expect(screen.getByText(/View only/)).toBeTruthy()

  await userEvent.setup().click(screen.getByRole('button', { name: 'Retry loading role' }))
  expect(await screen.findByText('Your role: Admin')).toBeTruthy()
  expect(await screen.findByRole('button', { name: 'Board settings' })).toBeTruthy()
  expect(screen.queryByText(/Unable to load your role/)).toBeNull()
})

test('archiving from the board page replaces the board with a notice', async () => {
  const user = userEvent.setup()
  render(<BoardPage boardId="b1" onOpened={() => {}} />)
  await user.click(await screen.findByRole('button', { name: 'Board settings' }))
  const dialog = await screen.findByRole('dialog', { name: 'Board settings' })
  await user.click(await within(dialog).findByRole('button', { name: 'Archive board…' }))
  await user.click(within(dialog).getByRole('button', { name: 'Archive board' }))
  expect(await screen.findByText('Board archived. Members will no longer see it.')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Back to boards' })).toBeTruthy()
})
