import { describe, expect, test } from "bun:test"
import { calendarOf, GOOGLE_ICS, OUTLOOK_ICS } from "./fixtures"
import {
  ICS_MAX_BYTES,
  IcsParseError,
  parseContentLine,
  parseIcs,
  parseIcsDuration,
  parseIcsRule,
  unescapeIcsText,
  unfoldIcsLines,
} from "./parse"
import { expandCalendar, expandEvent } from "./recurrence"
import { resolveTimeZone, wallToInstant, zoneOffsetMs } from "./time"
import type { IcsOccurrence } from "./types"

const VN = "Asia/Ho_Chi_Minh"
const LA = "America/Los_Angeles"

const utc = (iso: string) => Date.parse(iso)
/** A window given as local days in Vietnam, end exclusive. */
const vnWindow = (from: string, to: string) => ({
  from: utc(`${from}T00:00:00+07:00`),
  to: utc(`${to}T00:00:00+07:00`),
})
const starts = (occurrences: IcsOccurrence[]) =>
  occurrences.map((occurrence) => new Date(occurrence.start).toISOString())

function codeOf(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    return error instanceof IcsParseError ? error.code : "other"
  }
  return "none"
}

describe("lines and text", () => {
  test("joins folded lines, CRLF or LF, space or tab", () => {
    expect(unfoldIcsLines("SUMMARY:Hello\r\n  wor\r\n\tld\nUID:1\n")).toEqual([
      "SUMMARY:Hello world",
      "UID:1",
    ])
  })

  test("drops a byte-order mark and blank lines", () => {
    expect(unfoldIcsLines("\uFEFFBEGIN:VCALENDAR\r\n\r\nEND:VCALENDAR")).toEqual([
      "BEGIN:VCALENDAR",
      "END:VCALENDAR",
    ])
  })

  test("reads parameters, including quoted ones with separators inside", () => {
    expect(parseContentLine('ATTENDEE;CN="Doe; John: Jr";ROLE=CHAIR:mailto:j@example.com')).toEqual(
      {
        name: "ATTENDEE",
        params: { CN: "Doe; John: Jr", ROLE: "CHAIR" },
        value: "mailto:j@example.com",
      },
    )
    expect(parseContentLine("dtstart;tzid=Europe/Paris:20260101T100000")?.params.TZID).toBe(
      "Europe/Paris",
    )
    expect(parseContentLine("no separator here")).toBeNull()
    expect(parseContentLine(":empty name")).toBeNull()
  })

  test("undoes text escapes", () => {
    expect(unescapeIcsText("a\\, b\\; c\\\\d\\ne\\Nf")).toBe("a, b; c\\d\ne\nf")
  })

  test("reads durations", () => {
    expect(parseIcsDuration("PT30M")).toBe(30 * 60_000)
    expect(parseIcsDuration("P1DT2H")).toBe(26 * 3_600_000)
    expect(parseIcsDuration("P2W")).toBe(14 * 86_400_000)
    expect(parseIcsDuration("-PT15M")).toBe(-15 * 60_000)
    expect(parseIcsDuration("P")).toBeNull()
    expect(parseIcsDuration("soon")).toBeNull()
  })

  test("reads rules and refuses what it cannot expand", () => {
    const rule = parseIcsRule("FREQ=MONTHLY;INTERVAL=2;BYDAY=2TU,-1FR;BYMONTHDAY=1,-1;WKST=SU")
    expect(rule).toMatchObject({
      freq: "MONTHLY",
      interval: 2,
      count: null,
      byDay: [
        { weekday: 2, ordinal: 2 },
        { weekday: 5, ordinal: -1 },
      ],
      byMonthDay: [1, -1],
      weekStart: 0,
    })
    expect(parseIcsRule("FREQ=HOURLY;INTERVAL=2")).toBeNull()
    expect(parseIcsRule("INTERVAL=2")).toBeNull()
    expect(parseIcsRule("FREQ=DAILY;UNTIL=notadate")).toBeNull()
    expect(parseIcsRule("FREQ=DAILY;INTERVAL=0")).toBeNull()
  })
})

describe("timezones", () => {
  test("knows IANA names, Windows names and fixed offsets", () => {
    expect(resolveTimeZone("Asia/Ho_Chi_Minh")).toBe(VN)
    expect(resolveTimeZone("Pacific Standard Time")).toBe(LA)
    expect(resolveTimeZone('"SE Asia Standard Time"')).toBe("Asia/Bangkok")
    expect(resolveTimeZone("+0700")).toBe("+07:00")
    expect(resolveTimeZone("/freeassociation.sourceforge.net/Europe/Paris")).toBe("Europe/Paris")
    expect(resolveTimeZone("Mars/Olympus_Mons")).toBeNull()
  })

  test("follows daylight saving", () => {
    expect(zoneOffsetMs(utc("2026-01-15T12:00:00Z"), LA)).toBe(-8 * 3_600_000)
    expect(zoneOffsetMs(utc("2026-07-15T12:00:00Z"), LA)).toBe(-7 * 3_600_000)
    expect(zoneOffsetMs(utc("2026-07-15T12:00:00Z"), VN)).toBe(7 * 3_600_000)
  })

  test("a clock time that never happens uses the offset from before the jump", () => {
    // 8 March 2026, Los Angeles: 02:00 jumps to 03:00.
    const wall = Date.UTC(2026, 2, 8, 2, 30)
    expect(new Date(wallToInstant(wall, LA)).toISOString()).toBe("2026-03-08T10:30:00.000Z")
  })

  test("a clock time that happens twice means the first one", () => {
    // 1 November 2026, Los Angeles: 02:00 goes back to 01:00.
    const wall = Date.UTC(2026, 10, 1, 1, 30)
    expect(new Date(wallToInstant(wall, LA)).toISOString()).toBe("2026-11-01T08:30:00.000Z")
  })
})

describe("a Google export", () => {
  const calendar = parseIcs(GOOGLE_ICS, { defaultZone: VN })

  test("reads every event, the calendar name and the text fields", () => {
    expect(calendar.name).toBe("Công việc")
    expect(calendar.skipped).toBe(0)
    expect(calendar.events).toHaveLength(5)
    const standup = calendar.events[0]
    expect(standup).toMatchObject({
      uid: "standup123@google.com",
      summary: "Stand-up nhóm",
      location: "Phòng họp 3, Tầng 12",
      status: "confirmed",
      allDay: false,
      sequence: 2,
      durationMs: 30 * 60_000,
    })
    expect(standup?.description).toBe(
      "Cập nhật nhanh, mỗi người 2 phút\n\nGhi chú: <b>không</b> cần slide; xem https://example.com/board",
    )
    expect(standup?.start).toEqual({ wall: Date.UTC(2026, 11, 7, 9), kind: "zoned", tz: VN })
    expect(standup?.exdates).toHaveLength(1)
    expect(calendar.events[4]?.url).toBe("https://meet.example.com/abc")
  })

  test("expands the weekly event with its removed, moved and cancelled dates", () => {
    const occurrences = expandCalendar(calendar.events, vnWindow("2026-12-07", "2026-12-20"), {
      defaultZone: VN,
    }).filter((occurrence) => occurrence.event.uid === "standup123@google.com")
    expect(occurrences.map((o) => [new Date(o.start).toISOString(), o.event.summary])).toEqual([
      ["2026-12-07T02:00:00.000Z", "Stand-up nhóm"],
      ["2026-12-09T02:00:00.000Z", "Stand-up nhóm"],
      // The 11th is an EXDATE. The 14th moved to 10:00. The 16th is cancelled.
      ["2026-12-14T03:00:00.000Z", "Stand-up nhóm (dời giờ)"],
      ["2026-12-18T02:00:00.000Z", "Stand-up nhóm"],
    ])
  })

  test("an all-day event over several days spans local midnights, end exclusive", () => {
    const [holiday] = expandCalendar(calendar.events, vnWindow("2026-12-20", "2026-12-31"), {
      defaultZone: VN,
    }).filter((occurrence) => occurrence.event.uid === "holiday456@google.com")
    expect(holiday?.allDay).toBe(true)
    expect(new Date(holiday?.start ?? 0).toISOString()).toBe("2026-12-23T17:00:00.000Z")
    expect(new Date(holiday?.end ?? 0).toISOString()).toBe("2026-12-26T17:00:00.000Z")
  })

  test("an event outside the window is left out; one that overlaps its edge is kept", () => {
    const options = { defaultZone: VN }
    expect(expandCalendar(calendar.events, vnWindow("2026-11-01", "2026-12-01"), options)).toEqual(
      [],
    )
    const edge = expandCalendar(calendar.events, vnWindow("2026-12-26", "2026-12-27"), options)
    expect(edge.map((o) => o.event.uid)).toEqual(["holiday456@google.com"])
  })

  test("a time written in UTC is that instant", () => {
    const [call] = expandCalendar(calendar.events, vnWindow("2026-12-10", "2026-12-11"), {
      defaultZone: VN,
    }).filter((occurrence) => occurrence.event.uid === "call789@google.com")
    expect(new Date(call?.start ?? 0).toISOString()).toBe("2026-12-10T07:00:00.000Z")
    expect(new Date(call?.end ?? 0).toISOString()).toBe("2026-12-10T08:30:00.000Z")
  })
})

describe("an Outlook export", () => {
  const calendar = parseIcs(OUTLOOK_ICS, { defaultZone: VN })
  const byUid = (uid: string) => calendar.events.find((event) => event.uid.startsWith(uid))

  test("reads Windows zone names, folded UIDs and parameters on text", () => {
    expect(calendar.events).toHaveLength(3)
    const review = byUid("040000008200E00074C5")
    expect(review?.uid).toHaveLength(111)
    expect(review?.summary).toBe('Monthly review; "Q&A"')
    expect(review?.location).toBe("Microsoft Teams Meeting")
    expect(review?.start).toEqual({ wall: Date.UTC(2026, 0, 13, 9), kind: "zoned", tz: LA })
    expect(review?.rule).toMatchObject({ freq: "MONTHLY", byDay: [{ weekday: 2, ordinal: 2 }] })
  })

  test("the second Tuesday keeps 09:00 on the wall across the clock change", () => {
    const review = byUid("040000008200E00074C5")
    if (!review) throw new Error("fixture")
    const occurrences = expandEvent(
      review,
      { from: utc("2026-01-01T00:00:00Z"), to: utc("2026-04-30T00:00:00Z") },
      { defaultZone: VN },
    )
    expect(starts(occurrences)).toEqual([
      "2026-01-13T17:00:00.000Z",
      "2026-02-10T17:00:00.000Z",
      // Clocks went forward on 8 March: 09:00 is now an hour earlier in UTC.
      "2026-03-10T16:00:00.000Z",
      "2026-04-14T16:00:00.000Z",
    ])
  })

  test("UNTIL ends the series", () => {
    const review = byUid("040000008200E00074C5")
    if (!review) throw new Error("fixture")
    const occurrences = expandEvent(
      review,
      { from: utc("2027-06-01T00:00:00Z"), to: utc("2027-12-31T00:00:00Z") },
      { defaultZone: VN },
    )
    expect(starts(occurrences)).toEqual(["2027-06-08T16:00:00.000Z"])
  })

  test("a weekly event shifts in UTC when its zone changes clocks", () => {
    const call = byUid("dst@outlook")
    if (!call) throw new Error("fixture")
    const occurrences = expandEvent(
      call,
      { from: utc("2026-02-28T00:00:00Z"), to: utc("2026-03-16T00:00:00Z") },
      { defaultZone: VN },
    )
    expect(starts(occurrences)).toEqual([
      "2026-02-28T17:00:00.000Z",
      "2026-03-07T17:00:00.000Z",
      "2026-03-14T16:00:00.000Z",
    ])
    expect(occurrences.every((o) => o.end - o.start === 45 * 60_000)).toBe(true)
  })

  test("BYSETPOS picks the last weekday of the month, and DURATION gives the end", () => {
    const timesheet = byUid("lastweekday@outlook")
    if (!timesheet) throw new Error("fixture")
    const occurrences = expandEvent(
      timesheet,
      { from: utc("2026-01-01T00:00:00Z"), to: utc("2026-06-01T00:00:00Z") },
      { defaultZone: VN },
    )
    expect(starts(occurrences)).toEqual([
      "2026-01-30T10:00:00.000Z",
      "2026-02-27T10:00:00.000Z",
      "2026-03-31T10:00:00.000Z",
      "2026-04-30T10:00:00.000Z",
      "2026-05-29T10:00:00.000Z",
    ])
    expect((occurrences[0]?.end ?? 0) - (occurrences[0]?.start ?? 0)).toBe(30 * 60_000)
  })
})

describe("recurrence rules", () => {
  const options = { defaultZone: VN }
  const expand = (lines: string[], from: string, to: string) => {
    const calendar = parseIcs(calendarOf(["UID:x", ...lines]), options)
    return expandCalendar(calendar.events, vnWindow(from, to), options)
  }
  const days = (occurrences: IcsOccurrence[]) =>
    occurrences.map((o) => new Date(o.start + 7 * 3_600_000).toISOString().slice(0, 10))

  test("DAILY with INTERVAL and COUNT", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20260101", "RRULE:FREQ=DAILY;INTERVAL=2;COUNT=5"],
      "2026-01-01",
      "2026-03-01",
    )
    expect(days(out)).toEqual([
      "2026-01-01",
      "2026-01-03",
      "2026-01-05",
      "2026-01-07",
      "2026-01-09",
    ])
  })

  test("COUNT is counted from the start even when the window opens later", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20260101", "RRULE:FREQ=DAILY;COUNT=10"],
      "2026-01-08",
      "2026-02-01",
    )
    expect(days(out)).toEqual(["2026-01-08", "2026-01-09", "2026-01-10"])
  })

  test("an old daily event is reached without walking every day since", () => {
    const started = performance.now()
    const out = expand(
      ["DTSTART:19950102T080000", "DURATION:PT1H", "RRULE:FREQ=DAILY"],
      "2026-12-24",
      "2026-12-27",
    )
    expect(days(out)).toEqual(["2026-12-24", "2026-12-25", "2026-12-26"])
    expect(performance.now() - started).toBeLessThan(200)
  })

  test("WEEKLY every other week on two days", () => {
    const out = expand(
      ["DTSTART:20260106T180000", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH"],
      "2026-01-01",
      "2026-02-08",
    )
    expect(days(out)).toEqual([
      "2026-01-06",
      "2026-01-08",
      "2026-01-20",
      "2026-01-22",
      "2026-02-03",
      "2026-02-05",
    ])
  })

  test("WEEKLY honours WKST when the interval is above one", () => {
    // RFC 5545's own example: with WKST=SU the Sunday belongs to the following week.
    const monday = expand(
      ["DTSTART:19970805T090000", "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=MO"],
      "1997-08-01",
      "1997-09-30",
    )
    expect(days(monday)).toEqual(["1997-08-05", "1997-08-10", "1997-08-19", "1997-08-24"])
    const sunday = expand(
      ["DTSTART:19970805T090000", "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU"],
      "1997-08-01",
      "1997-09-30",
    )
    expect(days(sunday)).toEqual(["1997-08-05", "1997-08-17", "1997-08-19", "1997-08-31"])
  })

  test("MONTHLY on the 31st skips shorter months; -1 is always the last day", () => {
    const fixed = expand(
      ["DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY"],
      "2026-01-01",
      "2026-06-01",
    )
    expect(days(fixed)).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"])
    const last = expand(
      ["DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1"],
      "2026-01-01",
      "2026-05-01",
    )
    expect(days(last)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"])
  })

  test("MONTHLY by ordinal weekday, from the end as well", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20260102", "RRULE:FREQ=MONTHLY;BYDAY=1FR,-1MO"],
      "2026-01-01",
      "2026-03-01",
    )
    expect(days(out)).toEqual(["2026-01-02", "2026-01-26", "2026-02-06", "2026-02-23"])
  })

  test("YEARLY on 29 February only happens in leap years", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20240229", "RRULE:FREQ=YEARLY"],
      "2024-01-01",
      "2033-01-01",
    )
    expect(days(out)).toEqual(["2024-02-29", "2028-02-29", "2032-02-29"])
  })

  test("YEARLY by month and ordinal weekday, with UNTIL as a date", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20251127", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=4TH;UNTIL=20271231"],
      "2025-01-01",
      "2030-01-01",
    )
    expect(days(out)).toEqual(["2025-11-27", "2026-11-26", "2027-11-25"])
  })

  test("YEARLY every second year", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20200615", "RRULE:FREQ=YEARLY;INTERVAL=2"],
      "2025-01-01",
      "2031-01-01",
    )
    expect(days(out)).toEqual(["2026-06-15", "2028-06-15", "2030-06-15"])
  })

  test("the start is the first occurrence even when the rule does not name its day", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20260107", "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3"],
      "2026-01-01",
      "2026-02-01",
    )
    // Wednesday the 7th, then Mondays.
    expect(days(out)).toEqual(["2026-01-07", "2026-01-12", "2026-01-19"])
  })

  test("EXDATE as a plain date removes a timed occurrence on that day", () => {
    const out = expand(
      ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4", "EXDATE;VALUE=DATE:20260106"],
      "2026-01-01",
      "2026-02-01",
    )
    expect(days(out)).toEqual(["2026-01-05", "2026-01-07", "2026-01-08"])
  })

  test("several EXDATE values on one line, and RDATE adds a day", () => {
    const out = expand(
      [
        "DTSTART;VALUE=DATE:20260105",
        "RRULE:FREQ=DAILY;COUNT=5",
        "EXDATE;VALUE=DATE:20260106,20260108",
        "RDATE;VALUE=DATE:20260120",
      ],
      "2026-01-01",
      "2026-02-01",
    )
    expect(days(out)).toEqual(["2026-01-05", "2026-01-07", "2026-01-09", "2026-01-20"])
  })

  test("a cancelled series shows nothing", () => {
    const out = expand(
      ["DTSTART;VALUE=DATE:20260105", "RRULE:FREQ=DAILY;COUNT=5", "STATUS:CANCELLED"],
      "2026-01-01",
      "2026-02-01",
    )
    expect(out).toEqual([])
  })

  test("a floating time is read in the viewer's zone", () => {
    const out = expand(
      ["DTSTART:20260105T090000", "DTEND:20260105T100000"],
      "2026-01-05",
      "2026-01-06",
    )
    expect(starts(out)).toEqual(["2026-01-05T02:00:00.000Z"])
  })

  test("no end and no duration: a timed event is a moment, an all-day event one day", () => {
    const timed = expand(["DTSTART:20260105T090000Z"], "2026-01-05", "2026-01-06")
    expect(timed[0]?.end).toBe(timed[0]?.start)
    const allDay = expand(["DTSTART;VALUE=DATE:20260105"], "2026-01-05", "2026-01-06")
    expect((allDay[0]?.end ?? 0) - (allDay[0]?.start ?? 0)).toBe(86_400_000)
  })

  test("an unknown zone falls back to the offset its VTIMEZONE block gives", () => {
    const text = [
      "BEGIN:VCALENDAR",
      "BEGIN:VTIMEZONE",
      "TZID:Customized Time Zone",
      "BEGIN:STANDARD",
      "DTSTART:16010101T000000",
      "TZOFFSETFROM:+0530",
      "TZOFFSETTO:+0530",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      "UID:custom",
      "DTSTART;TZID=Customized Time Zone:20260105T090000",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n")
    const calendar = parseIcs(text, options)
    expect(calendar.events[0]?.start).toEqual({
      wall: Date.UTC(2026, 0, 5, 9),
      kind: "zoned",
      tz: "+05:30",
    })
    const out = expandCalendar(calendar.events, vnWindow("2026-01-05", "2026-01-06"), options)
    expect(starts(out)).toEqual(["2026-01-05T03:30:00.000Z"])
  })

  test("the per-event cap holds", () => {
    const calendar = parseIcs(
      calendarOf(["UID:x", "DTSTART;VALUE=DATE:20200101", "RRULE:FREQ=DAILY"]),
      options,
    )
    const out = expandCalendar(calendar.events, vnWindow("2020-01-01", "2026-01-01"), {
      ...options,
      maxPerEvent: 50,
    })
    expect(out).toHaveLength(50)
  })
})

describe("bad input", () => {
  test("refuses text that is not a calendar", () => {
    expect(codeOf(() => parseIcs("<!doctype html><html><body>Sign in</body></html>"))).toBe(
      "not_calendar",
    )
    expect(codeOf(() => parseIcs("   \n  "))).toBe("empty")
    expect(codeOf(() => parseIcs("BEGIN:VEVENT\nUID:1\nEND:VEVENT"))).toBe("not_calendar")
  })

  test("refuses a 5 MB file without reading it", () => {
    const line = `DESCRIPTION:${"x".repeat(70)}\r\n`
    const body = line.repeat(Math.ceil((5 * 1024 * 1024) / line.length))
    const text = `BEGIN:VCALENDAR\r\n${body}END:VCALENDAR\r\n`
    expect(text.length).toBeGreaterThanOrEqual(5 * 1024 * 1024)
    expect(codeOf(() => parseIcs(text))).toBe("too_large")
    expect(ICS_MAX_BYTES).toBeLessThan(5 * 1024 * 1024)
  })

  test("counts multi-byte characters when measuring size", () => {
    const text = `BEGIN:VCALENDAR\r\nX-NOTE:${"ệ".repeat(1_500_000)}\r\nEND:VCALENDAR`
    expect(text.length).toBeLessThan(ICS_MAX_BYTES)
    expect(codeOf(() => parseIcs(text))).toBe("too_large")
  })

  test("skips events it cannot use and keeps the rest", () => {
    const calendar = parseIcs(
      calendarOf(
        ["SUMMARY:No uid", "DTSTART:20260105T090000Z"],
        ["UID:no-start", "SUMMARY:No start"],
        ["UID:bad-date", "DTSTART:20260231T090000Z"],
        ["UID:bad-date-2", "DTSTART:tomorrow"],
        ["UID:bad-override", "DTSTART:20260105T090000Z", "RECURRENCE-ID:whenever"],
        ["UID:good", "DTSTART:20260105T090000Z", "DTEND:20260105T080000Z", "RRULE:FREQ=SECONDLY"],
      ),
    )
    expect(calendar.skipped).toBe(5)
    expect(calendar.events.map((event) => event.uid)).toEqual(["good"])
    // An end before the start is ignored, and a rule that cannot be expanded leaves one occurrence.
    expect(calendar.events[0]?.durationMs).toBe(0)
    expect(calendar.events[0]?.rule).toBeNull()
  })

  test("survives junk lines, an unclosed event and stray END lines", () => {
    const text = [
      "BEGIN:VCALENDAR",
      "this line means nothing",
      "END:VALARM",
      "BEGIN:VEVENT",
      "UID:ok",
      "DTSTART:20260105T090000Z",
      'SUMMARY;X="unterminated:Broken parameter',
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:never-closed",
      "DTSTART:20260106T090000Z",
    ].join("\n")
    const calendar = parseIcs(text)
    expect(calendar.events.map((event) => event.uid)).toEqual(["ok"])
    expect(calendar.events[0]?.summary).toBe("")
  })

  test("caps text fields and strips control characters", () => {
    const calendar = parseIcs(
      calendarOf([
        "UID:long",
        "DTSTART:20260105T090000Z",
        `SUMMARY:${"Tiêu đề rất dài ".repeat(100)}`,
        "LOCATION:Line one\\nLine two\u0007",
        "URL:javascript:alert(1)",
      ]),
    )
    const event = calendar.events[0]
    expect(event?.summary.length).toBeLessThanOrEqual(300)
    expect(event?.summary.endsWith("…")).toBe(true)
    expect(event?.location).toBe("Line one Line two")
    expect(event?.url).toBe("")
  })

  test("keeps at most the allowed number of events and says so", () => {
    const events = Array.from({ length: 12 }, (_, index) => [
      `UID:e${index}`,
      "DTSTART:20260105T090000Z",
    ])
    const calendar = parseIcs(calendarOf(...events), { maxEvents: 10 })
    expect(calendar.events).toHaveLength(10)
    expect(calendar.truncated).toBe(true)
  })

  test("the same event twice keeps the later revision", () => {
    const calendar = parseIcs(
      calendarOf(
        ["UID:dup", "DTSTART:20260105T090000Z", "SUMMARY:Old", "SEQUENCE:1"],
        ["UID:dup", "DTSTART:20260105T100000Z", "SUMMARY:New", "SEQUENCE:2"],
        ["UID:dup", "DTSTART:20260105T110000Z", "SUMMARY:Stale", "SEQUENCE:0"],
      ),
    )
    expect(calendar.events.map((event) => event.summary)).toEqual(["New"])
  })
})

describe("hostile input stays cheap", () => {
  const event = (uid: string, extra = "") =>
    `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:20200101T010000Z\r\n${extra}SUMMARY:x\r\nEND:VEVENT\r\n`
  const calendar = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}END:VCALENDAR\r\n`

  test("thousands of repeats of late events do not multiply", () => {
    const unique = Array.from({ length: 5_000 }, (_, i) => event(`u${i}`)).join("")
    const text = calendar(unique + event("u4999").repeat(30_000)).slice(0, 3_900_000)
    const began = performance.now()
    const parsed = parseIcs(text, { defaultZone: VN })
    expect(performance.now() - began).toBeLessThan(5_000)
    expect(parsed.events).toHaveLength(5_000)
  })

  test("long counted series share one budget, and ordinary ones still expand", () => {
    const window = vnWindow("2026-12-01", "2027-01-01")
    const hostile = parseIcs(
      calendar(
        Array.from({ length: 1_000 }, (_, i) =>
          event(`h${i}`, "RRULE:FREQ=DAILY;COUNT=100000;BYMONTH=2\r\n"),
        ).join(""),
      ),
      { defaultZone: VN },
    )
    const began = performance.now()
    expandCalendar(hostile.events, window, { defaultZone: VN })
    expect(performance.now() - began).toBeLessThan(1_500)

    const normal = parseIcs(calendar(event("n", "RRULE:FREQ=DAILY;COUNT=4000\r\n")), {
      defaultZone: VN,
    })
    expect(expandCalendar(normal.events, window, { defaultZone: VN })).toHaveLength(31)
  })

  test("small files built to expand for a long time are cut short", () => {
    const window = vnWindow("2026-12-01", "2027-03-31")
    const old = (uid: string, rule: string, extra = "") =>
      `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:19000101T000000\r\nRRULE:${rule}\r\n${extra}SUMMARY:x\r\nEND:VEVENT\r\n`
    const many = (count: number, build: (uid: string) => string) =>
      calendar(Array.from({ length: count }, (_, i) => build(`e${i}`)).join(""))
    const days = "SU,MO,TU,WE,TH,FR,SA"
    const until = "UNTIL=22000101T000000Z"
    const exdates = Array.from(
      { length: 1_000 },
      (_, i) =>
        `EXDATE;TZID=America/New_York:2020010${1 + (i % 9)}T0${i % 9}${10 + (i % 50)}00\r\n`,
    ).join("")
    for (const text of [
      many(50, (uid) => old(uid, `FREQ=YEARLY;COUNT=100000;${until};BYDAY=${days}`)),
      many(25, (uid) => old(uid, `FREQ=DAILY;COUNT=100000;${until}`)),
      many(200, (uid) =>
        old(uid, `FREQ=YEARLY;COUNT=100000;BYSETPOS=1;BYDAY=${Array(40).fill(days).join(",")}`),
      ),
      many(5_000, (uid) => old(uid, "FREQ=DAILY")),
      many(60, (uid) => old(uid, "FREQ=DAILY", exdates)),
    ]) {
      const parsed = parseIcs(text, { defaultZone: VN })
      const began = performance.now()
      const found = expandCalendar(parsed.events, window, { defaultZone: VN })
      expect(performance.now() - began).toBeLessThan(2_500)
      expect(found.length).toBeLessThanOrEqual(5_000)
    }
  })

  test("thousands of past single events do not use up the budget", () => {
    const text = calendar(
      Array.from({ length: 4_999 }, (_, i) => event(`p${i}`)).join("") +
        "BEGIN:VEVENT\r\nUID:now\r\nDTSTART;TZID=Asia/Ho_Chi_Minh:20261210T090000\r\nSUMMARY:now\r\nEND:VEVENT\r\n",
    )
    const found = expandCalendar(
      parseIcs(text, { defaultZone: VN }).events,
      vnWindow("2026-12-01", "2027-01-01"),
      { defaultZone: VN },
    )
    expect(found.map((occurrence) => occurrence.event.uid)).toEqual(["now"])
  })

  test("text that is cut, or holds a NUL, can still be stored", () => {
    const text = calendar(
      `BEGIN:VEVENT\r\nUID:a\0b\r\nDTSTART:20261210T010000Z\r\nSUMMARY:${"a".repeat(298)}😀😀😀\r\nEND:VEVENT\r\n`,
    )
    const [first] = parseIcs(text, { defaultZone: VN }).events
    expect(first?.uid).toBe("ab")
    expect(JSON.stringify(first)).not.toMatch(/\\ud[89a-f]|\\u0000/i)
  })
})
