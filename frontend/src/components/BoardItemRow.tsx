import { useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import type { ActionItem } from '../services/actionItemService'
import type { ItemInput, Section } from '../services/workspaceService'
import type { PriorityLevel } from '../services/priorityService'
import { displayTarget, targetFromInput, type TargetDisplay } from '../target'
import EmployeePicker from './EmployeePicker'
import InactiveBadge from './InactiveBadge'
import OwnerTypeBadge from './OwnerTypeBadge'
import StatusChooser from './StatusChooser'
import WorkspaceDialog from './WorkspaceDialog'
import OrganizationSelect from './OrganizationSelect'
import {
    organizationName,
    type OrganizationsState,
} from '../services/organizationService'
import './OwnerChips.css'
import ItemHistory from './ItemHistory'
import { DEFAULT_COLUMNS, visibleColumns, type ColumnId } from './boardColumns'

type Field = 'title' | 'owners' | 'target' | 'priority' | 'hardDate'
type Update = Partial<Omit<ItemInput, 'section'>>
type Props = {
    item: ActionItem
    boardId: string
    sections: Section[]
    sectionItems: ActionItem[]
    allItems: ActionItem[]
    externalOwnerSuggestions?: string[]
    priorities: PriorityLevel[]
    statuses: string[]
    organizations: OrganizationsState
    onRetryOrganizations: () => void
    // Staff who have left FLINT remain visible as inactive owners.
    inactiveEmployeeIds: ReadonlySet<string>
    // AT-88: from the user's board role. Without editItems the row is read
    // only; archiving is a board admin action. The server enforces both.
    canEdit?: boolean
    canArchive?: boolean
    moving: boolean
    onUpdate: (update: Update) => Promise<void>
    onStatus: (status: string) => Promise<void>
    onArchive: (reason: string) => Promise<void>
    onMove: (sectionId: string, beforeId: number | null) => Promise<void>
    onDragOver: (event: DragEvent<HTMLTableRowElement>) => void
    onDrop: (event: DragEvent<HTMLTableRowElement>) => void
    onDragEnd: () => void
    dropBefore: boolean
    // Visible columns in display order; defaults to every column.
    columns?: readonly ColumnId[]
}

function FieldEditor({
    item,
    boardId,
    field,
    priorities,
    externalOwnerSuggestions,
    organizations,
    onRetryOrganizations,
    inactiveEmployeeIds,
    onSave,
    onClose,
}: {
    item: ActionItem
    boardId: string
    field: Field
    priorities: PriorityLevel[]
    externalOwnerSuggestions: string[]
    organizations: OrganizationsState
    onRetryOrganizations: () => void
    inactiveEmployeeIds: ReadonlySet<string>
    onSave: (update: Update) => Promise<void>
    onClose: () => void
}) {
    const [text, setText] = useState(
        field === 'title'
            ? item.title
            : field === 'hardDate'
                ? (item.hardDate ?? '')
                : item.priority,
    )
    const [target, setTarget] = useState<TargetDisplay>(
        displayTarget(item.target),
    )
    const [owners, setOwners] = useState(item.owners.map((o) => ({ ...o })))
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    function moveOwner(index: number, direction: -1 | 1) {
        const nextIndex = index + direction
        if (nextIndex < 0 || nextIndex >= owners.length) return

        // Change owner order without changing names or staff/external types.
        setOwners((current) => {
            const reordered = [...current]
                ;[reordered[index], reordered[nextIndex]] = [
                    reordered[nextIndex],
                    reordered[index],
                ]
            return reordered
        })

        requestAnimationFrame(() => {
            document.getElementById(`owner-${item.id}-${nextIndex}-${nextIndex === 0 ? 'down' : 'up'}`)?.focus()
        })
    }

    async function save(event?: FormEvent) {
        event?.preventDefault()
        if (saving) return
        setError('')
        setSaving(true)
        try {
            if (field === 'owners' && owners.some((owner) => !owner.name.trim())) {
                throw new Error('Enter a name for each owner or remove the empty row.')
            }
            const update: Update =
                field === 'target'
                    ? { target: targetFromInput(target.type, target.value) as TargetDisplay }
                    : field === 'owners'
                        ? { owners: owners.map((owner) => ({ ...owner, name: owner.name.trim() })) }
                        : field === 'hardDate'
                            ? { hardDate: text || null }
                            : { [field]: text }
            await onSave(update)
            onClose()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Unable to save. Try again.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <form
            className="max-cell-editor"
            onSubmit={(event) => void save(event)}
            onKeyDown={(event) => {
                if (event.key === 'Escape' && !saving) {
                    event.preventDefault()
                    onClose()
                }
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault()
                    void save()
                }
            }}
        >
            <fieldset disabled={saving}>
                {field === 'target' ? (
                    <>
                        <label>
                            Target type for {item.title}
                            <select
                                aria-label={`Target type for ${item.title}`}
                                value={target.type}
                                onChange={(e) =>
                                    setTarget({
                                        type: e.target.value as TargetDisplay['type'],
                                        value: '',
                                    })
                                }
                            >
                                <option value="text">Text</option>
                                <option value="date">Date</option>
                            </select>
                        </label>
                        <label>
                            Target for {item.title}
                            {target.type === 'date' ? (
                                <input
                                    autoFocus
                                    type="date"
                                    value={target.value}
                                    onChange={(e) =>
                                        setTarget({ ...target, value: e.target.value })
                                    }
                                />
                            ) : (
                                <textarea
                                    autoFocus
                                    value={target.value}
                                    rows={2}
                                    onChange={(e) =>
                                        setTarget({ ...target, value: e.target.value })
                                    }
                                />
                            )}
                        </label>
                        <small>Ctrl+Enter saves. Escape cancels.</small>
                    </>
                ) : field === 'owners' ? (
                    <>
                        {owners.map((owner, index) => (
                            <div className="max-owner-row" key={index}>
                                {owner.employeeId ? (
                                    // Linked FLINT staff names are managed through employee records.
                                    <span className="max-linked-owner">
                                        {owner.name}
                                        {inactiveEmployeeIds.has(owner.employeeId) && <InactiveBadge />}
                                    </span>
                                ) : (
                                    <>
                                        <input
                                            autoFocus={index === 0}
                                            aria-label={`Owner ${index + 1} for ${item.title}`}
                                            maxLength={200}
                                            list={owner.isExternal && !owner.organizationId ? `external-owner-suggestions-${item.id}` : undefined}
                                            value={owner.name}
                                            onChange={(e) =>
                                                setOwners((current) =>
                                                    current.map((o, i) =>
                                                        i === index ? { ...o, name: e.target.value } : o,
                                                    ),
                                                )
                                            }
                                        />
                                        <label className="max-check">
                                            <input
                                                type="checkbox"
                                                checked={owner.isExternal}
                                                onChange={(e) =>
                                                    setOwners((current) =>
                                                        current.map((o, i) =>
                                                            i === index
                                                                ? {
                                                                    ...o,
                                                                    isExternal: e.target.checked,
                                                                    organizationId: e.target.checked
                                                                        ? o.organizationId
                                                                        : null,
                                                                }
                                                                : o,
                                                        ),
                                                    )
                                                }
                                            />
                                            External
                                        </label>
                                        {!owner.isExternal && !owner.employeeId && (
                                            <small role="status" className="max-unlinked-owner-warning">
                                                This owner is not linked to a FLINT employee record.
                                                To assign verified staff, use Add FLINT staff.
                                            </small>
                                        )}
                                        {owner.isExternal && (
                                            <OrganizationSelect
                                                label={`Organization for owner ${index + 1} of ${item.title}`}
                                                value={owner.organizationId}
                                                state={organizations}
                                                onRetry={onRetryOrganizations}
                                                onChange={(organizationId) =>
                                                    setOwners((current) =>
                                                        current.map((o, i) =>
                                                            i === index ? { ...o, organizationId } : o,
                                                        ),
                                                    )
                                                }
                                            />
                                        )}
                                    </>
                                )}
                                <button
                                    id={`owner-${item.id}-${index}-up`}
                                    type="button"
                                    aria-label={`Move owner ${index + 1} up`}
                                    disabled={index === 0}
                                    onClick={() => moveOwner(index, -1)}
                                >
                                    ↑
                                </button>
                                <button
                                    id={`owner-${item.id}-${index}-down`}
                                    type="button"
                                    aria-label={`Move owner ${index + 1} down`}
                                    disabled={index === owners.length - 1}
                                    onClick={() => moveOwner(index, 1)}
                                >
                                    ↓
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setOwners((current) =>
                                            current.filter((_, i) => i !== index),
                                        )
                                    }
                                    aria-label={`Remove owner ${index + 1}`}
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                        <datalist id={`external-owner-suggestions-${item.id}`}>
                            {externalOwnerSuggestions.map((name) => (
                                <option key={name} value={name} />
                            ))}
                        </datalist>
                        <button
                            type="button"
                            autoFocus={!owners.length}
                            onClick={() =>
                                setOwners((current) => [
                                    ...current,
                                    { name: '', isExternal: true, organizationId: null },
                                ])
                            }
                        >
                            + Add owner
                        </button>
                        <EmployeePicker
                            boardId={boardId}
                            label={`Add FLINT staff to ${item.title}`}
                            excludeIds={owners.flatMap((o) => (o.employeeId ? [o.employeeId] : []))}
                            onSelect={(employee) =>
                                setOwners((current) => [
                                    ...current,
                                    { name: employee.name, isExternal: false, employeeId: employee.id },
                                ])
                            }
                        />
                    </>
                ) : field === 'priority' ? (
                    <label>
                        Priority for {item.title}
                        <select
                            aria-label={`Priority for ${item.title}`}
                            autoFocus
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                        >
                            {priorities.map((level) => (
                                <option key={level.name}>{level.name}</option>
                            ))}
                        </select>
                    </label>
                ) : (
                    <label>
                        {field === 'title' ? 'Title' : 'Hard date'} for {item.title}
                        <input
                            autoFocus
                            type={field === 'hardDate' ? 'date' : 'text'}
                            value={text}
                            required={field === 'title'}
                            maxLength={field === 'title' ? 2000 : undefined}
                            onChange={(e) => setText(e.target.value)}
                        />
                    </label>
                )}
            </fieldset>
            {error && (
                <p role="alert" className="max-error">
                    {error}
                </p>
            )}
            <div className="max-editor-actions">
                <button type="submit" disabled={saving}>
                    {saving ? 'Saving…' : error ? 'Retry save' : 'Save'}
                </button>
                <button type="button" disabled={saving} onClick={onClose}>
                    Cancel
                </button>
            </div>
        </form>
    )
}

export default function BoardItemRow({
    item,
    boardId,
    sections,
    sectionItems,
    allItems,
    externalOwnerSuggestions = [],
    priorities,
    statuses,
    organizations,
    onRetryOrganizations,
    inactiveEmployeeIds,
    canEdit = true,
    canArchive = true,
    moving,
    onUpdate,
    onStatus,
    onArchive,
    onMove,
    onDragOver,
    onDrop,
    onDragEnd,
    dropBefore,
    columns = visibleColumns(DEFAULT_COLUMNS),
}: Props) {
    const [editing, setEditing] = useState<Field | null>(null)
    const [moveOpen, setMoveOpen] = useState(false)
    const [historyOpen, setHistoryOpen] = useState(false)
    const [archiveOpen, setArchiveOpen] = useState(false)
    const [archiveReason, setArchiveReason] = useState('')
    const [archiveError, setArchiveError] = useState('')
    const [archiving, setArchiving] = useState(false)
    const currentSection = sections.find(
        (s) => s.name === (item.section.trim() || 'General'),
    )
    const [destination, setDestination] = useState(currentSection?.id ?? '')
    const [before, setBefore] = useState('')
    const [error, setError] = useState('')
    const [savingAttention, setSavingAttention] = useState(false)
    const [pendingAttention, setPendingAttention] = useState<boolean | null>(null)
    const [retryAttention, setRetryAttention] = useState<boolean | null>(null)
    const moveButton = useRef<HTMLButtonElement>(null)
    const currentIndex = sectionItems.findIndex((entry) => entry.id === item.id)
    function closeEditor(field: Field) {
        setEditing(null)
        requestAnimationFrame(() =>
            document.getElementById(`edit-${item.id}-${field}`)?.focus(),
        )
    }
    function cell(field: Field, content: React.ReactNode) {
        if (!canEdit)
            return (
                <span className={`max-cell-readonly max-${field === 'priority' ? 'priority-button' : field}`}>
                    {content}
                </span>
            )
        return editing === field ? (
            <FieldEditor
                key={field}
                item={item}
                boardId={boardId}
                field={field}
                priorities={priorities}
                externalOwnerSuggestions={externalOwnerSuggestions}
                organizations={organizations}
                onRetryOrganizations={onRetryOrganizations}
                inactiveEmployeeIds={inactiveEmployeeIds}
                onSave={onUpdate}
                onClose={() => closeEditor(field)}
            />
        ) : (
            <button
                id={`edit-${item.id}-${field}`}
                type="button"
                className={`max-cell-button max-${field === 'priority' ? 'priority-button' : field}`}
                aria-label={`Edit ${field === 'hardDate' ? 'hard date' : field} for ${item.title}`}
                onClick={() => setEditing(field)}
            >
                {content}
            </button>
        )
    }
    async function attention(value: boolean) {
        setSavingAttention(true)
        setPendingAttention(value)
        setError('')
        setRetryAttention(null)
        try {
            await onUpdate({ attention: value })
        } catch (cause) {
            setError(
                cause instanceof Error ? cause.message : 'Unable to save attention.',
            )
            setRetryAttention(value)
        } finally {
            setSavingAttention(false)
            setPendingAttention(null)
        }
    }
    async function move(sectionId: string, beforeId: number | null) {
        setError('')
        try {
            await onMove(sectionId, beforeId)
            setMoveOpen(false)
            requestAnimationFrame(() => moveButton.current?.focus())
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : 'Unable to move item. Try again.',
            )
        }
    }
    async function archive(event: FormEvent) {
        event.preventDefault()
        const reason = archiveReason.trim()
        if (!reason || archiving) return
        setArchiving(true)
        setArchiveError('')
        try {
            await onArchive(reason)
            setArchiveOpen(false)
            setArchiveReason('')
        } catch (cause) {
            setArchiveError(
                cause instanceof Error ? cause.message : 'Unable to archive item. Try again.',
            )
        } finally {
            setArchiving(false)
        }
    }
    const target = displayTarget(item.target)
    // Cells keyed by column, rendered in the order the curator chose.
    const cells: Record<ColumnId, ReactNode> = {
        item: (
            <td key="item" className="max-title-cell">
                {cell('title', item.title)}
                <button
                    type="button"
                    className="item-history-button"
                    aria-label={`View history for ${item.title}`}
                    aria-haspopup="dialog"
                    onClick={() => setHistoryOpen(true)}
                >
                    History
                </button>
                {historyOpen && (
                    <WorkspaceDialog
                        title={`History: ${item.title}`}
                        onClose={() => setHistoryOpen(false)}
                    >
                        <ItemHistory boardId={boardId} itemId={item.id} />
                    </WorkspaceDialog>
                )}
                {!moveOpen && error && (
                    <p role="alert" className="max-error">
                        {error}
                    </p>
                )}
                {canArchive && (
                    <button
                        type="button"
                        aria-label={`Archive ${item.title}`}
                        onClick={() => {
                            setArchiveReason('')
                            setArchiveError('')
                            setArchiveOpen(true)
                        }}
                    >
                        Archive
                    </button>
                )}
                {archiveOpen && canArchive && (
                    <WorkspaceDialog
                        title={`Archive ${item.title}`}
                        busy={archiving}
                        onClose={() => setArchiveOpen(false)}
                    >
                        <form className="max-form" onSubmit={(event) => void archive(event)}>
                            <p>
                                This item and its status history will be retained and can be
                                restored by a board admin.
                            </p>
                            <label>
                                Reason for archiving
                                <textarea
                                    autoFocus
                                    required
                                    maxLength={2000}
                                    value={archiveReason}
                                    onChange={(event) => setArchiveReason(event.target.value)}
                                />
                            </label>
                            {archiveError && (
                                <p role="alert" className="max-error">
                                    {archiveError}
                                </p>
                            )}
                            <div className="max-dialog-actions">
                                <button
                                    type="button"
                                    disabled={archiving}
                                    onClick={() => setArchiveOpen(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    className="max-primary"
                                    type="submit"
                                    disabled={archiving || !archiveReason.trim()}
                                >
                                    {archiving ? 'Archiving…' : 'Archive item'}
                                </button>
                            </div>
                        </form>
                    </WorkspaceDialog>
                )}
            </td>
        ),
        owners: (
            <td key="owners">
                {cell(
                    'owners',
                    item.owners.length
                        ? (
                            <span className="owner-chips">
                                {item.owners.map((owner, index) => (
                                    <span
                                        key={index}
                                        className={`owner-chip${owner.isExternal ? ' owner-chip-external' : ''}`}
                                    >
                                        <OwnerTypeBadge owner={owner} />

                                        {owner.isExternal && owner.organizationId && (
                                            <span className="max-organization-name">
                                                {' — '}
                                                {organizationName(
                                                    organizations.organizations,
                                                    owner.organizationId,
                                                )}
                                            </span>
                                        )}

                                        {owner.employeeId &&
                                            inactiveEmployeeIds.has(owner.employeeId) && (
                                                <InactiveBadge />
                                            )}
                                    </span>
                                ))}
                            </span>
                        )
                        : 'Assign owners',
                )}
            </td>
        ),
        target: (
            <td key="target">
                {cell(
                    'target',
                    <span className="max-target-text">
                        {target.value || 'Set target'}
                    </span>,
                )}
                {cell(
                    'hardDate',
                    item.hardDate ? (
                        <small>Hard date: {item.hardDate}</small>
                    ) : (
                        <small>+ Hard date</small>
                    ),
                )}
            </td>
        ),
        status: (
            <td key="status">
                <StatusChooser
                    itemTitle={item.title}
                    status={item.status}
                    statuses={statuses}
                    canEdit={canEdit}
                    onChange={onStatus}
                />
            </td>
        ),
        priority: (
            <td key="priority">
                {cell(
                    'priority',
                    <span
                        className={`max-priority max-priority-${item.priority.toLowerCase()}`}
                    >
                        <span aria-hidden="true" />
                        {item.priority}
                    </span>,
                )}
            </td>
        ),
        attention: (
            <td key="attention">
                <input
                    className="max-attention"
                    type="checkbox"
                    checked={pendingAttention ?? item.attention}
                    disabled={savingAttention || !canEdit}
                    onChange={(e) => void attention(e.target.checked)}
                    aria-label={`Attention for ${item.title}`}
                />
                {canEdit && retryAttention !== null && (
                    <button type="button" onClick={() => void attention(retryAttention)}>
                        Retry attention
                    </button>
                )}
            </td>
        ),
    }
    return (
        <tr
            className={[
                item.status === 'Complete' ? 'max-complete' : '',
                // Follows the checkbox while saving and rolls back if the save fails.
                (pendingAttention ?? item.attention) ? 'max-flagged' : '',
                dropBefore ? 'max-drop-before' : '',
            ].join(' ')}
            onDragOver={onDragOver}
            onDrop={onDrop}
        >
            <td className="max-handle-cell">
                {canEdit && (
                    <button
                        ref={moveButton}
                        type="button"
                        className="max-drag-handle"
                        draggable={!moving && !editing}
                        aria-label={`Move ${item.title}`}
                        title="Move item. Alt+Up or Alt+Down reorders within its section."
                        disabled={moving}
                        onClick={() => {
                            setDestination(currentSection?.id ?? '')
                            setBefore('')
                            setError('')
                            setMoveOpen(true)
                        }}
                        onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move'
                            event.dataTransfer.setData(
                                'application/x-flint-item',
                                JSON.stringify({ boardId, itemId: item.id }),
                            )
                        }}
                        onDragEnd={onDragEnd}
                        onKeyDown={(event) => {
                            if (!event.altKey || !currentSection || moving) return
                            if (event.key === 'ArrowUp' && currentIndex > 0) {
                                event.preventDefault()
                                void move(currentSection.id, sectionItems[currentIndex - 1].id)
                            }
                            if (
                                event.key === 'ArrowDown' &&
                                currentIndex < sectionItems.length - 1
                            ) {
                                event.preventDefault()
                                void move(
                                    currentSection.id,
                                    sectionItems[currentIndex + 2]?.id ?? null,
                                )
                            }
                        }}
                    >
                        ⠿
                    </button>
                )}
                {moveOpen && canEdit && (
                    <WorkspaceDialog
                        title={`Move ${item.title}`}
                        busy={moving}
                        onClose={() => setMoveOpen(false)}
                    >
                        <form
                            className="max-form"
                            onSubmit={(event) => {
                                event.preventDefault()
                                void move(destination, before ? Number(before) : null)
                            }}
                        >
                            <label>
                                Destination section
                                <select
                                    aria-label="Destination section"
                                    autoFocus
                                    value={destination}
                                    onChange={(e) => {
                                        setDestination(e.target.value)
                                        setBefore('')
                                    }}
                                >
                                    {sections.map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Position
                                <select
                                    aria-label="Position"
                                    value={before}
                                    onChange={(e) => setBefore(e.target.value)}
                                >
                                    <option value="">End of section</option>
                                    {allItems
                                        .filter(
                                            (entry) =>
                                                entry.id !== item.id &&
                                                (entry.section.trim() || 'General') ===
                                                sections.find((s) => s.id === destination)?.name,
                                        )
                                        .map((entry) => (
                                            <option key={entry.id} value={entry.id}>
                                                Before {entry.title}
                                            </option>
                                        ))}
                                </select>
                            </label>
                            {error && (
                                <p role="alert" className="max-error">
                                    {error}
                                </p>
                            )}
                            <div className="max-dialog-actions">
                                <button
                                    type="button"
                                    disabled={moving}
                                    onClick={() => setMoveOpen(false)}
                                >
                                    Cancel
                                </button>
                                <button className="max-primary" type="submit" disabled={moving}>
                                    {moving ? 'Moving…' : 'Move item'}
                                </button>
                            </div>
                        </form>
                    </WorkspaceDialog>
                )}
            </td>
            {columns.map((id) => cells[id])}

        </tr>
    )
}
