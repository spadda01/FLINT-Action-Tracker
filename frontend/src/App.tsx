import { useCallback, useEffect, useState } from 'react'
import './App.css'
import type { Board } from './boards'
import { loadBoards, loadCurrentUser, restoreBoard } from './services/boardService'
import { readRecentBoards, saveRecentBoards } from './services/recentBoards'
import BoardList from './components/BoardList'
import BoardPage from './components/BoardPage'
import { searchBoards } from './components/board_search'
import { openBoard } from './components/navigation'
import { moveBoardToFront } from './components/recently_opened_ordering'
import CreateProjectBoard from './pages/CreateProjectBoard'
import CreateTeamBoard from './pages/CreateTeamBoard'
import AppShell from './components/AppShell'
import WorkspaceDialog from './components/WorkspaceDialog'

// read the selected board from a URL such as #/boards/project-1.
function boardIdFromLocation(): string | null {
  const match = /^#\/boards\/(.+)$/.exec(window.location.hash)

  try {
    return match ? decodeURIComponent(match[1]) : null
  } catch {
    return null
  }
}

function App() {
  const [boards, setBoards] = useState<Board[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [restoreError, setRestoreError] = useState('')
  const [isRestoring, setIsRestoring] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [searchText, setSearchText] = useState('')
  const [userId, setUserId] = useState('')
  const [isAppAdmin, setIsAppAdmin] = useState(false)
  const [recentHistory, setRecentHistory] = useState<string[]>([])
  const [boardId, setBoardId] = useState(boardIdFromLocation)
  const [isCreatingProject, setIsCreatingProject] = useState(
    () => window.location.hash === '#/create-project-board',
  )
  const [isCreatingTeam, setIsCreatingTeam] = useState(
    () => window.location.hash === '#/create-team-board',
  )

  // keep the displayed board in sync with navigation and browser back/forward
  useEffect(() => {
    const syncRoute = () => {
      setBoardId(boardIdFromLocation())
      setIsCreatingProject(window.location.hash === '#/create-project-board')
      setIsCreatingTeam(window.location.hash === '#/create-team-board')
      if (!window.location.hash || window.location.hash === '#/') {
        setLoadAttempt((attempt) => attempt + 1)
      }
    }
    window.addEventListener('hashchange', syncRoute)
    return () => {
      window.removeEventListener('hashchange', syncRoute)
    }
  }, [])

  useEffect(() => {
    let active = true

    async function fetchBoards() {
      setIsLoading(true)
      setError('')
      setBoards([])

      try {
        const [loadedBoards, user] = await Promise.all([
          loadBoards(),
          loadCurrentUser(),
        ])

        if (active) {
          setBoards(loadedBoards)
          setUserId(user.id)
          setIsAppAdmin(user.isAppAdmin === true)
          setRecentHistory(readRecentBoards(user.id))
        }
      } catch {
        if (active) {
          setError('Unable to load your boards. Please try again.')
        }
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void fetchBoards()

    return () => {
      active = false
    }
  }, [loadAttempt])

  useEffect(() => {
    if (userId) {
      saveRecentBoards(userId, recentHistory)
    }
  }, [userId, recentHistory])

  // record the visit only after BoardPage receives server approval
  const recordOpened = useCallback((id: string) => {
    setRecentHistory((history) => moveBoardToFront(history, id))
  }, [])

    async function handleRestoreBoard(board: Board) {
    if (isRestoring) return

    setRestoreError('')
    setIsRestoring(true)

    try {
      await restoreBoard(board.id)
      setLoadAttempt((attempt) => attempt + 1)
    } catch {
      setRestoreError('Unable to restore board. Please try again.')
    } finally {
      setIsRestoring(false)
    }
  }


  function selectBoard(board: Board) {
    // give the helper a copy so it cannot directly change react state
    openBoard(board.id, boards, [...recentHistory], (id) => {
      window.location.hash = `/boards/${encodeURIComponent(id)}`
    })
  }

  const { Project: projectBoards, Team: teamBoards } = searchBoards(
    boards,
    searchText,
    recentHistory,
  )

  const noMatches =
    searchText.trim() !== '' && projectBoards.length + teamBoards.length === 0

  return (
    <AppShell boards={boards} boardId={boardId}>
      <main id="main-content" className="boards-page" tabIndex={-1}>
        {(!boardId || isCreatingTeam || isCreatingProject) && (
          <header>
            <h1>
              {isCreatingTeam
                ? 'Create Team Board'
                : isCreatingProject
                  ? 'Create Project Board'
                  : boardId
                    ? 'Board workspace'
                    : 'Your boards'}
            </h1>
            <p>Find and open your project and team boards.</p>
            <nav
              aria-label="Board creation"
              style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}
            >
              <a className="boards-back" href="#/create-project-board">
                Create project board
              </a>
              <a className="boards-back" href="#/create-team-board">
                Create team board
              </a>
            </nav>
          </header>
        )}

        {isCreatingTeam ? (
          <WorkspaceDialog
            title="Create Team Board"
            onClose={() => {
              window.location.hash = '#/'
            }}
          >
            <CreateTeamBoard
              hideHeading
              onCancel={() => {
                window.location.hash = '#/'
              }}
              onCreated={() => setLoadAttempt((attempt) => attempt + 1)}
            />
          </WorkspaceDialog>
        ) : isCreatingProject ? (
          <section className="board-list creation-page">
            <a className="boards-back" href="#/">
              Back to boards
            </a>
            <CreateProjectBoard
              onCreated={() => setLoadAttempt((attempt) => attempt + 1)}
            />
          </section>
        ) : isLoading ? (
          <p role="status">Loading your boards…</p>
        ) : error ? (
          <section className="boards-error" aria-label="Board loading error">
            <p role="alert">{error}</p>
            <button
              type="button"
              className="boards-retry"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              Retry
            </button>
          </section>
        ) : boardId ? (
          <BoardPage key={boardId} boardId={boardId} onOpened={recordOpened} />
        ) : (
          <>
            <form
              className="board-search"
              role="search"
              onSubmit={(event) => event.preventDefault()}
            >
              <label htmlFor="board-search">Search boards</label>

              <div className="board-search-controls">
                <input
                  id="board-search"
                  type="search"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />

                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  disabled={searchText.length === 0}
                >
                  Clear search
                </button>
              </div>
            </form>

            {restoreError && <p role="alert">{restoreError}</p>}
            {isRestoring && <p role="status">Restoring board…</p>}

            {noMatches ? (
              <section className="board-list" aria-label="Search results">
                <h2>No matching boards</h2>
                <p role="status">
                  No boards match your search. Try another name or clear your
                  search.
                </p>
              </section>
            ) : (
              <>
                                <BoardList
                  title="Project Boards"
                  headingId="project-heading"
                  boards={projectBoards}
                  onSelectBoard={selectBoard}
                  onRestoreBoard={isAppAdmin && !isRestoring ? handleRestoreBoard : undefined}
                />

                <BoardList
                  title="Team Boards"
                  headingId="team-heading"
                  boards={teamBoards}
                  onSelectBoard={selectBoard}
                  onRestoreBoard={isAppAdmin && !isRestoring ? handleRestoreBoard : undefined}
                />
              </>
            )}
          </>
        )}
      </main>
    </AppShell>
  )
}

export default App
