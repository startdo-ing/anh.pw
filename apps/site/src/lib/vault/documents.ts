/**
 * Shape, validation and expiry state of vault documents. Pure: shared by the
 * server model and the browser.
 */
import { daysBetweenKeys } from "../money/spend"
import { stripControlCharacters } from "./files"

export const VAULT_DOC_TYPES = [
  "passport",
  "id",
  "insurance",
  "warranty",
  "contract",
  "certificate",
  "other",
] as const
export type VaultDocType = (typeof VAULT_DOC_TYPES)[number]

export const DEFAULT_VAULT_REMINDER_DAYS: readonly number[] = [30, 7]
/** Lead times the form offers. */
export const VAULT_REMINDER_CHOICES: readonly number[] = [180, 90, 60, 30, 14, 7, 3]
export const VAULT_REMINDER_MAX_DAYS = 730

export const VAULT_TITLE_MAX = 160
export const VAULT_HOLDER_MAX = 120
export const VAULT_NOTES_MAX = 4000

export type VaultExpiryState = "none" | "valid" | "expiring" | "expired"

export interface VaultFileDto {
  id: string
  name: string
  mime: string
  sizeBytes: number
  createdAt: string
}

export interface VaultDocumentDto {
  id: string
  title: string
  docType: VaultDocType
  holderName: string
  personId: string | null
  /** Name of the linked person, when there is one. */
  personName: string | null
  issueDateKey: string | null
  expiryDateKey: string | null
  reminderDays: number[]
  notes: string
  files: VaultFileDto[]
  createdAt: string
  updatedAt: string
}

export interface VaultDocumentInput {
  title: string
  docType: VaultDocType
  holderName: string
  personId: string | null
  issueDateKey: string | null
  expiryDateKey: string | null
  reminderDays: number[]
  notes: string
}

export type VaultInputError = "title" | "dates" | "person"

export type VaultInputResult =
  | { ok: true; value: VaultDocumentInput }
  | { ok: false; code: VaultInputError }

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isVaultDocType(value: unknown): value is VaultDocType {
  return typeof value === "string" && (VAULT_DOC_TYPES as readonly string[]).includes(value)
}

export function isVaultUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value)
}

/** A real calendar date as YYYY-MM-DD, or `null`. */
export function parseVaultDateKey(raw: unknown): string | null {
  if (typeof raw !== "string" || !DATE_ONLY_RE.test(raw.trim())) return null
  const key = raw.trim()
  const [year, month, day] = key.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const valid =
    year >= 1900 &&
    year <= 2200 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  return valid ? key : null
}

/** Whole days inside 0…730, unique, largest first, at most six. */
export function sanitizeReminderDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_VAULT_REMINDER_DAYS]
  const days = new Set<number>()
  for (const value of raw) {
    if (typeof value !== "number" || !Number.isInteger(value)) continue
    if (value < 0 || value > VAULT_REMINDER_MAX_DAYS) continue
    days.add(value)
  }
  return [...days].sort((a, b) => b - a).slice(0, 6)
}

function cleanText(raw: unknown, max: number, multiline = false): string {
  if (typeof raw !== "string") return ""
  const text = multiline ? raw : raw.replace(/\s+/g, " ")
  return stripControlCharacters(text, multiline).trim().slice(0, max)
}

/** Validates and caps a document from the form or the API. */
export function sanitizeVaultDocumentInput(raw: unknown): VaultInputResult {
  const source =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const title = cleanText(source.title, VAULT_TITLE_MAX)
  if (!title) return { ok: false, code: "title" }

  const issueGiven =
    source.issueDateKey !== null && source.issueDateKey !== undefined && source.issueDateKey !== ""
  const expiryGiven =
    source.expiryDateKey !== null &&
    source.expiryDateKey !== undefined &&
    source.expiryDateKey !== ""
  const issueDateKey = issueGiven ? parseVaultDateKey(source.issueDateKey) : null
  const expiryDateKey = expiryGiven ? parseVaultDateKey(source.expiryDateKey) : null
  if ((issueGiven && !issueDateKey) || (expiryGiven && !expiryDateKey)) {
    return { ok: false, code: "dates" }
  }
  if (issueDateKey && expiryDateKey && expiryDateKey < issueDateKey) {
    return { ok: false, code: "dates" }
  }

  const personGiven =
    source.personId !== null && source.personId !== undefined && source.personId !== ""
  if (personGiven && !isVaultUuid(source.personId)) return { ok: false, code: "person" }

  return {
    ok: true,
    value: {
      title,
      docType: isVaultDocType(source.docType) ? source.docType : "other",
      holderName: cleanText(source.holderName, VAULT_HOLDER_MAX),
      personId: personGiven ? (source.personId as string).toLowerCase() : null,
      issueDateKey,
      expiryDateKey,
      reminderDays: sanitizeReminderDays(source.reminderDays),
      notes: cleanText(source.notes, VAULT_NOTES_MAX, true),
    },
  }
}

/** The longest lead time of a document, 0 when it has no reminders. */
export function vaultLeadDays(reminderDays: readonly number[]): number {
  return reminderDays.length > 0 ? Math.max(...reminderDays) : 0
}

/**
 * `expired` once the expiry date has passed; `expiring` from the longest lead
 * time up to and including the expiry date itself; otherwise `valid`.
 */
export function vaultExpiryState(
  expiryDateKey: string | null,
  reminderDays: readonly number[],
  todayKey: string,
): VaultExpiryState {
  if (!expiryDateKey) return "none"
  const days = daysBetweenKeys(todayKey, expiryDateKey)
  if (days < 0) return "expired"
  return days <= vaultLeadDays(reminderDays) ? "expiring" : "valid"
}

const STATE_ORDER: Record<VaultExpiryState, number> = {
  expired: 0,
  expiring: 1,
  valid: 2,
  none: 3,
}

/** Expired first, then what expires soonest; documents without a date last, by title. */
export function sortVaultDocuments<
  T extends Pick<VaultDocumentDto, "expiryDateKey" | "reminderDays" | "title">,
>(documents: readonly T[], todayKey: string): T[] {
  return [...documents].sort((a, b) => {
    const stateA = vaultExpiryState(a.expiryDateKey, a.reminderDays, todayKey)
    const stateB = vaultExpiryState(b.expiryDateKey, b.reminderDays, todayKey)
    return (
      STATE_ORDER[stateA] - STATE_ORDER[stateB] ||
      (a.expiryDateKey ?? "").localeCompare(b.expiryDateKey ?? "") ||
      a.title.localeCompare(b.title)
    )
  })
}
