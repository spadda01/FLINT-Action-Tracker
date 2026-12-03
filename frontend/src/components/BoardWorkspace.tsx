import {
    useEffect,
    useMemo,
    useRef,
    useState,
    type DragEvent,
    type FormEvent,
} from 'react'
import type { Board } from '../boards'
import {
    archiveActionItem,
    loadActionItems,
    loadArchivedActionItems,
    restoreActionItem,
    type ActionItem,
    type ArchivedActionItem,
} from '../services/actionItemService'

import {
    loadOrganizations,
    organizationName,
    type OrganizationsState,
} from '../services/organizationService'
import { getPriorities, type PriorityLevel } from '../services/priorityService'
import {
    changeItemStatus,
    loadBoardStatuses,
} from '../services/itemStatusService'
import {
    announceActionItemCreated,
    announcePriorityUpdate,
    subscribeToPriorityUpdates,
} from '../services/priorityEvents'
import {
    createItem,
    createSection,
    loadSections,
    moveItem,
    orderSections,
    renameSection,
    updateItem,
    type ItemInput,
    type Section,
} from '../services/workspaceService'
import { useInactiveEmployees } from '../services/useInactiveEmployees'
import { readCollapsedSections, saveCollapsedSections } from '../services/sectionCollapse'
import { readBoardFilters, saveBoardFilters, type BoardFilters } from '../services/boardFilters'
import { dateFirstSorting, displayTarget } from '../target'
import BoardItemDialog from './BoardItemDialog'
import BoardItemRow from './BoardItemRow'
import StartNewWeek from './StartNewWeek'
import { getOwnerType, type OwnerType } from '../services/ownerTypes'
import WorkspaceDialog from './WorkspaceDialog'
import BoardSettingsDialog from './BoardSettingsDialog'
import {
    canOpenBoardSettings,
    loadBoardAccess,
    READ_ONLY_ACCESS,
    ROLE_LABELS,
    type BoardAccess,
    type BoardSettings,
} from '../services/boardRoleService'

import ColumnChooser from './ColumnChooser'
import { loadBoardColumns, saveBoardColumns } from '../services/boardColumnService'
import { COLUMN_LABELS, DEFAULT_COLUMNS, visibleColumns, type ColumnSetting } from './boardColumns'
import './BoardWorkspace.css'

const EMPTY_FILTER: BoardFilters = {
    attention: false,
    hideCompleted: false,
    priority: [],
    status: [],
    ownerType: [],
    sort: '',
}
const OWNER_TYPE_OPTIONS: { value: OwnerType; label: string }[] = [
    { value: 'staff', label: 'Staff' },
    { value: 'external', label: 'Free-text external' },
    { value: 'organization', label: 'Organization-backed' },
]

type BoardWorkspaceProps = {
    boardId: string
    userId: string
    boards?: Board[]
    onSelectBoard?: (board: Board) => void
    onBoardRenamed?: (name: string) => void
    onBoardArchived?: () => void
}

export default function BoardWorkspace({
    boardId,
    userId,
    boards = [],
    onSelectBoard,
    onBoardRenamed,
    onBoardArchived,
}: BoardWorkspaceProps) {
    // AT-88: the signed-in user's role on this board.
    const [access, setAccess] = useState<BoardAccess>(READ_ONLY_ACCESS)
    const [accessError, setAccessError] = useState('')
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [items, setItems] = useState<ActionItem[]>([])
    const [sections, setSections] = useState<Section[]>([])
    const [priorities, setPriorities] = useState<PriorityLevel[]>([])
    const [statuses, setStatuses] = useState<string[]>([])
    const [organizations, setOrganizations] = useState<OrganizationsState>({
        status: 'loading',
        organizations: [],
    })
    const [organizationAttempt, setOrganizationAttempt] = useState(0)
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [search, setSearch] = useState('')
    const [filters, setFilters] = useState<BoardFilters>(
        () => readBoardFilters(userId, boardId) ?? EMPTY_FILTER,
    )
    const [filterDraft, setFilterDraft] = useState<BoardFilters>(EMPTY_FILTER)
    const [boardDraft, setBoardDraft] = useState(boardId)
    const [filterOpen, setFilterOpen] = useState(false)
    const [adding, setAdding] = useState(false)
    const [sectionEditor, setSectionEditor] = useState<Section | 'new' | null>(
        null,
    )
    const [sectionName, setSectionName] = useState('')
    const [sectionError, setSectionError] = useState('')
    const [sectionSaving, setSectionSaving] = useState(false)
    const [collapsed, setCollapsed] = useState(() => readCollapsedSections(userId, boardId))
    const [collapseSaveFailed, setCollapseSaveFailed] = useState(false)
    const [moving, setMoving] = useState(false)
    const [moveError, setMoveError] = useState('')
    const [moveRetry, setMoveRetry] = useState<{
        itemId: number
        sectionId: string
        beforeId: number | null
    } | null>(null)
    const [dropBefore, setDropBefore] = useState<number | null>(null)
    const [notice, setNotice] = useState('')
    const [columnSettings, setColumnSettings] = useState<readonly ColumnSetting[]>(DEFAULT_COLUMNS)
    const [columnsLoadError, setColumnsLoadError] = useState('')
    const columns = visibleColumns(columnSettings)
    const [quickTitles, setQuickTitles] = useState<Record<string, string>>({})
    const [quickError, setQuickError] = useState<Record<string, string>>({})
    const [quickSaving, setQuickSaving] = useState<string[]>([])
    const [archivedItems, setArchivedItems] = useState<ArchivedActionItem[]>([])
    const [canRestore, setCanRestore] = useState(false)
    const [archivedLoaded, setArchivedLoaded] = useState(false)
    const [archivedLoading, setArchivedLoading] = useState(false)
    const [archivedOpen, setArchivedOpen] = useState(false)
    const [archivedLoadError, setArchivedLoadError] = useState('')
    const [archiveError, setArchiveError] = useState('')
    const [restoringIds, setRestoringIds] = useState<number[]>([])
    const quickInputs = useRef<Record<string, HTMLInputElement | null>>({})
    const movePending = useRef(false)
    const inactiveEmployeeIds = useInactiveEmployees(boardId, items)

    function updateFilters(nextFilters: BoardFilters) {
        setFilters(nextFilters)
        saveBoardFilters(userId, boardId, nextFilters)
    }

    useEffect(() => {
        let active = true
        setLoading(true)
        setLoadError('')
        void Promise.all([
            loadActionItems(boardId),
            loadSections(boardId),
            getPriorities(),
            loadBoardStatuses(boardId),
            loadBoardAccess(boardId),
            // A column layout that fails to load never blocks the board.
            loadBoardColumns(boardId).catch(() => null),
        ])
            .then(([nextItems, nextSections, nextPriorities, nextStatuses, nextAccess, nextColumns]) => {
                if (!active) return
                setColumnSettings(nextColumns ?? DEFAULT_COLUMNS)
                setColumnsLoadError(
                    nextColumns ? '' : "This board's saved columns couldn't be loaded, so all columns are shown.",
                )
                setItems(nextItems)
                setSections(nextSections)
                setPriorities(nextPriorities)
                setStatuses(nextStatuses)
                setAccess(nextAccess)
                setAccessError('')
            })
            .catch(() => {
                if (active)
                    setLoadError('Unable to load this board workspace. Please try again.')
            })
            .finally(() => {
                if (active) setLoading(false)
            })
        return () => {
            active = false
        }
    }, [boardId, attempt])
    // The organization list loads separately so a failure never blocks the board.
    useEffect(() => {
        let active = true
        setOrganizations((current) => ({ ...current, status: 'loading' }))
        loadOrganizations()
            .then((list) => {
                if (active) setOrganizations({ status: 'ready', organizations: list })
            })
            .catch(() => {
                if (active) setOrganizations({ status: 'error', organizations: [] })
            })
        return () => {
            active = false
        }
    }, [organizationAttempt])
    useEffect(
        () =>
            subscribeToPriorityUpdates(({ boardId: id, itemId, priority }) => {
                if (id === boardId)
                    setItems((current) =>
                        current.map((item) =>
                            item.id === itemId ? { ...item, priority } : item,
                        ),
                    )
            }),
        [boardId],
    )

    // Suggest distinct free-text external owners already assigned on this board.
    const externalOwnerSuggestions = useMemo(() => {
        const names = items
            .flatMap((item) => item.owners)
            .filter((owner) => owner.isExternal && !owner.organizationId)
            .map((owner) => owner.name.trim())
            .filter(Boolean)
        return [...new Set(names)]
    }, [items])

    const visibleItems = useMemo(() => {
        const query = search.trim().toLowerCase()
        const selected = items.filter(
            (item) =>
                (!filters.attention || item.attention) &&
                (!filters.hideCompleted || item.status !== 'Complete') &&
                (!filters.priority.length || filters.priority.includes(item.priority)) &&
                (!filters.status.length || filters.status.includes(item.status)) &&
                (!filters.ownerType.length ||
                    item.owners.some((owner) =>
                        filters.ownerType.includes(getOwnerType(owner)),
                    )) &&
                (!query ||
                    [
                        item.title,
                        item.section,
                        ...item.owners.flatMap((owner) => [
                            owner.name,
                            organizationName(organizations.organizations, owner.organizationId) ??
                            '',
                        ]),
                        displayTarget(item.target).value,
                    ].some((value) => value.toLowerCase().includes(query))),
        )
        if (filters.sort === 'target')
            return [...selected].sort((a, b) => {
                const [ag, av] = dateFirstSorting(displayTarget(a.target)),
                    [bg, bv] = dateFirstSorting(displayTarget(b.target))
                return ag - bg || av.localeCompare(bv)
            })
        if (filters.sort === 'priority')
            return [...selected].sort(
                (a, b) =>
                    (priorities.find((p) => p.name === a.priority)?.rank ?? 999) -
                    (priorities.find((p) => p.name === b.priority)?.rank ?? 999),
            )
        if (filters.sort === 'status')
            return [...selected].sort((a, b) => {
                const aRank = statuses.indexOf(a.status)
                const bRank = statuses.indexOf(b.status)
                return (aRank < 0 ? 999 : aRank) - (bRank < 0 ? 999 : bRank) ||
                    a.status.localeCompare(b.status)
            })
        if (filters.sort === 'ownerType') {
            const ownerTypeRank = { staff: 0, external: 1, organization: 2 }
            const rank = (item: ActionItem) =>
                item.owners.length
                    ? Math.min(...item.owners.map((owner) => ownerTypeRank[getOwnerType(owner)]))
                    : 999
            return [...selected].sort((a, b) => rank(a) - rank(b))
        }
        if (filters.sort === 'attention')
            return [...selected].sort(
                (a, b) => Number(b.attention) - Number(a.attention),
            )
        return selected
    }, [items, search, filters, priorities, statuses, organizations.organizations])
    const canEdit = access.can.editItems
    const canManageSections = access.can.manageSections

    // Re-read the user's role after a role or permission change.
    async function refreshAccess() {
        try {
            setAccess(await loadBoardAccess(boardId))
            setAccessError('')
        } catch (cause) {
            // Keep the controls the server last confirmed.
            setAccessError(
                cause instanceof Error
                    ? `${cause.message} Your board permissions may be out of date.`
                    : 'Unable to refresh your board permissions.',
            )
        }
    }

    const orderingRestricted =
        !!search.trim() ||
        filters.attention ||
        filters.hideCompleted ||
        filters.priority.length > 0 ||
        filters.status.length > 0 ||
        filters.ownerType.length > 0 ||
        !!filters.sort

    async function update(
        item: ActionItem,
        changes: Partial<Omit<ItemInput, 'section'>>,
    ) {
        const saved = await updateItem(boardId, item.id, changes)
        // Merge only the edited fields, so parallel saves in other cells stay intact.
        setItems((current) =>
            current.map((entry) =>
                entry.id === item.id
                    ? {
                        ...entry,
                        ...Object.fromEntries(
                            Object.keys(changes).map((key) => [
                                key,
                                saved[key as keyof ActionItem],
                            ]),
                        ),
                    }
                    : entry,
            ),
        )
        if (changes.priority)
            announcePriorityUpdate({
                boardId,
                itemId: item.id,
                priority: saved.priority,
            })
    }
    async function status(item: ActionItem, next: string) {
        const result = await changeItemStatus(boardId, item.id, next)
        setItems((current) =>
            current.map((entry) =>
                entry.id === item.id ? { ...entry, status: result.item.status } : entry,
            ),
        )
        // Errors intentionally reach StatusChooser, which preserves its Retry state.
    }
    async function archive(itemId: number, reason: string) {
        await archiveActionItem(boardId, itemId, reason)
        setItems((current) => current.filter((item) => item.id !== itemId))
        setArchivedLoaded(false)
        setNotice('Item archived. Its history is retained.')
    }
    async function loadArchived() {
        setArchivedLoading(true)
        setArchivedLoadError('')
        try {
            const response = await loadArchivedActionItems(boardId)
            setArchivedItems(response.archivedItems)
            setCanRestore(response.canRestore)
            setArchivedLoaded(true)
        } catch (cause) {
            setArchivedLoadError(
                cause instanceof Error
                    ? cause.message
                    : 'Unable to load archived items. Try again.',
            )
        } finally {
            setArchivedLoading(false)
        }
    }
    async function restore(itemId: number) {
        if (restoringIds.includes(itemId)) return
        setRestoringIds((current) => [...current, itemId])
        setArchiveError('')
        try {
            const restored = await restoreActionItem(boardId, itemId)
            setItems((current) => [...current, restored])
            setArchivedItems((current) =>
                current.filter((record) => record.item.id !== itemId),
            )
            setNotice('Item restored.')
        } catch (cause) {
            setArchiveError(
                cause instanceof Error
                    ? cause.message
                    : 'Unable to restore item. Try again.',
            )
        } finally {
            setRestoringIds((current) => current.filter((id) => id !== itemId))
        }
    }
    async function move(
        itemId: number,
        sectionId: string,
        beforeId: number | null,
    ) {
        if (movePending.current)
            throw new Error('Another move is saving. Try again in a moment.')
        if (orderingRestricted)
            throw new Error('Clear search, filters and sorting before moving items.')
        movePending.current = true
        setMoving(true)
        setMoveError('')
        setMoveRetry(null)
        try {
            const saved = await moveItem(boardId, itemId, sectionId, beforeId)
            // Apply the saved order/section without overwriting concurrent field saves.
            setItems((current) => [
                ...saved.map((entry) => ({
                    ...(current.find((item) => item.id === entry.id) ?? entry),
                    section: entry.section,
                })),
                ...current.filter(
                    (entry) => !saved.some((item) => item.id === entry.id),
                ),
            ])
            setNotice('Item moved and saved.')
        } catch (cause) {
            setMoveRetry({ itemId, sectionId, beforeId })
            throw cause
        } finally {
            movePending.current = false
            setMoving(false)
            setDropBefore(null)
        }
    }
    function dragged(event: DragEvent): number | null {
        try {
            const payload = JSON.parse(
                event.dataTransfer.getData('application/x-flint-item'),
            )
            return payload.boardId === boardId && Number.isInteger(payload.itemId)
                ? payload.itemId
                : null
        } catch {
            return null
        }
    }
    function dragOver(event: DragEvent, beforeId: number | null) {
        if (
            !canEdit ||
            orderingRestricted ||
            moving ||
            !Array.from(event.dataTransfer.types).includes('application/x-flint-item')
        )
            return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
        setDropBefore(beforeId)
    }
    function drop(event: DragEvent, sectionId: string, beforeId: number | null) {
        event.preventDefault()
        event.stopPropagation()
        setDropBefore(null)
        const id = dragged(event)
        if (id !== null)
            void move(id, sectionId, beforeId).catch((cause) =>
                setMoveError(
                    cause instanceof Error ? cause.message : 'Unable to move. Try again.',
                ),
            )
    }
    async function quickAdd(event: FormEvent, section: Section) {
        event.preventDefault()
        const title = quickTitles[section.id]?.trim()
        if (!title || quickSaving.includes(section.id)) {
            if (!title)
                setQuickError((current) => ({
                    ...current,
                    [section.id]: 'Enter an action item title.',
                }))
            return
        }
        setQuickSaving((current) => [...current, section.id])
        setQuickError((current) => ({ ...current, [section.id]: '' }))
        try {
            const saved = await createItem(boardId, { title, section: section.name })
            setItems((current) => [...current, saved])
            setQuickTitles((current) => ({ ...current, [section.id]: '' }))
            announceActionItemCreated({ boardId })
            setNotice('Action item added.')
        } catch (cause) {
            setQuickError((current) => ({
                ...current,
                [section.id]:
                    cause instanceof Error ? cause.message : 'Unable to add. Try again.',
            }))
        } finally {
            setQuickSaving((current) => current.filter((id) => id !== section.id))
            requestAnimationFrame(() => quickInputs.current[section.id]?.focus())
        }
    }
    async function saveSection(event: FormEvent) {
        event.preventDefault()
        if (!sectionName.trim() || !sectionEditor) return
        setSectionSaving(true)
        setSectionError('')
        try {
            if (sectionEditor === 'new') {
                const added = await createSection(boardId, sectionName)
                setSections((current) => [...current, added])
            } else {
                const original = sectionEditor
                const renamed = await renameSection(boardId, original.id, sectionName)
                setSections((current) =>
                    current.map((s) => (s.id === renamed.id ? renamed : s)),
                )
                setItems((current) =>
                    current.map((item) =>
                        (item.section.trim() || 'General') === original.name
                            ? { ...item, section: renamed.name }
                            : item,
                    ),
                )
            }
            setSectionEditor(null)
            setNotice('Section saved.')
        } catch (cause) {
            setSectionError(
                cause instanceof Error
                    ? cause.message
                    : 'Unable to save section. Try again.',
            )
        } finally {
            setSectionSaving(false)
        }
    }
    async function shiftSection(index: number, direction: number) {
        if (moving) return
        const next = [...sections]
            ;[next[index], next[index + direction]] = [
                next[index + direction],
                next[index],
            ]
        setMoving(true)
        setMoveError('')
        try {
            setSections(
                await orderSections(
                    boardId,
                    next.map((s) => s.id),
                ),
            )
            setNotice('Section order saved.')
        } catch (cause) {
            setMoveError(
                cause instanceof Error
                    ? cause.message
                    : 'Unable to reorder sections. Try again.',
            )
        } finally {
            setMoving(false)
        }
    }
    function toggleSection(sectionId: string) {
        const next = collapsed.includes(sectionId)
            ? collapsed.filter((id) => id !== sectionId)
            : [...collapsed, sectionId]
        setCollapsed(next)
        setCollapseSaveFailed(!saveCollapsedSections(userId, boardId, next))
    }

    if (loading) return <p role="status">Loading action items...</p>
    if (loadError)
        return (
            <section className="boards-error">
                <p role="alert">{loadError}</p>
                <button
                    className="boards-retry"
                    onClick={() => setAttempt((value) => value + 1)}
                >
                    Retry loading workspace
                </button>
            </section>
        )
    return (
        <section className="max-workspace" aria-label="Action items workspace">
            <div className="max-toolbar">
                <label className="max-search">
                    <span className="visually-hidden">Search action items</span>
                    <input
                        type="search"
                        placeholder="Search items…"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                </label>
                <button
                    type="button"
                    className="max-filter-button"
                    onClick={() => {
                        setFilterDraft(filters)
                        setBoardDraft(boardId)
                        setFilterOpen(true)
                    }}
                >
                    Filters
                    {filters.attention ||
                        filters.hideCompleted ||
                        filters.priority.length > 0 ||
                        filters.status.length > 0 ||
                        filters.ownerType.length > 0 ||
                        filters.sort
                        ? ' •'
                        : ''}
                </button>
                {canEdit && (
                    <button
                        type="button"
                        className="max-primary max-add-button"
                        onClick={() => setAdding(true)}
                    >
                        + Add item
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => {
                        setArchiveError('')
                        setArchivedOpen(true)
                        if (!archivedLoaded) void loadArchived()
                    }}
                >
                    Archived items
                </button>
                {canEdit && (
                    <StartNewWeek
                        boardId={boardId}
                        flaggedCount={items.filter((item) => item.attention).length}
                        onCleared={(clearedIds) => {
                            setItems((current) =>
                                current.map((item) => ({
                                    ...item,
                                    attention: false,
                                }))
                            )
                            setNotice(
                                clearedIds.length
                                    ? `New week started. Cleared ${clearedIds.length} attention ${clearedIds.length === 1 ? 'flag' : 'flags'}.`
                                    : 'New week started. No flags were left to clear.',
                            )
                        }}
                    />
                )}

                {canEdit && (
                    <ColumnChooser
                        columns={columnSettings}
                        onApply={async (next) => {
                            setColumnSettings(await saveBoardColumns(boardId, next))
                            setColumnsLoadError('')
                            setNotice('Columns saved for this board.')
                        }}
                    />
                )}

                {
                    canOpenBoardSettings(access) && (
                        <button type="button" onClick={() => setSettingsOpen(true)}>
                            Board settings
                        </button>
                    )
                }

                <span className={`max-role-badge max-role-${access.role}`}>
                    Your role: {ROLE_LABELS[access.role]}
                </span>
            </div >
            {columnsLoadError && (
                <p className="max-view-notice" role="status">
                    {columnsLoadError}
                </p>
            )}
            {
                access.role === 'viewer' && (
                    <p className="max-view-notice">
                        You can view this board but not change it. Ask a board admin if
                        you need edit access.
                    </p>
                )
            }
            {
                accessError && (
                    <p role="alert" className="max-error">
                        {accessError}{' '}
                        <button type="button" onClick={() => void refreshAccess()}>
                            Retry
                        </button>
                    </p>
                )
            }
            {
                canEdit && orderingRestricted && (
                    <p className="max-view-notice">
                        Search, filters or sorting are active.{' '}
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('')
                                updateFilters(EMPTY_FILTER)
                            }}
                        >
                            Clear view to move items
                        </button>
                    </p>
                )
            }
            {
                archivedOpen && (
                    <WorkspaceDialog
                        title="Archived items"
                        busy={archivedLoading}
                        onClose={() => setArchivedOpen(false)}
                    >
                        {archivedLoading ? (
                            <p role="status">Loading archived items…</p>
                        ) : archivedLoadError ? (
                            <>
                                <p role="alert" className="max-error">
                                    {archivedLoadError}
                                </p>
                                <button type="button" onClick={() => void loadArchived()}>
                                    Retry loading archived items
                                </button>
                            </>
                        ) : archivedItems.length === 0 ? (
                            <p>No archived items.</p>
                        ) : (
                            <>
                                {!canRestore && (
                                    <p className="max-muted">
                                        Only a board admin can restore archived items.
                                    </p>
                                )}
                                {archivedItems.map((record) => (
                                    <article className="max-archived-item" key={record.item.id}>
                                        <h3>{record.item.title}</h3>
                                        <p>
                                            <strong>Reason:</strong> {record.reason}
                                        </p>
                                        <p className="max-muted">
                                            Archived by {record.archivedBy} on{' '}
                                            {new Date(record.archivedAt).toLocaleString()}
                                        </p>
                                        {canRestore && (
                                            <button
                                                type="button"
                                                disabled={restoringIds.includes(record.item.id)}
                                                onClick={() => void restore(record.item.id)}
                                            >
                                                {restoringIds.includes(record.item.id)
                                                    ? 'Restoring…'
                                                    : 'Restore'}
                                            </button>
                                        )}
                                    </article>
                                ))}
                            </>
                        )}
                        {archiveError && (
                            <p role="alert" className="max-error">
                                {archiveError}
                            </p>
                        )}
                    </WorkspaceDialog>
                )
            }
            {
                moveError && (
                    <p role="alert" className="max-error">
                        {moveError}{' '}
                        {moveRetry && (
                            <button
                                onClick={() =>
                                    void move(
                                        moveRetry.itemId,
                                        moveRetry.sectionId,
                                        moveRetry.beforeId,
                                    ).catch((cause) => setMoveError(cause.message))
                                }
                            >
                                Retry move
                            </button>
                        )}
                    </p>
                )
            }
            {notice && (
                <p role="status" className="max-success-notice">
                    {notice}
                </p>
            )}
            {
                items.length === 0 && (
                    <p className="max-empty">
                        {canEdit
                            ? 'No action items found. Add the first item below.'
                            : 'No action items on this board yet.'}
                    </p>
                )
            }
            {
                items.length > 0 && visibleItems.length === 0 && (
                    <p className="max-empty" role="status">
                        No action items match your search or filter.
                    </p>
                )
            }
            {
                collapseSaveFailed && (
                    <p className="max-error" role="status">
                        Section preferences could not be saved. Your choices may reset when you reopen this board.
                    </p>
                )
            }
            {
                sections.map((section, index) => {
                    const rows = visibleItems.filter(
                        (item) => (item.section.trim() || 'General') === section.name,
                    )
                    const sectionItems = items.filter(
                        (item) => (item.section.trim() || 'General') === section.name,
                    )
                    const isCollapsed = collapsed.includes(section.id)
                    return (
                        <section
                            className="max-section"
                            key={section.id}
                            aria-label={`${section.name} section`}
                        >
                            <div className="max-section-header">
                                <button
                                    className="max-section-toggle"
                                    type="button"
                                    aria-expanded={!isCollapsed}
                                    aria-controls={`section-${section.id}`}
                                    aria-describedby={`section-count-${section.id}`}
                                    onClick={() => toggleSection(section.id)}
                                >
                                    <span aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span>{' '}
                                    {section.name}
                                </button >
                                <span className="max-section-count" id={`section-count-${section.id}`}>
                                    <span>
                                        {rows.length} of {sectionItems.length}{' '}
                                        {sectionItems.length === 1 ? 'item' : 'items'}
                                    </span>
                                    {' · '}
                                    <span>{sectionItems.filter((item) => item.attention).length} flagged for attention</span>
                                </span>
                                {
                                    canManageSections && (
                                        <div className="max-section-actions">
                                            <button
                                                aria-label={`Rename ${section.name}`}
                                                type="button"
                                                disabled={moving}
                                                onClick={() => {
                                                    setSectionName(section.name)
                                                    setSectionError('')
                                                    setSectionEditor(section)
                                                }}
                                            >
                                                Rename
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={`Move ${section.name} section up`}
                                                disabled={index === 0 || moving}
                                                onClick={() => void shiftSection(index, -1)}
                                            >
                                                ↑
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={`Move ${section.name} section down`}
                                                disabled={index === sections.length - 1 || moving}
                                                onClick={() => void shiftSection(index, 1)}
                                            >
                                                ↓
                                            </button>
                                        </div>
                                    )
                                }
                            </div >
                            <div
                                id={`section-${section.id}`}
                                hidden={isCollapsed}
                                className="max-section-body"
                                onDragOver={(event) => dragOver(event, null)}
                                onDrop={(event) => drop(event, section.id, null)}
                            >
                                <div
                                    className="max-table-scroll"
                                    tabIndex={0}
                                    aria-label={`Scroll ${section.name} table`}
                                >
                                    <table
                                        className="max-table"
                                        aria-label={`${section.name} action items`}
                                    >
                                        <thead>
                                            <tr>
                                                <th scope="col" className="max-handle-cell">
                                                    <span className="visually-hidden">Move</span>
                                                </th>
                                                {columns.map((id) => (
                                                    <th key={id} scope="col" className={`max-col-${id}`}>
                                                        {COLUMN_LABELS[id]}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.length === 0 && (
                                                <tr>
                                                    <td colSpan={columns.length + 1} className="max-empty">
                                                        {sectionItems.length
                                                            ? 'No matching items'
                                                            : canEdit
                                                                ? 'No items — drag an item here or add one below.'
                                                                : 'No items in this section.'}
                                                    </td>
                                                </tr>
                                            )}
                                            {rows.map((item) => (
                                                <BoardItemRow
                                                    key={item.id}
                                                    item={item}
                                                    columns={columns}
                                                    boardId={boardId}
                                                    sections={sections}
                                                    sectionItems={orderingRestricted ? [] : sectionItems}
                                                    allItems={items}
                                                    externalOwnerSuggestions={externalOwnerSuggestions}
                                                    priorities={priorities}
                                                    statuses={statuses}
                                                    organizations={organizations}
                                                    onRetryOrganizations={() =>
                                                        setOrganizationAttempt((n) => n + 1)
                                                    }
                                                    inactiveEmployeeIds={inactiveEmployeeIds}
                                                    canEdit={canEdit}
                                                    canArchive={access.can.manageArchive}
                                                    moving={moving || orderingRestricted}
                                                    onUpdate={(changes) => update(item, changes)}
                                                    onStatus={(next) => status(item, next)}
                                                    onArchive={(reason) => archive(item.id, reason)}
                                                    onMove={(sid, before) => move(item.id, sid, before)}
                                                    onDragEnd={() => setDropBefore(null)}
                                                    dropBefore={dropBefore === item.id}
                                                    onDragOver={(event) => dragOver(event, item.id)}
                                                    onDrop={(event) => drop(event, section.id, item.id)}
                                                />
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                {canEdit && (
                                    <form
                                        className="max-quick-entry"
                                        onSubmit={(event) => void quickAdd(event, section)}
                                    >
                                        <label
                                            className="visually-hidden"
                                            htmlFor={`quick-${section.id}`}
                                        >
                                            New action item in {section.name}
                                        </label>
                                        <input
                                            id={`quick-${section.id}`}
                                            ref={(element) => {
                                                quickInputs.current[section.id] = element
                                            }}
                                            value={quickTitles[section.id] ?? ''}
                                            readOnly={quickSaving.includes(section.id)}
                                            placeholder="+ Add an action item and press Enter"
                                            onChange={(event) =>
                                                setQuickTitles((current) => ({
                                                    ...current,
                                                    [section.id]: event.target.value,
                                                }))
                                            }
                                        />
                                        <button
                                            type="submit"
                                            disabled={quickSaving.includes(section.id)}
                                        >
                                            {quickSaving.includes(section.id) ? 'Adding…' : 'Add'}
                                        </button>
                                        {quickError[section.id] && (
                                            <p role="alert" className="max-error">
                                                {quickError[section.id]}
                                            </p>
                                        )}
                                    </form>
                                )}
                            </div>
                        </section >
                    )
                })
            }
            {
                canManageSections && (
                    <button
                        type="button"
                        className="max-add-section"
                        onClick={() => {
                            setSectionName('')
                            setSectionError('')
                            setSectionEditor('new')
                        }}
                    >
                        + Add section
                    </button>
                )
            }
            {
                settingsOpen && (
                    <BoardSettingsDialog
                        boardId={boardId}
                        access={access}
                        statuses={statuses}
                        onClose={() => setSettingsOpen(false)}
                        onSettingsSaved={(saved: BoardSettings) => {
                            onBoardRenamed?.(saved.name)
                            setNotice('Board settings saved.')
                        }}
                        onStatusesSaved={(saved) => {
                            setStatuses(saved)
                            setNotice('Statuses saved.')
                        }}
                        onAccessChanged={() => void refreshAccess()}
                        onArchived={() => {
                            setSettingsOpen(false)
                            onBoardArchived?.()
                        }}
                    />
                )
            }
            {
                adding && canEdit && (
                    <BoardItemDialog
                        sections={sections}
                        priorities={priorities}
                        statuses={statuses}
                        organizations={organizations}
                        onRetryOrganizations={() => setOrganizationAttempt((n) => n + 1)}
                        onClose={() => setAdding(false)}
                        onSave={async (input) => {
                            const saved = await createItem(boardId, input)
                            setItems((current) => [...current, saved])
                            setAdding(false)
                            setNotice('Action item added.')
                            announceActionItemCreated({ boardId })
                        }}
                    />
                )
            }
            {filterOpen && (
                <WorkspaceDialog
                    title="Filter items"
                    onClose={() => {
                        setBoardDraft(boardId)
                        setFilterOpen(false)
                    }}
                >
                    <form
                        className="max-form"
                        onSubmit={(event) => {
                            event.preventDefault()
                            updateFilters(filterDraft)
                            setFilterOpen(false)
                            const nextBoard = boards.find(
                                (board) => board.id === boardDraft,
                            )
                            if (nextBoard && nextBoard.id !== boardId)
                                onSelectBoard?.(nextBoard)
                        }}
                    >
                        <fieldset className="max-filter-group">
                            <legend>Board</legend>
                            <p className="max-muted max-filter-blurb">
                                Choose which board&apos;s action items to view.
                            </p>
                            <select
                                aria-label="Board"
                                value={boardDraft}
                                onChange={(event) => setBoardDraft(event.target.value)}
                            >
                                {boards.map((board) => (
                                    <option key={board.id} value={board.id}>
                                        {board.name}
                                    </option>
                                ))}
                            </select>
                        </fieldset>
                        <fieldset className="max-filter-group">
                            <legend>Sort items</legend>
                            <p className="max-muted max-filter-blurb">
                                Choose the order to display matching items.
                            </p>
                            <select
                                aria-label="Sort items"
                                value={filterDraft.sort}
                                onChange={(event) =>
                                    setFilterDraft((current) => ({
                                        ...current,
                                        sort: event.target.value,
                                    }))
                                }
                            >
                                <option value="">Saved order</option>
                                <option value="target">Target: dates first</option>
                                <option value="priority">Priority: high to low</option>
                                <option value="status">Status: board order</option>
                                <option value="ownerType">Owner type</option>
                                <option value="attention">Flagged for attention</option>
                            </select>
                        </fieldset>
                        <fieldset className="max-filter-group">
                            <legend>Owner type</legend>
                            <p className="max-muted max-filter-blurb">
                                Select one or more owner categories; leave all unchecked to include every type.
                            </p>
                            <div className="max-filter-options max-filter-options-owner">
                                {OWNER_TYPE_OPTIONS.map(({ value, label }) => (
                                    <label className="max-check" key={value}>
                                        <input
                                            type="checkbox"
                                            aria-label={`Owner type: ${label}`}
                                            checked={filterDraft.ownerType.includes(value)}
                                            onChange={() =>
                                                setFilterDraft((current) => ({
                                                    ...current,
                                                    ownerType: current.ownerType.includes(value)
                                                        ? current.ownerType.filter(
                                                            (type) => type !== value,
                                                        )
                                                        : [...current.ownerType, value],
                                                }))
                                            }
                                        />
                                        {label}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <fieldset className="max-filter-group">
                            <legend>Priority</legend>
                            <p className="max-muted max-filter-blurb">
                                Select one or more priorities; leave all unchecked to include every priority.
                            </p>
                            <div className="max-filter-options max-filter-options-priority">
                                {priorities.map((priority) => (
                                    <label className="max-check" key={priority.name}>
                                        <input
                                            type="checkbox"
                                            aria-label={`Priority: ${priority.name}`}
                                            checked={filterDraft.priority.includes(priority.name)}
                                            onChange={() =>
                                                setFilterDraft((current) => ({
                                                    ...current,
                                                    priority: current.priority.includes(
                                                        priority.name,
                                                    )
                                                        ? current.priority.filter(
                                                            (name) => name !== priority.name,
                                                        )
                                                        : [...current.priority, priority.name],
                                                }))
                                            }
                                        />
                                        {priority.name}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <fieldset className="max-filter-group">
                            <legend>Status</legend>
                            <p className="max-muted max-filter-blurb">
                                Select one or more statuses; leave all unchecked to include every status.
                            </p>
                            <div className="max-filter-options">
                                {statuses.map((status) => (
                                    <label className="max-check" key={status}>
                                        <input
                                            type="checkbox"
                                            aria-label={`Status: ${status}`}
                                            checked={filterDraft.status.includes(status)}
                                            onChange={() =>
                                                setFilterDraft((current) => ({
                                                    ...current,
                                                    status: current.status.includes(status)
                                                        ? current.status.filter(
                                                            (value) => value !== status,
                                                        )
                                                        : [...current.status, status],
                                                }))
                                            }
                                        />
                                        {status}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <fieldset className="max-filter-group">
                            <legend>Misc</legend>
                            <p className="max-muted max-filter-blurb">
                                Apply additional visibility options to the matching items.
                            </p>
                            <div className="max-filter-options">
                                <label className="max-check">
                                    <input
                                        type="checkbox"
                                        checked={filterDraft.attention}
                                        onChange={(event) =>
                                            setFilterDraft((current) => ({
                                                ...current,
                                                attention: event.target.checked,
                                            }))
                                        }
                                    />
                                    Attention items only
                                </label>
                                <label className="max-check">
                                    <input
                                        type="checkbox"
                                        checked={filterDraft.hideCompleted}
                                        onChange={(event) =>
                                            setFilterDraft((current) => ({
                                                ...current,
                                                hideCompleted: event.target.checked,
                                            }))
                                        }
                                    />
                                    Hide completed
                                </label>
                            </div>
                        </fieldset>
                        <div className="max-dialog-actions">
                            <button
                                type="button"
                                onClick={() => {
                                    setFilterDraft(EMPTY_FILTER)
                                    updateFilters(EMPTY_FILTER)
                                    setBoardDraft(boardId)
                                    setFilterOpen(false)
                                }}
                            >
                                Clear
                            </button>
                            <button className="max-primary" type="submit">
                                Apply
                            </button>
                        </div>
                    </form>
                </WorkspaceDialog>
            )}
            {
                sectionEditor && (
                    <WorkspaceDialog
                        title={sectionEditor === 'new' ? 'Add section' : 'Rename section'}
                        busy={sectionSaving}
                        onClose={() => setSectionEditor(null)}
                    >
                        <form
                            className="max-form"
                            onSubmit={(event) => void saveSection(event)}
                        >
                            <label>
                                Section name
                                <input
                                    autoFocus
                                    required
                                    maxLength={200}
                                    value={sectionName}
                                    onChange={(event) => setSectionName(event.target.value)}
                                />
                            </label>
                            {sectionError && (
                                <p role="alert" className="max-error">
                                    {sectionError}
                                </p>
                            )}
                            <div className="max-dialog-actions">
                                <button
                                    type="button"
                                    disabled={sectionSaving}
                                    onClick={() => setSectionEditor(null)}
                                >
                                    Cancel
                                </button>
                                <button
                                    className="max-primary"
                                    disabled={sectionSaving || !sectionName.trim()}
                                    type="submit"
                                >
                                    {sectionSaving ? 'Saving…' : 'Save section'}
                                </button>
                            </div>
                        </form>
                    </WorkspaceDialog>
                )
            }
        </section >
    )
}
