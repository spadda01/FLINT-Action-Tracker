import { useEffect, useState, type FormEvent } from 'react'
import {
  archiveBoard,
  loadBoardMembers,
  loadBoardSettings,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  saveBoardStatuses,
  setMemberRole,
  updateBoardSettings,
  type BoardAccess,
  type BoardMemberRole,
  type BoardRole,
  type BoardSettings,
} from '../services/boardRoleService'
import WorkspaceDialog from './WorkspaceDialog'

type Props = {
  boardId: string
  access: BoardAccess
  statuses: string[]
  onClose: () => void
  onSettingsSaved: (settings: BoardSettings) => void
  onStatusesSaved: (statuses: string[]) => void
  // Roles or permission settings changed, so the signed-in user's own
  // access may have too.
  onAccessChanged: () => void
  onArchived: () => void
}

const message = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback

// AT-88: admin area for a board. Each part appears only when the user's role
// allows it; the server checks the same rules again on every save.
export default function BoardSettingsDialog({
  boardId,
  access,
  statuses,
  onClose,
  onSettingsSaved,
  onStatusesSaved,
  onAccessChanged,
  onArchived,
}: Props) {
  const { can } = access
  const [loading, setLoading] = useState(can.manageSettings || can.manageMembers)
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)

  // Board details and editor permissions
  const [settings, setSettings] = useState<BoardSettings | null>(null)
  const [name, setName] = useState('')
  const [egnyteUrl, setEgnyteUrl] = useState('')
  const [sectionsAllowed, setSectionsAllowed] = useState(
    access.permissions.editorsCanManageSections,
  )
  const [statusesAllowed, setStatusesAllowed] = useState(
    access.permissions.editorsCanManageStatuses,
  )
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [settingsNotice, setSettingsNotice] = useState('')

  // Status list
  const [statusDraft, setStatusDraft] = useState<string[]>(statuses)
  const [newStatus, setNewStatus] = useState('')
  const [statusError, setStatusError] = useState('')
  const [statusSaving, setStatusSaving] = useState(false)
  const [statusNotice, setStatusNotice] = useState('')

  // Members
  const [members, setMembers] = useState<BoardMemberRole[]>([])
  const [roleDrafts, setRoleDrafts] = useState<Record<string, BoardRole>>({})
  const [roleSaving, setRoleSaving] = useState<string | null>(null)
  const [roleError, setRoleError] = useState<{ userId: string; text: string } | null>(null)
  const [roleNotice, setRoleNotice] = useState('')

  // Archive
  const [archiveConfirmed, setArchiveConfirmed] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState('')

  useEffect(() => {
    if (!can.manageSettings && !can.manageMembers) return
    let active = true
    // Retry resets loading and the error before bumping loadAttempt.
    Promise.all([
      can.manageSettings ? loadBoardSettings(boardId) : Promise.resolve(null),
      can.manageMembers ? loadBoardMembers(boardId) : Promise.resolve(null),
    ])
      .then(([loadedSettings, loadedMembers]) => {
        if (!active) return
        if (loadedSettings) {
          setSettings(loadedSettings)
          setName(loadedSettings.name)
          setEgnyteUrl(loadedSettings.egnyteFolderUrl ?? '')
          setSectionsAllowed(loadedSettings.permissions.editorsCanManageSections)
          setStatusesAllowed(loadedSettings.permissions.editorsCanManageStatuses)
        }
        if (loadedMembers) {
          setMembers(loadedMembers)
          setRoleDrafts(
            Object.fromEntries(loadedMembers.map((m) => [m.userId, m.role])),
          )
        }
      })
      .catch((cause) => {
        if (active) setLoadError(message(cause, 'Unable to load board settings.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [boardId, can.manageSettings, can.manageMembers, loadAttempt])

  const busy = settingsSaving || statusSaving || roleSaving !== null || archiving

  async function saveSettings(event: FormEvent) {
    event.preventDefault()
    if (!settings || settingsSaving) return
    if (!name.trim()) {
      setSettingsError('Board name is required.')
      return
    }
    setSettingsSaving(true)
    setSettingsError('')
    setSettingsNotice('')
    try {
      const saved = await updateBoardSettings(boardId, {
        name,
        ...(settings.egnyteFolderUrl !== null ? { egnyteFolderUrl: egnyteUrl } : {}),
        editorsCanManageSections: sectionsAllowed,
        editorsCanManageStatuses: statusesAllowed,
      })
      setSettings(saved)
      setName(saved.name)
      setSettingsNotice('Board settings saved.')
      onSettingsSaved(saved)
      onAccessChanged()
    } catch (cause) {
      setSettingsError(message(cause, 'Unable to save board settings. Try again.'))
    } finally {
      setSettingsSaving(false)
    }
  }

  function addStatus(event: FormEvent) {
    event.preventDefault()
    const value = newStatus.trim()
    if (!value) {
      setStatusError('Enter a status name.')
      return
    }
    if (statusDraft.some((s) => s.toLowerCase() === value.toLowerCase())) {
      setStatusError(`${value} is already on the list.`)
      return
    }
    setStatusDraft((current) => [...current, value])
    setNewStatus('')
    setStatusError('')
  }

  function moveStatus(index: number, direction: -1 | 1) {
    const next = [...statusDraft]
    ;[next[index], next[index + direction]] = [next[index + direction], next[index]]
    setStatusDraft(next)
    // Keep keyboard focus on the same button for the moved status.
    requestAnimationFrame(() =>
      document
        .getElementById(`status-${index + direction}-${direction < 0 ? 'up' : 'down'}`)
        ?.focus(),
    )
  }

  async function saveStatuses() {
    if (statusSaving) return
    setStatusSaving(true)
    setStatusError('')
    setStatusNotice('')
    try {
      const saved = await saveBoardStatuses(boardId, statusDraft)
      setStatusDraft(saved)
      setStatusNotice('Statuses saved.')
      onStatusesSaved(saved)
    } catch (cause) {
      setStatusError(message(cause, 'Unable to save statuses. Try again.'))
    } finally {
      setStatusSaving(false)
    }
  }

  async function saveRole(member: BoardMemberRole) {
    const role = roleDrafts[member.userId]
    if (roleSaving || role === member.role) return
    setRoleSaving(member.userId)
    setRoleError(null)
    setRoleNotice('')
    try {
      const saved = await setMemberRole(boardId, member.userId, role)
      setMembers(saved)
      setRoleDrafts(Object.fromEntries(saved.map((m) => [m.userId, m.role])))
      setRoleNotice(`${member.name} is now ${ROLE_LABELS[role].toLowerCase()}.`)
      onAccessChanged()
    } catch (cause) {
      setRoleError({
        userId: member.userId,
        text: message(cause, 'Unable to change the role. Try again.'),
      })
    } finally {
      setRoleSaving(null)
    }
  }

  async function confirmArchive(event: FormEvent) {
    event.preventDefault()
    if (!archiveConfirmed || archiving) return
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

  const statusesChanged =
    statusDraft.length !== statuses.length ||
    statusDraft.some((status, index) => status !== statuses[index])

  return (
    <WorkspaceDialog title="Board settings" busy={busy} onClose={onClose}>
      <div className="max-settings">
        <p className="max-muted">
          Your role: <strong>{ROLE_LABELS[access.role]}</strong>.{' '}
          {ROLE_DESCRIPTIONS[access.role]}
        </p>

        {loading ? (
          <p role="status">Loading board settings…</p>
        ) : loadError ? (
          <>
            <p role="alert" className="max-error">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                setLoadError('')
                setLoadAttempt((n) => n + 1)
              }}
            >
              Retry loading settings
            </button>
          </>
        ) : (
          <>
            {can.manageSettings && settings && (
              <form className="max-form" onSubmit={(event) => void saveSettings(event)}>
                <fieldset disabled={settingsSaving}>
                  <legend>Board details</legend>
                  <label>
                    Board name
                    <input
                      required
                      maxLength={200}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </label>
                  {settings.egnyteFolderUrl !== null && (
                    <label>
                      Egnyte folder link
                      <input
                        type="url"
                        required
                        value={egnyteUrl}
                        onChange={(event) => setEgnyteUrl(event.target.value)}
                      />
                    </label>
                  )}
                </fieldset>
                <fieldset disabled={settingsSaving}>
                  <legend>Editor permissions</legend>
                  <p className="max-muted">
                    Awaiting a stakeholder decision. Admins can always do both.
                  </p>
                  <label className="max-check">
                    <input
                      type="checkbox"
                      checked={sectionsAllowed}
                      onChange={(event) => setSectionsAllowed(event.target.checked)}
                    />
                    Editors can add, rename and reorder sections
                  </label>
                  <label className="max-check">
                    <input
                      type="checkbox"
                      checked={statusesAllowed}
                      onChange={(event) => setStatusesAllowed(event.target.checked)}
                    />
                    Editors can change the board's status list
                  </label>
                </fieldset>
                {settingsError && (
                  <p role="alert" className="max-error">
                    {settingsError}
                  </p>
                )}
                <p role="status" className="max-muted">
                  {settingsNotice}
                </p>
                <div className="max-dialog-actions">
                  <button className="max-primary" type="submit" disabled={settingsSaving}>
                    {settingsSaving
                      ? 'Saving…'
                      : settingsError
                        ? 'Retry save'
                        : 'Save settings'}
                  </button>
                </div>
              </form>
            )}

            {can.manageStatuses && (
              <section className="max-form" aria-labelledby="board-statuses-heading">
                <h3 id="board-statuses-heading">Statuses</h3>
                <p className="max-muted">
                  Shown in this order in each item's status menu. Complete must stay,
                  and statuses still used by items can't be removed.
                </p>
                <ol className="max-status-list">
                  {statusDraft.map((status, index) => (
                    <li key={status}>
                      <span>{status}</span>
                      <button
                        id={`status-${index}-up`}
                        type="button"
                        aria-label={`Move ${status} up`}
                        disabled={index === 0 || statusSaving}
                        onClick={() => moveStatus(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        id={`status-${index}-down`}
                        type="button"
                        aria-label={`Move ${status} down`}
                        disabled={index === statusDraft.length - 1 || statusSaving}
                        onClick={() => moveStatus(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${status}`}
                        disabled={statusSaving}
                        onClick={() =>
                          setStatusDraft((current) => current.filter((s) => s !== status))
                        }
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ol>
                <form className="max-inline-form" onSubmit={addStatus}>
                  <label>
                    New status
                    <input
                      maxLength={50}
                      value={newStatus}
                      disabled={statusSaving}
                      onChange={(event) => setNewStatus(event.target.value)}
                    />
                  </label>
                  <button type="submit" disabled={statusSaving}>
                    Add status
                  </button>
                </form>
                {statusError && (
                  <p role="alert" className="max-error">
                    {statusError}
                  </p>
                )}
                <p role="status" className="max-muted">
                  {statusNotice}
                </p>
                <div className="max-dialog-actions">
                  <button
                    type="button"
                    disabled={statusSaving || !statusesChanged}
                    onClick={() => {
                      setStatusDraft(statuses)
                      setStatusError('')
                    }}
                  >
                    Undo changes
                  </button>
                  <button
                    className="max-primary"
                    type="button"
                    disabled={statusSaving || statusDraft.length === 0 || !statusesChanged}
                    onClick={() => void saveStatuses()}
                  >
                    {statusSaving ? 'Saving…' : 'Save statuses'}
                  </button>
                </div>
              </section>
            )}

            {can.manageMembers && (
              <section className="max-form" aria-labelledby="board-members-heading">
                <h3 id="board-members-heading">Member roles</h3>
                {members.length === 0 ? (
                  <p>No members can open this board yet.</p>
                ) : (
                  <table className="max-members">
                    <thead>
                      <tr>
                        <th scope="col">Member</th>
                        <th scope="col">Role</th>
                        <th scope="col">
                          <span className="visually-hidden">Save</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((member) => (
                        <tr key={member.userId}>
                          <td>
                            {member.name}
                            {member.isCurrentUser && ' (you)'}
                          </td>
                          <td>
                            <select
                              aria-label={`Role for ${member.name}`}
                              value={roleDrafts[member.userId] ?? member.role}
                              disabled={roleSaving !== null}
                              onChange={(event) =>
                                setRoleDrafts((current) => ({
                                  ...current,
                                  [member.userId]: event.target.value as BoardRole,
                                }))
                              }
                            >
                              {(Object.keys(ROLE_LABELS) as BoardRole[]).map((role) => (
                                <option key={role} value={role}>
                                  {ROLE_LABELS[role]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <button
                              type="button"
                              aria-label={`Save role for ${member.name}`}
                              disabled={
                                roleSaving !== null ||
                                (roleDrafts[member.userId] ?? member.role) === member.role
                              }
                              onClick={() => void saveRole(member)}
                            >
                              {roleSaving === member.userId
                                ? 'Saving…'
                                : roleError?.userId === member.userId
                                  ? 'Retry save'
                                  : 'Save role'}
                            </button>
                            {roleError?.userId === member.userId && (
                              <p role="alert" className="max-error">
                                {roleError.text}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p role="status" className="max-muted">
                  {roleNotice}
                </p>
              </section>
            )}

            {can.manageArchive && (
              <form
                className="max-form max-danger-zone"
                onSubmit={(event) => void confirmArchive(event)}
              >
                <fieldset disabled={archiving}>
                  <legend>Archive board</legend>
                  <p className="max-muted">
                    The board leaves everyone's board list. Its items and history are kept.
                  </p>
                  <label className="max-check">
                    <input
                      type="checkbox"
                      checked={archiveConfirmed}
                      onChange={(event) => setArchiveConfirmed(event.target.checked)}
                    />
                    I understand members will no longer be able to open this board
                  </label>
                </fieldset>
                {archiveError && (
                  <p role="alert" className="max-error">
                    {archiveError}
                  </p>
                )}
                <div className="max-dialog-actions">
                  <button
                    className="max-primary"
                    type="submit"
                    disabled={!archiveConfirmed || archiving}
                  >
                    {archiving ? 'Archiving…' : 'Archive board'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </WorkspaceDialog>
  )
}
