import {
  formatDateKey,
  isTaskMemo,
  matchesTaskScope,
  resolveMemoTaskSummary,
  sanitizeGeoMetadata,
  type TaskPriority,
  type TaskScope,
  VALID_TASK_SCOPES,
} from "./metadata"
import type { NotesPrimaryView } from "./urlState"

export interface SortableMemo {
  id: string
  isPinned: boolean
  createdAt: Date | string
}

export interface MemoFilterable extends SortableMemo {
  content: string
  space: string | null
  streamScope?: "main" | "contact" | null
  metadata: {
    tags?: string[]
    task?: unknown
    geo?: unknown
    custom?: unknown
    customTypes?: unknown
    customRoles?: unknown
  } | null
}

export interface MemoFilterOptions {
  onlyPinned?: boolean
  onlyTasks?: boolean
  onlyDeleted?: boolean
  excludeCompleted?: boolean
  includeContactNotes?: boolean
  taskScope?: TaskScope | null
  priority?: TaskPriority | null
  hasGeo?: boolean
  tag?: string | null
  space?: string | null
  lockedSpaces?: readonly string[]
  date?: string | null
  month?: string | null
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

/**
 * Return deduplicated YYYY-MM-DD calendar date keys for a memo:
 * its creation date plus any explicit task dueDate / scheduledDate.
 */
export function getMemoCalendarDateKeys(
  memo: Pick<MemoFilterable, "createdAt" | "content" | "metadata">,
  options: { timeZone?: string } = {},
): string[] {
  const keys = new Set<string>()
  const createdKey = options.timeZone
    ? formatDateKey(memo.createdAt, options.timeZone)
    : toLocalDateKey(memo.createdAt)
  if (createdKey) keys.add(createdKey)
  const task = resolveMemoTaskSummary(memo, options)
  if (task.dueDateKey) keys.add(task.dueDateKey)
  if (task.scheduledDateKey) keys.add(task.scheduledDateKey)
  const custom = memo.metadata?.custom
  if (custom && typeof custom === "object" && !Array.isArray(custom)) {
    for (const value of Object.values(custom as Record<string, unknown>)) {
      if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) keys.add(value)
    }
  }
  return Array.from(keys)
}

export const NOTES_PAGE_SIZE = 50

/** Compare two memos in canonical pinned-first, newest createdAt first, id ascending order. */
export function compareMemos<T extends SortableMemo>(a: T, b: T): number {
  const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
  if (pinDiff !== 0) return pinDiff
  const timeA = new Date(a.createdAt).getTime()
  const timeB = new Date(b.createdAt).getTime()
  const timeDiff = (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
  if (timeDiff !== 0) return timeDiff
  return a.id.localeCompare(b.id)
}

/** Sort memos with pinned items first, then newest createdAt first, with deterministic id tie-breaker. */
export function sortMemos<T extends SortableMemo>(list: readonly T[]): T[] {
  return [...list].sort(compareMemos)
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
  const lockedSpaceSet =
    !options.space && options.lockedSpaces && options.lockedSpaces.length > 0
      ? new Set(options.lockedSpaces)
      : null
  const filtered = list.filter((m) => {
    if (options.onlyPinned && !m.isPinned) return false
    if (options.onlyTasks && !isTaskMemo(m)) {
      return false
    }
    if (
      !options.onlyTasks &&
      !options.taskScope &&
      !options.onlyDeleted &&
      !options.includeContactNotes &&
      m.streamScope === "contact"
    ) {
      return false
    }
    if (options.excludeCompleted && resolveMemoTaskSummary(m).isCompleted) {
      return false
    }
    if (options.taskScope) {
      const summary = resolveMemoTaskSummary(m)
      if (!matchesTaskScope(summary, options.taskScope)) return false
    }
    if (options.priority) {
      const summary = resolveMemoTaskSummary(m)
      if (summary.priority !== options.priority) return false
    }
    if (options.hasGeo && !sanitizeGeoMetadata(m.metadata?.geo)) {
      return false
    }
    if (options.tag) {
      const tags = m.metadata?.tags ?? []
      if (!tags.includes(options.tag)) return false
    }
    if (options.space) {
      if (m.space !== options.space) return false
    } else if (lockedSpaceSet && m.space && lockedSpaceSet.has(m.space)) {
      return false
    }
    if (options.date && !getMemoCalendarDateKeys(m).includes(options.date)) return false
    if (normalizedSearch) {
      const custom = m.metadata?.custom
      const customText =
        custom && typeof custom === "object" && !Array.isArray(custom)
          ? Object.entries(custom as Record<string, unknown>)
              .map(([key, value]) => `${key} ${value ?? ""}`)
              .join(" ")
              .toLowerCase()
          : ""
      if (
        !m.content.toLowerCase().includes(normalizedSearch) &&
        !customText.includes(normalizedSearch)
      ) {
        return false
      }
    }
    return true
  })
  return sortMemos(filtered)
}

export interface NotesQueryOptions {
  tag?: string
  space?: string
  search?: string
  date?: string
  month?: string
  onlyPinned?: boolean
  onlyTasks?: boolean
  onlyDeleted?: boolean
  excludeCompleted?: boolean
  includeContactNotes?: boolean
  taskScope?: TaskScope
  priority?: TaskPriority
  hasGeo?: boolean
  limit: number
  offset: number
}

const VALID_PRIORITIES = new Set<TaskPriority>(["low", "medium", "high", "urgent"])

export type NotesApiFilterFlag = "pinned" | "tasks" | "geo" | "trash"

function parseNotesApiFilterTokens(raw: string | null): Set<string> {
  const tokens = new Set<string>()
  if (!raw) return tokens
  for (const part of raw.split(",")) {
    const token = part.trim().toLowerCase()
    if (token) tokens.add(token)
  }
  return tokens
}

/** Serialize active filter and pagination options into URLSearchParams for `/api/notes`. */
export function buildNotesQueryParams(
  filters: MemoFilterOptions,
  pagination: { limit: number; offset?: number },
): URLSearchParams {
  const params = new URLSearchParams({
    limit: String(pagination.limit),
  })
  if (pagination.offset && pagination.offset > 0) {
    params.set("offset", String(pagination.offset))
  }
  const filterTokens: NotesApiFilterFlag[] = []
  if (filters.onlyPinned) filterTokens.push("pinned")
  if (filters.onlyTasks) filterTokens.push("tasks")
  if (filters.hasGeo) filterTokens.push("geo")
  if (filters.onlyDeleted) filterTokens.push("trash")
  if (filterTokens.length > 0) params.set("filter", filterTokens.join(","))
  if (filters.excludeCompleted) params.set("excludeCompleted", "1")
  if (filters.includeContactNotes) params.set("includeContactNotes", "1")
  if (filters.taskScope) params.set("taskScope", filters.taskScope)
  if (filters.priority) params.set("priority", filters.priority)
  if (filters.tag) params.set("tag", filters.tag)
  if (filters.space) params.set("space", filters.space)
  if (filters.date) params.set("date", filters.date)
  if (filters.month) params.set("month", filters.month)
  if (filters.searchQuery?.trim()) params.set("search", filters.searchQuery.trim())
  return params
}

/** Parse and clamp filter and pagination query params from `/api/notes` requests. */
export function parseNotesQueryParams(searchParams: URLSearchParams): NotesQueryOptions {
  const tag = searchParams.get("tag") || undefined
  const space = searchParams.get("space") || undefined
  const search = searchParams.get("search")?.trim() || undefined
  const date = searchParams.get("date") || undefined
  const rawMonth = searchParams.get("month") || undefined
  const month = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : undefined

  const filterTokens = parseNotesApiFilterTokens(searchParams.get("filter"))
  const onlyPinned = filterTokens.has("pinned")
  const onlyTasks = filterTokens.has("tasks")
  const hasGeo = filterTokens.has("geo")
  const onlyDeleted = filterTokens.has("trash")
  const rawExcludeCompleted = searchParams.get("excludeCompleted")
  const excludeCompleted = rawExcludeCompleted === "1" || rawExcludeCompleted === "true"
  const rawIncludeContact = searchParams.get("includeContactNotes")
  const includeContactNotes = rawIncludeContact === "1" || rawIncludeContact === "true"

  const rawTaskScope = searchParams.get("taskScope") as TaskScope | null
  const taskScope = rawTaskScope && VALID_TASK_SCOPES.has(rawTaskScope) ? rawTaskScope : undefined

  const rawPriority = searchParams.get("priority") as TaskPriority | null
  const priority = rawPriority && VALID_PRIORITIES.has(rawPriority) ? rawPriority : undefined

  const maxLimit = month || taskScope ? 500 : 200
  const rawLimit = Number(searchParams.get("limit") || 50)
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), maxLimit)
    : 50

  const rawOffset = Number(searchParams.get("offset") || 0)
  const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0

  return {
    tag,
    space,
    search,
    date,
    month,
    onlyPinned,
    onlyTasks,
    onlyDeleted,
    excludeCompleted,
    includeContactNotes,
    taskScope,
    priority,
    hasGeo,
    limit,
    offset,
  }
}

/** Compute UTC [start, end) bounds for a YYYY-MM-DD day in Asia/Ho_Chi_Minh (+07:00). */
export function getSaigonDayBounds(dateStr: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const start = new Date(`${dateStr}T00:00:00+07:00`)
  if (Number.isNaN(start.getTime())) return null
  const end = new Date(start.getTime() + 86_400_000)
  return { start, end }
}

/** Compute UTC [start, end) bounds for a YYYY-MM month in Asia/Ho_Chi_Minh (+07:00). */
export function getSaigonMonthBounds(monthStr: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthStr)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return null

  const start = new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00+07:00`)
  if (Number.isNaN(start.getTime())) return null

  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const end = new Date(`${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+07:00`)
  return { start, end }
}

export const DEFAULT_UNSPACED_SPACE_ID = "__UNSPACED__"
export const DEFAULT_UNSPACED_SPACE_LABEL = "No Space"

/** Return true if a space name matches the built-in default unspaced bucket. */
export function isReservedSpaceName(name: string): boolean {
  const normalized = name.trim().toLowerCase()
  return (
    normalized === DEFAULT_UNSPACED_SPACE_ID.toLowerCase() ||
    normalized === DEFAULT_UNSPACED_SPACE_LABEL.toLowerCase()
  )
}

export interface RegisteredSpace {
  name: string
  locked: boolean
  defaultTemplateId?: string | null
}

export interface SidebarSpaceStat {
  name: string
  count: number
  locked: boolean
  defaultTemplateId?: string | null
}

/** Normalize raw space entries (legacy string names or `{ name, locked }` objects), deduplicating by trimmed name. */
export function normalizeRegisteredSpaces(
  items: readonly (string | { name?: unknown; locked?: unknown; defaultTemplateId?: unknown })[],
): RegisteredSpace[] {
  const byName = new Map<string, RegisteredSpace>()
  for (const item of items) {
    const rawName =
      typeof item === "string" ? item : typeof item?.name === "string" ? item.name : ""
    const name = rawName.trim()
    if (!name || isReservedSpaceName(name)) continue
    const locked = typeof item === "object" && item !== null ? Boolean(item.locked) : false
    const defaultTemplateId =
      typeof item === "object" &&
      item !== null &&
      typeof item.defaultTemplateId === "string" &&
      item.defaultTemplateId.trim()
        ? item.defaultTemplateId.trim()
        : null
    const existing = byName.get(name)
    byName.set(name, {
      name,
      locked: Boolean(existing?.locked || locked),
      defaultTemplateId: defaultTemplateId ?? existing?.defaultTemplateId ?? null,
    })
  }
  return Array.from(byName.values())
}

/** Merge `registeredSpaces` with raw space names from memos, preserving lock state and ignoring reserved/empty names. */
export function mergeKnownSpaces(
  registeredSpaces: readonly (
    | string
    | { name?: unknown; locked?: unknown; defaultTemplateId?: unknown }
  )[],
  memoSpaces: readonly (string | null | undefined)[],
): RegisteredSpace[] {
  const combined: Array<string | { name?: unknown; locked?: unknown }> = [...registeredSpaces]
  for (const space of memoSpaces) {
    if (typeof space === "string") {
      combined.push(space)
    }
  }
  return normalizeRegisteredSpaces(combined)
}

/** Parse persisted JSON from `memo_spaces` into normalized `RegisteredSpace[]`, supporting legacy `string[]`. */
export function parseRegisteredSpaces(raw: string | null | undefined): RegisteredSpace[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return normalizeRegisteredSpaces(parsed)
  } catch {
    return []
  }
}

/** Compute the number of notes not assigned to any space from unlocked total and per-space counts. */
export function getUnspacedNoteCount(
  total: number,
  spaces: readonly { name: string; count: number; locked?: boolean }[],
): number {
  const unlockedSpacedTotal = spaces.reduce((sum, sp) => (sp.locked ? sum : sum + sp.count), 0)
  return Math.max(0, total - unlockedSpacedTotal)
}

export interface SidebarStats {
  total: number
  pinnedCount: number
  tasksCount: number
  trashCount?: number
  tags: Array<{ name: string; count: number }>
  spaces: SidebarSpaceStat[]
}

export interface SidebarStatsEntry {
  isPinned: boolean
  hasTask: boolean
  space: string | null
  tags: readonly string[]
}

/** Aggregate total, pinned, task, space, and tag counts for a specific view scope, excluding locked spaces from All Spaces totals. */
export function aggregateSidebarStats(
  entries: readonly SidebarStatsEntry[],
  registeredSpaces: readonly (
    | string
    | { name: string; locked?: boolean; defaultTemplateId?: string | null }
  )[] = [],
): SidebarStats {
  const tagsCount = new Map<string, number>()
  const spacesCount = new Map<string, number>()
  const lockedSpaceSet = new Set<string>()
  const templateBySpace = new Map<string, string | null>()

  for (const sp of registeredSpaces) {
    if (typeof sp !== "string") {
      const trimmed = sp.name.trim()
      if (trimmed && sp.locked) lockedSpaceSet.add(trimmed)
      if (trimmed) templateBySpace.set(trimmed, sp.defaultTemplateId ?? null)
    }
  }

  let unlockedTotal = 0
  let pinnedCount = 0
  let tasksCount = 0

  for (const entry of entries) {
    if (entry.space) {
      spacesCount.set(entry.space, (spacesCount.get(entry.space) || 0) + 1)
    }

    if (entry.space && lockedSpaceSet.has(entry.space)) {
      continue
    }

    unlockedTotal++
    if (entry.isPinned) pinnedCount++
    if (entry.hasTask) tasksCount++

    for (const rawTag of entry.tags) {
      const t = rawTag.trim()
      if (t) tagsCount.set(t, (tagsCount.get(t) || 0) + 1)
    }
  }

  for (const rawSpace of registeredSpaces) {
    const name = (typeof rawSpace === "string" ? rawSpace : rawSpace.name).trim()
    if (name && !spacesCount.has(name)) {
      spacesCount.set(name, 0)
    }
  }

  const tags = Array.from(tagsCount.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  const spaces = Array.from(spacesCount.entries())
    .map(([name, count]) => ({
      name,
      count,
      locked: lockedSpaceSet.has(name),
      defaultTemplateId: templateBySpace.get(name) ?? null,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  return {
    total: unlockedTotal,
    pinnedCount,
    tasksCount,
    tags,
    spaces,
  }
}

/** Build an empty/pending SidebarStats snapshot preserving known space names and lock states with zero counts. */
export function createPendingSidebarStats(
  spaces: readonly { name: string; locked?: boolean; defaultTemplateId?: string | null }[] = [],
): SidebarStats {
  return {
    total: 0,
    pinnedCount: 0,
    tasksCount: 0,
    tags: [],
    spaces: spaces.map((sp) => ({
      name: sp.name,
      count: 0,
      locked: Boolean(sp.locked),
      defaultTemplateId: sp.defaultTemplateId ?? null,
    })),
  }
}

function syncSidebarSpacesWithKnown(
  viewStats: SidebarStats,
  knownSpaces: readonly SidebarSpaceStat[],
): SidebarStats {
  const viewByName = new Map(viewStats.spaces.map((sp) => [sp.name, sp]))
  const matchesKnown =
    viewStats.spaces.length === knownSpaces.length &&
    knownSpaces.every((sp) => {
      const existing = viewByName.get(sp.name)
      return Boolean(existing && existing.locked === sp.locked)
    })

  if (matchesKnown) {
    return viewStats
  }

  const spaces = knownSpaces
    .map((sp) => ({
      name: sp.name,
      count: viewByName.get(sp.name)?.count ?? 0,
      locked: sp.locked,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  return {
    ...viewStats,
    spaces,
  }
}

/** Resolve which SidebarStats to display for the active primary view without leaking timeline tags into other views. */
export function resolveActiveSidebarStats(options: {
  activeView: NotesPrimaryView
  timelineStats: SidebarStats
  tasksStats?: SidebarStats | null
  calendarStats: SidebarStats | null
  attachmentViewStats: SidebarStats | null
  trashStats?: SidebarStats | null
}): SidebarStats {
  if (options.activeView === "timeline") {
    return options.timelineStats
  }
  if (options.activeView === "tasks") {
    return options.tasksStats
      ? syncSidebarSpacesWithKnown(options.tasksStats, options.timelineStats.spaces)
      : options.timelineStats
  }
  if (options.activeView === "calendar") {
    return options.calendarStats
      ? syncSidebarSpacesWithKnown(options.calendarStats, options.timelineStats.spaces)
      : createPendingSidebarStats(options.timelineStats.spaces)
  }
  if (options.activeView === "attachments") {
    return options.attachmentViewStats
      ? syncSidebarSpacesWithKnown(options.attachmentViewStats, options.timelineStats.spaces)
      : createPendingSidebarStats(options.timelineStats.spaces)
  }
  if (options.activeView === "trash") {
    return options.trashStats
      ? syncSidebarSpacesWithKnown(options.trashStats, options.timelineStats.spaces)
      : createPendingSidebarStats(options.timelineStats.spaces)
  }
  return createPendingSidebarStats(options.timelineStats.spaces)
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

/**
 * Refresh the top window of memos without dropping older items that were already paged in
 * when `existing` holds more items than the server refresh window (`refreshWindowLimit`).
 */
export function mergePreservingPagedTail<T extends SortableMemo>(
  existing: readonly T[],
  refreshedTop: readonly T[],
  refreshWindowLimit: number,
): T[] {
  const sortedTop = sortMemos(refreshedTop)
  if (existing.length <= refreshWindowLimit || sortedTop.length < refreshWindowLimit) {
    return sortedTop
  }

  const boundary = sortedTop[sortedTop.length - 1]
  if (!boundary) return sortedTop

  const topIds = new Set(sortedTop.map((m) => m.id))
  const preservedTail = existing.filter((m) => !topIds.has(m.id) && compareMemos(m, boundary) > 0)
  return sortMemos([...sortedTop, ...preservedTail])
}

export const MOBILE_SINGLE_COL_BREAKPOINT_PX = 680
export const MEMO_CELL_OVERFLOW_THRESHOLD_PX = 14

/**
 * Determine whether a clamped note cell has meaningful overflowing content
 * beyond tiny margin/subpixel rounding differences.
 */
export function isMemoContentOverflowing(
  naturalHeight: number,
  visibleHeight: number,
  thresholdPx: number = MEMO_CELL_OVERFLOW_THRESHOLD_PX,
): boolean {
  if (!Number.isFinite(naturalHeight) || !Number.isFinite(visibleHeight)) return false
  if (visibleHeight <= 0) return false
  return naturalHeight - visibleHeight > thresholdPx
}

export interface MobilePinnedPartition<T extends SortableMemo> {
  isGrouped: boolean
  pinnedMemos: T[]
  feedMemos: T[]
}

/**
 * On single-column mobile viewphones (< 680px), collapse pinned memos out of the main feed
 * so recent unpinned notes appear immediately, unless the user explicitly filters by Pinned or Search.
 */
export function partitionMobilePinnedMemos<T extends SortableMemo>(options: {
  memos: readonly T[]
  windowWidth: number
  onlyPinned?: boolean
  searchQuery?: string
}): MobilePinnedPartition<T> {
  const { memos, windowWidth, onlyPinned = false, searchQuery = "" } = options
  if (
    windowWidth >= MOBILE_SINGLE_COL_BREAKPOINT_PX ||
    onlyPinned ||
    searchQuery.trim().length > 0
  ) {
    return {
      isGrouped: false,
      pinnedMemos: [],
      feedMemos: [...memos],
    }
  }

  const pinnedMemos: T[] = []
  const feedMemos: T[] = []
  for (const memo of memos) {
    if (memo.isPinned) {
      pinnedMemos.push(memo)
    } else {
      feedMemos.push(memo)
    }
  }

  if (pinnedMemos.length === 0) {
    return {
      isGrouped: false,
      pinnedMemos: [],
      feedMemos,
    }
  }

  return {
    isGrouped: true,
    pinnedMemos,
    feedMemos,
  }
}
