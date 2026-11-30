import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ManageBoardMembers from './ManageBoardMembers'
import {
  loadBoardMembers,
  loadMemberOptions,
  updateBoardMembers,
} from '../services/memberService'

vi.mock('../services/memberService', () => ({
  loadBoardMembers: vi.fn(),
  loadMemberOptions: vi.fn(),
  updateBoardMembers: vi.fn(),
}))

describe('ManageBoardMembers', () => {
  beforeEach(() => {
    vi.resetAllMocks()

    vi.mocked(loadBoardMembers).mockResolvedValue([
      { id: 'E001', name: 'John Smith', type: 'user' },
      { id: 'E002', name: 'Sarah Lee', type: 'user' },
    ])

    vi.mocked(loadMemberOptions).mockResolvedValue([
      { id: 'E001', name: 'John Smith', type: 'user' },
      { id: 'E002', name: 'Sarah Lee', type: 'user' },
      { id: 'G001', name: 'Engineering', type: 'group' },
    ])

    vi.mocked(updateBoardMembers).mockResolvedValue(undefined)
  })

  it('allows an admin to add a group and remove a member', async () => {
    const user = userEvent.setup()

    render(<ManageBoardMembers boardId="B001" />)

    await user.click(
      await screen.findByRole('button', { name: 'Manage Members' }),
    )

    await screen.findByRole('option', { name: 'Engineering (Group)' })

    await user.selectOptions(
      screen.getByLabelText('Add an employee or group'),
      'group:G001',
    )

    await user.click(
      screen.getByRole('button', { name: 'Add Member' }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Remove Sarah Lee' }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Save Members' }),
    )

    expect(updateBoardMembers).toHaveBeenCalledWith('B001', [
      { id: 'E001', type: 'user' },
      { id: 'G001', type: 'group' },
    ])

    expect(
      await screen.findByText('Board members updated successfully.'),
    ).toBeInTheDocument()
  })

  it('hides membership management when access is denied', async () => {
    vi.mocked(loadBoardMembers).mockRejectedValue(
      new Error('Access denied'),
    )

    render(<ManageBoardMembers boardId="B001" />)

    expect(
      screen.queryByRole('button', { name: 'Manage Members' }),
    ).not.toBeInTheDocument()
  })

  it('displays an error when saving members fails', async () => {
    const user = userEvent.setup()

    vi.mocked(updateBoardMembers).mockRejectedValue(
      new Error('Save failed'),
    )

    render(<ManageBoardMembers boardId="B001" />)

    await user.click(
      await screen.findByRole('button', { name: 'Manage Members' }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Save Members' }),
    )

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent('Unable to update board members.')
  })
})