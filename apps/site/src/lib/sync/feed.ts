/**
 * The owner's own calendar as feed events. Pure: the route reads the data and
 * hands it in.
 *
 * - One-off events and meetings inside the chosen range become single events.
 * - Events that repeat every solar year become one event with an RRULE.
 * - Lunar recurrences cannot be written as a rule: each date inside the range
 *   becomes its own event.
 * - Notes are not involved at all, and agenda, outcome and attendee names are
 *   left out unless the owner switched details on.
 */
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import type { SyncFeedSettings } from "../notes/settings/sync"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import type { FeedCalendar, FeedEvent } from "./ics/generate"
import { DAY_MS, dateKeyToWall, wallDateKey } from "./ics/time"

export const FEED_UID_DOMAIN = "anh.pw"
/** The app draws spans of at most this many days; the feed does the same. */
const MAX_SPAN_DAYS = 60
/** `projectScheduleOccurrences` scans monthly lunar events 400 days at a time. */
const PROJECTION_CHUNK_DAYS = 360
export const FEED_MAX_EVENTS = 5_000

export interface FeedSourceData {
  items: readonly ScheduleItemDto[]
  people: readonly PersonSummaryDto[]
}

export interface FeedBuildOptions {
  feed: SyncFeedSettings
  /** Today in the notes timezone, YYYY-MM-DD. */
  todayStr: string
  /** Calendar name shown by the subscribing app. */
  name: string
  /** "Birthday of {name}" in the owner's language. */
  birthdayTitle: (name: string) => string
  /** Line that introduces attendee names in a description. */
  attendeesLabel: string
}

function shiftDay(dateStr: string, days: number): string {
  const wall = dateKeyToWall(dateStr)
  return wall === null ? dateStr : wallDateKey(wall + days * DAY_MS)
}

function compact(dateStr: string): string {
  return dateStr.replace(/-/g, "")
}

/** A yearly rule that lands where the app shows the event: 29 February falls back to the 28th. */
function yearlyRule(month: number, day: number): string {
  return month === 2 && day === 29 ? "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1" : "FREQ=YEARLY"
}

function describe(item: ScheduleItemDto, options: FeedBuildOptions): string | null {
  if (!options.feed.includeDetails) return null
  const parts: string[] = []
  if (item.attendees.length > 0) {
    parts.push(`${options.attendeesLabel}: ${item.attendees.map((a) => a.name).join(", ")}`)
  }
  if (item.agenda.trim()) parts.push(item.agenda.trim())
  if (item.outcome.trim()) parts.push(item.outcome.trim())
  return parts.length > 0 ? parts.join("\n\n") : null
}

function statusOf(item: ScheduleItemDto): FeedEvent["status"] {
  if (item.kind !== "mr") return null
  return item.mrStatus === "draft" || item.mrStatus === "requested" ? "TENTATIVE" : "CONFIRMED"
}

/** Every feed event for the owner's schedule items and birthdays. */
export function buildFeedEvents(data: FeedSourceData, options: FeedBuildOptions): FeedEvent[] {
  const { feed, todayStr } = options
  const fromStr = shiftDay(todayStr, -feed.pastDays)
  const toStr = shiftDay(todayStr, feed.futureDays)
  const events: FeedEvent[] = []

  const items = data.items.filter((item) => {
    if (item.kind === "mr") return feed.includeMeetings && item.mrStatus !== "cancelled"
    return true
  })
  const lunarItems: ScheduleItemDto[] = []

  for (const item of items) {
    const stamp = new Date(item.updatedAt)
    const base = {
      summary: item.title,
      location: item.location,
      description: describe(item, options),
      status: statusOf(item),
      stamp,
    }
    if (item.recurrence === "none") {
      const lastDay =
        item.endDateStr && item.endDateStr > item.dateStr
          ? item.endDateStr < shiftDay(item.dateStr, MAX_SPAN_DAYS)
            ? item.endDateStr
            : shiftDay(item.dateStr, MAX_SPAN_DAYS)
          : item.dateStr
      if (lastDay < fromStr || item.dateStr > toStr) continue
      events.push({
        ...base,
        uid: `${item.id}@${FEED_UID_DOMAIN}`,
        dateStr: item.dateStr,
        endDateStr: item.startTime ? null : lastDay,
        startTime: item.startTime,
        endTime: item.endTime,
      })
    } else if (item.recurrence === "yearly_solar") {
      const [, month, day] = item.dateStr.split("-").map(Number)
      if (!month || !day) continue
      events.push({
        ...base,
        uid: `${item.id}@${FEED_UID_DOMAIN}`,
        dateStr: item.dateStr,
        startTime: item.startTime,
        endTime: item.endTime,
        rrule: yearlyRule(month, day),
      })
    } else {
      lunarItems.push(item)
    }
  }

  const people = feed.includeBirthdays
    ? data.people.filter((p) => !p.isArchived && p.birthdayMonth && p.birthdayDay)
    : []
  const lunarPeople: PersonSummaryDto[] = []
  for (const person of people) {
    if (person.birthdayIsLunar) {
      lunarPeople.push(person)
      continue
    }
    const month = person.birthdayMonth ?? 1
    const day = person.birthdayDay ?? 1
    // Without a birth year the series starts in a leap year, so 29 February is a real date.
    const year = person.birthdayYear && person.birthdayYear >= 1900 ? person.birthdayYear : 2000
    const startWall = dateKeyToWall(
      `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    )
    // 29 February of a year that had none: start on the 28th.
    const dateStr =
      startWall === null ? `${String(year).padStart(4, "0")}-02-28` : wallDateKey(startWall)
    events.push({
      uid: `birthday-${person.id}@${FEED_UID_DOMAIN}`,
      summary: options.birthdayTitle(person.name),
      dateStr,
      rrule: yearlyRule(month, day),
      stamp: new Date(0),
    })
  }

  // Lunar dates move every year: write the ones inside the range as plain events.
  if (lunarItems.length > 0 || lunarPeople.length > 0) {
    const itemById = new Map(lunarItems.map((item) => [item.id, item]))
    const personById = new Map(lunarPeople.map((person) => [person.id, person]))
    let chunkStart = fromStr
    while (chunkStart <= toStr && events.length < FEED_MAX_EVENTS) {
      const chunkEndRaw = shiftDay(chunkStart, PROJECTION_CHUNK_DAYS - 1)
      const chunkEnd = chunkEndRaw < toStr ? chunkEndRaw : toStr
      const occurrences = projectScheduleOccurrences({
        items: lunarItems,
        people: lunarPeople,
        startDateStr: chunkStart,
        endDateStr: chunkEnd,
      })
      for (const occurrence of occurrences) {
        const item = occurrence.scheduleItemId ? itemById.get(occurrence.scheduleItemId) : null
        const person = !item && occurrence.personId ? personById.get(occurrence.personId) : null
        if (!item && !person) continue
        const badge = occurrence.lunarBadge ? ` · ${occurrence.lunarBadge}` : ""
        if (item) {
          events.push({
            uid: `${item.id}-${compact(occurrence.occurrenceDateStr)}@${FEED_UID_DOMAIN}`,
            summary: `${item.title}${badge}`,
            dateStr: occurrence.occurrenceDateStr,
            startTime: item.startTime,
            endTime: item.endTime,
            location: item.location,
            description: describe(item, options),
            status: statusOf(item),
            stamp: new Date(item.updatedAt),
          })
        } else if (person) {
          events.push({
            uid: `birthday-${person.id}-${compact(occurrence.occurrenceDateStr)}@${FEED_UID_DOMAIN}`,
            summary: `${options.birthdayTitle(person.name)}${badge}`,
            dateStr: occurrence.occurrenceDateStr,
            stamp: new Date(0),
          })
        }
        if (events.length >= FEED_MAX_EVENTS) break
      }
      chunkStart = shiftDay(chunkEnd, 1)
    }
  }

  return events.slice(0, FEED_MAX_EVENTS)
}

export function buildFeedCalendar(data: FeedSourceData, options: FeedBuildOptions): FeedCalendar {
  return {
    name: options.name,
    timeZone: DEFAULT_NOTES_TIMEZONE,
    timeZoneOffset: "+0700",
    events: buildFeedEvents(data, options),
  }
}
