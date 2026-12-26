import { db } from "@anh-pw/db"
import { journalEntries, memos } from "@anh-pw/db/schema"
import { and, asc, desc, eq, gte, inArray, lte, or } from "drizzle-orm"
import type { GoalSummaryDto } from "../goals/goalHelpers"
import {
  getPastEchoTargets,
  type JournalHorizon,
  type ResolvedJournalPeriod,
  resolveJournalPeriod,
} from "../journal/periods"
import { extractPersonMentionIds } from "../knowledge/refs"
import { stripMarkdownForPreview } from "../notes/attachments"
import { isTaskMemo, resolveMemoTaskSummary } from "../notes/metadata"
import type { MrStatus, ScheduleAttendeeRef } from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import { listGoals } from "./goals"
import { activeMemoConditions, getLockedSpaceNames } from "./memos"
import { listPeople, listScheduleItemsWithPeople, syncJournalEntryPeople } from "./relationships"

export interface JournalEntryDto {
  id: string
  horizon: JournalHorizon
  periodKey: string
  startDateStr: string
  endDateStr: string
  headline: string
  mood: number | null
  body: string
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface JournalPastEchoDto {
  label: string
  entry: JournalEntryDto
}

export interface JournalMemoSnippetDto {
  id: string
  preview: string
  createdAt: string
  isPinned: boolean
  isTask: boolean
  isTaskDone: boolean
}

export interface JournalMrActivityDto {
  id: string
  title: string
  dateStr: string
  startTime: string | null
  mrStatus: MrStatus
  attendees: ScheduleAttendeeRef[]
}

export interface JournalEventActivityDto {
  title: string
  dateStr: string
  source: "event" | "birthday"
  lunarBadge: string | null
  personId: string | null
}

export interface JournalWorkspaceDto {
  period: ResolvedJournalPeriod
  entry: JournalEntryDto | null
  childEntries: JournalEntryDto[]
  secondaryChildEntries: JournalEntryDto[]
  pastEchoes: JournalPastEchoDto[]
  moodSummary: {
    averageMood: number | null
    count: number
  }
  notesSummary: {
    totalCount: number
    completedTasksCount: number
    completedTasks: JournalMemoSnippetDto[]
    capturedNotes: JournalMemoSnippetDto[]
  }
  relationshipsSummary: {
    peopleMet: ScheduleAttendeeRef[]
    mrs: JournalMrActivityDto[]
    events: JournalEventActivityDto[]
  }
  activeGoals: GoalSummaryDto[]
}

function serializeJournalEntry(row: typeof journalEntries.$inferSelect): JournalEntryDto {
  return {
    id: row.id,
    horizon: row.horizon,
    periodKey: row.periodKey,
    startDateStr: row.startDateStr,
    endDateStr: row.endDateStr,
    headline: row.headline ?? "",
    mood: row.mood ?? null,
    body: row.body ?? "",
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== "string") continue
    const clean = item.trim().replace(/^#/, "").toLowerCase().slice(0, 48)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= 20) break
  }
  return out
}

function sanitizeMood(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null
  const num = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10)
  if (!Number.isInteger(num) || num < 1 || num > 5) return null
  return num
}

export async function getJournalEntry(
  horizon: JournalHorizon,
  periodKey: string,
): Promise<JournalEntryDto | null> {
  const period = resolveJournalPeriod(horizon, periodKey)
  if (!period) return null
  const rows = await db
    .select()
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.horizon, period.horizon),
        eq(journalEntries.periodKey, period.periodKey),
      ),
    )
    .limit(1)
  return rows[0] ? serializeJournalEntry(rows[0]) : null
}

export async function upsertJournalEntry(input: {
  horizon: JournalHorizon
  periodKey: string
  headline?: string
  mood?: number | null
  body?: string
  tags?: string[]
  mentionedPersonIds?: string[]
}): Promise<JournalEntryDto> {
  const period = resolveJournalPeriod(input.horizon, input.periodKey)
  if (!period) {
    throw new Error(`Invalid journal period "${input.periodKey}" for horizon "${input.horizon}".`)
  }

  const headline = (input.headline ?? "").trim().slice(0, 240)
  const mood = sanitizeMood(input.mood)
  const body = (input.body ?? "").slice(0, 50000)
  const tags = sanitizeTags(input.tags ?? [])
  const now = new Date()

  const [row] = await db
    .insert(journalEntries)
    .values({
      horizon: period.horizon,
      periodKey: period.periodKey,
      startDateStr: period.startDateStr,
      endDateStr: period.endDateStr,
      headline,
      mood,
      body,
      tags,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [journalEntries.horizon, journalEntries.periodKey],
      set: {
        startDateStr: period.startDateStr,
        endDateStr: period.endDateStr,
        headline,
        mood,
        body,
        tags,
        updatedAt: now,
      },
    })
    .returning()

  if (!row) throw new Error("Failed to save journal entry.")
  const bodyPersonIds = extractPersonMentionIds(body)
  const mergedPersonIds = Array.from(
    new Set([...(input.mentionedPersonIds ?? []), ...bodyPersonIds]),
  )
  await syncJournalEntryPeople(row.id, mergedPersonIds).catch((err) => {
    console.error("[Journal] Failed syncing journal_entry_people:", err)
  })
  return serializeJournalEntry(row)
}

export async function appendDailyDiarySnippet(
  dateStr: string,
  snippet: string,
  options?: { headline?: string | null; mood?: number | null },
): Promise<JournalEntryDto> {
  const existing = await getJournalEntry("day", dateStr)
  const nextBody = existing?.body?.trim()
    ? `${existing.body.trimEnd()}\n\n${snippet.trim()}`
    : snippet.trim()
  const nextHeadline = options?.headline?.trim() || existing?.headline || ""
  const nextMood =
    options?.mood !== undefined && options.mood !== null ? options.mood : (existing?.mood ?? null)

  return upsertJournalEntry({
    horizon: "day",
    periodKey: dateStr,
    headline: nextHeadline,
    mood: nextMood,
    body: nextBody,
    tags: existing?.tags ?? [],
  })
}

export async function deleteJournalEntry(
  horizon: JournalHorizon,
  periodKey: string,
): Promise<boolean> {
  const period = resolveJournalPeriod(horizon, periodKey)
  if (!period) return false
  const deleted = await db
    .delete(journalEntries)
    .where(
      and(
        eq(journalEntries.horizon, period.horizon),
        eq(journalEntries.periodKey, period.periodKey),
      ),
    )
    .returning({ id: journalEntries.id })
  return deleted.length > 0
}

export async function listRecentJournalEntries(
  horizon: JournalHorizon,
  limit = 14,
): Promise<JournalEntryDto[]> {
  const rows = await db
    .select()
    .from(journalEntries)
    .where(eq(journalEntries.horizon, horizon))
    .orderBy(desc(journalEntries.startDateStr))
    .limit(Math.max(1, Math.min(limit, 50)))
  return rows.map(serializeJournalEntry)
}

/** List all periodKeys (YYYY-MM-DD) that have a saved daily journal entry. */
export async function listDailyJournalPeriodKeys(): Promise<string[]> {
  const rows = await db
    .select({ periodKey: journalEntries.periodKey })
    .from(journalEntries)
    .where(eq(journalEntries.horizon, "day"))
  return rows.map((r) => r.periodKey)
}

/**
 * Load a Journal period entry together with its Telescoping Evidence Rollup:
 * child reflections, mood average, past echoes ("On This Period"),
 * completed tasks, fleeting notes, and people/MRs/events from that date window.
 */
export async function getJournalPeriodWorkspace(
  horizon: JournalHorizon,
  periodKey: string,
): Promise<JournalWorkspaceDto> {
  const period = resolveJournalPeriod(horizon, periodKey)
  if (!period) {
    throw new Error(`Invalid journal period "${periodKey}" for horizon "${horizon}".`)
  }

  const rangeStart = new Date(`${period.startDateStr}T00:00:00+07:00`)
  const rangeEnd = new Date(`${period.endDateStr}T23:59:59.999+07:00`)
  const echoTargets = getPastEchoTargets(period.horizon, period.periodKey)

  const [
    entry,
    childRows,
    secondaryRows,
    dayMoodRows,
    echoRows,
    lockedSpaces,
    rawPeriodMemos,
    relationshipData,
    activeGoals,
  ] = await Promise.all([
    getJournalEntry(period.horizon, period.periodKey),

    // Primary child horizon entries
    period.childHorizon
      ? db
          .select()
          .from(journalEntries)
          .where(
            and(
              eq(journalEntries.horizon, period.childHorizon),
              lte(journalEntries.startDateStr, period.endDateStr),
              gte(journalEntries.endDateStr, period.startDateStr),
            ),
          )
          .orderBy(asc(journalEntries.startDateStr))
      : Promise.resolve([]),

    // Secondary rollup (e.g. notable daily highlights inside Month, or monthly inside Year)
    period.horizon === "month"
      ? db
          .select()
          .from(journalEntries)
          .where(
            and(
              eq(journalEntries.horizon, "day"),
              gte(journalEntries.startDateStr, period.startDateStr),
              lte(journalEntries.endDateStr, period.endDateStr),
            ),
          )
          .orderBy(asc(journalEntries.startDateStr))
      : period.horizon === "year"
        ? db
            .select()
            .from(journalEntries)
            .where(
              and(
                eq(journalEntries.horizon, "month"),
                gte(journalEntries.startDateStr, period.startDateStr),
                lte(journalEntries.endDateStr, period.endDateStr),
              ),
            )
            .orderBy(asc(journalEntries.startDateStr))
        : Promise.resolve([]),

    // Daily mood entries across the period for average energy calculation
    period.horizon !== "day"
      ? db
          .select({ mood: journalEntries.mood })
          .from(journalEntries)
          .where(
            and(
              eq(journalEntries.horizon, "day"),
              gte(journalEntries.startDateStr, period.startDateStr),
              lte(journalEntries.endDateStr, period.endDateStr),
            ),
          )
      : Promise.resolve([]),

    // Past Self Echoes ("On This Period")
    echoTargets.length > 0
      ? db
          .select()
          .from(journalEntries)
          .where(
            and(
              eq(journalEntries.horizon, period.horizon),
              inArray(
                journalEntries.periodKey,
                echoTargets.map((t) => t.periodKey),
              ),
            ),
          )
      : Promise.resolve([]),

    // `null`: the lock list could not be read, so no note that has a Space is shown or used.
    getLockedSpaceNames().catch(() => null),

    // Active (non-deleted, non-archived, non-inbox) memos created or updated inside the period window
    db
      .select()
      .from(memos)
      .where(
        and(
          ...activeMemoConditions(),
          or(
            and(gte(memos.createdAt, rangeStart), lte(memos.createdAt, rangeEnd)),
            and(gte(memos.updatedAt, rangeStart), lte(memos.updatedAt, rangeEnd)),
          ),
        ),
      )
      .orderBy(desc(memos.isPinned), desc(memos.createdAt))
      .limit(120),

    // Relationships & MRs/Events inside the period window (resilient if migration not applied yet)
    Promise.all([listPeople({ includeArchived: false }), listScheduleItemsWithPeople()]).catch(
      () => [[], []] as const,
    ),

    listGoals({
      overlapStartDateStr: period.startDateStr,
      overlapEndDateStr: period.endDateStr,
      excludeDropped: true,
    }).catch(() => [] as GoalSummaryDto[]),
  ])

  const normalizeSpace = (name: string) => name.trim().toLowerCase()
  const lockedSet = lockedSpaces && new Set(lockedSpaces.map(normalizeSpace))
  const visibleMemos = rawPeriodMemos.filter(
    (m) => !m.space || (lockedSet !== null && !lockedSet.has(normalizeSpace(m.space))),
  )

  const completedTasks: JournalMemoSnippetDto[] = []
  const capturedNotes: JournalMemoSnippetDto[] = []

  for (const m of visibleMemos) {
    const taskFlag = isTaskMemo(m)
    const taskSummary = taskFlag ? resolveMemoTaskSummary(m) : null
    const isDone = Boolean(taskSummary && taskSummary.status === "done")
    const createdInRange =
      m.createdAt.getTime() >= rangeStart.getTime() && m.createdAt.getTime() <= rangeEnd.getTime()

    const snippet: JournalMemoSnippetDto = {
      id: m.id,
      preview: stripMarkdownForPreview(m.content, 110) || "Untitled note",
      createdAt: m.createdAt.toISOString(),
      isPinned: Boolean(m.isPinned),
      isTask: taskFlag,
      isTaskDone: isDone,
    }

    if (isDone) {
      completedTasks.push(snippet)
    } else if (createdInRange) {
      capturedNotes.push(snippet)
    }
  }

  const [peopleList, scheduleItems] = relationshipData
  const projected = projectScheduleOccurrences({
    items: scheduleItems,
    people: peopleList,
    startDateStr: period.startDateStr,
    endDateStr: period.endDateStr,
  })

  const mrs: JournalMrActivityDto[] = []
  const events: JournalEventActivityDto[] = []
  const peopleMetMap = new Map<string, ScheduleAttendeeRef>()

  for (const occ of projected) {
    if (occ.source === "mr" && occ.scheduleItemId) {
      mrs.push({
        id: occ.scheduleItemId,
        title: occ.title,
        dateStr: occ.occurrenceDateStr,
        startTime: occ.startTime,
        mrStatus: occ.mrStatus ?? "confirmed",
        attendees: occ.attendees,
      })
      if (occ.mrStatus === "done" || period.horizon === "day" || period.horizon === "week") {
        for (const att of occ.attendees) {
          if (!peopleMetMap.has(att.id)) peopleMetMap.set(att.id, att)
        }
      }
    } else if (occ.source === "event" || occ.source === "birthday") {
      events.push({
        title: occ.title,
        dateStr: occ.occurrenceDateStr,
        source: occ.source,
        lunarBadge: occ.lunarBadge,
        personId: occ.personId,
      })
    }
  }

  const moodScores = dayMoodRows
    .map((r) => r.mood)
    .filter((m): m is number => typeof m === "number" && m >= 1 && m <= 5)
  const averageMood =
    moodScores.length > 0
      ? Math.round((moodScores.reduce((sum, n) => sum + n, 0) / moodScores.length) * 10) / 10
      : null

  const echoByPeriod = new Map(echoRows.map((row) => [row.periodKey, serializeJournalEntry(row)]))
  const pastEchoes: JournalPastEchoDto[] = []
  for (const target of echoTargets) {
    const matched = echoByPeriod.get(target.periodKey)
    if (matched && (matched.headline || matched.body)) {
      pastEchoes.push({ label: target.label, entry: matched })
    }
  }

  return {
    period,
    entry,
    childEntries: childRows.map(serializeJournalEntry),
    secondaryChildEntries: secondaryRows
      .map(serializeJournalEntry)
      .filter((e) => Boolean(e.headline || e.mood)),
    pastEchoes,
    moodSummary: {
      averageMood,
      count: moodScores.length,
    },
    notesSummary: {
      totalCount: capturedNotes.length + completedTasks.length,
      completedTasksCount: completedTasks.length,
      completedTasks: completedTasks.slice(0, 15),
      capturedNotes: capturedNotes.slice(0, 12),
    },
    relationshipsSummary: {
      peopleMet: [...peopleMetMap.values()],
      mrs: mrs.slice(0, 20),
      events: events.slice(0, 20),
    },
    activeGoals,
  }
}
