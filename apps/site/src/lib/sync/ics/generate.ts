/**
 * Writes an iCalendar (RFC 5545) file that Google, Apple and Outlook import:
 * CRLF line ends, lines folded at 75 octets without splitting a character,
 * TEXT escaped, a stable UID and a DTSTAMP on every event. Pure.
 */
import { DAY_MS, dateKeyToWall, formatIcsDate, formatIcsDateTime } from "./time"

export interface FeedEvent {
  /** Stable for the life of the event. */
  uid: string
  summary: string
  /** First day, YYYY-MM-DD. */
  dateStr: string
  /** Last day (inclusive) of an all-day event over several days. */
  endDateStr?: string | null
  /** "HH:MM" on the clock of `timeZone`; leave out for an all-day event. */
  startTime?: string | null
  /** "HH:MM". At or before the start means the next day; missing means one hour. */
  endTime?: string | null
  /** An RRULE value without the "RRULE:" prefix, e.g. "FREQ=YEARLY". */
  rrule?: string | null
  location?: string | null
  description?: string | null
  status?: "CONFIRMED" | "TENTATIVE" | null
  /** When the event last changed; becomes DTSTAMP and LAST-MODIFIED. */
  stamp: Date
}

export interface FeedCalendar {
  name: string
  /** IANA zone of timed events. Must not observe daylight saving unless `timeZoneBlock` describes it. */
  timeZone: string
  /** Offset of `timeZone`, as "+0700". */
  timeZoneOffset: string
  events: readonly FeedEvent[]
}

const encoder = new TextEncoder()

/** Escapes a TEXT value: backslash, semicolon, comma and line breaks. */
export function escapeIcsText(value: string): string {
  return (
    value
      // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
      .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r\n|\r|\n/g, "\\n")
  )
}

/** Folds one content line so no physical line is longer than 75 octets. */
export function foldIcsLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let chunk = ""
  let chunkBytes = 0
  for (const ch of line) {
    const size = encoder.encode(ch).length
    if (chunkBytes + size > 75 && chunk.length > 0) {
      parts.push(chunk)
      // A continuation line starts with one space, which counts towards its 75 octets.
      chunk = ` ${ch}`
      chunkBytes = 1 + size
    } else {
      chunk += ch
      chunkBytes += size
    }
  }
  if (chunk.length > 0) parts.push(chunk)
  return parts.join("\r\n")
}

function utcStamp(date: Date): string {
  const time = Number.isFinite(date.getTime()) ? date.getTime() : 0
  return `${formatIcsDateTime(Math.floor(time / 1000) * 1000)}Z`
}

function timeToMinutes(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(time)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function eventLines(event: FeedEvent, calendar: FeedCalendar): string[] | null {
  const day = dateKeyToWall(event.dateStr)
  if (day === null || !event.uid) return null
  const lines = [
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(event.uid)}`,
    `DTSTAMP:${utcStamp(event.stamp)}`,
    `LAST-MODIFIED:${utcStamp(event.stamp)}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
  ]

  const startMinutes = event.startTime ? timeToMinutes(event.startTime) : null
  if (startMinutes !== null) {
    const endMinutesRaw = event.endTime ? timeToMinutes(event.endTime) : null
    const start = day + startMinutes * 60_000
    let end = endMinutesRaw === null ? start + 3_600_000 : day + endMinutesRaw * 60_000
    if (end <= start) end += DAY_MS
    lines.push(`DTSTART;TZID=${calendar.timeZone}:${formatIcsDateTime(start)}`)
    lines.push(`DTEND;TZID=${calendar.timeZone}:${formatIcsDateTime(end)}`)
  } else {
    const lastDay = event.endDateStr ? dateKeyToWall(event.endDateStr) : null
    const end = (lastDay !== null && lastDay >= day ? lastDay : day) + DAY_MS
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(day)}`)
    // DTEND is exclusive: the day after the last one.
    lines.push(`DTEND;VALUE=DATE:${formatIcsDate(end)}`)
  }

  if (event.rrule && /^[A-Z0-9=;,+-]+$/.test(event.rrule)) lines.push(`RRULE:${event.rrule}`)
  if (event.location?.trim()) lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`)
  if (event.description?.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.description.trim())}`)
  }
  if (event.status) lines.push(`STATUS:${event.status}`)
  lines.push("TRANSP:OPAQUE", "END:VEVENT")
  return lines
}

export function buildIcsCalendar(calendar: FeedCalendar): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//anh.pw//Personal OS//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendar.name)}`,
    `X-WR-TIMEZONE:${calendar.timeZone}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    "BEGIN:VTIMEZONE",
    `TZID:${calendar.timeZone}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    `TZOFFSETFROM:${calendar.timeZoneOffset}`,
    `TZOFFSETTO:${calendar.timeZoneOffset}`,
    `TZNAME:${calendar.timeZoneOffset.slice(0, 3)}`,
    "END:STANDARD",
    "END:VTIMEZONE",
  ]
  const seen = new Set<string>()
  for (const event of calendar.events) {
    if (seen.has(event.uid)) continue
    const built = eventLines(event, calendar)
    if (!built) continue
    seen.add(event.uid)
    lines.push(...built)
  }
  lines.push("END:VCALENDAR")
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`
}
