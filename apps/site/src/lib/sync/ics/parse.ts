/**
 * Reads an iCalendar (RFC 5545) file into `IcsCalendar`. Pure, no I/O.
 *
 * Everything in a feed is untrusted text: nothing here interprets it beyond
 * the calendar grammar, every field is capped, and a file that is too large or
 * is not a calendar is refused with an `IcsParseError`.
 */
import {
  DAY_MS,
  formatFixedOffset,
  parseFixedOffset,
  resolveTimeZone,
  toInstant,
  wallFromParts,
  wallParts,
} from "./time"
import type {
  IcsByDay,
  IcsCalendar,
  IcsEvent,
  IcsEventStatus,
  IcsFrequency,
  IcsRule,
  IcsTime,
} from "./types"

/** Files at or above this size are refused. */
export const ICS_MAX_BYTES = 4 * 1024 * 1024
/** Events kept from one file; the rest are dropped and `truncated` is set. */
export const ICS_MAX_EVENTS = 5_000
export const ICS_MAX_SUMMARY = 300
export const ICS_MAX_DESCRIPTION = 4_000
export const ICS_MAX_LOCATION = 300
export const ICS_MAX_URL = 1_000
export const ICS_MAX_UID = 400
const MAX_LINE_CHARS = 32_768
const MAX_EXCEPTION_DATES = 1_000

export type IcsParseErrorCode = "too_large" | "not_calendar" | "empty"

export class IcsParseError extends Error {
  readonly code: IcsParseErrorCode
  constructor(code: IcsParseErrorCode, message: string) {
    super(message)
    this.name = "IcsParseError"
    this.code = code
  }
}

interface ContentLine {
  name: string
  params: Record<string, string>
  value: string
}

const WEEKDAY_CODES: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

/** Joins folded lines: a line that starts with a space or a tab continues the one before it. */
export function unfoldIcsLines(text: string): string[] {
  const lines: string[] = []
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(" ") || raw.startsWith("\t")) && lines.length > 0) {
      const index = lines.length - 1
      const joined = (lines[index] ?? "") + raw.slice(1)
      lines[index] = joined.length > MAX_LINE_CHARS ? joined.slice(0, MAX_LINE_CHARS) : joined
    } else if (raw.length > 0) {
      lines.push(raw.length > MAX_LINE_CHARS ? raw.slice(0, MAX_LINE_CHARS) : raw)
    }
  }
  return lines
}

/** Splits `NAME;PARAM=value;PARAM="quoted:value":content`. `null` for a line that is not one. */
export function parseContentLine(line: string): ContentLine | null {
  let index = 0
  const length = line.length
  while (index < length && line[index] !== ";" && line[index] !== ":") index += 1
  if (index === 0 || index >= length) return null
  const name = line.slice(0, index).trim().toUpperCase()
  if (!/^[A-Z0-9-]+$/.test(name)) return null

  const params: Record<string, string> = {}
  while (index < length && line[index] === ";") {
    index += 1
    const keyStart = index
    while (index < length && line[index] !== "=" && line[index] !== ";" && line[index] !== ":") {
      index += 1
    }
    const key = line.slice(keyStart, index).trim().toUpperCase()
    let value = ""
    if (line[index] === "=") {
      index += 1
      if (line[index] === '"') {
        const close = line.indexOf('"', index + 1)
        if (close === -1) return null
        value = line.slice(index + 1, close)
        index = close + 1
        // A quoted value may be followed by more comma-separated values; skip to the next separator.
        while (index < length && line[index] !== ";" && line[index] !== ":") index += 1
      } else {
        const valueStart = index
        while (index < length && line[index] !== ";" && line[index] !== ":") index += 1
        value = line.slice(valueStart, index)
      }
    }
    if (key && !(key in params)) params[key] = value
  }
  if (line[index] !== ":") return null
  return { name, params, value: line.slice(index + 1) }
}

/** Undoes TEXT escaping: `\n`, `\,`, `\;` and `\\`. */
export function unescapeIcsText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, ch: string) => (ch === "n" || ch === "N" ? "\n" : ch))
}

function cleanText(value: string, max: number, multiline = false): string {
  const unescaped = unescapeIcsText(value)
  const cleaned = multiline
    ? unescaped
        .replace(/\r\n?/g, "\n")
        // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
        .replace(/\n{3,}/g, "\n\n")
    : // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
      unescaped.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ")
  const trimmed = cleaned.trim()
  return trimmed.length > max
    ? `${withoutHalfCharacters(trimmed.slice(0, max - 1)).trimEnd()}…`
    : trimmed
}

/** Cutting text can split an emoji in two, and Postgres refuses the half that is left. */
function withoutHalfCharacters(value: string): string {
  return value.replace(
    /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
    "",
  )
}

/** Parses "20260329", "20260329T093000" and "20260329T093000Z" into clock fields. */
function parseDateValue(raw: string): { wall: number; isDate: boolean; isUtc: boolean } | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(raw.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const isDate = match[4] === undefined
  const hour = isDate ? 0 : Number(match[4])
  const minute = isDate ? 0 : Number(match[5])
  const second = isDate ? 0 : Number(match[6] ?? "0")
  if (hour > 23 || minute > 59 || second > 60) return null
  const wall = wallFromParts(year, month, day, hour, minute, Math.min(second, 59))
  // 20260231 rolls over to March: refuse dates that do not exist.
  if (wallParts(wall).day !== day) return null
  return { wall, isDate, isUtc: Boolean(match[7]) }
}

function parseTime(
  value: string,
  params: Record<string, string>,
  zones: ReadonlyMap<string, string>,
): IcsTime | null {
  const parsed = parseDateValue(value)
  if (!parsed) return null
  if (parsed.isDate || params.VALUE?.toUpperCase() === "DATE") {
    const parts = wallParts(parsed.wall)
    return { wall: wallFromParts(parts.year, parts.month, parts.day), kind: "date" }
  }
  if (parsed.isUtc) return { wall: parsed.wall, kind: "utc" }
  const tzid = params.TZID?.trim()
  if (tzid) {
    const zone = resolveTimeZone(tzid) ?? zones.get(tzid.toLowerCase()) ?? null
    if (zone === "UTC") return { wall: parsed.wall, kind: "utc" }
    if (zone) return { wall: parsed.wall, kind: "zoned", tz: zone }
  }
  return { wall: parsed.wall, kind: "floating" }
}

/** "P1DT2H30M", "PT45M", "P2W", "-PT15M" → ms; `null` when unreadable. */
export function parseIcsDuration(raw: string): number | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    raw.trim(),
  )
  if (!match) return null
  const [, sign, weeks, days, hours, minutes, seconds] = match
  if (!weeks && !days && !hours && !minutes && !seconds) return null
  const total =
    Number(weeks ?? 0) * 7 * DAY_MS +
    Number(days ?? 0) * DAY_MS +
    Number(hours ?? 0) * 3_600_000 +
    Number(minutes ?? 0) * 60_000 +
    Number(seconds ?? 0) * 1000
  return sign === "-" ? -total : total
}

function intList(raw: string | undefined, min: number, max: number, limit = 64): number[] {
  if (!raw) return []
  const out: number[] = []
  for (const piece of raw.split(",")) {
    if (!/^[+-]?\d+$/.test(piece.trim())) continue
    const value = Number(piece)
    if (value === 0 || value < min || value > max) continue
    if (!out.includes(value)) out.push(value)
    if (out.length >= limit) break
  }
  return out
}

/** Parses an RRULE value. `null` for rules this reader does not expand (hourly and finer, or invalid). */
export function parseIcsRule(raw: string, zones: ReadonlyMap<string, string> = new Map()) {
  const fields: Record<string, string> = {}
  for (const piece of raw.split(";")) {
    const eq = piece.indexOf("=")
    if (eq <= 0) continue
    fields[piece.slice(0, eq).trim().toUpperCase()] = piece.slice(eq + 1).trim()
  }
  const freq = fields.FREQ?.toUpperCase()
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return null

  const interval = /^\d+$/.test(fields.INTERVAL ?? "") ? Number(fields.INTERVAL) : 1
  if (interval < 1 || interval > 1000) return null
  const count = /^\d+$/.test(fields.COUNT ?? "") ? Math.min(Number(fields.COUNT), 100_000) : null
  if (count === 0) return null
  const until = fields.UNTIL ? parseTime(fields.UNTIL, {}, zones) : null
  if (fields.UNTIL && !until) return null

  const byDay: IcsByDay[] = []
  for (const piece of (fields.BYDAY ?? "").split(",")) {
    const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(piece.trim())
    if (!match) continue
    const weekday = WEEKDAY_CODES[(match[2] ?? "").toUpperCase()]
    if (weekday === undefined) continue
    const ordinal = match[1] ? Number(match[1]) : null
    if (ordinal !== null && (ordinal === 0 || Math.abs(ordinal) > 53)) continue
    byDay.push({ weekday, ordinal })
    if (byDay.length >= 64) break
  }

  const rule: IcsRule = {
    freq: freq as IcsFrequency,
    interval,
    count,
    until,
    byDay,
    byMonthDay: intList(fields.BYMONTHDAY, -31, 31),
    byMonth: intList(fields.BYMONTH, 1, 12),
    bySetPos: intList(fields.BYSETPOS, -366, 366),
    weekStart: WEEKDAY_CODES[(fields.WKST ?? "MO").toUpperCase()] ?? 1,
  }
  return rule
}

interface RawComponent {
  lines: ContentLine[]
}

function first(component: RawComponent, name: string): ContentLine | null {
  return component.lines.find((line) => line.name === name) ?? null
}

function parseTimeList(
  component: RawComponent,
  name: string,
  zones: ReadonlyMap<string, string>,
): IcsTime[] {
  const out: IcsTime[] = []
  for (const line of component.lines) {
    if (line.name !== name) continue
    // RDATE may carry periods ("start/end"): only the start matters here.
    for (const piece of line.value.split(",")) {
      const time = parseTime(piece.split("/")[0] ?? "", line.params, zones)
      if (time) out.push(time)
      if (out.length >= MAX_EXCEPTION_DATES) return out
    }
  }
  return out
}

function buildEvent(
  component: RawComponent,
  zones: ReadonlyMap<string, string>,
  defaultZone: string,
): IcsEvent | null {
  const uidLine = first(component, "UID")
  const startLine = first(component, "DTSTART")
  const uid = uidLine ? withoutHalfCharacters(uidLine.value.trim().slice(0, ICS_MAX_UID)) : ""
  if (!uid || !startLine) return null
  const start = parseTime(startLine.value, startLine.params, zones)
  if (!start) return null
  const allDay = start.kind === "date"

  let durationMs = allDay ? DAY_MS : 0
  const endLine = first(component, "DTEND")
  const durationLine = first(component, "DURATION")
  if (endLine) {
    const end = parseTime(endLine.value, endLine.params, zones)
    if (end) {
      // Same kind of clock: the length on the clock. Otherwise the real elapsed time.
      const sameClock = end.kind === start.kind && (end.tz ?? "") === (start.tz ?? "")
      const length = sameClock
        ? end.wall - start.wall
        : toInstant(end, defaultZone) - toInstant(start, defaultZone)
      if (length > 0) durationMs = length
    }
  } else if (durationLine) {
    const parsed = parseIcsDuration(durationLine.value)
    if (parsed !== null && parsed > 0) durationMs = parsed
  }
  if (allDay) durationMs = Math.max(DAY_MS, Math.round(durationMs / DAY_MS) * DAY_MS)
  // Nothing sensible lasts longer than a year; a typo in a feed should not paint the whole calendar.
  durationMs = Math.min(durationMs, 366 * DAY_MS)

  const recurrenceLine = first(component, "RECURRENCE-ID")
  const recurrenceId = recurrenceLine
    ? parseTime(recurrenceLine.value, recurrenceLine.params, zones)
    : null
  if (recurrenceLine && !recurrenceId) return null

  const ruleLine = first(component, "RRULE")
  const statusRaw = first(component, "STATUS")?.value.trim().toUpperCase()
  const status: IcsEventStatus =
    statusRaw === "CANCELLED" ? "cancelled" : statusRaw === "TENTATIVE" ? "tentative" : "confirmed"
  const sequenceRaw = first(component, "SEQUENCE")?.value.trim() ?? ""
  const urlRaw = first(component, "URL")?.value.trim() ?? ""

  return {
    uid,
    recurrenceId,
    summary: cleanText(first(component, "SUMMARY")?.value ?? "", ICS_MAX_SUMMARY),
    description: cleanText(first(component, "DESCRIPTION")?.value ?? "", ICS_MAX_DESCRIPTION, true),
    location: cleanText(first(component, "LOCATION")?.value ?? "", ICS_MAX_LOCATION),
    url: /^https?:\/\//i.test(urlRaw) && urlRaw.length <= ICS_MAX_URL ? urlRaw : "",
    status,
    allDay,
    start,
    durationMs,
    // An override describes one instance: it never recurs on its own.
    rule: ruleLine && !recurrenceId ? parseIcsRule(ruleLine.value, zones) : null,
    rdates: recurrenceId ? [] : parseTimeList(component, "RDATE", zones),
    exdates: recurrenceId ? [] : parseTimeList(component, "EXDATE", zones),
    sequence: /^\d{1,9}$/.test(sequenceRaw) ? Number(sequenceRaw) : 0,
  }
}

/**
 * Zones the file defines itself, for names this runtime does not know: the
 * standard-time offset of the VTIMEZONE block (daylight saving is not modelled
 * for such zones).
 */
function collectFileZones(lines: readonly ContentLine[]): Map<string, string> {
  const zones = new Map<string, string>()
  let tzid = ""
  let section = ""
  let standardOffset: string | null = null
  let anyOffset: string | null = null
  for (const line of lines) {
    if (line.name === "BEGIN") {
      const what = line.value.trim().toUpperCase()
      if (what === "VTIMEZONE") {
        tzid = ""
        standardOffset = null
        anyOffset = null
      } else if (what === "STANDARD" || what === "DAYLIGHT") {
        section = what
      }
    } else if (line.name === "END") {
      const what = line.value.trim().toUpperCase()
      if (what === "VTIMEZONE") {
        const offset = standardOffset ?? anyOffset
        if (tzid && offset && zones.size < 200) zones.set(tzid.toLowerCase(), offset)
        tzid = ""
      } else if (what === "STANDARD" || what === "DAYLIGHT") {
        section = ""
      }
    } else if (line.name === "TZID" && !section) {
      tzid = line.value.trim()
    } else if (line.name === "TZOFFSETTO" && section) {
      const offset = parseFixedOffset(line.value.trim().slice(0, 5))
      if (offset !== null) {
        const label = formatFixedOffset(offset)
        anyOffset = anyOffset ?? label
        if (section === "STANDARD") standardOffset = label
      }
    }
  }
  return zones
}

export interface ParseIcsOptions {
  /** Zone for clock readings that name none. Defaults to UTC. */
  defaultZone?: string
  maxEvents?: number
}

/** Size in bytes of a string as UTF-8, without allocating a copy for large inputs. */
function byteLength(text: string): number {
  return text.length < ICS_MAX_BYTES / 4 ? text.length : new TextEncoder().encode(text).length
}

export function parseIcs(text: string, options: ParseIcsOptions = {}): IcsCalendar {
  if (typeof text !== "string" || !text.trim()) {
    throw new IcsParseError("empty", "The calendar file is empty.")
  }
  if (byteLength(text) >= ICS_MAX_BYTES) {
    throw new IcsParseError("too_large", "The calendar file is too large.")
  }
  const defaultZone = options.defaultZone ?? "UTC"
  const maxEvents = Math.max(1, options.maxEvents ?? ICS_MAX_EVENTS)

  const lines: ContentLine[] = []
  // A NUL is never valid here and cannot be stored.
  for (const raw of unfoldIcsLines(withoutHalfCharacters(text.replaceAll("\0", "")))) {
    const line = parseContentLine(raw)
    if (line) lines.push(line)
  }
  const opensCalendar = lines.some(
    (line) => line.name === "BEGIN" && line.value.trim().toUpperCase() === "VCALENDAR",
  )
  if (!opensCalendar) {
    throw new IcsParseError("not_calendar", "That address did not return a calendar file.")
  }

  const zones = collectFileZones(lines)
  const calendar: IcsCalendar = { name: "", events: [], skipped: 0, truncated: false }
  const seen = new Map<string, number>()

  let current: RawComponent | null = null
  /** Depth of components nested inside the VEVENT (alarms): their lines are ignored. */
  let nested = 0
  let depth = 0

  for (const line of lines) {
    if (line.name === "BEGIN") {
      const what = line.value.trim().toUpperCase()
      depth += 1
      if (current) nested += 1
      else if (what === "VEVENT") current = { lines: [] }
      continue
    }
    if (line.name === "END") {
      const what = line.value.trim().toUpperCase()
      depth = Math.max(0, depth - 1)
      if (current && nested > 0) {
        nested -= 1
      } else if (current && what === "VEVENT") {
        const component = current
        current = null
        if (calendar.events.length >= maxEvents) {
          calendar.truncated = true
          continue
        }
        const event = buildEvent(component, zones, defaultZone)
        if (!event) {
          calendar.skipped += 1
          continue
        }
        // The same UID and instance twice: the later one (higher SEQUENCE, else last) wins.
        const key = `${event.uid}\u0000${event.recurrenceId ? `${event.recurrenceId.kind}:${event.recurrenceId.wall}:${event.recurrenceId.tz ?? ""}` : ""}`
        const index = seen.get(key)
        if (index !== undefined) {
          const existing = calendar.events[index]
          if (existing && event.sequence >= existing.sequence) calendar.events[index] = event
          continue
        }
        seen.set(key, calendar.events.length)
        calendar.events.push(event)
      }
      continue
    }
    if (current) {
      if (nested === 0 && current.lines.length < 400) current.lines.push(line)
    } else if (depth === 1 && line.name === "X-WR-CALNAME" && !calendar.name) {
      calendar.name = cleanText(line.value, 120)
    }
  }

  return calendar
}
