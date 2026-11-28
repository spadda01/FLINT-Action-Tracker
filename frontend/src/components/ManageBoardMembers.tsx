import { useEffect, useState } from 'react'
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

    setAuthorized(false)
    setIsOpen(false)
    setError('')
    setMessage('')
    setSelected('')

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
        <div className="max-form">
          <h2>Manage Board Members</h2>

          {members.map((member) => (
            <div key={`${member.type}:${member.id}`}>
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

          <button
            type="button"
            disabled={!selected || saving}
            onClick={addMember}
          >
            Add Member
          </button>

          <button
            type="button"
            onClick={saveMembers}
            disabled={saving || members.length === 0}
          >
            {saving ? 'Saving...' : 'Save Members'}
          </button>

          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </section>
  )
}

export default ManageBoardMembers