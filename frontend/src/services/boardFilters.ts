import type { OwnerType } from './ownerTypes'

export type BoardFilters = {
    attention: boolean
    hideCompleted: boolean
    priority: string[]
    status: string[]
    ownerType: OwnerType[]
    sort: string
}

const storagePrefix = 'flint.boardFilters.'
const ownerTypes: OwnerType[] = ['staff', 'external', 'organization']
const sortOptions = ['', 'target', 'priority', 'status', 'ownerType', 'attention']

function storageKey(userId: string, boardId: string): string {
    return `${storagePrefix}${encodeURIComponent(userId)}.${encodeURIComponent(boardId)}`
}

function isBoardFilters(value: unknown): value is BoardFilters {
    if (!value || typeof value !== 'object') return false
    const filters = value as Record<string, unknown>
    return (
        typeof filters.attention === 'boolean' &&
        typeof filters.hideCompleted === 'boolean' &&
        Array.isArray(filters.priority) &&
        filters.priority.every((priority) => typeof priority === 'string') &&
        Array.isArray(filters.status) &&
        filters.status.every((status) => typeof status === 'string') &&
        Array.isArray(filters.ownerType) &&
        filters.ownerType.every(
            (ownerType) =>
                typeof ownerType === 'string' &&
                ownerTypes.includes(ownerType as OwnerType),
        ) &&
        typeof filters.sort === 'string' &&
        sortOptions.includes(filters.sort)
    )
}

export function readBoardFilters(userId: string, boardId: string): BoardFilters | null {
    try {
        const stored = localStorage.getItem(storageKey(userId, boardId))
        if (!stored) return null
        const filters: unknown = JSON.parse(stored)
        return isBoardFilters(filters) ? filters : null
    } catch {
        return null
    }
}

export function saveBoardFilters(
    userId: string,
    boardId: string,
    filters: BoardFilters,
): void {
    try {
        localStorage.setItem(storageKey(userId, boardId), JSON.stringify(filters))
    } catch {
        // Keep filter changes available in memory when browser storage is unavailable.
    }
}
