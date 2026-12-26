import { db } from "@anh-pw/db"
import {
  journalEntries,
  journalEntryPeople,
  mediaAssets,
  memos,
  people,
  personAssets,
  personMemos,
  scheduleItemPeople,
  scheduleItems,
} from "@anh-pw/db/schema"
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm"
import { parseIsoDateParts, solarToLunar } from "../lunar/vietnameseLunar"
import { ensureAvatarForExistingAsset } from "../media/storage"
import { pickEventColor, sanitizeEventColor } from "../notes/calendarLayout"
import { sanitizeLinkImageUrl } from "../notes/linkDetails"
import {
  inferLegacyCategoryFromTags,
  isMrStatus,
  isPersonCircle,
  isPersonGender,
  isScheduleItemKind,
  isScheduleRecurrence,
  legacyCategoryToTag,
  type MrStatus,
  normalizeAssetTags,
  normalizeSearchFold,
  type PersonAssetCategory,
  type PersonAssetDto,
  type PersonCircle,
  type PersonFactKind,
  type PersonGender,
  type PersonJournalMentionDto,
  type PersonQuickFact,
  type PersonSummaryDto,
  type ScheduleAttendeeRef,
  type ScheduleItemDto,
  type ScheduleItemKind,
  type ScheduleRecurrence,
  toSaigonDateKey,
} from "../relationships/peopleHelpers"
import { activeMemoConditions, createMemo, getLockedSpaceNames, type MemoItem } from "./memos"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIME_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isValidRelationshipUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim())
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
    if (out.length >= 25) break
  }
  return out
}

const VALID_FACT_KINDS = new Set<PersonFactKind>([
  "text",
  "phone",
  "email",
  "url",
  "social",
  "address",
  "date",
])

function sanitizeQuickFacts(raw: unknown): PersonQuickFact[] {
  if (!Array.isArray(raw)) return []
  const out: PersonQuickFact[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue
    const rec = entry as {
      id?: unknown
      label?: unknown
      value?: unknown
      kind?: unknown
      pinned?: unknown
    }
    const label = String(rec.label ?? "")
      .trim()
      .slice(0, 60)
    const value = String(rec.value ?? "")
      .trim()
      .slice(0, 300)
    if (!label || !value) continue
    const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim().slice(0, 64) : undefined
    const kind =
      typeof rec.kind === "string" && VALID_FACT_KINDS.has(rec.kind as PersonFactKind)
        ? (rec.kind as PersonFactKind)
        : undefined
    const pinned = rec.pinned === true ? true : undefined
    out.push({
      ...(id ? { id } : {}),
      label,
      value,
      ...(kind ? { kind } : {}),
      ...(pinned ? { pinned } : {}),
    })
    if (out.length >= 40) break
  }
  return out
}

function sanitizeReminderDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [7, 1, 0]
  const seen = new Set<number>()
  const out: number[] = []
  for (const val of raw) {
    const num = typeof val === "number" ? Math.round(val) : Number.parseInt(String(val), 10)
    if (!Number.isInteger(num) || num < 0 || num > 90 || seen.has(num)) continue
    seen.add(num)
    out.push(num)
  }
  return out.length > 0 ? out.sort((a, b) => b - a) : [7, 1, 0]
}

function sanitizeOptionalInt(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === "") return null
  const num = typeof value === "number" ? value : Number.parseInt(String(value), 10)
  if (!Number.isInteger(num) || num < min || num > max) return null
  return num
}

function sanitizeOptionalTime(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return TIME_HM_RE.test(trimmed) ? trimmed : null
}

function sanitizeOptionalDateStr(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return parseIsoDateParts(trimmed) ? trimmed : null
}

function serializePerson(row: typeof people.$inferSelect): PersonSummaryDto {
  return {
    id: row.id,
    name: row.name,
    nickname: row.nickname ?? null,
    salutation: row.salutation ?? null,
    gender: isPersonGender(row.gender) ? row.gender : null,
    isPinned: Boolean(row.isPinned),
    avatarUrl: row.avatarUrl ?? null,
    avatarMediaAssetId: row.avatarMediaAssetId ?? null,
    circle: row.circle,
    cadenceDays: row.cadenceDays ?? null,
    role: row.role ?? null,
    organization: row.organization ?? null,
    location: row.location ?? null,
    memoryCue: row.memoryCue ?? "",
    howWeMet: row.howWeMet ?? "",
    introducedByPersonId: row.introducedByPersonId ?? null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    quickFacts: Array.isArray(row.quickFacts) ? row.quickFacts : [],
    birthdayMonth: row.birthdayMonth ?? null,
    birthdayDay: row.birthdayDay ?? null,
    birthdayYear: row.birthdayYear ?? null,
    birthdayIsLunar: Boolean(row.birthdayIsLunar),
    notes: row.notes ?? "",
    lastContactedAt: row.lastContactedAt ? row.lastContactedAt.toISOString() : null,
    isArchived: Boolean(row.isArchived),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function listPeople(options?: {
  includeArchived?: boolean
}): Promise<PersonSummaryDto[]> {
  const rows = await db
    .select()
    .from(people)
    .where(options?.includeArchived ? undefined : eq(people.isArchived, false))
    .orderBy(asc(people.name), desc(people.updatedAt))
  return rows.map(serializePerson)
}

export async function getPersonById(id: string): Promise<PersonSummaryDto | null> {
  if (!isValidRelationshipUuid(id)) return null
  const rows = await db.select().from(people).where(eq(people.id, id)).limit(1)
  return rows[0] ? serializePerson(rows[0]) : null
}

export interface UpsertPersonInput {
  name: string
  nickname?: string | null
  salutation?: string | null
  gender?: PersonGender | null
  isPinned?: boolean
  avatarUrl?: string | null
  avatarMediaAssetId?: string | null
  circle?: PersonCircle
  cadenceDays?: number | null
  role?: string | null
  organization?: string | null
  location?: string | null
  memoryCue?: string
  howWeMet?: string
  introducedByPersonId?: string | null
  tags?: string[]
  quickFacts?: PersonQuickFact[]
  birthdayMonth?: number | null
  birthdayDay?: number | null
  birthdayYear?: number | null
  birthdayIsLunar?: boolean
  notes?: string
  lastContactedAt?: Date | string | null
  isArchived?: boolean
}

export async function createPerson(input: UpsertPersonInput): Promise<PersonSummaryDto> {
  const name = input.name.trim().slice(0, 120)
  if (!name) {
    throw new Error("Person name is required.")
  }

  const circle: PersonCircle = isPersonCircle(input.circle) ? input.circle : "acquaintance"
  const introducedBy = isValidRelationshipUuid(input.introducedByPersonId)
    ? input.introducedByPersonId
    : null
  const bMonth = sanitizeOptionalInt(input.birthdayMonth, 1, 12)
  const rawBDay = bMonth ? sanitizeOptionalInt(input.birthdayDay, 1, 31) : null
  const bIsLunar = Boolean(input.birthdayIsLunar && bMonth && rawBDay)
  const bDay = bIsLunar && rawBDay === 31 ? 30 : rawBDay
  const bYear = bMonth && bDay ? sanitizeOptionalInt(input.birthdayYear, 1900, 2100) : null
  const lastContacted =
    input.lastContactedAt instanceof Date
      ? input.lastContactedAt
      : typeof input.lastContactedAt === "string" && input.lastContactedAt.trim()
        ? new Date(input.lastContactedAt)
        : null

  const avatarMediaAssetId = isValidRelationshipUuid(input.avatarMediaAssetId)
    ? input.avatarMediaAssetId
    : null

  const [row] = await db
    .insert(people)
    .values({
      name,
      nickname: input.nickname?.trim().slice(0, 80) || null,
      salutation: input.salutation?.trim().slice(0, 32) || null,
      gender: isPersonGender(input.gender) ? input.gender : null,
      isPinned: Boolean(input.isPinned),
      avatarUrl: sanitizeLinkImageUrl(input.avatarUrl),
      avatarMediaAssetId,
      circle,
      cadenceDays: sanitizeOptionalInt(input.cadenceDays, 1, 3650),
      role: input.role?.trim().slice(0, 120) || null,
      organization: input.organization?.trim().slice(0, 120) || null,
      location: input.location?.trim().slice(0, 120) || null,
      memoryCue: (input.memoryCue ?? "").trim().slice(0, 600),
      howWeMet: (input.howWeMet ?? "").trim().slice(0, 400),
      introducedByPersonId: introducedBy,
      tags: sanitizeTags(input.tags ?? []),
      quickFacts: sanitizeQuickFacts(input.quickFacts ?? []),
      birthdayMonth: bMonth && bDay ? bMonth : null,
      birthdayDay: bMonth && bDay ? bDay : null,
      birthdayYear: bYear,
      birthdayIsLunar: bIsLunar,
      notes: (input.notes ?? "").trim().slice(0, 10000),
      lastContactedAt:
        lastContacted && !Number.isNaN(lastContacted.getTime()) ? lastContacted : null,
      isArchived: Boolean(input.isArchived),
    })
    .returning()

  if (!row) throw new Error("Failed to create person.")
  if (avatarMediaAssetId) {
    await db
      .insert(personAssets)
      .values({
        personId: row.id,
        mediaAssetId: avatarMediaAssetId,
        category: "photo",
        tags: ["Photo"],
        title: "Profile photo",
        note: "",
      })
      .catch(() => {})
  }
  return serializePerson(row)
}

export async function updatePerson(
  id: string,
  input: Partial<UpsertPersonInput>,
): Promise<PersonSummaryDto | null> {
  if (!isValidRelationshipUuid(id)) return null
  const existing = await getPersonById(id)
  if (!existing) return null

  const patch: Partial<typeof people.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (input.name !== undefined) {
    const clean = input.name.trim().slice(0, 120)
    if (!clean) throw new Error("Person name cannot be empty.")
    patch.name = clean
  }
  if (input.nickname !== undefined) patch.nickname = input.nickname?.trim().slice(0, 80) || null
  if (input.salutation !== undefined) {
    patch.salutation = input.salutation?.trim().slice(0, 32) || null
  }
  if (input.gender !== undefined) {
    patch.gender = isPersonGender(input.gender) ? input.gender : null
  }
  if (input.isPinned !== undefined) patch.isPinned = Boolean(input.isPinned)
  if (input.avatarUrl !== undefined) patch.avatarUrl = sanitizeLinkImageUrl(input.avatarUrl)
  if (input.avatarMediaAssetId !== undefined) {
    patch.avatarMediaAssetId = isValidRelationshipUuid(input.avatarMediaAssetId)
      ? input.avatarMediaAssetId
      : null
  }
  if (input.circle !== undefined && isPersonCircle(input.circle)) patch.circle = input.circle
  if (input.cadenceDays !== undefined) {
    patch.cadenceDays = sanitizeOptionalInt(input.cadenceDays, 1, 3650)
  }
  if (input.role !== undefined) patch.role = input.role?.trim().slice(0, 120) || null
  if (input.organization !== undefined) {
    patch.organization = input.organization?.trim().slice(0, 120) || null
  }
  if (input.location !== undefined) patch.location = input.location?.trim().slice(0, 120) || null
  if (input.memoryCue !== undefined) patch.memoryCue = input.memoryCue.trim().slice(0, 600)
  if (input.howWeMet !== undefined) patch.howWeMet = input.howWeMet.trim().slice(0, 400)
  if (input.introducedByPersonId !== undefined) {
    patch.introducedByPersonId =
      isValidRelationshipUuid(input.introducedByPersonId) && input.introducedByPersonId !== id
        ? input.introducedByPersonId
        : null
  }
  if (input.tags !== undefined) patch.tags = sanitizeTags(input.tags)
  if (input.quickFacts !== undefined) patch.quickFacts = sanitizeQuickFacts(input.quickFacts)
  const touchedBirthday =
    input.birthdayMonth !== undefined ||
    input.birthdayDay !== undefined ||
    input.birthdayYear !== undefined ||
    input.birthdayIsLunar !== undefined
  if (touchedBirthday) {
    const nextMonth =
      input.birthdayMonth !== undefined
        ? sanitizeOptionalInt(input.birthdayMonth, 1, 12)
        : existing.birthdayMonth
    const rawNextDay =
      input.birthdayDay !== undefined
        ? sanitizeOptionalInt(input.birthdayDay, 1, 31)
        : existing.birthdayDay
    const nextIsLunar =
      input.birthdayIsLunar !== undefined
        ? Boolean(input.birthdayIsLunar)
        : existing.birthdayIsLunar

    if (!nextMonth || !rawNextDay) {
      patch.birthdayMonth = null
      patch.birthdayDay = null
      patch.birthdayYear = null
      patch.birthdayIsLunar = false
    } else {
      patch.birthdayMonth = nextMonth
      patch.birthdayDay = nextIsLunar && rawNextDay === 31 ? 30 : rawNextDay
      patch.birthdayIsLunar = nextIsLunar
      if (input.birthdayYear !== undefined) {
        patch.birthdayYear = sanitizeOptionalInt(input.birthdayYear, 1900, 2100)
      }
    }
  }
  if (input.notes !== undefined) patch.notes = input.notes.trim().slice(0, 10000)
  if (input.isArchived !== undefined) patch.isArchived = Boolean(input.isArchived)
  if (input.lastContactedAt !== undefined) {
    if (input.lastContactedAt === null) {
      patch.lastContactedAt = null
    } else {
      const parsed =
        input.lastContactedAt instanceof Date
          ? input.lastContactedAt
          : new Date(input.lastContactedAt)
      if (!Number.isNaN(parsed.getTime())) {
        patch.lastContactedAt = parsed
      }
    }
  }

  const [updated] = await db.update(people).set(patch).where(eq(people.id, id)).returning()
  return updated ? serializePerson(updated) : null
}

export async function touchPersonLastContacted(
  id: string,
  contactedAt: Date = new Date(),
): Promise<PersonSummaryDto | null> {
  return updatePerson(id, { lastContactedAt: contactedAt })
}

export async function deletePerson(id: string): Promise<boolean> {
  if (!isValidRelationshipUuid(id)) return false
  const deleted = await db.delete(people).where(eq(people.id, id)).returning({ id: people.id })
  return deleted.length > 0
}

/** Find matching active people from Telegram `@Mention` tokens (by folded name, first token, or nickname). */
export async function findPeopleByMentions(mentions: string[]): Promise<PersonSummaryDto[]> {
  if (mentions.length === 0) return []
  const all = await listPeople({ includeArchived: false })
  const matched: PersonSummaryDto[] = []
  const seen = new Set<string>()

  for (const rawMention of mentions) {
    const needle = normalizeSearchFold(rawMention.replace(/^@/, ""))
    if (!needle) continue
    const found =
      all.find(
        (p) =>
          normalizeSearchFold(p.name) === needle ||
          (p.nickname && normalizeSearchFold(p.nickname) === needle),
      ) ??
      all.find((p) => {
        const nameParts = normalizeSearchFold(p.name).split(/\s+/)
        const nick = p.nickname ? normalizeSearchFold(p.nickname) : ""
        return nameParts.includes(needle) || (nick.length > 0 && nick.includes(needle))
      })
    if (found && !seen.has(found.id)) {
      seen.add(found.id)
      matched.push(found)
    }
  }

  return matched
}

// ─── Schedule Items (MR Appointments & Events) ────────────────────────────────

async function attachAttendeesToScheduleRows(
  rows: Array<typeof scheduleItems.$inferSelect>,
): Promise<ScheduleItemDto[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const outcomeMemoIds = Array.from(
    new Set(rows.map((r) => r.outcomeMemoId).filter((id): id is string => Boolean(id))),
  )
  const [linkRows, activeOutcomeMemos] = await Promise.all([
    db
      .select({
        scheduleItemId: scheduleItemPeople.scheduleItemId,
        personId: people.id,
        name: people.name,
        nickname: people.nickname,
        avatarUrl: people.avatarUrl,
      })
      .from(scheduleItemPeople)
      .innerJoin(people, eq(scheduleItemPeople.personId, people.id))
      .where(inArray(scheduleItemPeople.scheduleItemId, ids)),
    outcomeMemoIds.length > 0
      ? db
          .select({ id: memos.id })
          .from(memos)
          .where(
            and(
              inArray(memos.id, outcomeMemoIds),
              isNull(memos.deletedAt),
              eq(memos.isArchived, false),
            ),
          )
      : Promise.resolve([]),
  ])

  const activeOutcomeMemoIdSet = new Set(activeOutcomeMemos.map((m) => m.id))

  const attendeesByItem = new Map<string, ScheduleAttendeeRef[]>()
  for (const link of linkRows) {
    const list = attendeesByItem.get(link.scheduleItemId) ?? []
    list.push({
      id: link.personId,
      name: link.name,
      nickname: link.nickname ?? null,
      avatarUrl: link.avatarUrl ?? null,
    })
    attendeesByItem.set(link.scheduleItemId, list)
  }

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    mrStatus: row.mrStatus,
    dateStr: row.dateStr,
    endDateStr: row.endDateStr ?? null,
    startTime: row.startTime ?? null,
    endTime: row.endTime ?? null,
    recurrence: row.recurrence,
    lunarMonth: row.lunarMonth ?? null,
    lunarDay: row.lunarDay ?? null,
    originYear: row.originYear ?? null,
    location: row.location ?? null,
    agenda: row.agenda ?? "",
    outcome: row.outcome ?? "",
    outcomeMemoId:
      row.outcomeMemoId && activeOutcomeMemoIdSet.has(row.outcomeMemoId) ? row.outcomeMemoId : null,
    reminderDays: Array.isArray(row.reminderDays) ? row.reminderDays : [7, 1, 0],
    color: sanitizeEventColor(row.color),
    attendees: attendeesByItem.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }))
}

export async function listScheduleItemsWithPeople(): Promise<ScheduleItemDto[]> {
  const rows = await db
    .select()
    .from(scheduleItems)
    .orderBy(asc(scheduleItems.dateStr), asc(scheduleItems.startTime))
  return attachAttendeesToScheduleRows(rows)
}

export async function getScheduleItemById(id: string): Promise<ScheduleItemDto | null> {
  if (!isValidRelationshipUuid(id)) return null
  const rows = await db.select().from(scheduleItems).where(eq(scheduleItems.id, id)).limit(1)
  if (!rows[0]) return null
  const hydrated = await attachAttendeesToScheduleRows(rows)
  return hydrated[0] ?? null
}

export async function listScheduleItemsForPerson(personId: string): Promise<ScheduleItemDto[]> {
  if (!isValidRelationshipUuid(personId)) return []
  const assignments = await db
    .select({ scheduleItemId: scheduleItemPeople.scheduleItemId })
    .from(scheduleItemPeople)
    .where(eq(scheduleItemPeople.personId, personId))
  if (assignments.length === 0) return []
  const itemIds = assignments.map((a) => a.scheduleItemId)
  const rows = await db
    .select()
    .from(scheduleItems)
    .where(inArray(scheduleItems.id, itemIds))
    .orderBy(desc(scheduleItems.dateStr), asc(scheduleItems.startTime))
  return attachAttendeesToScheduleRows(rows)
}

export interface UpsertScheduleItemInput {
  kind: ScheduleItemKind
  title: string
  /** Palette index. Omit or pass null to have one picked that differs from nearby events. */
  color?: number | null
  mrStatus?: MrStatus
  dateStr: string
  endDateStr?: string | null
  startTime?: string | null
  endTime?: string | null
  recurrence?: ScheduleRecurrence
  lunarMonth?: number | null
  lunarDay?: number | null
  originYear?: number | null
  location?: string | null
  agenda?: string
  outcome?: string
  outcomeMemoId?: string | null
  reminderDays?: number[]
  personIds?: string[]
  followUpTaskMarkdown?: string | null
  followUpDueDate?: string | null
  touchAttendees?: boolean
}

function sanitizePersonIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of raw) {
    if (!isValidRelationshipUuid(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

async function maybeTouchAttendeesForDoneMr(personIds: string[], dateStr: string): Promise<void> {
  if (personIds.length === 0) return
  const todayStr = toSaigonDateKey(new Date())
  if (todayStr && dateStr > todayStr) return
  const contactTime = new Date(`${dateStr}T12:00:00+07:00`)
  if (Number.isNaN(contactTime.getTime())) return

  const existingRows = await db
    .select({ id: people.id, lastContactedAt: people.lastContactedAt })
    .from(people)
    .where(inArray(people.id, personIds))

  for (const row of existingRows) {
    if (!row.lastContactedAt || row.lastContactedAt.getTime() < contactTime.getTime()) {
      await db
        .update(people)
        .set({ lastContactedAt: contactTime, updatedAt: new Date() })
        .where(eq(people.id, row.id))
    }
  }
}

/**
 * Pick a palette colour for an event on these dates that differs from the
 * one-off events around it (the server knows all of them; a calendar page only
 * sees one month). Recurring events are not projected here; if one ever lands on
 * the same colour next to this event, the calendar separates them on screen.
 */
async function pickColorForRange(
  dateStr: string,
  endDateStr: string | null | undefined,
  seed: string,
  excludeId?: string,
): Promise<number> {
  const lastDay = endDateStr && endDateStr > dateStr ? endDateStr : dateStr
  const windowStart = shiftIsoDate(dateStr, -COLOR_NEIGHBOUR_WINDOW_DAYS)
  const windowEnd = shiftIsoDate(lastDay, COLOR_NEIGHBOUR_WINDOW_DAYS)
  const rows = await db
    .select({
      id: scheduleItems.id,
      dateStr: scheduleItems.dateStr,
      endDateStr: scheduleItems.endDateStr,
      color: scheduleItems.color,
    })
    .from(scheduleItems)
    .where(
      and(
        eq(scheduleItems.recurrence, "none"),
        lte(scheduleItems.dateStr, windowEnd),
        gte(
          sql<string>`coalesce(${scheduleItems.endDateStr}, ${scheduleItems.dateStr})`,
          windowStart,
        ),
      ),
    )

  return pickEventColor(
    { startDateStr: dateStr, endDateStr: lastDay },
    rows
      .filter((row) => row.id !== excludeId)
      .map((row) => ({
        startDateStr: row.dateStr,
        endDateStr: row.endDateStr && row.endDateStr > row.dateStr ? row.endDateStr : row.dateStr,
        color: sanitizeEventColor(row.color),
      })),
    seed,
  )
}

/** A week either side covers the same and the neighbouring week rows of a month grid. */
const COLOR_NEIGHBOUR_WINDOW_DAYS = 8

function shiftIsoDate(dateStr: string, days: number): string {
  const parts = parseIsoDateParts(dateStr)
  if (!parts) return dateStr
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days))
    .toISOString()
    .slice(0, 10)
}

export async function createScheduleItem(input: UpsertScheduleItemInput): Promise<ScheduleItemDto> {
  const kind: ScheduleItemKind = isScheduleItemKind(input.kind) ? input.kind : "mr"
  const title = input.title.trim().slice(0, 180)
  if (!title) throw new Error("Title is required.")

  const dateStr = sanitizeOptionalDateStr(input.dateStr)
  if (!dateStr) throw new Error("Valid YYYY-MM-DD dateStr is required.")

  const recurrence: ScheduleRecurrence =
    kind === "mr" ? "none" : isScheduleRecurrence(input.recurrence) ? input.recurrence : "none"

  let lunarMonth = sanitizeOptionalInt(input.lunarMonth, 1, 12)
  let lunarDay = sanitizeOptionalInt(input.lunarDay, 1, 30)
  if (recurrence === "yearly_lunar" && (!lunarMonth || !lunarDay)) {
    const parts = parseIsoDateParts(dateStr)
    if (parts) {
      const lunar = solarToLunar(parts.year, parts.month, parts.day)
      lunarMonth = lunarMonth ?? lunar.lunarMonth
      lunarDay = lunarDay ?? lunar.lunarDay
    }
  } else if (recurrence === "monthly_lunar" && !lunarDay) {
    const parts = parseIsoDateParts(dateStr)
    if (parts) {
      lunarDay = solarToLunar(parts.year, parts.month, parts.day).lunarDay
    }
  }

  const status: MrStatus =
    kind === "mr" && isMrStatus(input.mrStatus) ? input.mrStatus : "confirmed"
  const personIds = sanitizePersonIds(input.personIds)

  let outcomeMemoId = isValidRelationshipUuid(input.outcomeMemoId) ? input.outcomeMemoId : null
  if (input.followUpTaskMarkdown?.trim()) {
    const memo = await createMemo({
      content: input.followUpTaskMarkdown.trim(),
      visibility: "private",
      maturity: "seedling",
      metadata: {
        tags: ["mr-followup"],
        task: {
          enabled: true,
          status: "todo",
          dueAt: sanitizeOptionalDateStr(input.followUpDueDate),
        },
      },
    })
    outcomeMemoId = memo.id
  }

  const endDateStr = sanitizeOptionalDateStr(input.endDateStr)
  const color =
    sanitizeEventColor(input.color) ??
    (await pickColorForRange(dateStr, endDateStr, `${kind}:${title}:${dateStr}`))

  const [row] = await db
    .insert(scheduleItems)
    .values({
      kind,
      title,
      mrStatus: status,
      color,
      dateStr,
      endDateStr,
      startTime: sanitizeOptionalTime(input.startTime),
      endTime: sanitizeOptionalTime(input.endTime),
      recurrence,
      lunarMonth,
      lunarDay,
      originYear: sanitizeOptionalInt(input.originYear, 1900, 2100),
      location: input.location?.trim().slice(0, 240) || null,
      agenda: (input.agenda ?? "").trim().slice(0, 8000),
      outcome: (input.outcome ?? "").trim().slice(0, 8000),
      outcomeMemoId,
      reminderDays: sanitizeReminderDays(input.reminderDays),
    })
    .returning()

  if (!row) throw new Error("Failed to create schedule item.")

  if (personIds.length > 0) {
    await db
      .insert(scheduleItemPeople)
      .values(personIds.map((personId) => ({ scheduleItemId: row.id, personId })))
      .onConflictDoNothing()
  }

  if (kind === "mr" && status === "done" && input.touchAttendees !== false) {
    await maybeTouchAttendeesForDoneMr(personIds, dateStr)
  }

  const hydrated = await getScheduleItemById(row.id)
  if (!hydrated) throw new Error("Failed to load created schedule item.")
  return hydrated
}

export async function updateScheduleItem(
  id: string,
  input: Partial<UpsertScheduleItemInput>,
): Promise<ScheduleItemDto | null> {
  if (!isValidRelationshipUuid(id)) return null
  const existing = await getScheduleItemById(id)
  if (!existing) return null

  const nextKind: ScheduleItemKind =
    input.kind !== undefined && isScheduleItemKind(input.kind) ? input.kind : existing.kind
  const nextDateStr =
    input.dateStr !== undefined ? sanitizeOptionalDateStr(input.dateStr) : existing.dateStr
  if (!nextDateStr) throw new Error("Valid YYYY-MM-DD dateStr is required.")

  const nextRecurrence: ScheduleRecurrence =
    nextKind === "mr"
      ? "none"
      : input.recurrence !== undefined && isScheduleRecurrence(input.recurrence)
        ? input.recurrence
        : existing.recurrence

  const patch: Partial<typeof scheduleItems.$inferInsert> = {
    kind: nextKind,
    dateStr: nextDateStr,
    recurrence: nextRecurrence,
    updatedAt: new Date(),
  }

  if (input.title !== undefined) {
    const clean = input.title.trim().slice(0, 180)
    if (!clean) throw new Error("Title cannot be empty.")
    patch.title = clean
  }
  if (input.mrStatus !== undefined && isMrStatus(input.mrStatus)) {
    patch.mrStatus = input.mrStatus
  }
  if (input.endDateStr !== undefined) patch.endDateStr = sanitizeOptionalDateStr(input.endDateStr)
  if (input.color !== undefined) {
    // A number sets the colour; null asks for a fresh automatic pick. Moving an
    // event never changes its colour on its own: it should stay recognisable.
    patch.color =
      sanitizeEventColor(input.color) ??
      (await pickColorForRange(
        nextDateStr,
        patch.endDateStr !== undefined ? patch.endDateStr : existing.endDateStr,
        `${nextKind}:${existing.title}:${nextDateStr}`,
        id,
      ))
  }
  if (input.startTime !== undefined) patch.startTime = sanitizeOptionalTime(input.startTime)
  if (input.endTime !== undefined) patch.endTime = sanitizeOptionalTime(input.endTime)
  if (input.lunarMonth !== undefined) {
    patch.lunarMonth = sanitizeOptionalInt(input.lunarMonth, 1, 12)
  }
  if (input.lunarDay !== undefined) {
    patch.lunarDay = sanitizeOptionalInt(input.lunarDay, 1, 30)
  }
  if (nextKind === "event" && nextRecurrence === "yearly_lunar") {
    let effMonth = patch.lunarMonth !== undefined ? patch.lunarMonth : existing.lunarMonth
    let effDay = patch.lunarDay !== undefined ? patch.lunarDay : existing.lunarDay
    if (!effMonth || !effDay) {
      const parts = parseIsoDateParts(nextDateStr)
      if (parts) {
        const lunar = solarToLunar(parts.year, parts.month, parts.day)
        effMonth = effMonth ?? lunar.lunarMonth
        effDay = effDay ?? lunar.lunarDay
      }
    }
    patch.lunarMonth = effMonth ?? null
    patch.lunarDay = effDay ?? null
  } else if (nextKind === "event" && nextRecurrence === "monthly_lunar") {
    let effDay = patch.lunarDay !== undefined ? patch.lunarDay : existing.lunarDay
    if (!effDay) {
      const parts = parseIsoDateParts(nextDateStr)
      if (parts) {
        effDay = solarToLunar(parts.year, parts.month, parts.day).lunarDay
      }
    }
    patch.lunarMonth = null
    patch.lunarDay = effDay ?? null
  } else if (nextKind === "mr" || nextRecurrence === "none" || nextRecurrence === "yearly_solar") {
    if (input.kind !== undefined || input.recurrence !== undefined) {
      patch.lunarMonth = null
      patch.lunarDay = null
    }
  }
  if (input.originYear !== undefined) {
    patch.originYear = sanitizeOptionalInt(input.originYear, 1900, 2100)
  }
  if (input.location !== undefined) patch.location = input.location?.trim().slice(0, 240) || null
  if (input.agenda !== undefined) patch.agenda = input.agenda.trim().slice(0, 8000)
  if (input.outcome !== undefined) patch.outcome = input.outcome.trim().slice(0, 8000)
  if (input.reminderDays !== undefined) {
    patch.reminderDays = sanitizeReminderDays(input.reminderDays)
  }

  if (input.followUpTaskMarkdown?.trim()) {
    const memo = await createMemo({
      content: input.followUpTaskMarkdown.trim(),
      visibility: "private",
      maturity: "seedling",
      metadata: {
        tags: ["mr-followup"],
        task: {
          enabled: true,
          status: "todo",
          dueAt: sanitizeOptionalDateStr(input.followUpDueDate),
        },
      },
    })
    patch.outcomeMemoId = memo.id
  } else if (input.outcomeMemoId !== undefined) {
    patch.outcomeMemoId = isValidRelationshipUuid(input.outcomeMemoId) ? input.outcomeMemoId : null
  }

  let effectivePersonIds = existing.attendees.map((a) => a.id)
  await db.transaction(async (tx) => {
    await tx.update(scheduleItems).set(patch).where(eq(scheduleItems.id, id))

    if (input.personIds !== undefined) {
      effectivePersonIds = sanitizePersonIds(input.personIds)
      await tx.delete(scheduleItemPeople).where(eq(scheduleItemPeople.scheduleItemId, id))
      if (effectivePersonIds.length > 0) {
        await tx
          .insert(scheduleItemPeople)
          .values(effectivePersonIds.map((personId) => ({ scheduleItemId: id, personId })))
          .onConflictDoNothing()
      }
    }
  })

  const finalStatus = patch.mrStatus ?? existing.mrStatus
  if (nextKind === "mr" && finalStatus === "done" && input.touchAttendees !== false) {
    await maybeTouchAttendeesForDoneMr(effectivePersonIds, nextDateStr)
  }

  return getScheduleItemById(id)
}

export async function deleteScheduleItem(id: string): Promise<boolean> {
  if (!isValidRelationshipUuid(id)) return false
  const deleted = await db
    .delete(scheduleItems)
    .where(eq(scheduleItems.id, id))
    .returning({ id: scheduleItems.id })
  return deleted.length > 0
}

function escapeIlikeLiteral(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&")
}

const VALID_ASSET_CATEGORIES = new Set<PersonAssetCategory>([
  "photo",
  "document",
  "id_card",
  "contract",
  "other",
])

function sanitizeAssetCategory(raw: unknown): PersonAssetCategory {
  return typeof raw === "string" && VALID_ASSET_CATEGORIES.has(raw as PersonAssetCategory)
    ? (raw as PersonAssetCategory)
    : "other"
}

export async function listPersonAssets(personId: string): Promise<PersonAssetDto[]> {
  if (!isValidRelationshipUuid(personId)) return []
  const rows = await db
    .select({
      id: personAssets.id,
      personId: personAssets.personId,
      mediaAssetId: personAssets.mediaAssetId,
      category: personAssets.category,
      tags: personAssets.tags,
      title: personAssets.title,
      note: personAssets.note,
      createdAt: personAssets.createdAt,
      filename: mediaAssets.filename,
      mime: mediaAssets.mime,
      size: mediaAssets.size,
      cdnUrl: mediaAssets.cdnUrl,
      thumbnailUrl: mediaAssets.thumbnailUrl,
      width: mediaAssets.width,
      height: mediaAssets.height,
    })
    .from(personAssets)
    .innerJoin(mediaAssets, eq(personAssets.mediaAssetId, mediaAssets.id))
    .where(eq(personAssets.personId, personId))
    .orderBy(desc(personAssets.createdAt))

  return rows.map((r) => ({
    id: r.id,
    personId: r.personId,
    mediaAssetId: r.mediaAssetId,
    category: sanitizeAssetCategory(r.category),
    tags: Array.isArray(r.tags) ? normalizeAssetTags(r.tags) : [legacyCategoryToTag(r.category)],
    title: r.title,
    note: r.note,
    filename: r.filename,
    mime: r.mime,
    size: r.size,
    cdnUrl: r.cdnUrl,
    thumbnailUrl: r.thumbnailUrl,
    width: r.width,
    height: r.height,
    createdAt: r.createdAt.toISOString(),
  }))
}

export async function attachPersonAsset(input: {
  personId: string
  mediaAssetId: string
  category?: PersonAssetCategory
  tags?: string[]
  title?: string
  note?: string
}): Promise<PersonAssetDto | null> {
  if (!isValidRelationshipUuid(input.personId) || !isValidRelationshipUuid(input.mediaAssetId)) {
    return null
  }
  const [media] = await db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.id, input.mediaAssetId))
    .limit(1)
  if (!media) return null

  const normalizedTags =
    input.tags !== undefined
      ? normalizeAssetTags(input.tags)
      : input.category
        ? [legacyCategoryToTag(input.category)]
        : [media.mime.startsWith("image/") ? "Photo" : "Document"]

  const resolvedCategory = input.category
    ? sanitizeAssetCategory(input.category)
    : inferLegacyCategoryFromTags(normalizedTags, media.mime)

  const [inserted] = await db
    .insert(personAssets)
    .values({
      personId: input.personId,
      mediaAssetId: input.mediaAssetId,
      category: resolvedCategory,
      tags: normalizedTags,
      title: (input.title ?? "").trim().slice(0, 160),
      note: (input.note ?? "").trim().slice(0, 1000),
    })
    .returning()

  if (!inserted) return null

  return {
    id: inserted.id,
    personId: inserted.personId,
    mediaAssetId: inserted.mediaAssetId,
    category: sanitizeAssetCategory(inserted.category),
    tags: normalizeAssetTags(inserted.tags),
    title: inserted.title,
    note: inserted.note,
    filename: media.filename,
    mime: media.mime,
    size: media.size,
    cdnUrl: media.cdnUrl,
    thumbnailUrl: media.thumbnailUrl,
    width: media.width,
    height: media.height,
    createdAt: inserted.createdAt.toISOString(),
  }
}

export async function updatePersonAsset(
  personId: string,
  personAssetId: string,
  input: {
    tags?: string[]
    title?: string
    note?: string
  },
): Promise<PersonAssetDto | null> {
  if (!isValidRelationshipUuid(personId) || !isValidRelationshipUuid(personAssetId)) {
    return null
  }
  const [existing] = await db
    .select({
      asset: personAssets,
      media: mediaAssets,
    })
    .from(personAssets)
    .innerJoin(mediaAssets, eq(personAssets.mediaAssetId, mediaAssets.id))
    .where(and(eq(personAssets.id, personAssetId), eq(personAssets.personId, personId)))
    .limit(1)

  if (!existing) return null

  const patch: Partial<typeof personAssets.$inferInsert> = {}
  if (input.tags !== undefined) {
    const normalized = normalizeAssetTags(input.tags)
    patch.tags = normalized
    patch.category = inferLegacyCategoryFromTags(normalized, existing.media.mime)
  }
  if (input.title !== undefined) {
    patch.title = input.title.trim().slice(0, 160)
  }
  if (input.note !== undefined) {
    patch.note = input.note.trim().slice(0, 1000)
  }

  const [updated] =
    Object.keys(patch).length > 0
      ? await db
          .update(personAssets)
          .set(patch)
          .where(and(eq(personAssets.id, personAssetId), eq(personAssets.personId, personId)))
          .returning()
      : [existing.asset]

  if (!updated) return null

  return {
    id: updated.id,
    personId: updated.personId,
    mediaAssetId: updated.mediaAssetId,
    category: sanitizeAssetCategory(updated.category),
    tags: normalizeAssetTags(updated.tags),
    title: updated.title,
    note: updated.note,
    filename: existing.media.filename,
    mime: existing.media.mime,
    size: existing.media.size,
    cdnUrl: existing.media.cdnUrl,
    thumbnailUrl: existing.media.thumbnailUrl,
    width: existing.media.width,
    height: existing.media.height,
    createdAt: updated.createdAt.toISOString(),
  }
}

export async function deletePersonAsset(personId: string, personAssetId: string): Promise<boolean> {
  if (!isValidRelationshipUuid(personId) || !isValidRelationshipUuid(personAssetId)) {
    return false
  }
  const deleted = await db
    .delete(personAssets)
    .where(and(eq(personAssets.id, personAssetId), eq(personAssets.personId, personId)))
    .returning({ id: personAssets.id })
  return deleted.length > 0
}

export async function setPersonAvatarFromAsset(
  personId: string,
  personAssetId: string,
): Promise<PersonSummaryDto | null> {
  if (!isValidRelationshipUuid(personId) || !isValidRelationshipUuid(personAssetId)) {
    return null
  }
  const [row] = await db
    .select({
      mediaAsset: mediaAssets,
    })
    .from(personAssets)
    .innerJoin(mediaAssets, eq(personAssets.mediaAssetId, mediaAssets.id))
    .where(and(eq(personAssets.id, personAssetId), eq(personAssets.personId, personId)))
    .limit(1)

  if (!row) return null
  const avatarUrl = await ensureAvatarForExistingAsset(row.mediaAsset)
  return updatePerson(personId, {
    avatarUrl,
    avatarMediaAssetId: row.mediaAsset.id,
  })
}

export async function listPersonJournalMentions(
  personId: string,
): Promise<PersonJournalMentionDto[]> {
  if (!isValidRelationshipUuid(personId)) return []
  const rows = await db
    .select({
      id: journalEntries.id,
      horizon: journalEntries.horizon,
      periodKey: journalEntries.periodKey,
      startDateStr: journalEntries.startDateStr,
      headline: journalEntries.headline,
      updatedAt: journalEntries.updatedAt,
    })
    .from(journalEntryPeople)
    .innerJoin(journalEntries, eq(journalEntryPeople.journalEntryId, journalEntries.id))
    .where(eq(journalEntryPeople.personId, personId))
    .orderBy(desc(journalEntries.startDateStr))
    .limit(30)

  return rows.map((r) => ({
    id: r.id,
    horizon: r.horizon,
    periodKey: r.periodKey,
    startDateStr: r.startDateStr,
    headline: r.headline ?? "",
    updatedAt: r.updatedAt.toISOString(),
  }))
}

export async function syncJournalEntryPeople(
  journalEntryId: string,
  personIds: string[],
): Promise<void> {
  if (!isValidRelationshipUuid(journalEntryId)) return
  const validIds = Array.from(new Set(personIds.filter((id) => isValidRelationshipUuid(id))))
  await db.transaction(async (tx) => {
    await tx.delete(journalEntryPeople).where(eq(journalEntryPeople.journalEntryId, journalEntryId))
    if (validIds.length === 0) return
    const existingPeople = await tx
      .select({ id: people.id })
      .from(people)
      .where(inArray(people.id, validIds))
    const verifiedIds = existingPeople.map((p) => p.id)
    if (verifiedIds.length > 0) {
      await tx
        .insert(journalEntryPeople)
        .values(verifiedIds.map((personId) => ({ journalEntryId, personId })))
        .onConflictDoNothing()
    }
  })
}

/**
 * Sync `person_memos` for a memo:
 * - Replaces `source = 'mention'` links with `mentionedPersonIds` (extracted from `[[person:<uuid>]]`).
 * - Optionally adds `manualPersonIds` (e.g. created from dossier or explicit tag).
 */
export async function syncMemoPersonLinks(
  memoId: string,
  mentionedPersonIds: string[],
  manualPersonIds?: string[],
): Promise<void> {
  if (!isValidRelationshipUuid(memoId)) return
  const cleanMentionIds = Array.from(
    new Set(mentionedPersonIds.filter((id) => isValidRelationshipUuid(id))),
  )
  const cleanManualIds = Array.from(
    new Set((manualPersonIds ?? []).filter((id) => isValidRelationshipUuid(id))),
  )
  const allCandidateIds = Array.from(new Set([...cleanMentionIds, ...cleanManualIds]))

  await db.transaction(async (tx) => {
    await tx
      .delete(personMemos)
      .where(and(eq(personMemos.memoId, memoId), eq(personMemos.source, "mention")))

    if (allCandidateIds.length === 0) return
    const validPeople = await tx
      .select({ id: people.id })
      .from(people)
      .where(inArray(people.id, allCandidateIds))
    const validSet = new Set(validPeople.map((p) => p.id))

    const toInsert: Array<{
      personId: string
      memoId: string
      source: "manual" | "mention" | "dossier" | "mr_outcome"
    }> = []

    for (const pid of cleanManualIds) {
      if (validSet.has(pid)) toInsert.push({ personId: pid, memoId, source: "manual" })
    }
    for (const pid of cleanMentionIds) {
      if (validSet.has(pid)) toInsert.push({ personId: pid, memoId, source: "mention" })
    }

    if (toInsert.length > 0) {
      await tx.insert(personMemos).values(toInsert).onConflictDoNothing()
    }
  })
}

export async function listLinkedPeopleForMemos(
  memoIds: string[],
): Promise<Record<string, ScheduleAttendeeRef[]>> {
  const validIds = memoIds.filter((id) => isValidRelationshipUuid(id))
  if (validIds.length === 0) return {}
  const rows = await db
    .select({
      memoId: personMemos.memoId,
      id: people.id,
      name: people.name,
      nickname: people.nickname,
      avatarUrl: people.avatarUrl,
    })
    .from(personMemos)
    .innerJoin(people, eq(personMemos.personId, people.id))
    .where(inArray(personMemos.memoId, validIds))
    .orderBy(asc(people.name))

  const out: Record<string, ScheduleAttendeeRef[]> = {}
  for (const row of rows) {
    const list = out[row.memoId] ?? []
    if (!list.some((p) => p.id === row.id)) {
      list.push({
        id: row.id,
        name: row.name,
        nickname: row.nickname ?? null,
        avatarUrl: row.avatarUrl ?? null,
      })
    }
    out[row.memoId] = list
  }
  return out
}

/** Find non-deleted notes linked via `person_memos`, mentioning `@Name` / `@Nickname`, or linked as MR outcomes. */
export async function listPersonRelatedMemos(
  person: PersonSummaryDto,
  personScheduleItems: ScheduleItemDto[],
): Promise<MemoItem[]> {
  const patterns: string[] = []
  const cleanName = person.name.trim()
  if (cleanName.length >= 2) {
    patterns.push(`%@${escapeIlikeLiteral(cleanName)}%`)
    const firstWord = cleanName.split(/\s+/)[0]
    if (firstWord && firstWord.length >= 3 && firstWord !== cleanName) {
      patterns.push(`%@${escapeIlikeLiteral(firstWord)}%`)
    }
  }
  const cleanNick = person.nickname?.trim()
  if (cleanNick && cleanNick.length >= 2) {
    patterns.push(`%@${escapeIlikeLiteral(cleanNick)}%`)
  }

  const [linkedRows, lockedSpaces] = await Promise.all([
    db
      .select({ memoId: personMemos.memoId })
      .from(personMemos)
      .where(eq(personMemos.personId, person.id)),
    getLockedSpaceNames().catch(() => [] as string[]),
  ])

  const linkedMemoIds = Array.from(
    new Set([
      ...linkedRows.map((r) => r.memoId),
      ...personScheduleItems
        .map((item) => item.outcomeMemoId)
        .filter((id): id is string => Boolean(id)),
    ]),
  )

  const matchClauses = [
    ...patterns.map((pat) => ilike(memos.content, pat)),
    ...(linkedMemoIds.length > 0 ? [inArray(memos.id, linkedMemoIds)] : []),
  ]
  if (matchClauses.length === 0) return []

  const rows = await db
    .select()
    .from(memos)
    .where(and(...activeMemoConditions(), or(...matchClauses)))
    .orderBy(desc(memos.createdAt))
    .limit(80)

  const lockedSet = new Set(lockedSpaces)
  return rows.filter((m) => !m.space || !lockedSet.has(m.space)).slice(0, 50)
}
