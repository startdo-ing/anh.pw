import type { MemoItem } from "../models/memos"
import {
  formatDateKey,
  type MemoGeoMeta,
  type MemoStructuredMetadata,
  type MemoTaskSummary,
  PRIORITY_ORDER,
  type TaskPriority,
  type TaskStatus,
} from "./metadata"
import { extractTaskAriaLabel, type TaskContentAnalysis } from "./taskList"

export type TaskViewDisplayMode = "blocks" | "table"

export interface EnrichedTask {
  memo: MemoItem
  summary: MemoTaskSummary
  contentAnalysis: TaskContentAnalysis
  geo: MemoGeoMeta | null
  geoDisplay: string
  geoMapUrl: string | null
  customEntries: Array<{ key: string; value: string | number | boolean | null }>
}

export type TaskTableSortKey =
  | "default"
  | "title"
  | "status"
  | "priority"
  | "due"
  | "checklist"
  | "space"
  | "created"
  | "updated"

export type TaskTableSortDir = "asc" | "desc"

export type TaskTableDueFilter = "all" | "overdue" | "today" | "week" | "has_due" | "no_due"

export type TaskTableColumnKey =
  | "status"
  | "priority"
  | "due"
  | "checklist"
  | "space"
  | "tags"
  | "location"
  | "updated"
  | "created"

export interface TaskTableFilterState {
  search: string
  status: "all" | TaskStatus
  priority: "all" | "none" | TaskPriority
  due: TaskTableDueFilter
  space: string // "all" | "__none__" | spaceName
  tag: string // "all" | tagName
  onlyPinned: boolean
  onlyWithGeo: boolean
}

export const DEFAULT_TASK_TABLE_COLUMNS: Record<TaskTableColumnKey, boolean> = {
  status: true,
  priority: true,
  due: true,
  checklist: true,
  space: true,
  tags: true,
  location: false,
  updated: true,
  created: false,
}

const STATUS_SORT_ORDER: Record<TaskStatus, number> = {
  in_progress: 1,
  todo: 2,
  done: 3,
  cancelled: 4,
}

/** Extract a clean single-line task title from markdown memo content. */
export function extractTaskTitle(content: string): string {
  const lines = content.split("\n")
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    // Strip leading markdown heading markers or task checkbox prefixes
    const stripped = trimmed
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
      .replace(/^[-*+]\s+/, "")
      .trim()
    if (stripped) {
      return extractTaskAriaLabel(stripped)
    }
  }
  return "Untitled task"
}

/** Extract unique non-empty tag strings from memo metadata. */
export function extractMemoTags(metadata: unknown): string[] {
  const meta =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as MemoStructuredMetadata)
      : null
  if (!Array.isArray(meta?.tags)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const tag of meta.tags) {
    if (typeof tag !== "string") continue
    const clean = tag.trim()
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      result.push(clean)
    }
  }
  return result
}

/** Filter enriched task items using flexible table filter criteria. */
export function filterTaskTableItems(
  items: readonly EnrichedTask[],
  filters: TaskTableFilterState,
): EnrichedTask[] {
  const query = filters.search.trim().toLowerCase()

  return items.filter((item) => {
    const { memo, summary, geoDisplay, customEntries } = item

    if (filters.status !== "all" && summary.status !== filters.status) {
      return false
    }

    if (filters.priority === "none") {
      if (summary.priority !== null) return false
    } else if (filters.priority !== "all" && summary.priority !== filters.priority) {
      return false
    }

    if (filters.due !== "all") {
      switch (filters.due) {
        case "overdue":
          if (!summary.isOverdue) return false
          break
        case "today":
          if (summary.bucket !== "today") return false
          break
        case "week":
          if (
            summary.bucket !== "overdue" &&
            summary.bucket !== "today" &&
            summary.bucket !== "week"
          ) {
            return false
          }
          break
        case "has_due":
          if (!summary.targetDateKey) return false
          break
        case "no_due":
          if (summary.targetDateKey !== null) return false
          break
      }
    }

    if (filters.space === "__none__") {
      if (memo.space) return false
    } else if (filters.space !== "all" && memo.space !== filters.space) {
      return false
    }

    const tags = extractMemoTags(memo.metadata)
    if (filters.tag !== "all" && !tags.includes(filters.tag)) {
      return false
    }

    if (filters.onlyPinned && !memo.isPinned) {
      return false
    }

    if (filters.onlyWithGeo && !geoDisplay) {
      return false
    }

    if (query) {
      const title = extractTaskTitle(memo.content).toLowerCase()
      const contentMatch = memo.content.toLowerCase().includes(query)
      const spaceMatch = (memo.space ?? "").toLowerCase().includes(query)
      const geoMatch = geoDisplay.toLowerCase().includes(query)
      const tagMatch = tags.some((t) => t.toLowerCase().includes(query))
      const customMatch = customEntries.some(
        (e) =>
          e.key.toLowerCase().includes(query) ||
          String(e.value ?? "")
            .toLowerCase()
            .includes(query),
      )
      if (
        !title.includes(query) &&
        !contentMatch &&
        !spaceMatch &&
        !geoMatch &&
        !tagMatch &&
        !customMatch
      ) {
        return false
      }
    }

    return true
  })
}

function getTimestamp(value: Date | string | null | undefined): number {
  if (!value) return 0
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : 0
}

/** Sort enriched task items by a table column key and direction, preserving order when key is "default". */
export function sortTaskTableItems(
  items: readonly EnrichedTask[],
  sortKey: TaskTableSortKey,
  sortDir: TaskTableSortDir,
): EnrichedTask[] {
  if (sortKey === "default") {
    return [...items]
  }

  const dir = sortDir === "asc" ? 1 : -1
  const sorted = [...items]

  sorted.sort((a, b) => {
    let cmp = 0

    switch (sortKey) {
      case "title": {
        const ta = extractTaskTitle(a.memo.content)
        const tb = extractTaskTitle(b.memo.content)
        cmp = ta.localeCompare(tb, undefined, { sensitivity: "base" })
        break
      }
      case "status": {
        cmp = STATUS_SORT_ORDER[a.summary.status] - STATUS_SORT_ORDER[b.summary.status]
        break
      }
      case "priority": {
        const pa = a.summary.priority ? PRIORITY_ORDER[a.summary.priority] : 0
        const pb = b.summary.priority ? PRIORITY_ORDER[b.summary.priority] : 0
        cmp = pa - pb
        break
      }
      case "due": {
        const da = a.summary.targetDateKey
        const db = b.summary.targetDateKey
        if (da && db) {
          cmp = da.localeCompare(db)
          if (cmp === 0 && a.summary.dueAt && b.summary.dueAt) {
            cmp = a.summary.dueAt.localeCompare(b.summary.dueAt)
          }
        } else if (da || db) {
          // Always keep unscheduled tasks at the bottom regardless of asc/desc
          return da ? -1 : 1
        }
        break
      }
      case "checklist": {
        const ca =
          a.summary.checklistTotal > 0
            ? a.summary.checklistCompleted / a.summary.checklistTotal
            : -1
        const cb =
          b.summary.checklistTotal > 0
            ? b.summary.checklistCompleted / b.summary.checklistTotal
            : -1
        if (ca !== cb) {
          cmp = ca - cb
        } else {
          cmp = a.summary.checklistTotal - b.summary.checklistTotal
        }
        break
      }
      case "space": {
        const sa = a.memo.space ?? ""
        const sb = b.memo.space ?? ""
        if (sa && sb) {
          cmp = sa.localeCompare(sb, undefined, { sensitivity: "base" })
        } else if (sa || sb) {
          return sa ? -1 : 1
        }
        break
      }
      case "created": {
        cmp = getTimestamp(a.memo.createdAt) - getTimestamp(b.memo.createdAt)
        break
      }
      case "updated": {
        cmp = getTimestamp(a.memo.updatedAt) - getTimestamp(b.memo.updatedAt)
        break
      }
    }

    if (cmp !== 0) return cmp * dir

    // Deterministic tie-breaker: updatedAt desc, then id
    const updatedDiff = getTimestamp(b.memo.updatedAt) - getTimestamp(a.memo.updatedAt)
    if (updatedDiff !== 0) return updatedDiff
    return a.memo.id.localeCompare(b.memo.id)
  })

  return sorted
}

/** Format a compact date label for table date columns (Created / Updated). */
export function formatTableTimestamp(value: Date | string, now: Date = new Date()): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return "—"
  const key = formatDateKey(date)
  const todayKey = formatDateKey(now)
  if (key === todayKey) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  }
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  })
}
