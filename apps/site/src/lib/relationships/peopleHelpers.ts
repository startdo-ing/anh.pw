import { diffDaysIso, parseIsoDateParts } from "../lunar/vietnameseLunar"

export const PERSON_CIRCLES = ["inner", "close", "family", "work", "acquaintance"] as const
export type PersonCircle = (typeof PERSON_CIRCLES)[number]

export const PERSON_GENDERS = ["male", "female", "other"] as const
export type PersonGender = (typeof PERSON_GENDERS)[number]

export const PERSON_SALUTATION_PRESETS = [
  "Anh",
  "Chị",
  "Em",
  "Bạn",
  "Chú",
  "Cô",
  "Bác",
  "Thầy",
  "Dr.",
] as const

export const SCHEDULE_ITEM_KINDS = ["mr", "event"] as const
export type ScheduleItemKind = (typeof SCHEDULE_ITEM_KINDS)[number]

export const MR_STATUSES = ["draft", "requested", "confirmed", "done", "cancelled"] as const
export type MrStatus = (typeof MR_STATUSES)[number]

export const SCHEDULE_RECURRENCES = [
  "none",
  "yearly_solar",
  "yearly_lunar",
  "monthly_lunar",
] as const
export type ScheduleRecurrence = (typeof SCHEDULE_RECURRENCES)[number]

export type PersonFactKind = "text" | "phone" | "email" | "url" | "social" | "address" | "date"

export interface PersonQuickFact {
  id?: string
  label: string
  value: string
  kind?: PersonFactKind
  pinned?: boolean
}

export type PersonAssetCategory = "photo" | "document" | "id_card" | "contract" | "other"

export const DEFAULT_PERSON_ASSET_TAGS = [
  "Document",
  "Photo",
  "ID / Card",
  "Contract",
  "Other",
] as const

export function legacyCategoryToTag(category: string | null | undefined): string {
  switch (category) {
    case "photo":
      return "Photo"
    case "document":
      return "Document"
    case "id_card":
      return "ID / Card"
    case "contract":
      return "Contract"
    case "other":
      return "Other"
    default: {
      const cleaned = String(category ?? "").trim()
      return cleaned || "Other"
    }
  }
}

export function normalizeAssetTags(raw: unknown): string[] {
  const items: string[] = []
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === "string") items.push(entry)
    }
  } else if (typeof raw === "string") {
    for (const part of raw.split(",")) {
      items.push(part)
    }
  }

  const seen = new Set<string>()
  const out: string[] = []
  for (const item of items) {
    const cleaned = item.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 40).trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
    if (out.length >= 20) break
  }
  return out
}

export function inferLegacyCategoryFromTags(tags: string[], mime?: string): PersonAssetCategory {
  for (const tag of tags) {
    const lower = tag.toLowerCase()
    if (lower === "photo" || lower === "avatar" || lower === "image") return "photo"
    if (lower === "id / card" || lower === "id card" || lower === "id") return "id_card"
    if (lower === "contract") return "contract"
    if (lower === "document" || lower === "doc") return "document"
    if (lower === "other") return "other"
  }
  if (mime?.startsWith("image/")) return "photo"
  return "other"
}

export interface PersonAssetDto {
  id: string
  personId: string
  mediaAssetId: string
  category: PersonAssetCategory
  tags: string[]
  title: string
  note: string
  filename: string
  mime: string
  size: number
  cdnUrl: string
  thumbnailUrl: string | null
  width: number | null
  height: number | null
  createdAt: string
}

export interface PersonJournalMentionDto {
  id: string
  horizon: string
  periodKey: string
  startDateStr: string
  headline: string
  updatedAt: string
}

export interface PersonSummaryDto {
  id: string
  name: string
  nickname: string | null
  salutation: string | null
  gender: PersonGender | null
  isPinned: boolean
  avatarUrl: string | null
  avatarMediaAssetId: string | null
  circle: PersonCircle
  cadenceDays: number | null
  role: string | null
  organization: string | null
  location: string | null
  memoryCue: string
  howWeMet: string
  introducedByPersonId: string | null
  tags: string[]
  quickFacts: PersonQuickFact[]
  birthdayMonth: number | null
  birthdayDay: number | null
  birthdayYear: number | null
  birthdayIsLunar: boolean
  notes: string
  lastContactedAt: string | null
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

export interface ScheduleAttendeeRef {
  id: string
  name: string
  nickname: string | null
  avatarUrl: string | null
}

export interface ScheduleItemDto {
  id: string
  kind: ScheduleItemKind
  title: string
  mrStatus: MrStatus
  dateStr: string
  endDateStr: string | null
  startTime: string | null
  endTime: string | null
  recurrence: ScheduleRecurrence
  lunarMonth: number | null
  lunarDay: number | null
  originYear: number | null
  location: string | null
  agenda: string
  outcome: string
  outcomeMemoId: string | null
  reminderDays: number[]
  /** Index into the calendar event palette, or null when none is stored yet. */
  color: number | null
  attendees: ScheduleAttendeeRef[]
  createdAt: string
  updatedAt: string
}

export const PERSON_CIRCLE_META: Record<
  PersonCircle,
  { label: string; icon: string; defaultCadenceDays: number | null }
> = {
  inner: { label: "Inner Circle", icon: "⭐", defaultCadenceDays: 14 },
  close: { label: "Close", icon: "🤝", defaultCadenceDays: 30 },
  family: { label: "Family", icon: "🏡", defaultCadenceDays: 14 },
  work: { label: "Work / Peers", icon: "💼", defaultCadenceDays: 60 },
  acquaintance: { label: "Acquaintance", icon: "👋", defaultCadenceDays: null },
}

export const PERSON_GENDER_META: Record<PersonGender, { label: string; symbol: string }> = {
  male: { label: "Male", symbol: "♂" },
  female: { label: "Female", symbol: "♀" },
  other: { label: "Other", symbol: "⚧" },
}

export const MR_STATUS_META: Record<MrStatus, { label: string; icon: string }> = {
  draft: { label: "Draft", icon: "📝" },
  requested: { label: "Requested", icon: "📨" },
  confirmed: { label: "Confirmed", icon: "✅" },
  done: { label: "Done", icon: "🎯" },
  cancelled: { label: "Cancelled", icon: "✕" },
}

export const SCHEDULE_RECURRENCE_META: Record<ScheduleRecurrence, { label: string }> = {
  none: { label: "One-time" },
  yearly_solar: { label: "Yearly · Solar" },
  yearly_lunar: { label: "Yearly · Lunar (Âm lịch)" },
  monthly_lunar: { label: "Monthly · Lunar (Rằm / Mùng 1)" },
}

export function isPersonCircle(value: unknown): value is PersonCircle {
  return typeof value === "string" && (PERSON_CIRCLES as readonly string[]).includes(value)
}

export function isPersonGender(value: unknown): value is PersonGender {
  return typeof value === "string" && (PERSON_GENDERS as readonly string[]).includes(value)
}

export function isScheduleItemKind(value: unknown): value is ScheduleItemKind {
  return typeof value === "string" && (SCHEDULE_ITEM_KINDS as readonly string[]).includes(value)
}

export function isMrStatus(value: unknown): value is MrStatus {
  return typeof value === "string" && (MR_STATUSES as readonly string[]).includes(value)
}

export function isScheduleRecurrence(value: unknown): value is ScheduleRecurrence {
  return typeof value === "string" && (SCHEDULE_RECURRENCES as readonly string[]).includes(value)
}

export type PersonWarmthStatus = "fresh" | "due_soon" | "drifting" | "untracked"

export interface PersonWarmth {
  daysSinceContact: number | null
  status: PersonWarmthStatus
  label: string
}

/** Convert an ISO timestamp or Date to a YYYY-MM-DD date string in Asia/Ho_Chi_Minh (UTC+7). */
export function toSaigonDateKey(value: Date | string | null | undefined): string | null {
  if (!value) return null
  if (typeof value === "string" && parseIsoDateParts(value)) {
    return value
  }
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d)
}

/** Compute keep-in-touch warmth from `lastContactedAt` and `cadenceDays`. */
export function computePersonWarmth(
  person: { lastContactedAt: Date | string | null; cadenceDays: number | null },
  todayDateStr: string,
): PersonWarmth {
  const lastDateStr = toSaigonDateKey(person.lastContactedAt)
  const rawDiff = lastDateStr ? diffDaysIso(todayDateStr, lastDateStr) : null
  const daysSinceContact = rawDiff !== null ? Math.max(0, rawDiff) : null
  const cadence =
    typeof person.cadenceDays === "number" && person.cadenceDays > 0 ? person.cadenceDays : null

  const formatAgo = (days: number): string => {
    if (days === 0) return "Met today"
    if (days === 1) return "Met yesterday"
    return `Met ${days}d ago`
  }

  if (cadence === null) {
    return {
      daysSinceContact,
      status: "untracked",
      label: daysSinceContact !== null ? formatAgo(daysSinceContact) : "No contact logged",
    }
  }

  if (daysSinceContact === null) {
    return {
      daysSinceContact: null,
      status: "drifting",
      label: `No contact yet (every ${cadence}d)`,
    }
  }

  if (daysSinceContact > cadence) {
    return {
      daysSinceContact,
      status: "drifting",
      label: `Catch up · ${daysSinceContact}d ago`,
    }
  }

  const dueSoonThreshold = Math.max(1, Math.floor(cadence * 0.8))
  if (daysSinceContact >= dueSoonThreshold) {
    return {
      daysSinceContact,
      status: "due_soon",
      label: `Due soon · ${daysSinceContact}d ago`,
    }
  }

  return {
    daysSinceContact,
    status: "fresh",
    label: formatAgo(daysSinceContact),
  }
}

/** Strip Vietnamese diacritics for forgiving name & cue search. */
export function normalizeSearchFold(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim()
}

/** Multi-token context search across name, nickname, visual cues, how-met, facts, tags, and introducer. */
export function filterPeopleByContext<T extends PersonSummaryDto>(
  people: readonly T[],
  query: string,
  peopleByIdMap?: ReadonlyMap<string, PersonSummaryDto>,
): T[] {
  const folded = normalizeSearchFold(query)
  if (!folded) return [...people]
  const tokens = folded.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return [...people]

  const lookup =
    peopleByIdMap ?? new Map<string, PersonSummaryDto>(people.map((person) => [person.id, person]))

  return people.filter((person) => {
    const introducer = person.introducedByPersonId
      ? lookup.get(person.introducedByPersonId)
      : undefined
    const haystackParts = [
      person.salutation ?? "",
      person.name,
      person.nickname ?? "",
      person.memoryCue,
      person.howWeMet,
      person.role ?? "",
      person.organization ?? "",
      person.location ?? "",
      person.notes,
      ...person.tags,
      ...person.tags.map((tag) => `#${tag}`),
      ...person.quickFacts.flatMap((fact) => [fact.label, fact.value]),
      introducer?.name ?? "",
      introducer?.nickname ?? "",
    ]
    const haystack = normalizeSearchFold(haystackParts.join(" "))
    return tokens.every((token) => haystack.includes(token))
  })
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase()
}

export function formatBirthdayLabel(
  person: {
    birthdayMonth: number | null
    birthdayDay: number | null
    birthdayYear: number | null
    birthdayIsLunar: boolean
  },
  todayDateStr?: string,
): string | null {
  if (!person.birthdayMonth || !person.birthdayDay) return null
  const dd = String(person.birthdayDay).padStart(2, "0")
  const mm = String(person.birthdayMonth).padStart(2, "0")
  const yearSuffix = person.birthdayYear ? `/${person.birthdayYear}` : ""
  const base = person.birthdayIsLunar ? `${dd}/${mm}${yearSuffix} ÂL` : `${dd}/${mm}${yearSuffix}`
  if (person.birthdayYear && todayDateStr) {
    const todayParts = parseIsoDateParts(todayDateStr)
    if (todayParts) {
      let age = todayParts.year - person.birthdayYear
      if (
        !person.birthdayIsLunar &&
        (todayParts.month < person.birthdayMonth ||
          (todayParts.month === person.birthdayMonth && todayParts.day < person.birthdayDay))
      ) {
        age -= 1
      }
      if (age >= 0 && age <= 130) {
        return `${base} (${age})`
      }
    }
  }
  return base
}
