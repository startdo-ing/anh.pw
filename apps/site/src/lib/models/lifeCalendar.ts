import { db } from "@anh-pw/db"
import {
  goals,
  journalEntries,
  lifeCalendarProfile,
  lifeChapters,
  lifeMilestones,
  memos,
  people,
} from "@anh-pw/db/schema"
import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm"
import {
  isLifeChapterColor,
  isLifeDefaultZoom,
  isLifeMilestoneCategory,
  isLifeMilestoneKind,
  isValidIsoDateStr,
  type LifeActivitySummary,
  type LifeCalendarWorkspace,
  type LifeChapterColor,
  type LifeChapterDto,
  type LifeDefaultZoom,
  type LifeMilestoneCategory,
  type LifeMilestoneDto,
  type LifeMilestoneKind,
  type LifePersonSnapshot,
  type LifeProfileDto,
} from "../life/types"
import { activeMemoConditions, getLockedSpaceNames } from "./memos"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DEFAULT_PROFILE_ID = "default"

export function isValidLifeUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim())
}

function serializeProfile(row: typeof lifeCalendarProfile.$inferSelect): LifeProfileDto {
  return {
    id: row.id,
    birthDateStr: row.birthDateStr,
    expectedLifespanYears: row.expectedLifespanYears,
    defaultZoom: isLifeDefaultZoom(row.defaultZoom) ? row.defaultZoom : "weeks",
    motto: row.motto ?? "",
    updatedAt: row.updatedAt.toISOString(),
  }
}

function serializeChapter(row: typeof lifeChapters.$inferSelect): LifeChapterDto {
  return {
    id: row.id,
    title: row.title,
    startDateStr: row.startDateStr,
    endDateStr: row.endDateStr ?? null,
    color: isLifeChapterColor(row.color) ? row.color : "indigo",
    description: row.description ?? "",
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function serializeMilestone(row: typeof lifeMilestones.$inferSelect): LifeMilestoneDto {
  return {
    id: row.id,
    title: row.title,
    kind: isLifeMilestoneKind(row.kind) ? row.kind : "milestone",
    dateStr: row.dateStr ?? null,
    category: isLifeMilestoneCategory(row.category) ? row.category : "personal",
    icon: row.icon || "★",
    note: row.note ?? "",
    isDone: row.isDone,
    completedDateStr: row.completedDateStr ?? null,
    linkedMemoId: row.linkedMemoId ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function getLifeProfile(): Promise<LifeProfileDto | null> {
  const [row] = await db
    .select()
    .from(lifeCalendarProfile)
    .where(eq(lifeCalendarProfile.id, DEFAULT_PROFILE_ID))
    .limit(1)
  return row ? serializeProfile(row) : null
}

export interface UpsertLifeProfileInput {
  birthDateStr: string
  expectedLifespanYears?: number
  defaultZoom?: LifeDefaultZoom
  motto?: string
}

export async function upsertLifeProfile(input: UpsertLifeProfileInput): Promise<LifeProfileDto> {
  const birthDateStr = input.birthDateStr.trim()
  if (!isValidIsoDateStr(birthDateStr)) {
    throw new Error("Valid birth date (YYYY-MM-DD) is required.")
  }

  const rawLifespan =
    typeof input.expectedLifespanYears === "number"
      ? Math.round(input.expectedLifespanYears)
      : Number.parseInt(String(input.expectedLifespanYears ?? 80), 10)
  const expectedLifespanYears = Number.isFinite(rawLifespan)
    ? Math.min(120, Math.max(40, rawLifespan))
    : 80

  const defaultZoom: LifeDefaultZoom = isLifeDefaultZoom(input.defaultZoom)
    ? input.defaultZoom
    : "weeks"
  const motto = String(input.motto ?? "")
    .trim()
    .slice(0, 280)

  const [row] = await db
    .insert(lifeCalendarProfile)
    .values({
      id: DEFAULT_PROFILE_ID,
      birthDateStr,
      expectedLifespanYears,
      defaultZoom,
      motto,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: lifeCalendarProfile.id,
      set: {
        birthDateStr,
        expectedLifespanYears,
        defaultZoom,
        motto,
        updatedAt: new Date(),
      },
    })
    .returning()

  return serializeProfile(row)
}

export async function listLifeChapters(): Promise<LifeChapterDto[]> {
  const rows = await db
    .select()
    .from(lifeChapters)
    .orderBy(
      asc(lifeChapters.startDateStr),
      asc(lifeChapters.sortOrder),
      asc(lifeChapters.createdAt),
    )
  return rows.map(serializeChapter)
}

export interface UpsertLifeChapterInput {
  title: string
  startDateStr: string
  endDateStr?: string | null
  color?: LifeChapterColor
  description?: string
  sortOrder?: number
}

export async function createLifeChapter(input: UpsertLifeChapterInput): Promise<LifeChapterDto> {
  const title = input.title.trim().slice(0, 120)
  if (!title) throw new Error("Chapter title is required.")
  const startDateStr = input.startDateStr.trim()
  if (!isValidIsoDateStr(startDateStr))
    throw new Error("Valid start date (YYYY-MM-DD) is required.")

  const rawEnd = input.endDateStr?.trim() || null
  if (rawEnd && !isValidIsoDateStr(rawEnd)) {
    throw new Error("End date must be a valid YYYY-MM-DD date.")
  }
  if (rawEnd && rawEnd < startDateStr) {
    throw new Error("End date must be on or after start date.")
  }

  const color: LifeChapterColor = isLifeChapterColor(input.color) ? input.color : "indigo"
  const description = String(input.description ?? "")
    .trim()
    .slice(0, 500)
  const sortOrder = Number.isFinite(input.sortOrder) ? Math.round(input.sortOrder as number) : 0

  const [row] = await db
    .insert(lifeChapters)
    .values({
      title,
      startDateStr,
      endDateStr: rawEnd,
      color,
      description,
      sortOrder,
    })
    .returning()

  return serializeChapter(row)
}

export async function updateLifeChapter(
  id: string,
  patch: Partial<UpsertLifeChapterInput>,
): Promise<LifeChapterDto | null> {
  if (!isValidLifeUuid(id)) return null
  const [existing] = await db.select().from(lifeChapters).where(eq(lifeChapters.id, id)).limit(1)
  if (!existing) return null

  const title =
    patch.title !== undefined ? patch.title.trim().slice(0, 120) || existing.title : existing.title
  const startDateStr =
    patch.startDateStr !== undefined ? patch.startDateStr.trim() : existing.startDateStr
  if (!isValidIsoDateStr(startDateStr))
    throw new Error("Valid start date (YYYY-MM-DD) is required.")

  let endDateStr: string | null = existing.endDateStr
  if (patch.endDateStr !== undefined) {
    const cleaned = patch.endDateStr?.trim() || null
    if (cleaned && !isValidIsoDateStr(cleaned)) {
      throw new Error("End date must be a valid YYYY-MM-DD date.")
    }
    endDateStr = cleaned
  }
  if (endDateStr && endDateStr < startDateStr) {
    throw new Error("End date must be on or after start date.")
  }

  const color: LifeChapterColor =
    patch.color !== undefined && isLifeChapterColor(patch.color) ? patch.color : existing.color
  const description =
    patch.description !== undefined
      ? String(patch.description).trim().slice(0, 500)
      : existing.description
  const sortOrder =
    patch.sortOrder !== undefined && Number.isFinite(patch.sortOrder)
      ? Math.round(patch.sortOrder)
      : existing.sortOrder

  const [row] = await db
    .update(lifeChapters)
    .set({
      title,
      startDateStr,
      endDateStr,
      color,
      description,
      sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(lifeChapters.id, id))
    .returning()

  return row ? serializeChapter(row) : null
}

export async function deleteLifeChapter(id: string): Promise<boolean> {
  if (!isValidLifeUuid(id)) return false
  const rows = await db
    .delete(lifeChapters)
    .where(eq(lifeChapters.id, id))
    .returning({ id: lifeChapters.id })
  return rows.length > 0
}

export async function listLifeMilestones(): Promise<LifeMilestoneDto[]> {
  const rows = await db
    .select()
    .from(lifeMilestones)
    .orderBy(asc(lifeMilestones.dateStr), desc(lifeMilestones.createdAt))

  const linkedIds = Array.from(
    new Set(rows.map((r) => r.linkedMemoId).filter((id): id is string => Boolean(id))),
  )
  let activeLinkedIds = new Set<string>()
  if (linkedIds.length > 0) {
    const liveMemos = await db
      .select({ id: memos.id })
      .from(memos)
      .where(
        and(inArray(memos.id, linkedIds), isNull(memos.deletedAt), eq(memos.isArchived, false)),
      )
    activeLinkedIds = new Set(liveMemos.map((m) => m.id))
  }

  return rows.map((row) => {
    const dto = serializeMilestone(row)
    if (dto.linkedMemoId && !activeLinkedIds.has(dto.linkedMemoId)) {
      dto.linkedMemoId = null
    }
    return dto
  })
}

export interface UpsertLifeMilestoneInput {
  title: string
  kind?: LifeMilestoneKind
  dateStr?: string | null
  category?: LifeMilestoneCategory
  icon?: string
  note?: string
  isDone?: boolean
  completedDateStr?: string | null
  linkedMemoId?: string | null
}

export async function createLifeMilestone(
  input: UpsertLifeMilestoneInput,
): Promise<LifeMilestoneDto> {
  const title = input.title.trim().slice(0, 160)
  if (!title) throw new Error("Title is required.")

  const kind: LifeMilestoneKind = isLifeMilestoneKind(input.kind) ? input.kind : "milestone"
  const rawDate = input.dateStr?.trim() || null
  if (kind === "milestone" && !isValidIsoDateStr(rawDate)) {
    throw new Error("Milestones require a valid date (YYYY-MM-DD).")
  }
  if (rawDate && !isValidIsoDateStr(rawDate)) {
    throw new Error("Date must be a valid YYYY-MM-DD date.")
  }

  const category: LifeMilestoneCategory = isLifeMilestoneCategory(input.category)
    ? input.category
    : "personal"
  const icon = (input.icon ?? "★").trim().slice(0, 8) || "★"
  const note = String(input.note ?? "")
    .trim()
    .slice(0, 1000)
  const isDone = Boolean(input.isDone)
  const rawCompleted = input.completedDateStr?.trim() || null
  if (rawCompleted && !isValidIsoDateStr(rawCompleted)) {
    throw new Error("Completed date must be a valid YYYY-MM-DD date.")
  }
  const linkedMemoId =
    input.linkedMemoId && isValidLifeUuid(input.linkedMemoId) ? input.linkedMemoId.trim() : null

  const [row] = await db
    .insert(lifeMilestones)
    .values({
      title,
      kind,
      dateStr: rawDate,
      category,
      icon,
      note,
      isDone,
      completedDateStr: isDone ? rawCompleted : null,
      linkedMemoId,
    })
    .returning()

  return serializeMilestone(row)
}

export async function updateLifeMilestone(
  id: string,
  patch: Partial<UpsertLifeMilestoneInput>,
): Promise<LifeMilestoneDto | null> {
  if (!isValidLifeUuid(id)) return null
  const [existing] = await db
    .select()
    .from(lifeMilestones)
    .where(eq(lifeMilestones.id, id))
    .limit(1)
  if (!existing) return null

  const title =
    patch.title !== undefined ? patch.title.trim().slice(0, 160) || existing.title : existing.title
  const kind: LifeMilestoneKind =
    patch.kind !== undefined && isLifeMilestoneKind(patch.kind) ? patch.kind : existing.kind

  let dateStr: string | null = existing.dateStr
  if (patch.dateStr !== undefined) {
    const cleaned = patch.dateStr?.trim() || null
    if (cleaned && !isValidIsoDateStr(cleaned)) {
      throw new Error("Date must be a valid YYYY-MM-DD date.")
    }
    dateStr = cleaned
  }
  if (kind === "milestone" && !dateStr) {
    throw new Error("Milestones require a valid date (YYYY-MM-DD).")
  }

  const category: LifeMilestoneCategory =
    patch.category !== undefined && isLifeMilestoneCategory(patch.category)
      ? patch.category
      : existing.category
  const icon =
    patch.icon !== undefined ? patch.icon.trim().slice(0, 8) || existing.icon : existing.icon
  const note = patch.note !== undefined ? String(patch.note).trim().slice(0, 1000) : existing.note
  const isDone = patch.isDone !== undefined ? Boolean(patch.isDone) : existing.isDone

  let completedDateStr: string | null = existing.completedDateStr
  if (patch.completedDateStr !== undefined) {
    const cleaned = patch.completedDateStr?.trim() || null
    if (cleaned && !isValidIsoDateStr(cleaned)) {
      throw new Error("Completed date must be a valid YYYY-MM-DD date.")
    }
    completedDateStr = cleaned
  }
  if (!isDone) {
    completedDateStr = null
  }

  let linkedMemoId: string | null = existing.linkedMemoId
  if (patch.linkedMemoId !== undefined) {
    linkedMemoId =
      patch.linkedMemoId && isValidLifeUuid(patch.linkedMemoId) ? patch.linkedMemoId.trim() : null
  }

  const [row] = await db
    .update(lifeMilestones)
    .set({
      title,
      kind,
      dateStr,
      category,
      icon,
      note,
      isDone,
      completedDateStr,
      linkedMemoId,
      updatedAt: new Date(),
    })
    .where(eq(lifeMilestones.id, id))
    .returning()

  return row ? serializeMilestone(row) : null
}

export async function deleteLifeMilestone(id: string): Promise<boolean> {
  if (!isValidLifeUuid(id)) return false
  const rows = await db
    .delete(lifeMilestones)
    .where(eq(lifeMilestones.id, id))
    .returning({ id: lifeMilestones.id })
  return rows.length > 0
}

async function getLifeActivitySummary(): Promise<LifeActivitySummary> {
  const lockedSpaces = await getLockedSpaceNames()

  const memoConditions = [...activeMemoConditions()]
  if (lockedSpaces.length > 0) {
    const unlockedSpaceCond = or(isNull(memos.space), notInArray(memos.space, lockedSpaces))
    if (unlockedSpaceCond) memoConditions.push(unlockedSpaceCond)
  }
  const memoWhere = and(...memoConditions)

  const dayExpr = sql<string>`to_char(${memos.createdAt} AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`

  const [memoDayRows, journalRows, goalRows] = await Promise.all([
    db
      .select({
        day: dayExpr,
        count: sql<number>`count(*)::int`,
      })
      .from(memos)
      .where(memoWhere)
      .groupBy(dayExpr),
    db
      .select({
        id: journalEntries.id,
        horizon: journalEntries.horizon,
        periodKey: journalEntries.periodKey,
        startDateStr: journalEntries.startDateStr,
        endDateStr: journalEntries.endDateStr,
        headline: journalEntries.headline,
        mood: journalEntries.mood,
      })
      .from(journalEntries)
      .orderBy(desc(journalEntries.startDateStr)),
    db
      .select({
        id: goals.id,
        title: goals.title,
        pillar: goals.pillar,
        status: goals.status,
        horizon: goals.horizon,
        periodKey: goals.periodKey,
        startDateStr: goals.startDateStr,
        endDateStr: goals.endDateStr,
        currentValue: goals.currentValue,
        targetValue: goals.targetValue,
        unit: goals.unit,
      })
      .from(goals)
      .orderBy(desc(goals.startDateStr)),
  ])

  const memoCountsByDay: Record<string, number> = {}
  const memoCountsByMonth: Record<string, number> = {}
  const memoCountsByYear: Record<string, number> = {}

  for (const row of memoDayRows) {
    const day = row.day
    if (!day || day.length < 10) continue
    const count = Number(row.count) || 0
    if (count <= 0) continue
    memoCountsByDay[day] = count
    const month = day.slice(0, 7)
    const year = day.slice(0, 4)
    memoCountsByMonth[month] = (memoCountsByMonth[month] ?? 0) + count
    memoCountsByYear[year] = (memoCountsByYear[year] ?? 0) + count
  }

  return {
    memoCountsByYear,
    memoCountsByMonth,
    memoCountsByDay,
    journalEntries: journalRows.map((r) => ({
      id: r.id,
      horizon: r.horizon,
      periodKey: r.periodKey,
      startDateStr: r.startDateStr,
      endDateStr: r.endDateStr,
      headline: r.headline ?? "",
      mood: r.mood ?? null,
    })),
    goals: goalRows.map((r) => ({
      id: r.id,
      title: r.title,
      pillar: r.pillar,
      status: r.status,
      horizon: r.horizon,
      periodKey: r.periodKey,
      startDateStr: r.startDateStr,
      endDateStr: r.endDateStr,
      currentValue: r.currentValue,
      targetValue: r.targetValue,
      unit: r.unit,
    })),
  }
}

async function listPeopleForLifeTimeline(): Promise<LifePersonSnapshot[]> {
  const rows = await db
    .select({
      id: people.id,
      name: people.name,
      nickname: people.nickname,
      avatarUrl: people.avatarUrl,
      circle: people.circle,
      cadenceDays: people.cadenceDays,
      birthdayYear: people.birthdayYear,
      birthdayMonth: people.birthdayMonth,
      birthdayDay: people.birthdayDay,
      birthdayIsLunar: people.birthdayIsLunar,
      lastContactedAt: people.lastContactedAt,
    })
    .from(people)
    .where(and(eq(people.isArchived, false), isNotNull(people.birthdayYear)))
    .orderBy(asc(people.birthdayYear), asc(people.name))

  return rows
    .filter((r): r is typeof r & { birthdayYear: number } => typeof r.birthdayYear === "number")
    .map((r) => ({
      id: r.id,
      name: r.name,
      nickname: r.nickname ?? null,
      avatarUrl: r.avatarUrl ?? null,
      circle: r.circle,
      cadenceDays: r.cadenceDays ?? null,
      birthdayYear: r.birthdayYear,
      birthdayMonth: r.birthdayMonth ?? null,
      birthdayDay: r.birthdayDay ?? null,
      birthdayIsLunar: r.birthdayIsLunar,
      lastContactedAt: r.lastContactedAt ? r.lastContactedAt.toISOString() : null,
    }))
}

export async function getLifeCalendarWorkspace(): Promise<LifeCalendarWorkspace> {
  const [profile, chapters, milestones, activity, peopleList] = await Promise.all([
    getLifeProfile(),
    listLifeChapters(),
    listLifeMilestones(),
    getLifeActivitySummary(),
    listPeopleForLifeTimeline(),
  ])

  return {
    profile,
    chapters,
    milestones,
    activity,
    people: peopleList,
  }
}
