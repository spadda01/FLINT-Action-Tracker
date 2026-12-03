import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BoardWorkspace from './BoardWorkspace'
import type { Board } from '../boards'
import type { ActionItem } from '../services/actionItemService'
import { accessFor } from '../test/boardAccess'

const availableBoards: Board[] = [
  { id: 'project-1', name: 'Sample Project', type: 'Project', openItemCount: 5 },
  { id: 'project-2', name: 'Sample Office Renovation', type: 'Project', openItemCount: 12 },
  { id: 'team-1', name: 'Sample A&E Team', type: 'Team', openItemCount: 8 },
]

const seed: ActionItem[] = [
  {
    id: 1,
    title: 'Confirm equipment',
    section: 'Procurement',
    owners: [{ name: 'Jim', isExternal: true }],
    target: 'Before job walk',
    hardDate: null,
    status: 'Open',
    priority: 'High',
    attention: true,
  },
  {
    id: 2,
    title: 'Share notes',
    section: 'Coordination',
    owners: [],
    target: { type: 'date', value: '2026-11-08' },
    hardDate: null,
    status: 'Not Started',
    priority: 'Low',
    attention: false,
  },
]
let items: ActionItem[]
let sections: { id: string; name: string }[]
let failPatch: boolean
let failStatus: boolean
let failMove: boolean
let failArchive: boolean
let failRestore: boolean
let failArchivedLoad: boolean
let canRestore: boolean
let archivedItems: {
  item: ActionItem
  reason: string
  archivedBy: string
  archivedAt: string
}[]
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  localStorage.clear()
  items = structuredClone(seed)
  sections = [
    { id: 's1', name: 'Procurement' },
    { id: 's2', name: 'Coordination' },
  ]
  failPatch = false
  failStatus = false
  failMove = false
  failArchive = false
  failRestore = false
  failArchivedLoad = false
  canRestore = true
  archivedItems = []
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
    const data = init?.body ? JSON.parse(String(init.body)) : null
    if (path === '/api/priorities')
      return Response.json([
        { name: 'Urgent', rank: 0 },
        { name: 'High', rank: 1 },
        { name: 'Medium', rank: 2 },
        { name: 'Low', rank: 3 },
      ])
    if (path.endsWith('/access')) return Response.json(accessFor('admin'))
    if (path.endsWith('/statuses'))
      return Response.json([
        'Open',
        'Not Started',
        'In Progress',
        'Scheduled',
        'Outstanding',
        'Complete',
      ])
    if (path.endsWith('/sections') && init?.method === 'POST') {
      const section = { id: 's' + (sections.length + 1), name: data.name }
      sections.push(section)
      return Response.json(section, { status: 201 })
    }
    if (path.endsWith('/sections')) return Response.json(sections)
    if (path.endsWith('/sections/order')) {
      sections = data.sectionIds.map((id: string) =>
        sections.find((s) => s.id === id)!,
      )
      return Response.json(sections)
    }
    if (path.endsWith('/items') && init?.method === 'POST') {
      const item: ActionItem = {
        ...seed[0],
        id: items.length + 1,
        title: data.title,
        section: data.section ?? 'General',
        owners: [],
        target: '',
        hardDate: null,
        status: 'Open',
        priority: 'Medium',
        attention: false,
        ...data,
      }
      items.push(item)
      return Response.json(item, { status: 201 })
    }
    if (path.endsWith('/items/archived')) {
      if (failArchivedLoad) {
        failArchivedLoad = false
        return Response.json({ detail: 'Archive list unavailable.' }, { status: 503 })
      }
      return Response.json({ archivedItems, canRestore })
    }
    if (path.endsWith('/items')) return Response.json(items)
    const id = Number(path.match(/\/items\/(\d+)/)?.[1])
    if (path.endsWith('/restore')) {
      if (failRestore) return Response.json({ detail: 'Restore failed.' }, { status: 500 })
      const record = archivedItems.find((current) => current.item.id === id)
      if (!record) return Response.json({}, { status: 404 })
      archivedItems = archivedItems.filter((current) => current.item.id !== id)
      items.push(record.item)
      return Response.json(record.item)
    }
    const item = items.find((i) => i.id === id)
    if (!item) return Response.json({}, { status: 404 })
    if (path.endsWith('/archive')) {
      if (failArchive) return Response.json({ detail: 'Archive failed.' }, { status: 500 })
      archivedItems.push({
        item: structuredClone(item),
        reason: data.reason,
        archivedBy: 'user-1',
        archivedAt: '2026-11-13T10:00:00Z',
      })
      items = items.filter((current) => current.id !== id)
      return Response.json(item)
    }
    if (path.endsWith('/status')) {
      if (failStatus) return Response.json({}, { status: 500 })
      item.status = data.status
      return Response.json({
        item: {
          id: item.id,
          boardId: 'project-1',
          title: item.title,
          status: item.status,
        },
        change: null,
      })
    }
    if (path.endsWith('/move')) {
      if (failMove) return Response.json({}, { status: 500 })
      item.section = sections.find((s) => s.id === data.sectionId)!.name
      items = items.filter((i) => i.id !== id)
      const index =
        data.beforeItemId === null
          ? items.length
          : items.findIndex((i) => i.id === data.beforeItemId)
      items.splice(index, 0, item)
      return Response.json(items)
    }
    if (init?.method === 'PATCH') {
      if (failPatch) return Response.json({}, { status: 500 })
      Object.assign(item, data)
      return Response.json(item)
    }
    return Response.json({}, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
})

async function openWorkspace() {
  render(<BoardWorkspace userId="user-1" boardId="project-1" />)
  await screen.findByRole('button', {
    name: 'Edit title for Confirm equipment',
  })
}

test('stores applied filters separately for each board and user', async () => {
  const user = userEvent.setup()
  const firstRender = render(
    <BoardWorkspace
      boardId="project-1"
      userId="user-1"
      boards={availableBoards}
      onSelectBoard={vi.fn()}
    />,
  )
  await screen.findByRole('button', { name: 'Edit title for Confirm equipment' })

  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByLabelText('Attention items only'))
  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(
    screen.queryByRole('button', { name: 'Edit title for Share notes' }),
  ).not.toBeInTheDocument()

  firstRender.unmount()
  const anotherBoard = render(
    <BoardWorkspace
      boardId="project-2"
      userId="user-1"
      boards={availableBoards}
      onSelectBoard={vi.fn()}
    />,
  )
  expect(
    await screen.findByRole('button', { name: 'Edit title for Share notes' }),
  ).toBeInTheDocument()

  anotherBoard.unmount()
  const anotherUser = render(
    <BoardWorkspace
      boardId="project-1"
      userId="user-2"
      boards={availableBoards}
      onSelectBoard={vi.fn()}
    />,
  )
  expect(
    await screen.findByRole('button', { name: 'Edit title for Share notes' }),
  ).toBeInTheDocument()

  anotherUser.unmount()
  render(
    <BoardWorkspace
      boardId="project-1"
      userId="user-1"
      boards={availableBoards}
      onSelectBoard={vi.fn()}
    />,
  )
  await screen.findByRole('button', { name: 'Edit title for Confirm equipment' })
  expect(
    screen.queryByRole('button', { name: 'Edit title for Share notes' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Filters •' }))
  expect(screen.getByLabelText('Attention items only')).toBeChecked()
})

function itemRow(title = 'Confirm equipment') {
  return screen
    .getByRole('button', { name: `Edit title for ${title}` })
    .closest('tr')!
}

test.each(['project-1', 'team-1'])(
  'remembers keyboard-operated section choices for each user and board on %s',
  async (boardId) => {
    const user = userEvent.setup()
    async function open(userId: string, id = boardId) {
      const view = render(<BoardWorkspace userId={userId} boardId={id} />)
      const toggle = await screen.findByRole('button', { name: 'Procurement' })
      return { ...view, toggle }
    }

    const original = await open('user-1')
    expect(original.toggle).toHaveAccessibleDescription('1 of 1 item · 1 flagged for attention')
    original.toggle.focus()
    await user.keyboard('{Enter}')
    expect(original.toggle).toHaveAttribute('aria-expanded', 'false')
    expect(original.toggle).toHaveFocus()
    expect(screen.queryByRole('table', { name: 'Procurement action items' })).toBeNull()
    expect(screen.getByRole('table', { name: 'Coordination action items' })).toBeVisible()
    original.unmount()

    const otherUser = await open('user-2')
    expect(otherUser.toggle).toHaveAttribute('aria-expanded', 'true')
    otherUser.unmount()

    const otherBoard = await open('user-1', boardId === 'project-1' ? 'team-1' : 'project-1')
    expect(otherBoard.toggle).toHaveAttribute('aria-expanded', 'true')
    otherBoard.unmount()

    const reopened = await open('user-1')
    expect(reopened.toggle).toHaveAttribute('aria-expanded', 'false')
    reopened.toggle.focus()
    await user.keyboard(' ')
    expect(reopened.toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('table', { name: 'Procurement action items' })).toBeVisible()
    reopened.unmount()

    const expanded = await open('user-1')
    expect(expanded.toggle).toHaveAttribute('aria-expanded', 'true')
  },
)

test('keeps toggles usable when browser storage fails and clears the warning after a save', async () => {
  const user = userEvent.setup()
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('Storage is blocked')
  })
  const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage is full')
  })
  await openWorkspace()
  const toggle = screen.getByRole('button', { name: 'Procurement' })
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByText(/Section preferences could not be saved/)).toHaveAttribute('role', 'status')
  save.mockRestore()
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(screen.queryByText(/Section preferences could not be saved/)).toBeNull()
})

test('restores section preferences after a failed workspace load is retried', async () => {
  const user = userEvent.setup()
  const view = render(<BoardWorkspace userId="user-1" boardId="project-1" />)
  await screen.findByRole('button', { name: 'Procurement' })
  await user.click(screen.getByRole('button', { name: 'Procurement' }))
  view.unmount()

  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 503 }))
  render(<BoardWorkspace userId="user-1" boardId="project-1" />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading action items')
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load this board workspace')
  expect(screen.queryByRole('button', { name: 'Procurement' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Retry loading workspace' }))
  expect(await screen.findByRole('button', { name: 'Procurement' }))
    .toHaveAttribute('aria-expanded', 'false')
})

test('uses section tables, searches owners, and applies and clears filters', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  expect(screen.getAllByRole('table')).toHaveLength(2)
  expect(
    within(screen.getAllByRole('table')[0])
      .getAllByRole('columnheader')
      .map((h) => h.textContent),
  ).toEqual([
    'Move',
    'Item',
    'Owners',
    'Target',
    'Status',
    'Priority',
    'Attention',
  ])
  await user.type(
    screen.getByRole('searchbox', { name: 'Search action items' }),
    'jim',
  )
  expect(
    screen.queryByRole('button', { name: 'Edit title for Share notes' }),
  ).not.toBeInTheDocument()
  await user.clear(
    screen.getByRole('searchbox', { name: 'Search action items' }),
  )
  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByLabelText('Attention items only'))
  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(
    screen.queryByRole('button', { name: 'Edit title for Share notes' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Filters •' }))
  await user.click(screen.getByRole('button', { name: 'Clear' }))
  expect(
    screen.getByRole('button', { name: 'Edit title for Share notes' }),
  ).toBeInTheDocument()
})

test('filters by status and sorts action items by priority, status, owner, and attention', async () => {
  items.push(
    {
      ...structuredClone(seed[1]),
      id: 3,
      title: 'Staff in progress',
      section: 'Procurement',
      owners: [{ name: 'Alice', isExternal: false }],
      status: 'In Progress',
      priority: 'Low',
    },
    {
      ...structuredClone(seed[1]),
      id: 4,
      title: 'Organization complete',
      section: 'Procurement',
      owners: [{ name: 'Carol', isExternal: true, organizationId: 'org-123' }],
      status: 'Complete',
      priority: 'Urgent',
    },
    {
      ...structuredClone(seed[1]),
      id: 5,
      title: 'Unassigned open',
      section: 'Procurement',
      owners: [],
      status: 'Open',
      priority: 'Medium',
      attention: true,
    },
  )

  const user = userEvent.setup()
  await openWorkspace()
  const procurement = screen.getByRole('region', {
    name: 'Procurement section',
  })
  const titles = () =>
    within(procurement)
      .getAllByRole('button', { name: /^Edit title for / })
      .map((button) => button.getAttribute('aria-label')!.replace('Edit title for ', ''))
  async function sortBy(sort: string) {
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.selectOptions(screen.getByLabelText('Sort items'), sort)
    await user.click(screen.getByRole('button', { name: 'Apply' }))
  }

  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByLabelText('Status: Complete'))
  await user.click(screen.getByLabelText('Status: In Progress'))
  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(titles()).toEqual(['Staff in progress', 'Organization complete'])

  await user.click(screen.getByRole('button', { name: /Filters/ }))
  await user.click(screen.getByRole('button', { name: 'Clear' }))

  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByLabelText('Priority: High'))
  await user.click(screen.getByLabelText('Priority: Low'))
  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(titles()).toEqual(['Confirm equipment', 'Staff in progress'])
  await user.click(screen.getByRole('button', { name: /Filters/ }))
  await user.click(screen.getByRole('button', { name: 'Clear' }))

  await sortBy('priority')
  expect(titles()).toEqual([
    'Organization complete',
    'Confirm equipment',
    'Unassigned open',
    'Staff in progress',
  ])
  await sortBy('status')
  expect(titles()).toEqual([
    'Confirm equipment',
    'Unassigned open',
    'Staff in progress',
    'Organization complete',
  ])
  await sortBy('ownerType')
  expect(titles()).toEqual([
    'Staff in progress',
    'Confirm equipment',
    'Organization complete',
    'Unassigned open',
  ])
  await sortBy('attention')
  expect(titles()).toEqual([
    'Confirm equipment',
    'Unassigned open',
    'Staff in progress',
    'Organization complete',
  ])
})

test('selects a different board from the filter popup', async () => {
  const user = userEvent.setup()
  const onSelectBoard = vi.fn()
  render(
    <BoardWorkspace
      boardId="project-1"
      userId="user-1"
      boards={availableBoards}
      onSelectBoard={onSelectBoard}
    />,
  )
  await screen.findByRole('button', {
    name: 'Edit title for Confirm equipment',
  })

  await user.click(screen.getByRole('button', { name: 'Filters' }))
  const misc = screen.getByRole('group', { name: 'Misc' })
  expect(within(misc).getByLabelText('Attention items only')).toBeInTheDocument()
  expect(within(misc).getByLabelText('Hide completed')).toBeInTheDocument()
  const filterDialog = screen.getByRole('dialog', { name: 'Filter items' })
  expect(
    within(filterDialog)
      .getAllByRole('combobox')
      .map((select) => select.getAttribute('aria-label')),
  ).toEqual(['Board', 'Sort items'])
  expect(
    within(filterDialog)
      .getByLabelText('Sort items')
      .compareDocumentPosition(
        within(filterDialog).getByLabelText('Owner type: Staff'),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(
    screen.getByText('Choose which board\'s action items to view.'),
  ).toBeInTheDocument()
  expect(
    screen.getByText('Select one or more priorities; leave all unchecked to include every priority.'),
  ).toBeInTheDocument()
  expect(
    screen.getByText('Select one or more statuses; leave all unchecked to include every status.'),
  ).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Board'), 'team-1')

  expect(onSelectBoard).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Close Filter items' }))
  expect(onSelectBoard).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.selectOptions(screen.getByLabelText('Board'), 'team-1')
  expect(onSelectBoard).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Apply' }))

  expect(onSelectBoard).toHaveBeenCalledWith(availableBoards[2])
})

test('opens add dialog with keyboard, rejects spaces and sends every chosen field', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  screen.getByRole('button', { name: '+ Add item' }).focus()
  await user.keyboard('{Enter}')
  const dialog = screen.getByRole('dialog', { name: 'Add action item' })
  await user.type(within(dialog).getByLabelText('Item title *'), '   ')
  expect(
    within(dialog).getByRole('button', { name: 'Add item' }),
  ).toBeDisabled()
  await user.clear(within(dialog).getByLabelText('Item title *'))
  await user.type(
    within(dialog).getByLabelText('Item title *'),
    'New meeting action',
  )
  await user.selectOptions(
    within(dialog).getByLabelText('Section', { exact: true }),
    'Coordination',
  )
  await user.click(within(dialog).getByRole('button', { name: '+ Add owner' }))
  await user.type(
    within(dialog).getByLabelText('Owner 1', { exact: true }),
    'Taylor',
  )
  await user.click(within(dialog).getByLabelText('External', { exact: true }))
  await user.selectOptions(
    within(dialog).getByLabelText('Target type', { exact: true }),
    'date',
  )
  await user.type(
    within(dialog).getByLabelText('Target', { exact: true }),
    '2026-11-09',
  )
  await user.click(within(dialog).getByRole('button', { name: 'Add item' }))
  await screen.findByRole('button', {
    name: 'Edit title for New meeting action',
  })
  const saved = items.find((i) => i.title === 'New meeting action')!
  expect(saved).toMatchObject({
    section: 'Coordination',
    owners: [{ name: 'Taylor', isExternal: true }],
    status: 'Open',
    priority: 'Medium',
    target: { type: 'date', value: '2026-11-09' },
  })
})

test('suggests existing free-text external owners without changing staff or company links', async () => {
  const user = userEvent.setup()
  items[0].owners.push(
    { name: 'FLINT employee', isExternal: false, employeeId: 'E002' },
    { name: 'Vendor contact', isExternal: true, organizationId: 'CO001' },
  )

  await openWorkspace()
  await user.click(
    screen.getByRole('button', { name: 'Edit owners for Share notes' }),
  )
  await user.click(screen.getByRole('button', { name: '+ Add owner' }))

  const ownerInput = screen.getByLabelText('Owner 1 for Share notes')
  expect(screen.getByRole('checkbox', { name: 'External' })).toBeChecked()
  expect(ownerInput).toHaveAttribute('list', 'external-owner-suggestions-2')
  const suggestions = document.getElementById('external-owner-suggestions-2')
  expect(suggestions?.querySelector('option[value="Jim"]')).toBeInTheDocument()
  expect(suggestions?.querySelector('option[value="FLINT employee"]')).toBeNull()
  expect(suggestions?.querySelector('option[value="Vendor contact"]')).toBeNull()

  await user.type(ownerInput, 'Carrier')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(items[1].owners).toEqual([
      { name: 'Carrier', isExternal: true, organizationId: null },
    ]),
  )
})

test('failed target and priority saves retain draft and retry; configured levels appear', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(
    screen.getByRole('button', { name: 'Edit target for Confirm equipment' }),
  )
  const input = screen.getByLabelText('Target for Confirm equipment', {
    exact: true,
  })
  await user.clear(input)
  await user.type(input, '  Exact{Enter}target  ')
  failPatch = true
  await user.click(within(itemRow()).getByRole('button', { name: 'Save' }))
  await screen.findByRole('alert')
  expect(input).toHaveValue('  Exact\ntarget  ')
  failPatch = false
  await user.click(screen.getByRole('button', { name: 'Retry save' }))
  await screen.findByRole('button', {
    name: 'Edit target for Confirm equipment',
  })
  expect(items[0].target).toEqual({ type: 'text', value: '  Exact\ntarget  ' })
  await user.click(
    screen.getByRole('button', { name: 'Edit priority for Confirm equipment' }),
  )
  await user.selectOptions(
    screen.getByLabelText('Priority for Confirm equipment', { exact: true }),
    'Urgent',
  )
  failPatch = true
  await user.click(within(itemRow()).getByRole('button', { name: 'Save' }))
  await screen.findByRole('alert')
  expect(
    screen.getByLabelText('Priority for Confirm equipment', { exact: true }),
  ).toHaveValue('Urgent')
  failPatch = false
  await user.click(screen.getByRole('button', { name: 'Retry save' }))
  await waitFor(() => expect(items[0].priority).toBe('Urgent'))
})

test('status failure offers retry without a false success announcement', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  failStatus = true
  await user.click(
    screen.getByRole('button', {
      name: 'Change status for Confirm equipment, currently Open',
    }),
  )
  await user.click(screen.getByRole('menuitemradio', { name: 'Complete' }))
  await screen.findByRole('button', { name: 'Try again' })
  expect(
    screen.queryByText('Status changed to Complete.'),
  ).not.toBeInTheDocument()
  failStatus = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(
    await screen.findByText('Status changed to Complete.'),
  ).toBeInTheDocument()
})

test('quick entry keeps focus and creates in the chosen section with Open default', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  const input = screen.getByRole('textbox', {
    name: 'New action item in Coordination',
  })
  await user.type(input, 'First{Enter}')
  await screen.findByRole('button', { name: 'Edit title for First' })
  await waitFor(() => expect(input).toHaveFocus())
  await user.type(input, 'Second{Enter}')
  await screen.findByRole('button', { name: 'Edit title for Second' })
  expect(
    items
      .filter((i) => i.title === 'First' || i.title === 'Second')
      .map((i) => [i.section, i.status]),
  ).toEqual([
    ['Coordination', 'Open'],
    ['Coordination', 'Open'],
  ])
})

test('keyboard move dialog saves destination and preserves empty source section', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  screen.getByRole('button', { name: 'Move Confirm equipment' }).focus()
  await user.keyboard('{Enter}')
  await user.selectOptions(screen.getByLabelText('Destination section'), 's2')
  await user.click(screen.getByRole('button', { name: 'Move item' }))
  await waitFor(() =>
    expect(items.find((i) => i.id === 1)?.section).toBe('Coordination'),
  )
  expect(
    within(
      screen.getByRole('region', { name: 'Procurement section' }),
    ).getByText('No items — drag an item here or add one below.'),
  ).toBeInTheDocument()
  expect(
    within(
      screen.getByRole('region', { name: 'Coordination section' }),
    ).getByRole('button', { name: 'Edit title for Confirm equipment' }),
  ).toBeInTheDocument()
})

test('failed move leaves item in place and dialog can retry', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  failMove = true
  await user.click(
    screen.getByRole('button', { name: 'Move Confirm equipment' }),
  )
  await user.selectOptions(screen.getByLabelText('Destination section'), 's2')
  await user.click(screen.getByRole('button', { name: 'Move item' }))
  await screen.findByRole('alert')
  expect(items.find((i) => i.id === 1)?.section).toBe('Procurement')
  failMove = false
  await user.click(screen.getByRole('button', { name: 'Move item' }))
  await waitFor(() =>
    expect(items.find((i) => i.id === 1)?.section).toBe('Coordination'),
  )
})

test('attention failure rolls back, preserves a retry action, and saves on retry', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  failPatch = true
  await user.click(
    screen.getByRole('checkbox', { name: 'Attention for Confirm equipment' }),
  )
  await screen.findByRole('alert')
  expect(
    screen.getByRole('checkbox', { name: 'Attention for Confirm equipment' }),
  ).toBeChecked()
  failPatch = false
  await user.click(screen.getByRole('button', { name: 'Retry attention' }))
  await waitFor(() =>
    expect(
      screen.getByRole('checkbox', { name: 'Attention for Confirm equipment' }),
    ).not.toBeChecked(),
  )
})

test('completed items stay struck through and can be hidden from the view', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(
    screen.getByRole('button', {
      name: 'Change status for Confirm equipment, currently Open',
    }),
  )
  await user.click(screen.getByRole('menuitemradio', { name: 'Complete' }))
  expect(await screen.findByText('Status changed to Complete.')).toBeInTheDocument()
  const completedRow = itemRow()
  expect(completedRow).toHaveClass('max-complete')
  expect(
    within(completedRow).getByRole('button', {
      name: 'Edit title for Confirm equipment',
    }),
  ).toHaveClass('max-title')

  await user.click(screen.getByRole('button', { name: 'Filters' }))
  const hideCompleted = screen.getByLabelText('Hide completed')
  hideCompleted.focus()
  await user.keyboard(' ')
  expect(hideCompleted).toBeChecked()
  await user.click(screen.getByRole('button', { name: 'Apply' }))
  expect(
    screen.queryByRole('button', {
      name: 'Edit title for Confirm equipment',
    }),
  ).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Edit title for Share notes' }),
  ).toBeInTheDocument()
})

test('archives with a reason, retains the record and retries failed saves/restores', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  failArchive = true
  await user.click(
    screen.getByRole('button', { name: 'Archive Confirm equipment' }),
  )
  const reason = screen.getByLabelText('Reason for archiving')
  expect(screen.getByRole('button', { name: 'Archive item' })).toBeDisabled()
  await user.type(reason, 'Duplicate entry')
  const archiveButton = screen.getByRole('button', { name: 'Archive item' })
  archiveButton.focus()
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent('Archive failed.')
  expect(reason).toHaveValue('Duplicate entry')
  expect(screen.getByRole('button', { name: 'Edit title for Confirm equipment' })).toBeInTheDocument()

  failArchive = false
  archiveButton.focus()
  await user.keyboard('{Enter}')
  expect(
    screen.queryByRole('button', { name: 'Edit title for Confirm equipment' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  expect(
  screen.getByText('Item archived. Its history is retained.'),
).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Archived items' }))
  expect(await screen.findByText('Duplicate entry')).toBeInTheDocument()
  failRestore = true
  await user.click(screen.getByRole('button', { name: 'Restore' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Restore failed.')
  failRestore = false
  await user.click(screen.getByRole('button', { name: 'Restore' }))
  expect(
    await screen.findByRole('button', {
      name: 'Edit title for Confirm equipment',
    }),
  ).toBeInTheDocument()
})

test('non-admin users can view retained archive details but not restore', async () => {
  const user = userEvent.setup()
  canRestore = false
  archivedItems = [
    {
      item: structuredClone(seed[0]),
      reason: 'Entered on the wrong board',
      archivedBy: 'user-2',
      archivedAt: '2026-11-13T10:00:00Z',
    },
  ]
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Archived items' }))
  expect(await screen.findByText('Entered on the wrong board')).toBeInTheDocument()
  expect(screen.getByText('Only a board admin can restore archived items.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument()
})

test('empty archived state can be retried after a load failure', async () => {
  const user = userEvent.setup()
  failArchivedLoad = true
  await openWorkspace()
  await user.click(screen.getByRole('button', { name: 'Archived items' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Unable to load archived items (error 503).',
  )
  await user.click(
    screen.getByRole('button', { name: 'Retry loading archived items' }),
  )
  expect(await screen.findByText('No archived items.')).toBeInTheDocument()
})

test('disconnected archive save keeps the reason and item for retry', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  await user.click(
    screen.getByRole('button', { name: 'Archive Confirm equipment' }),
  )
  const reason = screen.getByLabelText('Reason for archiving')
  await user.type(reason, 'Wrong board')
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await user.click(screen.getByRole('button', { name: 'Archive item' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The server cannot be reached.',
  )
  expect(reason).toHaveValue('Wrong board')
  expect(
    screen.getByRole('button', { name: 'Edit title for Confirm equipment' }),
  ).toBeInTheDocument()
})

test('Tab reaches Filters and Add item; cancelled dialog does not create an item', async () => {
  const user = userEvent.setup()
  await openWorkspace()
  screen.getByRole('searchbox', { name: 'Search action items' }).focus()
  await user.tab()
  expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('button', { name: '+ Add item' })).toHaveFocus()
  await user.keyboard('{Enter}')
  const dialog = screen.getByRole('dialog', { name: 'Add action item' })
  await user.type(
    within(dialog).getByLabelText('Item title *'),
    'Cancelled item',
  )
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(items).toHaveLength(2)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '+ Add item' })).toHaveFocus()
})

test.each(['project-1', 'team-1'])(
  'shows matching items out of each section total on %s',
  async (boardId) => {
    items.push(
      {
        ...seed[0],
        id: 3,
        title: 'Inspect equipment',
        priority: 'Low',
        attention: false,
      },
      { ...seed[0], id: 4, title: 'Request quote', attention: false },
    )
    sections.push({ id: 's3', name: 'Empty section' })
    const user = userEvent.setup()
    render(<BoardWorkspace userId="user-1" boardId={boardId} />)
    const procurement = await screen.findByRole('region', {
      name: 'Procurement section',
    })
    const coordination = screen.getByRole('region', {
      name: 'Coordination section',
    })
    expect(within(procurement).getByText('3 of 3 items')).toBeInTheDocument()
    expect(within(coordination).getByText('1 of 1 item')).toBeInTheDocument()
    expect(within(procurement).getByText('1 flagged for attention')).toBeInTheDocument()
    expect(within(coordination).getByText('0 flagged for attention')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Empty section section' }))
        .getByText('0 flagged for attention'),
    ).toBeInTheDocument()
    expect(
      within(
        screen.getByRole('region', { name: 'Empty section section' }),
      ).getByText('0 of 0 items'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByLabelText('Attention items only'))
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(within(procurement).getByText('1 of 3 items')).toBeInTheDocument()
    expect(within(coordination).getByText('0 of 1 item')).toBeInTheDocument()

    const search = screen.getByRole('searchbox', {
      name: 'Search action items',
    })
    await user.type(search, 'missing')
    expect(within(procurement).getByText('0 of 3 items')).toBeInTheDocument()
    await user.clear(search)
    await user.click(screen.getByRole('button', { name: 'Filters •' }))
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await user.type(search, 'equipment')
    expect(within(procurement).getByText('2 of 3 items')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByLabelText('Priority: Low'))
    await user.selectOptions(screen.getByLabelText('Sort items'), 'target')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(within(procurement).getByText('1 of 3 items')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Clear view to move items' }),
    )
    expect(within(procurement).getByText('3 of 3 items')).toBeInTheDocument()

    await user.type(
      within(procurement).getByRole('textbox', {
        name: 'New action item in Procurement',
      }),
      'New action{Enter}',
    )
    await waitFor(() =>
      expect(within(procurement).getByText('4 of 4 items')).toBeInTheDocument(),
    )
  },
)

test('AT-147 filters board items by all three stored owner types', async () => {
  const user = userEvent.setup()

  items.push(
    {
      ...structuredClone(seed[1]),
      id: 3,
      title: 'Staff task',
      owners: [{ name: 'Alice', isExternal: false }],
    },
    {
      ...structuredClone(seed[1]),
      id: 4,
      title: 'Organization task',
      owners: [
        {
          name: 'Carol',
          isExternal: true,
          organizationId: 'org-123',
        },
      ],
    },
  )

  await openWorkspace()

  const ownerLabels: Record<string, string> = {
    staff: 'Staff',
    external: 'Free-text external',
    organization: 'Organization-backed',
  }
  async function applyOwnerFilters(...types: string[]) {
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    for (const type of types) {
      await user.click(
        screen.getByLabelText(`Owner type: ${ownerLabels[type]}`),
      )
    }
    await user.click(screen.getByRole('button', { name: 'Apply' }))
  }
  async function clearOwnerFilters() {
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Clear' }))
  }

  await applyOwnerFilters('staff')
  expect(screen.getByRole('button', {
    name: 'Edit title for Staff task',
  })).toBeInTheDocument()
  expect(screen.queryByRole('button', {
    name: 'Edit title for Confirm equipment',
  })).not.toBeInTheDocument()

  await clearOwnerFilters()
  await applyOwnerFilters('external')
  expect(screen.getByRole('button', {
    name: 'Edit title for Confirm equipment',
  })).toBeInTheDocument()
  expect(screen.queryByRole('button', {
    name: 'Edit title for Organization task',
  })).not.toBeInTheDocument()

  await clearOwnerFilters()
  await applyOwnerFilters('staff', 'external')
  expect(screen.getByRole('button', {
    name: 'Edit title for Staff task',
  })).toBeInTheDocument()
  expect(screen.getByRole('button', {
    name: 'Edit title for Confirm equipment',
  })).toBeInTheDocument()
  expect(screen.queryByRole('button', {
    name: 'Edit title for Organization task',
  })).not.toBeInTheDocument()

  await clearOwnerFilters()
  await applyOwnerFilters('organization')
  expect(screen.getByRole('button', {
    name: 'Edit title for Organization task',
  })).toBeInTheDocument()
  expect(screen.queryByRole('button', {
    name: 'Edit title for Staff task',
  })).not.toBeInTheDocument()

  await clearOwnerFilters()

  expect(screen.getByRole('button', {
    name: 'Edit title for Staff task',
  })).toBeInTheDocument()
  expect(screen.getByRole('button', {
    name: 'Edit title for Organization task',
  })).toBeInTheDocument()
})

test('AT-147 combines owner type with priority and attention filters', async () => {
  const user = userEvent.setup()

  items.push({
    ...structuredClone(seed[1]),
    id: 3,
    title: 'Other external task',
    owners: [{ name: 'David', isExternal: true }],
    priority: 'Low',
    attention: false,
  })

  await openWorkspace()

  await user.click(screen.getByRole('button', { name: 'Filters' }))

  await user.click(screen.getByLabelText('Owner type: Free-text external'))

  await user.click(screen.getByLabelText('Priority: High'))

  await user.click(screen.getByLabelText('Attention items only'))
  await user.click(screen.getByRole('button', { name: 'Apply' }))

  expect(screen.getByRole('button', {
    name: 'Edit title for Confirm equipment',
  })).toBeInTheDocument()

  expect(screen.queryByRole('button', {
    name: 'Edit title for Other external task',
  })).not.toBeInTheDocument()

  expect(screen.queryByRole('button', {
    name: 'Edit title for Share notes',
  })).not.toBeInTheDocument()
})
