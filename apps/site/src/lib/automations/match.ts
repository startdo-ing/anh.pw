/**
 * Does a note satisfy a rule's conditions? Pure: no database, no clock (the
 * caller passes today's date), so it runs the same in tests, in the engine and
 * in a dry run.
 */
import { deriveMemoTitleAndDescription } from "../knowledge/refs"
import { isTaskMemo, type MemoTaskMeta, resolveMemoTaskSummary } from "../notes/metadata"
import type { AutomationCondition } from "./model"

/** The part of a note a rule looks at. A `MemoItem` fits. */
export interface RuleNote {
  id: string
  content: string
  space: string | null
  metadata: unknown
  updatedAt: Date | string
}

export interface NoteFacts {
  title: string
  space: string | null
  /** Lower-case, without "#". */
  tags: string[]
  /** Custom properties as written on the note. */
  custom: Record<string, string | number | boolean | null>
  customTypes: Record<string, string>
  task: MemoTaskMeta | null
  isTask: boolean
  hasDue: boolean
  hasLink: boolean
  /** Still waiting in the Inbox: rules leave it alone until it is filed. */
  inInbox: boolean
  contentLower: string
}

const DATE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/

function record(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}
}

export function normalizeName(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase()
}

/** The note's first line as a title: one line, without its #tags (unless nothing else is left). */
export function noteTitle(content: string, max = 120): string {
  const raw = deriveMemoTitleAndDescription(content).title.replace(/\s+/g, " ").trim()
  const untagged = raw
    .replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  const title = untagged || raw
  if (!title) return ""
  return title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title
}

export function noteFacts(note: RuleNote): NoteFacts {
  const metadata = record(note.metadata)
  const custom: NoteFacts["custom"] = {}
  for (const [key, value] of Object.entries(record(metadata.custom))) {
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) {
      custom[key] = value as string | number | boolean | null
    }
  }
  const customTypes: Record<string, string> = {}
  for (const [key, value] of Object.entries(record(metadata.customTypes))) {
    if (typeof value === "string") customTypes[key] = value
  }
  const tags = Array.isArray(metadata.tags)
    ? metadata.tags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.replace(/^#+/, "").trim().toLowerCase())
        .filter(Boolean)
    : []
  const task =
    metadata.task && typeof metadata.task === "object" ? (metadata.task as MemoTaskMeta) : null
  const isTask = isTaskMemo({ content: note.content, metadata: note.metadata })
  const summary = isTask
    ? resolveMemoTaskSummary({ content: note.content, metadata: note.metadata })
    : null
  const source = record(metadata.source)
  return {
    title: noteTitle(note.content),
    space: note.space?.trim() ? note.space.trim() : null,
    tags: [...new Set(tags)],
    custom,
    customTypes,
    task,
    isTask,
    hasDue: Boolean(summary?.dueDateKey),
    hasLink:
      (Array.isArray(metadata.links) && metadata.links.length > 0) ||
      /https?:\/\/[^\s<>()]+/i.test(note.content) ||
      (typeof source.url === "string" && /^https?:\/\//i.test(source.url)),
    inInbox: metadata.inbox === true,
    contentLower: note.content.toLowerCase(),
  }
}

/** The stored name of a property, matched without regard to case. */
export function findPropertyKey(custom: NoteFacts["custom"], key: string): string | null {
  if (key in custom) return key
  const wanted = key.trim().toLowerCase()
  return Object.keys(custom).find((candidate) => candidate.trim().toLowerCase() === wanted) ?? null
}

export function propertyText(custom: NoteFacts["custom"], key: string): string | null {
  const stored = findPropertyKey(custom, key)
  if (stored === null) return null
  const value = custom[stored]
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text === "" ? null : text
}

/** The YYYY-MM-DD at the start of a date property, or `null`. */
export function propertyDate(custom: NoteFacts["custom"], key: string): string | null {
  const text = propertyText(custom, key)
  const match = text ? DATE_PREFIX_RE.exec(text) : null
  if (!match?.[1]) return null
  const [year, month, day] = match[1].split("-").map(Number)
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
  return date.getUTCMonth() === (month ?? 1) - 1 && date.getUTCDate() === day ? match[1] : null
}

export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round(
    (Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000,
  )
}

export function addDays(dateKey: string, days: number): string {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

export interface MatchContext {
  /** Today in the notes timezone, YYYY-MM-DD. */
  todayKey: string
}

export function matchesCondition(
  condition: AutomationCondition,
  facts: NoteFacts,
  context: MatchContext,
): boolean {
  switch (condition.type) {
    case "has_tag":
      return facts.tags.includes(condition.tag.toLowerCase())
    case "in_space":
      return normalizeName(facts.space) === normalizeName(condition.space)
    case "no_space":
      return !facts.space
    case "content_contains":
      return facts.contentLower.includes(condition.text.toLowerCase())
    case "has_link":
      return facts.hasLink
    case "has_property":
      return propertyText(facts.custom, condition.key) !== null
    case "property_equals": {
      const value = propertyText(facts.custom, condition.key)
      return value !== null && value.toLowerCase() === condition.value.trim().toLowerCase()
    }
    case "date_within": {
      const date = propertyDate(facts.custom, condition.key)
      if (!date) return false
      const away = daysBetween(context.todayKey, date)
      return away >= 0 && away <= condition.days
    }
    case "is_task":
      return facts.isTask
    case "task_no_due":
      return facts.isTask && !facts.hasDue
    default:
      return false
  }
}

/** All conditions must hold. A note waiting in the Inbox never matches. */
export function matchesRule(
  conditions: readonly AutomationCondition[],
  facts: NoteFacts,
  context: MatchContext,
): boolean {
  if (facts.inInbox) return false
  return conditions.every((condition) => matchesCondition(condition, facts, context))
}
