export interface SortableMemo {
  id: string
  isPinned: boolean
  createdAt: Date | string
}

export interface MemoFilterable extends SortableMemo {
  content: string
  space: string | null
  metadata: { tags?: string[] } | null
}

export interface MemoFilterOptions {
  onlyPinned?: boolean
  onlyTasks?: boolean
  tag?: string | null
  space?: string | null
  date?: string | null
  searchQuery?: string
}

/** Format a Date or ISO timestamp into local YYYY-MM-DD for calendar & date-filter matching. */
export function toLocalDateKey(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return ""
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

/** Sort memos with pinned items first, then newest createdAt first, with deterministic id tie-breaker. */
export function sortMemos<T extends SortableMemo>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
    if (pinDiff !== 0) return pinDiff
    const timeA = new Date(a.createdAt).getTime()
    const timeB = new Date(b.createdAt).getTime()
    const timeDiff = (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
    if (timeDiff !== 0) return timeDiff
    return a.id.localeCompare(b.id)
  })
}

const TASK_CHECKLIST_RE = /^\s*[-*+]\s+\[[ xX]\]\s/m

/** Return true if markdown content contains at least one GFM task list item. */
export function hasTaskChecklist(content: string): boolean {
  return TASK_CHECKLIST_RE.test(content)
}

/** Filter memos according to active sidebar/search criteria and return in canonical pinned-first order. */
export function filterAndSortMemos<T extends MemoFilterable>(
  list: readonly T[],
  options: MemoFilterOptions,
): T[] {
  const normalizedSearch = options.searchQuery?.trim().toLowerCase() ?? ""
  const filtered = list.filter((m) => {
    if (options.onlyPinned && !m.isPinned) return false
    if (options.onlyTasks && !hasTaskChecklist(m.content)) {
      return false
    }
    if (options.tag) {
      const tags = m.metadata?.tags ?? []
      if (!tags.includes(options.tag)) return false
    }
    if (options.space && m.space !== options.space) return false
    if (options.date && toLocalDateKey(m.createdAt) !== options.date) return false
    if (normalizedSearch && !m.content.toLowerCase().includes(normalizedSearch)) return false
    return true
  })
  return sortMemos(filtered)
}

/** Merge incoming memos by ID (preferring newer entries) and keep canonical pinned-first order. */
export function mergeAndSortMemos<T extends SortableMemo>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const byId = new Map<string, T>()
  for (const m of existing) {
    byId.set(m.id, m)
  }
  for (const m of incoming) {
    byId.set(m.id, m)
  }
  return sortMemos(Array.from(byId.values()))
}
