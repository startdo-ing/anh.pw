import { describe, expect, test } from "bun:test"
import { DEFAULT_NOTES_SETTINGS } from "../notes/settings/schema"
import type { SyncFeedSettings } from "../notes/settings/sync"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import { buildFeedCalendar, type FeedBuildOptions } from "./feed"
import {
  feedPath,
  feedTokenMatches,
  generateFeedToken,
  hashFeedToken,
  isFeedTokenShaped,
} from "./feedToken"
import { buildIcsCalendar, escapeIcsText, foldIcsLine } from "./ics/generate"
import { parseIcs } from "./ics/parse"
import { expandCalendar } from "./ics/recurrence"
import { instantToWall, wallDateKey, wallTimeLabel } from "./ics/time"

const VN = "Asia/Ho_Chi_Minh"
const TODAY = "2026-12-25"

let seq = 0
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`

function item(patch: Partial<ScheduleItemDto>): ScheduleItemDto {
  return {
    id: uuid(),
    kind: "event",
    title: "Event",
    mrStatus: "confirmed",
    dateStr: TODAY,
    endDateStr: null,
    startTime: null,
    endTime: null,
    recurrence: "none",
    lunarMonth: null,
    lunarDay: null,
    originYear: null,
    location: null,
    agenda: "",
    outcome: "",
    outcomeMemoId: null,
    reminderDays: [],
    color: null,
    attendees: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-20T03:04:05.000Z",
    ...patch,
  }
}

function person(patch: Partial<PersonSummaryDto>): PersonSummaryDto {
  return {
    id: uuid(),
    name: "Person",
    nickname: null,
    salutation: null,
    gender: null,
    isPinned: false,
    avatarUrl: null,
    avatarMediaAssetId: null,
    circle: "close",
    cadenceDays: null,
    role: null,
    organization: null,
    location: null,
    memoryCue: "",
    howWeMet: "",
    introducedByPersonId: null,
    tags: [],
    quickFacts: [],
    birthdayMonth: null,
    birthdayDay: null,
    birthdayYear: null,
    birthdayIsLunar: false,
    notes: "",
    lastContactedAt: null,
    isArchived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  }
}

const FEED: SyncFeedSettings = { ...DEFAULT_NOTES_SETTINGS.sync.feed }

function options(feed: Partial<SyncFeedSettings> = {}): FeedBuildOptions {
  return {
    feed: { ...FEED, ...feed },
    todayStr: TODAY,
    name: "Lịch của tôi",
    birthdayTitle: (name) => `Sinh nhật ${name}`,
    attendeesLabel: "Người tham dự",
  }
}

const ITEMS: ScheduleItemDto[] = [
  item({
    title: "Hội thảo, ngày 1; phần A\\B",
    dateStr: "2026-12-28",
    endDateStr: "2026-12-30",
    location: "Đà Nẵng, tầng 3",
    agenda: "Chuẩn bị slide\nMang theo laptop",
    outcome: "Kết quả bí mật",
  }),
  item({ title: "Khám răng", dateStr: "2027-01-05", startTime: "09:30", endTime: "10:15" }),
  item({ title: "Trực đêm", dateStr: "2027-01-06", startTime: "22:00", endTime: "02:00" }),
  item({ title: "Gọi nhanh", dateStr: "2027-01-07", startTime: "23:30" }),
  item({
    title: "Kỷ niệm cưới",
    dateStr: "2015-03-14",
    recurrence: "yearly_solar",
    originYear: 2015,
  }),
  item({ title: "Ngày nhuận", dateStr: "2024-02-29", recurrence: "yearly_solar" }),
  item({
    title: "Giỗ ông nội",
    dateStr: "2020-08-20",
    recurrence: "yearly_lunar",
    lunarMonth: 7,
    lunarDay: 2,
  }),
  item({ title: "Cúng rằm", dateStr: "2026-01-03", recurrence: "monthly_lunar", lunarDay: 15 }),
  item({
    kind: "mr",
    title: "Cà phê với Minh",
    dateStr: "2027-01-10",
    startTime: "15:00",
    endTime: "16:00",
    mrStatus: "requested",
    agenda: "Bàn chuyện dự án",
    attendees: [{ id: uuid(), name: "Trần Minh", nickname: null, avatarUrl: null }],
  }),
  item({ kind: "mr", title: "Đã huỷ", dateStr: "2027-01-11", mrStatus: "cancelled" }),
  item({ title: "Quá xa trong quá khứ", dateStr: "2025-01-01" }),
]

const PEOPLE: PersonSummaryDto[] = [
  person({ name: "Lan", birthdayMonth: 5, birthdayDay: 17, birthdayYear: 1991 }),
  person({ name: "Hùng", birthdayMonth: 2, birthdayDay: 29 }),
  person({ name: "Bà ngoại", birthdayMonth: 10, birthdayDay: 12, birthdayIsLunar: true }),
  person({ name: "Đã lưu trữ", birthdayMonth: 6, birthdayDay: 1, isArchived: true }),
]

const DATA = { items: ITEMS, people: PEOPLE }

describe("writing lines", () => {
  test("escapes text", () => {
    expect(escapeIcsText("a, b; c\\d\ne\r\nf")).toBe("a\\, b\\; c\\\\d\\ne\\nf")
  })

  test("folds at 75 octets without splitting a character", () => {
    const line = `SUMMARY:${"Hội thảo về lịch âm 🎉 ".repeat(12)}`
    const folded = foldIcsLine(line)
    const physical = folded.split("\r\n")
    expect(physical.length).toBeGreaterThan(3)
    for (const piece of physical) {
      expect(new TextEncoder().encode(piece).length).toBeLessThanOrEqual(75)
    }
    expect(physical.slice(1).every((piece) => piece.startsWith(" "))).toBe(true)
    // Unfolding gives the line back, character for character.
    expect(physical.map((piece, index) => (index === 0 ? piece : piece.slice(1))).join("")).toBe(
      line,
    )
    expect(foldIcsLine("SUMMARY:short")).toBe("SUMMARY:short")
  })
})

describe("the feed file", () => {
  const text = buildIcsCalendar(buildFeedCalendar(DATA, options()))

  test("is a valid calendar file: CRLF, short lines, required properties", () => {
    expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:")).toBe(true)
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true)
    expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/)
    for (const line of text.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    const events = text.split("BEGIN:VEVENT").slice(1)
    expect(events.length).toBeGreaterThan(10)
    for (const event of events) {
      expect(event).toMatch(/\r\nUID:[^\r\n]+@anh\.pw\r\n/)
      expect(event).toMatch(/\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/)
      expect(event).toMatch(/\r\nDTSTART[;:]/)
    }
    expect(text).toContain("BEGIN:VTIMEZONE\r\nTZID:Asia/Ho_Chi_Minh\r\n")
  })

  test("is the same file every time, with one UID per event", () => {
    expect(buildIcsCalendar(buildFeedCalendar(DATA, options()))).toBe(text)
    const uids = [...text.matchAll(/\r\nUID:([^\r\n]+)/g)].map((match) => match[1])
    expect(new Set(uids).size).toBe(uids.length)
    expect(uids).toContain(`${ITEMS[0]?.id}@anh.pw`)
  })

  test("writes solar years as rules and lunar dates as plain events", () => {
    expect(text).toMatch(
      /SUMMARY:Kỷ niệm cưới\r\nDTSTART;VALUE=DATE:20150314\r\nDTEND;VALUE=DATE:20150315\r\nRRULE:FREQ=YEARLY\r\n/,
    )
    expect(text).toContain("RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1")
    const lunar = text.split("BEGIN:VEVENT").filter((event) => event.includes("Giỗ ông nội"))
    expect(lunar.length).toBeGreaterThanOrEqual(1)
    expect(lunar.every((event) => !event.includes("RRULE"))).toBe(true)
    expect(lunar[0]).toContain("02/07 ÂL")
  })

  test("leaves out agenda, outcome and attendee names unless details are on", () => {
    expect(text).not.toContain("DESCRIPTION")
    expect(text).not.toContain("Chuẩn bị slide")
    expect(text).not.toContain("Kết quả bí mật")
    expect(text).not.toContain("Trần Minh")
    // The place is part of the event itself.
    expect(text).toContain("LOCATION:Đà Nẵng\\, tầng 3")

    const detailed = parseIcs(
      buildIcsCalendar(buildFeedCalendar(DATA, options({ includeDetails: true }))),
    )
    const seminar = detailed.events.find((event) => event.summary.startsWith("Hội thảo"))
    expect(seminar?.description).toBe("Chuẩn bị slide\nMang theo laptop\n\nKết quả bí mật")
    const coffee = detailed.events.find((event) => event.summary === "Cà phê với Minh")
    expect(coffee?.description).toBe("Người tham dự: Trần Minh\n\nBàn chuyện dự án")
  })

  test("meetings and birthdays follow their switches; cancelled and archived never appear", () => {
    expect(text).toContain("Cà phê với Minh")
    expect(text).toContain("STATUS:TENTATIVE")
    expect(text).toContain("Sinh nhật Lan")
    expect(text).not.toContain("Đã huỷ")
    expect(text).not.toContain("Đã lưu trữ")
    expect(text).not.toContain("Quá xa trong quá khứ")

    const bare = buildIcsCalendar(
      buildFeedCalendar(DATA, options({ includeMeetings: false, includeBirthdays: false })),
    )
    expect(bare).not.toContain("Cà phê với Minh")
    expect(bare).not.toContain("Sinh nhật")
    expect(bare).toContain("Khám răng")
  })

  test("how far back and ahead applies to one-off events", () => {
    const wide = buildIcsCalendar(buildFeedCalendar(DATA, options({ pastDays: 730 })))
    expect(wide).toContain("Quá xa trong quá khứ")
    const narrow = buildIcsCalendar(buildFeedCalendar(DATA, options({ futureDays: 30 })))
    expect(narrow).toContain("Khám răng")
    // A lunar date beyond the 30 days is left out; the default year ahead has it.
    expect(narrow.includes("Cúng rằm · 15/01")).toBe(false)
    expect(wide.includes("Cúng rằm · 15/01")).toBe(true)
  })

  test("round trip: our own reader shows the same days and times as the app's calendar", () => {
    const parsed = parseIcs(text, { defaultZone: VN })
    expect(parsed.skipped).toBe(0)
    expect(parsed.name).toBe("Lịch của tôi")

    const from = "2026-12-25"
    const to = "2027-12-20"
    const window = {
      from: Date.parse(`${from}T00:00:00+07:00`),
      to: Date.parse(`${to}T00:00:00+07:00`) + 86_400_000,
    }
    const read = expandCalendar(parsed.events, window, { defaultZone: VN }).map((occurrence) => {
      const wall = instantToWall(occurrence.start, VN)
      const title = occurrence.event.summary.replace(/ · \d\d\/\d\d.*ÂL.*$/, "")
      return `${wallDateKey(wall)} ${occurrence.allDay ? "all-day" : wallTimeLabel(wall)} ${title}`
    })

    const expected = projectScheduleOccurrences({
      items: ITEMS,
      people: PEOPLE,
      startDateStr: from,
      endDateStr: to,
    })
      // The app lists a span once per day; the file has one event for the span.
      .filter((occ) => occ.occurrenceDateStr === occ.spanStartDateStr)
      .map((occ) => {
        const title = occ.source === "birthday" ? `Sinh nhật ${occ.attendees[0]?.name}` : occ.title
        return `${occ.occurrenceDateStr} ${occ.startTime ?? "all-day"} ${title}`
      })

    expect(read.sort()).toEqual(expected.sort())
    expect(read.length).toBeGreaterThan(20)

    // Text survives writing and reading unchanged.
    const seminar = parsed.events.find((event) => event.summary.startsWith("Hội thảo"))
    expect(seminar?.summary).toBe("Hội thảo, ngày 1; phần A\\B")
    expect(seminar?.location).toBe("Đà Nẵng, tầng 3")
    expect(seminar?.durationMs).toBe(3 * 86_400_000)

    // An end at or before the start is the next day; no end is one hour.
    const night = parsed.events.find((event) => event.summary === "Trực đêm")
    expect(night?.durationMs).toBe(4 * 3_600_000)
    const quick = parsed.events.find((event) => event.summary === "Gọi nhanh")
    expect(quick?.durationMs).toBe(3_600_000)
  })

  test("an empty calendar is still a valid file", () => {
    const empty = buildIcsCalendar(buildFeedCalendar({ items: [], people: [] }, options()))
    expect(parseIcs(empty).events).toEqual([])
    expect(empty.endsWith("END:VCALENDAR\r\n")).toBe(true)
  })
})

describe("feed token", () => {
  test("is 32 random bytes as 43 URL-safe characters", () => {
    const tokens = Array.from({ length: 50 }, () => generateFeedToken())
    expect(new Set(tokens).size).toBe(50)
    for (const token of tokens) {
      expect(isFeedTokenShaped(token)).toBe(true)
      expect(Buffer.from(token, "base64url")).toHaveLength(32)
    }
    expect(feedPath("abc")).toBe("/calendar/feed/abc.ics")
  })

  test("only the hash is needed to check a token, and only the right token passes", () => {
    const token = generateFeedToken()
    const stored = hashFeedToken(token)
    expect(stored).toMatch(/^[0-9a-f]{64}$/)
    expect(stored).not.toContain(token)
    expect(feedTokenMatches(token, stored)).toBe(true)
    expect(feedTokenMatches(generateFeedToken(), stored)).toBe(false)
    expect(feedTokenMatches(`${token.slice(0, 42)}A`, stored)).toBe(token.endsWith("A"))
    // A damaged stored value never matches, and never throws.
    expect(feedTokenMatches(token, "")).toBe(false)
    expect(feedTokenMatches(token, "zz")).toBe(false)
    expect(feedTokenMatches(token, stored.slice(0, 10))).toBe(false)
  })

  test("refuses anything that is not token-shaped", () => {
    for (const bad of [
      "",
      "short",
      "a".repeat(44),
      "a".repeat(42),
      `${"a".repeat(42)}/`,
      null,
      7,
    ]) {
      expect(isFeedTokenShaped(bad)).toBe(false)
    }
  })
})
