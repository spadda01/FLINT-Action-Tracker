import { useEffect, useState } from 'react'
import WorkspaceDialog from './WorkspaceDialog'
import {
  loadBoardMembers,
  loadMemberOptions,
  updateBoardMembers,
  type MemberOption,
} from '../services/memberService'

function ManageBoardMembers({ boardId }: { boardId: string }) {
  const [authorized, setAuthorized] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [options, setOptions] = useState<MemberOption[]>([])
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true

    loadBoardMembers(boardId)
      .then((result) => {
        if (active) {
          setMembers(result)
          setAuthorized(true)
        }
      })
      .catch(() => {
        if (active) setAuthorized(false)
      })

    return () => {
      active = false
    }
  }, [boardId])

  async function openManager() {
    setError('')
    setMessage('')
    setIsOpen(true)

    try {
      const result = await loadMemberOptions()
      setOptions(result)
    } catch {
      setError('Unable to load employees and groups.')
    }
  }

  function addMember() {
    const member = options.find(
      (option) => `${option.type}:${option.id}` === selected,
    )

    if (!member) return

    setMembers((current) => [...current, member])
    setSelected('')
    setMessage('')
  }

  async function saveMembers() {
    setError('')
    setMessage('')
    setSaving(true)

    try {
      await updateBoardMembers(
        boardId,
        members.map(({ id, type }) => ({ id, type })),
      )

      setMessage('Board members updated successfully.')
      setIsOpen(false)
    } catch {
      setError('Unable to update board members.')
    } finally {
      setSaving(false)
    }
  }

  if (!authorized) return null

  return (
    <section aria-label="Board membership">
      <button
        type="button"
        onClick={openManager}
        disabled={isOpen}
      >
        Manage Members
      </button>

      {message && <p role="status">{message}</p>}

      {isOpen && (
        <WorkspaceDialog title="Manage Board Members" busy={saving} onClose={() => setIsOpen(false)}>
          <div className="max-form max-member-manager">
          <p className="max-muted">Add employees or groups to this board. Only administrators can save membership changes.</p>

          <div className="max-member-manager-list">
          {members.map((member) => (
            <div className="max-member-manager-row" key={`${member.type}:${member.id}`}>
              <span>
                {member.name} (
                {member.type === 'user' ? 'Employee' : 'Group'})
              </span>

              <button
                type="button"
                aria-label={`Remove ${member.name}`}
                disabled={saving}
                onClick={() =>
                  setMembers((current) =>
                    current.filter(
                      (entry) =>
                        entry.id !== member.id ||
                        entry.type !== member.type,
                    ),
                  )
                }
              >
                Remove
              </button>
            </div>
          ))}
          </div>

          <label htmlFor="new-board-member">
            Add an employee or group
          </label>

          <select
            id="new-board-member"
            value={selected}
            disabled={saving}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">Select an employee or group</option>

            {options
              .filter(
                (option) =>
                  !members.some(
                    (member) =>
                      member.id === option.id &&
                      member.type === option.type,
                  ),
              )
              .map((option) => (
                <option
                  key={`${option.type}:${option.id}`}
                  value={`${option.type}:${option.id}`}
                >
                  {option.name} (
                  {option.type === 'user' ? 'Employee' : 'Group'})
                </option>
              ))}
          </select>

          {error && <p role="alert">{error}</p>}
          <div className="max-dialog-actions">
            <button type="button" disabled={!selected || saving} onClick={addMember}>
              Add Member
            </button>
            <button type="button" disabled={saving} onClick={() => setIsOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="max-primary"
              onClick={saveMembers}
              disabled={saving || members.length === 0}
            >
              {saving ? 'Saving...' : 'Save Members'}
            </button>
          </div>
          </div>
        </WorkspaceDialog>
      )}
    </section>
  )
}

export default ManageBoardMembers
