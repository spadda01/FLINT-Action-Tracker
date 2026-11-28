import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  BoardRoleError,
  ROLE_LABELS,
  archiveBoard,
  loadBoardMembers,
  loadBoardSettings,
  saveBoardStatuses,
  updateBoardSettings,
  updateMemberRole,
  type BoardMemberRole,
  type BoardRole,
  type BoardSettings,
} from '../services/boardRoleService'
import WorkspaceDialog from './WorkspaceDialog'
import './BoardSettings.css'

type Props = {
  boardId: string
  currentUserId: string
  statuses: string[]
  onStatusesSaved: (statuses: string[]) => void
  onRenamed: (name: string) => void
  onArchived: () => void
  // Called when the signed-in user's own role changes.
  onAccessChanged: () => void
  onClose: () => void
}

type StatusRow = { key: number; value: string }

const message = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback

export default function BoardSettingsDialog({
  boardId,
  currentUserId,
  statuses,
  onStatusesSaved,
  onRenamed,
  onArchived,
  onAccessChanged,
  onClose,
}: Props) {
  const [settings, setSettings] = useState<BoardSettings | null>(null)
  const [members, setMembers] = useState<BoardMemberRole[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const [name, setName] = useState('')
  const [egnyte, setEgnyte] = useState('')
  const [generalErrors, setGeneralErrors] = useState<Record<string, string>>({})
  const [generalError, setGeneralError] = useState('')
  const [savingGeneral, setSavingGeneral] = useState(false)

  const nextKey = useRef(statuses.length)
  const [statusRows, setStatusRows] = useState<StatusRow[]>(
    statuses.map((value, key) => ({ key, value })),
  )
  const [statusError, setStatusError] = useState('')
  const [savingStatuses, setSavingStatuses] = useState(false)

  const [savingMembers, setSavingMembers] = useState<string[]>([])
  const [memberError, setMemberError] = useState('')

  const [confirmArchive, setConfirmArchive] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState('')

  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([loadBoardSettings(boardId), loadBoardMembers(boardId)])
      .then(([nextSettings, nextMembers]) => {
        if (!active) return
        setSettings(nextSettings)
        setName(nextSettings.name)
        setEgnyte(nextSettings.egnyteFolderUrl ?? '')
        setMembers(nextMembers)
      })
      .catch((cause) => {
        if (active)
          setLoadError(message(cause, 'Unable to load board settings. Try again.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [boardId, attempt])

  const busy = savingGeneral || savingStatuses || archiving || savingMembers.length > 0

  async function saveGeneral(event: FormEvent) {
    event.preventDefault()
    if (!settings || savingGeneral) return
    const changes: { name?: string; egnyteFolderUrl?: string } = {}
    const errors: Record<string, string> = {}
    if (!name.trim()) errors.name = 'Board name is required.'
    if (name.trim() !== settings.name) changes.name = name
    if (settings.egnyteFolderUrl !== null) {
      if (!egnyte.trim()) errors.egnyteFolderUrl = 'Egnyte folder link is required.'
      if (egnyte.trim() !== settings.egnyteFolderUrl) changes.egnyteFolderUrl = egnyte
    }
    setGeneralErrors(errors)
    setGeneralError('')
    if (Object.keys(errors).length) return
    if (!Object.keys(changes).length) {
      setNotice('No changes to save.')
      return
    }
    setSavingGeneral(true)
    try {
      const saved = await updateBoardSettings(boardId, changes)
      setSettings(saved)
      setName(saved.name)
      setEgnyte(saved.egnyteFolderUrl ?? '')
      onRenamed(saved.name)
      setNotice('Board settings saved.')
    } catch (cause) {
      if (cause instanceof BoardRoleError && Object.keys(cause.fieldErrors).length)
        setGeneralErrors(cause.fieldErrors)
      else setGeneralError(message(cause, 'Unable to save settings. Try again.'))
    } finally {
      setSavingGeneral(false)
    }
  }

  function focusStatus(index: number) {
    requestAnimationFrame(() =>
      document.getElementById(`board-status-${boardId}-${index}`)?.focus(),
    )
  }

  function moveStatus(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= statusRows.length) return
    setStatusRows((rows) => {
      const next = [...rows]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
    focusStatus(target)
  }

  async function saveStatuses(event: FormEvent) {
    event.preventDefault()
    if (savingStatuses) return
    const values = statusRows.map((row) => row.value.trim())
    const folded = values.map((value) => value.toLocaleLowerCase())
    if (!values.length) return setStatusError('Keep at least one status on the board.')
    if (values.some((value) => !value))
      return setStatusError('Status names cannot be blank.')
    if (new Set(folded).size !== folded.length)
      return setStatusError('Each status can appear only once.')
    setStatusError('')
    setSavingStatuses(true)
    try {
      const saved = await saveBoardStatuses(boardId, values)
      setStatusRows(saved.map((value) => ({ key: nextKey.current++, value })))
      onStatusesSaved(saved)
      setNotice('Status list saved.')
    } catch (cause) {
      setStatusError(message(cause, 'Unable to save statuses. Try again.'))
    } finally {
      setSavingStatuses(false)
    }
  }

  async function changeRole(member: BoardMemberRole, role: BoardRole) {
    if (role === member.role || savingMembers.includes(member.userId)) return
    setMemberError('')
    setSavingMembers((current) => [...current, member.userId])
    try {
      const saved = await updateMemberRole(boardId, member.userId, role)
      setMembers((current) =>
        current.map((entry) => (entry.userId === saved.userId ? saved : entry)),
      )
      setNotice(`${saved.name} is now ${ROLE_LABELS[saved.role]}.`)
      if (saved.userId === currentUserId) onAccessChanged()
    } catch (cause) {
      // The select shows the saved role again because members did not change.
      setMemberError(
        `${member.name}: ${message(cause, 'Unable to change role. Try again.')}`,
      )
    } finally {
      setSavingMembers((current) => current.filter((id) => id !== member.userId))
    }
  }

  async function confirmArchiveBoard() {
    if (archiving) return
    setArchiving(true)
    setArchiveError('')
    try {
      await archiveBoard(boardId)
      onArchived()
    } catch (cause) {
      setArchiveError(message(cause, 'Unable to archive the board. Try again.'))
      setArchiving(false)
    }
  }

  return (
    <WorkspaceDialog title="Board settings" busy={busy} onClose={onClose}>
      <span role="status" className="visually-hidden">
        {notice}
      </span>
      {loading ? (
        <p role="status">Loading board settings…</p>
      ) : loadError || !settings ? (
        <>
          <p role="alert" className="max-error">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              setLoadError('')
              setAttempt((n) => n + 1)
            }}
          >
            Retry loading settings
          </button>
        </>
      ) : (
        <div className="board-settings">
          <section aria-labelledby="board-settings-general">
            <h3 id="board-settings-general">General</h3>
            <form className="max-form" noValidate onSubmit={(e) => void saveGeneral(e)}>
              <fieldset disabled={savingGeneral}>
                <label>
                  Board name
                  <input
                    value={name}
                    maxLength={200}
                    aria-invalid={!!generalErrors.name}
                    aria-describedby={generalErrors.name ? 'board-name-error' : undefined}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                {generalErrors.name && (
                  <p id="board-name-error" className="max-error">
                    {generalErrors.name}
                  </p>
                )}
                {settings.egnyteFolderUrl !== null && (
                  <>
                    <label>
                      Egnyte folder link
                      <input
                        type="url"
                        value={egnyte}
                        aria-invalid={!!generalErrors.egnyteFolderUrl}
                        aria-describedby={
                          generalErrors.egnyteFolderUrl ? 'board-egnyte-error' : undefined
                        }
                        onChange={(event) => setEgnyte(event.target.value)}
                      />
                    </label>
                    {generalErrors.egnyteFolderUrl && (
                      <p id="board-egnyte-error" className="max-error">
                        {generalErrors.egnyteFolderUrl}
                      </p>
                    )}
                  </>
                )}
                {generalError && (
                  <p role="alert" className="max-error">
                    {generalError}
                  </p>
                )}
                <div className="max-dialog-actions">
                  <button className="max-primary" type="submit">
                    {savingGeneral ? 'Saving…' : 'Save settings'}
                  </button>
                </div>
              </fieldset>
            </form>
          </section>

          <section aria-labelledby="board-settings-statuses">
            <h3 id="board-settings-statuses">Statuses</h3>
            <form className="max-form" noValidate onSubmit={(e) => void saveStatuses(e)}>
              <fieldset disabled={savingStatuses}>
                <ol className="board-status-list">
                  {statusRows.map((row, index) => (
                    <li key={row.key}>
                      <input
                        id={`board-status-${boardId}-${index}`}
                        aria-label={`Status ${index + 1}`}
                        maxLength={50}
                        value={row.value}
                        onChange={(event) =>
                          setStatusRows((rows) =>
                            rows.map((entry) =>
                              entry.key === row.key
                                ? { ...entry, value: event.target.value }
                                : entry,
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        aria-label={`Move ${row.value || `status ${index + 1}`} up`}
                        disabled={index === 0}
                        onClick={() => moveStatus(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${row.value || `status ${index + 1}`} down`}
                        disabled={index === statusRows.length - 1}
                        onClick={() => moveStatus(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${row.value || `status ${index + 1}`}`}
                        onClick={() => {
                          setStatusRows((rows) => rows.filter((e) => e.key !== row.key))
                          focusStatus(Math.max(0, index - 1))
                        }}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ol>
                {statusRows.length === 0 && (
                  <p className="max-muted">No statuses. Add at least one before saving.</p>
                )}
                {statusError && (
                  <p role="alert" className="max-error">
                    {statusError}
                  </p>
                )}
                <div className="max-dialog-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusRows((rows) => [
                        ...rows,
                        { key: nextKey.current++, value: '' },
                      ])
                      focusStatus(statusRows.length)
                    }}
                  >
                    + Add status
                  </button>
                  <button className="max-primary" type="submit">
                    {savingStatuses ? 'Saving…' : 'Save statuses'}
                  </button>
                </div>
              </fieldset>
            </form>
          </section>

          <section aria-labelledby="board-settings-members">
            <h3 id="board-settings-members">Members</h3>
            {members.length === 0 ? (
              <p className="max-muted">No members can sign in to this board yet.</p>
            ) : (
              <table className="board-members">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Role</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.userId}>
                      <th scope="row">
                        {member.name}
                        {member.userId === currentUserId && ' (you)'}
                      </th>
                      <td>
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          disabled={savingMembers.includes(member.userId)}
                          onChange={(event) =>
                            void changeRole(member, event.target.value as BoardRole)
                          }
                        >
                          {(Object.keys(ROLE_LABELS) as BoardRole[]).map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {memberError && (
              <p role="alert" className="max-error">
                {memberError}
              </p>
            )}
          </section>

          <section aria-labelledby="board-settings-permissions">
            <h3 id="board-settings-permissions">Editor permissions</h3>
            <label className="max-check">
              <input
                type="checkbox"
                checked={settings.permissionSettings.editorsCanManageSections}
                disabled
                aria-describedby="board-permissions-note"
              />
              Editors can add, rename and reorder sections
            </label>
            <label className="max-check">
              <input
                type="checkbox"
                checked={settings.permissionSettings.editorsCanManageStatuses}
                disabled
                aria-describedby="board-permissions-note"
              />
              Editors can change the status list
            </label>
            <p id="board-permissions-note" className="max-muted">
              {settings.permissionSettingsLocked
                ? 'Awaiting a decision. These stay off for now.'
                : 'Changes apply to every editor on this board.'}
            </p>
          </section>

          <section aria-labelledby="board-settings-archive">
            <h3 id="board-settings-archive">Archive board</h3>
            {confirmArchive ? (
              <div role="group" aria-label="Confirm archive board">
                <p>
                  Archive this board? Members will no longer see it in their board
                  list. Its items and history are kept.
                </p>
                {archiveError && (
                  <p role="alert" className="max-error">
                    {archiveError}
                  </p>
                )}
                <div className="max-dialog-actions">
                  <button
                    type="button"
                    disabled={archiving}
                    onClick={() => setConfirmArchive(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="board-danger"
                    autoFocus
                    disabled={archiving}
                    onClick={() => void confirmArchiveBoard()}
                  >
                    {archiving ? 'Archiving…' : 'Archive board'}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmArchive(true)}>
                Archive board…
              </button>
            )}
          </section>
        </div>
      )}
    </WorkspaceDialog>
  )
}
