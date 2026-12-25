import {
  addDaysIso,
  formatIsoDateParts,
  getDayLunarAlmanac,
  getDaysInSolarMonth,
  getLunarMonthLength,
  jdFromDate,
  jdToDate,
  lunarToSolar,
  parseIsoDateParts,
  solarToLunar,
  weekdayFromJd,
} from "../lunar/vietnameseLunar"
import type {
  MrStatus,
  PersonSummaryDto,
  ScheduleAttendeeRef,
  ScheduleItemDto,
  ScheduleRecurrence,
} from "./peopleHelpers"

export type ProjectedOccurrenceSource = "mr" | "event" | "birthday"

export interface ProjectedScheduleOccurrence {
  occurrenceKey: string
  source: ProjectedOccurrenceSource
  scheduleItemId: string | null
  personId: string | null
  title: string
  occurrenceDateStr: string
  startTime: string | null
  endTime: string | null
  mrStatus: MrStatus | null
  recurrence: ScheduleRecurrence
  location: string | null
  agenda: string
  lunarBadge: string | null
  yearsCount: number | null
  attendees: ScheduleAttendeeRef[]
  isAllDay: boolean
  spanStartDateStr: string
  spanEndDateStr: string
  /** Stored palette index of the schedule item; null for birthdays and legacy rows. */
  color: number | null
}

function spanRange(
  startDateStr: string,
  endDateStr: string | null | undefined,
): {
  spanStartDateStr: string
  spanEndDateStr: string
} {
  const spanEndDateStr = endDateStr && endDateStr >= startDateStr ? endDateStr : startDateStr
  return { spanStartDateStr: startDateStr, spanEndDateStr }
}

function dateStrFromJd(jd: number): string {
  const d = jdToDate(jd)
  return formatIsoDateParts(d.year, d.month, d.day)
}

const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

function resolveSolarYearlyDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const maxDay = getDaysInSolarMonth(year, month)
  const resolvedDay = Math.min(day, maxDay)
  return formatIsoDateParts(year, month, resolvedDay)
}

/**
 * Project one-off MRs, recurring Solar/Lunar events, and Solar/Lunar person birthdays
 * onto `[startDateStr, endDateStr]` (inclusive).
 */
export function projectScheduleOccurrences(params: {
  items: readonly ScheduleItemDto[]
  people: readonly PersonSummaryDto[]
  startDateStr: string
  endDateStr: string
  includeCancelledMrs?: boolean
}): ProjectedScheduleOccurrence[] {
  const { items, people, startDateStr, endDateStr, includeCancelledMrs = false } = params
  const startParts = parseIsoDateParts(startDateStr)
  const endParts = parseIsoDateParts(endDateStr)
  if (!startParts || !endParts) return []

  const startJd = jdFromDate(startParts.day, startParts.month, startParts.year)
  const endJd = jdFromDate(endParts.day, endParts.month, endParts.year)
  if (endJd < startJd) return []

  const results: ProjectedScheduleOccurrence[] = []

  // 1. Project explicit schedule_items (MRs & Events)
  for (const item of items) {
    if (item.kind === "mr" && item.mrStatus === "cancelled" && !includeCancelledMrs) {
      continue
    }

    if (item.recurrence === "none") {
      const anchor = parseIsoDateParts(item.dateStr)
      if (!anchor) continue
      const anchorJd = jdFromDate(anchor.day, anchor.month, anchor.year)
      const endAnchor = item.endDateStr ? parseIsoDateParts(item.endDateStr) : null
      const spanEndJd = endAnchor
        ? Math.min(
            anchorJd + 60,
            Math.max(anchorJd, jdFromDate(endAnchor.day, endAnchor.month, endAnchor.year)),
          )
        : anchorJd

      const overlapStart = Math.max(startJd, anchorJd)
      const overlapEnd = Math.min(endJd, spanEndJd)
      const span = spanRange(item.dateStr, dateStrFromJd(spanEndJd))
      for (let jd = overlapStart; jd <= overlapEnd; jd += 1) {
        const d = jdToDate(jd)
        const occurrenceDateStr = formatIsoDateParts(d.year, d.month, d.day)
        results.push({
          occurrenceKey: `${item.kind}:${item.id}:${occurrenceDateStr}`,
          source: item.kind,
          scheduleItemId: item.id,
          color: item.color ?? null,
          personId: item.attendees[0]?.id ?? null,
          title: item.title,
          occurrenceDateStr,
          startTime: jd === anchorJd ? item.startTime : null,
          endTime: jd === anchorJd ? item.endTime : null,
          mrStatus: item.kind === "mr" ? item.mrStatus : null,
          recurrence: item.recurrence,
          location: item.location,
          agenda: item.agenda,
          lunarBadge: null,
          yearsCount: null,
          attendees: item.attendees,
          isAllDay: !item.startTime,
          ...span,
        })
      }
      continue
    }

    if (item.recurrence === "yearly_solar") {
      const anchor = parseIsoDateParts(item.dateStr)
      if (!anchor) continue
      for (let year = startParts.year; year <= endParts.year; year += 1) {
        const occDateStr = resolveSolarYearlyDate(year, anchor.month, anchor.day)
        if (!occDateStr || occDateStr < startDateStr || occDateStr > endDateStr) continue
        const yearsCount =
          item.originYear && year >= item.originYear ? year - item.originYear : null
        results.push({
          occurrenceKey: `${item.kind}:${item.id}:${occDateStr}`,
          source: item.kind,
          scheduleItemId: item.id,
          color: item.color ?? null,
          personId: item.attendees[0]?.id ?? null,
          title: item.title,
          occurrenceDateStr: occDateStr,
          startTime: item.startTime,
          endTime: item.endTime,
          mrStatus: item.kind === "mr" ? item.mrStatus : null,
          recurrence: item.recurrence,
          location: item.location,
          agenda: item.agenda,
          lunarBadge: null,
          yearsCount,
          attendees: item.attendees,
          isAllDay: !item.startTime,
          ...spanRange(occDateStr, occDateStr),
        })
      }
      continue
    }

    if (item.recurrence === "yearly_lunar") {
      const anchor = parseIsoDateParts(item.dateStr)
      const fallbackLunar = anchor ? solarToLunar(anchor.year, anchor.month, anchor.day) : null
      const targetMonth = item.lunarMonth ?? fallbackLunar?.lunarMonth ?? null
      const targetDay = item.lunarDay ?? fallbackLunar?.lunarDay ?? null
      if (!targetMonth || !targetDay) continue

      const seenForItem = new Set<string>()
      for (let lunarYear = startParts.year - 1; lunarYear <= endParts.year + 1; lunarYear += 1) {
        const monthLen = getLunarMonthLength(lunarYear, targetMonth, false)
        if (!monthLen) continue
        const resolvedDay = Math.min(targetDay, monthLen)
        const adjusted = targetDay === 30 && resolvedDay === 29
        const solar = lunarToSolar(lunarYear, targetMonth, resolvedDay, false)
        if (!solar || solar.dateStr < startDateStr || solar.dateStr > endDateStr) continue
        if (seenForItem.has(solar.dateStr)) continue
        seenForItem.add(solar.dateStr)

        const dd = String(resolvedDay).padStart(2, "0")
        const mm = String(targetMonth).padStart(2, "0")
        const lunarBadge = adjusted ? `${dd}/${mm} ÂL (thay 30)` : `${dd}/${mm} ÂL`
        const yearsCount =
          item.originYear && lunarYear >= item.originYear ? lunarYear - item.originYear : null

        results.push({
          occurrenceKey: `${item.kind}:${item.id}:${solar.dateStr}`,
          source: item.kind,
          scheduleItemId: item.id,
          color: item.color ?? null,
          personId: item.attendees[0]?.id ?? null,
          title: item.title,
          occurrenceDateStr: solar.dateStr,
          startTime: item.startTime,
          endTime: item.endTime,
          mrStatus: item.kind === "mr" ? item.mrStatus : null,
          recurrence: item.recurrence,
          location: item.location,
          agenda: item.agenda,
          lunarBadge,
          yearsCount,
          attendees: item.attendees,
          isAllDay: !item.startTime,
          ...spanRange(solar.dateStr, solar.dateStr),
        })
      }
      continue
    }

    if (item.recurrence === "monthly_lunar") {
      const anchor = parseIsoDateParts(item.dateStr)
      const fallbackLunar = anchor ? solarToLunar(anchor.year, anchor.month, anchor.day) : null
      const targetDay = item.lunarDay ?? fallbackLunar?.lunarDay ?? null
      if (!targetDay) continue

      const maxScanJd = Math.min(endJd, startJd + 400)
      for (let jd = startJd; jd <= maxScanJd; jd += 1) {
        const d = jdToDate(jd)
        const lunar = solarToLunar(d.year, d.month, d.day)
        const isMatch =
          lunar.lunarDay === targetDay ||
          (targetDay === 30 && lunar.monthLength === 29 && lunar.lunarDay === 29)
        if (!isMatch) continue

        const occDateStr = formatIsoDateParts(d.year, d.month, d.day)
        const dd = String(lunar.lunarDay).padStart(2, "0")
        const mm = String(lunar.lunarMonth).padStart(2, "0")
        const lunarBadge = `${dd}/${mm}${lunar.isLeapMonth ? "N" : ""} ÂL`

        results.push({
          occurrenceKey: `${item.kind}:${item.id}:${occDateStr}`,
          source: item.kind,
          scheduleItemId: item.id,
          color: item.color ?? null,
          personId: item.attendees[0]?.id ?? null,
          title: item.title,
          occurrenceDateStr: occDateStr,
          startTime: item.startTime,
          endTime: item.endTime,
          mrStatus: item.kind === "mr" ? item.mrStatus : null,
          recurrence: item.recurrence,
          location: item.location,
          agenda: item.agenda,
          lunarBadge,
          yearsCount: null,
          attendees: item.attendees,
          isAllDay: !item.startTime,
          ...spanRange(occDateStr, occDateStr),
        })
      }
    }
  }

  // 2. Project Person Birthdays (Solar or Lunar)
  for (const person of people) {
    if (person.isArchived || !person.birthdayMonth || !person.birthdayDay) continue
    const attendee: ScheduleAttendeeRef = {
      id: person.id,
      name: person.name,
      nickname: person.nickname,
      avatarUrl: person.avatarUrl,
    }

    if (!person.birthdayIsLunar) {
      for (let year = startParts.year; year <= endParts.year; year += 1) {
        const occDateStr = resolveSolarYearlyDate(year, person.birthdayMonth, person.birthdayDay)
        if (!occDateStr || occDateStr < startDateStr || occDateStr > endDateStr) continue
        const age =
          person.birthdayYear && year >= person.birthdayYear ? year - person.birthdayYear : null
        results.push({
          occurrenceKey: `birthday:${person.id}:${occDateStr}`,
          source: "birthday",
          scheduleItemId: null,
          color: null,
          personId: person.id,
          title: `${person.name}'s Birthday`,
          occurrenceDateStr: occDateStr,
          startTime: null,
          endTime: null,
          mrStatus: null,
          recurrence: "yearly_solar",
          location: null,
          agenda: "",
          lunarBadge: null,
          yearsCount: age,
          attendees: [attendee],
          isAllDay: true,
          ...spanRange(occDateStr, occDateStr),
        })
      }
    } else {
      const seenBday = new Set<string>()
      for (let lunarYear = startParts.year - 1; lunarYear <= endParts.year + 1; lunarYear += 1) {
        const monthLen = getLunarMonthLength(lunarYear, person.birthdayMonth, false)
        if (!monthLen) continue
        const resolvedDay = Math.min(person.birthdayDay, monthLen)
        const adjusted = person.birthdayDay === 30 && resolvedDay === 29
        const solar = lunarToSolar(lunarYear, person.birthdayMonth, resolvedDay, false)
        if (!solar || solar.dateStr < startDateStr || solar.dateStr > endDateStr) continue
        if (seenBday.has(solar.dateStr)) continue
        seenBday.add(solar.dateStr)

        const age =
          person.birthdayYear && lunarYear >= person.birthdayYear
            ? lunarYear - person.birthdayYear
            : null
        const dd = String(resolvedDay).padStart(2, "0")
        const mm = String(person.birthdayMonth).padStart(2, "0")
        results.push({
          occurrenceKey: `birthday:${person.id}:${solar.dateStr}`,
          source: "birthday",
          scheduleItemId: null,
          color: null,
          personId: person.id,
          title: `${person.name}'s Birthday`,
          occurrenceDateStr: solar.dateStr,
          startTime: null,
          endTime: null,
          mrStatus: null,
          recurrence: "yearly_lunar",
          location: null,
          agenda: "",
          lunarBadge: adjusted ? `${dd}/${mm} ÂL (thay 30)` : `${dd}/${mm} ÂL`,
          yearsCount: age,
          attendees: [attendee],
          isAllDay: true,
          ...spanRange(solar.dateStr, solar.dateStr),
        })
      }
    }
  }

  return results.sort((a, b) => {
    if (a.occurrenceDateStr !== b.occurrenceDateStr) {
      return a.occurrenceDateStr.localeCompare(b.occurrenceDateStr)
    }
    if (a.isAllDay !== b.isAllDay) {
      return a.isAllDay ? -1 : 1
    }
    if (a.startTime && b.startTime && a.startTime !== b.startTime) {
      return a.startTime.localeCompare(b.startTime)
    }
    return a.title.localeCompare(b.title)
  })
}

/** Build a clean copyable appointment / meeting request snippet for Zalo, Telegram, or Email. */
export function buildMrInviteText(item: ScheduleItemDto, occurrenceDateStr?: string): string {
  const targetDateStr = occurrenceDateStr ?? item.dateStr
  const parts = parseIsoDateParts(targetDateStr)
  let dateLabel = targetDateStr
  if (parts) {
    const jd = jdFromDate(parts.day, parts.month, parts.year)
    const weekday = WEEKDAY_LONG[weekdayFromJd(jd)]
    const monthName = MONTH_SHORT[parts.month - 1]
    const almanac = getDayLunarAlmanac(targetDateStr)
    const lunarPart = almanac ? ` (${almanac.lunarShortLabel} ÂL)` : ""
    dateLabel = `${weekday}, ${monthName} ${parts.day}, ${parts.year}${lunarPart}`
  }

  const timeRange = item.startTime
    ? item.endTime
      ? `${item.startTime}–${item.endTime} (UTC+7)`
      : `${item.startTime} (UTC+7)`
    : "All day / TBD"

  const lines = [
    `📅 ${item.kind === "mr" ? "Meeting" : "Event"}: ${item.title}`,
    `🗓️ Date: ${dateLabel}`,
    `⏰ Time: ${timeRange}`,
  ]

  if (item.attendees.length > 0) {
    lines.push(`👥 With: ${item.attendees.map((a) => a.name).join(", ")}`)
  }
  if (item.location?.trim()) {
    lines.push(`📍 Location: ${item.location.trim()}`)
  }
  if (item.agenda.trim()) {
    lines.push("", "Notes / Agenda:", item.agenda.trim())
  }

  return lines.join("\n")
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
}

function formatIcsDateCompact(dateStr: string): string {
  return dateStr.replace(/-/g, "")
}

function formatIcsTimeCompact(timeStr: string): string {
  const clean = timeStr.replace(/:/g, "")
  return clean.length === 4 ? `${clean}00` : clean.slice(0, 6).padEnd(6, "0")
}

function resolveEndDateAndTime(
  startDateStr: string,
  startTime: string,
  endTime: string | null,
): { endDateStr: string; endTime: string } {
  if (endTime) {
    const endDateStr =
      endTime <= startTime ? (addDaysIso(startDateStr, 1) ?? startDateStr) : startDateStr
    return { endDateStr, endTime }
  }
  const [hStr, mStr] = startTime.split(":")
  const h = Number.parseInt(hStr ?? "0", 10)
  const m = Number.parseInt(mStr ?? "0", 10)
  const nextRawH = h + 1
  const nextH = nextRawH % 24
  const endDateStr = nextRawH >= 24 ? (addDaysIso(startDateStr, 1) ?? startDateStr) : startDateStr
  return {
    endDateStr,
    endTime: `${String(nextH).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
  }
}

const utf8Encoder = new TextEncoder()

/** Fold a single RFC 5545 content line at <= 75 UTF-8 octets without splitting codepoints. */
function foldIcsLine(line: string): string {
  if (utf8Encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let chunk = ""
  let chunkBytes = 0
  let maxBytes = 75

  for (const ch of line) {
    const chBytes = utf8Encoder.encode(ch).length
    if (chunkBytes + chBytes > maxBytes && chunk.length > 0) {
      parts.push(chunk)
      chunk = ` ${ch}`
      chunkBytes = 1 + chBytes
      maxBytes = 75
    } else {
      chunk += ch
      chunkBytes += chBytes
    }
  }
  if (chunk.length > 0) {
    parts.push(chunk)
  }
  return parts.join("\r\n")
}

/** Generate RFC 5545 `.ics` calendar file content for an MR appointment or Event. */
export function buildScheduleIcs(item: ScheduleItemDto, occurrenceDateStr?: string): string {
  const targetDateStr = occurrenceDateStr ?? item.dateStr
  const nowUtc = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z")

  const uid = `${item.id}-${formatIcsDateCompact(targetDateStr)}@anh.pw`
  const descriptionParts: string[] = []
  if (item.attendees.length > 0) {
    descriptionParts.push(`Attendees: ${item.attendees.map((a) => a.name).join(", ")}`)
  }
  if (item.agenda.trim()) {
    descriptionParts.push(item.agenda.trim())
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//anh.pw//Personal OS//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${nowUtc}`,
    `SUMMARY:${escapeIcsText(item.title)}`,
  ]

  if (item.startTime) {
    const startCompact = `${formatIcsDateCompact(targetDateStr)}T${formatIcsTimeCompact(item.startTime)}`
    const resolvedEnd = resolveEndDateAndTime(targetDateStr, item.startTime, item.endTime)
    const endCompact = `${formatIcsDateCompact(resolvedEnd.endDateStr)}T${formatIcsTimeCompact(resolvedEnd.endTime)}`
    lines.push(`DTSTART;TZID=Asia/Ho_Chi_Minh:${startCompact}`)
    lines.push(`DTEND;TZID=Asia/Ho_Chi_Minh:${endCompact}`)
  } else {
    const endInclusive =
      item.endDateStr && item.endDateStr >= targetDateStr ? item.endDateStr : targetDateStr
    const exclusiveEnd = addDaysIso(endInclusive, 1) ?? targetDateStr
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDateCompact(targetDateStr)}`)
    lines.push(`DTEND;VALUE=DATE:${formatIcsDateCompact(exclusiveEnd)}`)
  }

  if (item.location?.trim()) {
    lines.push(`LOCATION:${escapeIcsText(item.location.trim())}`)
  }
  if (descriptionParts.length > 0) {
    lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts.join("\n\n"))}`)
  }

  lines.push("END:VEVENT", "END:VCALENDAR", "")
  return lines.map(foldIcsLine).join("\r\n")
}
