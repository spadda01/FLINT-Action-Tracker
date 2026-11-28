import { useCallback, useEffect, useRef, useState } from 'react'
import type { Board } from '../boards'
import { BoardRequestError, loadBoard } from '../services/boardService'
import {
  READ_ONLY_PERMISSIONS,
  ROLE_LABELS,
  ROLE_SUMMARIES,
  loadBoardAccess,
  type BoardAccess,
} from '../services/boardRoleService'
import BoardWorkspace from './BoardWorkspace'
import './BoardSettings.css'

type BoardPageProps = {
  boardId: string
  onOpened: (boardId: string) => void
}

function BoardPage({ boardId, onOpened }: BoardPageProps) {
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const [access, setAccess] = useState<BoardAccess | null>(null)
  const [accessError, setAccessError] = useState('')
  const [accessAttempt, setAccessAttempt] = useState(0)
  const [archived, setArchived] = useState(false)

  useEffect(() => {
    let active = true

    async function fetchBoard() {
      setIsLoading(true)
      setBoard(null)
      setError('')

      try {
        //check server access again when opening a board
        const result = await loadBoard(boardId)

        if (active) {
          setBoard(result)
          onOpened(result.id)
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof BoardRequestError && cause.status === 404
              ? 'This board is unavailable or you do not have access.'
              : 'Unable to open this board. Please try again.',
          )
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void fetchBoard()

    // ignore an old request if the user leaves this board.
    return () => {
      active = false
    }
  }, [boardId, attempt, onOpened])

  useEffect(() => {
    if (board) {
      heading.current?.focus()
    }
  }, [board])

  // The role decides which controls appear. The server checks it again on
  // every change, so a stale role can only hide controls, never grant them.
  const boardLoadedId = board?.id
  useEffect(() => {
    if (!boardLoadedId) return
    let active = true
    loadBoardAccess(boardLoadedId)
      .then((result) => {
        if (active) {
          setAccess(result)
          setAccessError('')
        }
      })
      .catch(() => {
        if (active) {
          setAccess(null)
          setAccessError(
            'Unable to load your role for this board. It is shown read-only until your role loads.',
          )
        }
      })
    return () => {
      active = false
    }
  }, [boardLoadedId, accessAttempt])

  const refreshAccess = useCallback(() => setAccessAttempt((n) => n + 1), [])

  return (
    <>
      {isLoading ? (
        <p role="status">Opening board…</p>
      ) : error ? (
        <section className="boards-error" aria-label="Board opening error">
          <p role="alert">{error}</p>

          <button
            className="boards-retry"
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Retry
          </button>
        </section>
      ) : archived ? (
        <section className="board-workspace" aria-label="Board archived">
          <p role="status">Board archived. Members will no longer see it.</p>
          <a className="boards-back" href="#/">
            Back to boards
          </a>
        </section>
      ) : (
        board && (
          <section
            className="board-workspace"
            aria-labelledby="opened-board-heading"
          >
            <a className="boards-back max-board-return" href="#/">
              Back to boards
            </a>
            <h1 id="opened-board-heading" ref={heading} tabIndex={-1}>
              {board.name}
              <span aria-hidden="true"> - Action Tracker</span>
            </h1>

            <p className="max-board-subtitle">
              {board.type} Board — Coordination and Follow-up Items
            </p>
            {access && (
              <p className="board-role">
                <span className="board-role-badge">
                  Your role: {ROLE_LABELS[access.role]}
                </span>
                {ROLE_SUMMARIES[access.role]}
              </p>
            )}
            {accessError && (
              <p role="alert" className="max-error">
                {accessError}{' '}
                <button type="button" onClick={refreshAccess}>
                  Retry loading role
                </button>
              </p>
            )}
            <nav className="max-board-tabs" aria-label="Board views">
              <button type="button" aria-current="page">
                Table
              </button>
              <button
                type="button"
                disabled
                title="Status Board is planned for a later sprint"
              >
                Status Board
              </button>
              <button
                type="button"
                disabled
                title="Meeting view is planned for a later sprint"
              >
                Meeting
              </button>
            </nav>
            {access || accessError ? (
              <BoardWorkspace
                boardId={board.id}
                currentUserId={access?.userId ?? ''}
                permissions={access?.permissions ?? READ_ONLY_PERMISSIONS}
                onBoardRenamed={(name) =>
                  setBoard((current) => (current ? { ...current, name } : current))
                }
                onBoardArchived={() => setArchived(true)}
                onAccessChanged={refreshAccess}
              />
            ) : (
              <p role="status">Checking your board role…</p>
            )}

          </section>
        )
      )}
    </>
  )
}

export default BoardPage
