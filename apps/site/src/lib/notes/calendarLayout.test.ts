import { describe, expect, test } from "bun:test"
import type { ProjectedScheduleOccurrence } from "../relationships/scheduleResolver"
import {
  allDayOccurrencesOnDate,
  assignEventColors,
  CALENDAR_EVENT_COLOR_NAMES,
  CALENDAR_EVENT_HUES,
  collectAllDaySpans,
  dateInRange,
  eventHueFor,
  layoutCalendarWeeksAllDayBars,
  layoutWeekAllDayBars,
  normalizeDateRange,
  pickEventColor,
  preferredEventColorIndex,
  sanitizeEventColor,
  scheduleColorIdentity,
  timedOccurrencesByDate,
} from "./calendarLayout"

function occ(
  overrides: Partial<ProjectedScheduleOccurrence> &
    Pick<ProjectedScheduleOccurrence, "occurrenceKey" | "title" | "occurrenceDateStr">,
): ProjectedScheduleOccurrence {
  const dateStr = overrides.occurrenceDateStr
  return {
    source: "event",
    scheduleItemId: "ev-1",
    personId: null,
    startTime: null,
    endTime: null,
    mrStatus: null,
    recurrence: "none",
    location: null,
    agenda: "",
    lunarBadge: null,
    yearsCount: null,
    attendees: [],
    isAllDay: true,
    spanStartDateStr: dateStr,
    spanEndDateStr: dateStr,
    color: null,
    ...overrides,
  }
}

describe("calendarLayout", () => {
  test("normalizes drag ranges and tests inclusive membership", () => {
    expect(normalizeDateRange("2027-02-10", "2027-02-04")).toEqual({
      startDateStr: "2027-02-04",
      endDateStr: "2027-02-10",
    })
    expect(dateInRange("2027-02-06", "2027-02-04", "2027-02-10")).toBe(true)
    expect(dateInRange("2027-02-11", "2027-02-04", "2027-02-10")).toBe(false)
  })

  test("collapses multi-day all-day occurrences into one span and keeps timed items per day", () => {
    const occurrences = [
      occ({
        occurrenceKey: "event:tet:2027-02-04",
        scheduleItemId: "tet",
        title: "TẾT NGUYÊN ĐÁN 2027",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "event:tet:2027-02-05",
        scheduleItemId: "tet",
        title: "TẾT NGUYÊN ĐÁN 2027",
        occurrenceDateStr: "2027-02-05",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "mr:coffee:2027-02-05",
        source: "mr",
        scheduleItemId: "coffee",
        title: "Coffee",
        occurrenceDateStr: "2027-02-05",
        startTime: "10:00",
        isAllDay: false,
      }),
      occ({
        occurrenceKey: "birthday:chi:2027-02-26",
        source: "birthday",
        scheduleItemId: null,
        title: "Chi's Birthday",
        occurrenceDateStr: "2027-02-26",
      }),
    ]

    const spans = collectAllDaySpans(occurrences)
    expect(spans.map((span) => span.key)).toEqual([
      "event:tet:2027-02-04:2027-02-10",
      "birthday:chi:2027-02-26",
    ])
    expect(timedOccurrencesByDate(occurrences)["2027-02-05"]?.map((item) => item.title)).toEqual([
      "Coffee",
    ])
    expect(
      allDayOccurrencesOnDate(spans, "2027-02-07").map((span) => span.occurrence.title),
    ).toEqual(["TẾT NGUYÊN ĐÁN 2027"])
  })

  test("draws a continuous bar across a week and continues it on the next week", () => {
    const tet = collectAllDaySpans([
      occ({
        occurrenceKey: "event:tet:2027-02-04",
        scheduleItemId: "tet",
        title: "TẾT NGUYÊN ĐÁN 2027",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-10",
      }),
    ])

    const firstWeek = [
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
    ]
    const secondWeek = [
      "2027-02-07",
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
      "2027-02-13",
    ]

    const first = layoutWeekAllDayBars(firstWeek, tet)
    expect(first.bars).toHaveLength(1)
    expect(first.bars[0]).toMatchObject({
      startCol: 4,
      endCol: 6,
      lane: 0,
      continuesLeft: false,
      continuesRight: true,
    })

    const second = layoutWeekAllDayBars(secondWeek, tet)
    expect(second.bars[0]).toMatchObject({
      startCol: 0,
      endCol: 3,
      continuesLeft: true,
      continuesRight: false,
    })
  })

  test("places overlapping all-day spans on separate lanes and overflows extras", () => {
    const spans = collectAllDaySpans([
      occ({
        occurrenceKey: "event:a:2027-02-04",
        scheduleItemId: "a",
        title: "Alpha",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-06",
      }),
      occ({
        occurrenceKey: "event:b:2027-02-05",
        scheduleItemId: "b",
        title: "Bravo",
        occurrenceDateStr: "2027-02-05",
      }),
      occ({
        occurrenceKey: "event:c:2027-02-05",
        scheduleItemId: "c",
        title: "Charlie",
        occurrenceDateStr: "2027-02-05",
      }),
      occ({
        occurrenceKey: "event:d:2027-02-05",
        scheduleItemId: "d",
        title: "Delta",
        occurrenceDateStr: "2027-02-05",
      }),
    ])

    const week = [
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
    ]
    const layout = layoutWeekAllDayBars(week, spans, 3)
    expect(layout.laneCount).toBe(3)
    expect(
      layout.bars.map((bar) => [bar.span.occurrence.title, bar.lane, bar.startCol, bar.endCol]),
    ).toEqual([
      ["Alpha", 0, 4, 6],
      ["Bravo", 1, 5, 5],
      ["Charlie", 2, 5, 5],
    ])
    expect(layout.overflowByDate["2027-02-05"]).toBe(1)
  })

  test("keeps multi-day all-day event order consistent across consecutive week rows", () => {
    const spans = collectAllDaySpans([
      occ({
        occurrenceKey: "event:bb:2027-01-30",
        scheduleItemId: "bb",
        title: "BB Nghỉ Tết",
        occurrenceDateStr: "2027-01-30",
        spanStartDateStr: "2027-01-30",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "event:boibo:2027-02-04",
        scheduleItemId: "boibo",
        title: "BỐI + BƠ NGHỈ TẾT",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "event:tet:2027-02-04",
        scheduleItemId: "tet",
        title: "TẾT NGUYÊN ĐÁN 2027",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "event:mechau:2027-02-05",
        scheduleItemId: "mechau",
        title: "MẸ CHÂU NGHỈ TẾT",
        occurrenceDateStr: "2027-02-05",
        spanStartDateStr: "2027-02-05",
        spanEndDateStr: "2027-02-11",
      }),
    ])

    const week1 = [
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
    ]
    const week2 = [
      "2027-02-07",
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
      "2027-02-13",
    ]

    const [layout1, layout2] = layoutCalendarWeeksAllDayBars([week1, week2], spans, 3)
    const lanes = (layout: typeof layout1) =>
      layout?.bars
        .slice()
        .sort((a, b) => a.lane - b.lane)
        .map((bar) => [bar.lane, bar.span.occurrence.title])

    expect(lanes(layout1)).toEqual([
      [0, "BB Nghỉ Tết"],
      [1, "BỐI + BƠ NGHỈ TẾT"],
      [2, "TẾT NGUYÊN ĐÁN 2027"],
    ])
    expect(lanes(layout2)).toEqual([
      [0, "BB Nghỉ Tết"],
      [1, "BỐI + BƠ NGHỈ TẾT"],
      [2, "TẾT NGUYÊN ĐÁN 2027"],
    ])
    expect(layout1?.overflowByDate["2027-02-05"]).toBe(1)
    expect(layout2?.overflowByDate["2027-02-07"]).toBe(1)
    expect(layout2?.overflowByDate["2027-02-11"]).toBe(1)
  })

  test("preserves previous week's lane order even when a later-starting event packed into lane 0", () => {
    const spans = collectAllDaySpans([
      occ({
        occurrenceKey: "event:a:2027-01-31",
        scheduleItemId: "a",
        title: "Short early",
        occurrenceDateStr: "2027-01-31",
        spanStartDateStr: "2027-01-31",
        spanEndDateStr: "2027-02-01",
      }),
      occ({
        occurrenceKey: "event:b:2027-02-01",
        scheduleItemId: "b",
        title: "Mid-start long",
        occurrenceDateStr: "2027-02-01",
        spanStartDateStr: "2027-02-01",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "event:c:2027-02-02",
        scheduleItemId: "c",
        title: "Later-start packed on top",
        occurrenceDateStr: "2027-02-02",
        spanStartDateStr: "2027-02-02",
        spanEndDateStr: "2027-02-10",
      }),
    ])

    const week1 = [
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
    ]
    const week2 = [
      "2027-02-07",
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
      "2027-02-13",
    ]

    const [layout1, layout2] = layoutCalendarWeeksAllDayBars([week1, week2], spans, 3)
    const week1Right = layout1?.bars
      .filter((bar) => bar.continuesRight)
      .sort((a, b) => a.lane - b.lane)
      .map((bar) => bar.span.occurrence.title)
    const week2Left = layout2?.bars
      .filter((bar) => bar.continuesLeft)
      .sort((a, b) => a.lane - b.lane)
      .map((bar) => bar.span.occurrence.title)

    expect(week1Right).toEqual(["Later-start packed on top", "Mid-start long"])
    expect(week2Left).toEqual(["Later-start packed on top", "Mid-start long"])
  })

  test("compacts continuing events without leaving empty top lanes while keeping relative order", () => {
    const spans = collectAllDaySpans([
      occ({
        occurrenceKey: "event:ends:2027-01-31",
        scheduleItemId: "ends",
        title: "Ends Saturday",
        occurrenceDateStr: "2027-01-31",
        spanStartDateStr: "2027-01-31",
        spanEndDateStr: "2027-02-06",
      }),
      occ({
        occurrenceKey: "event:mid:2027-02-04",
        scheduleItemId: "mid",
        title: "Continues Middle",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-09",
      }),
      occ({
        occurrenceKey: "event:bot:2027-02-04",
        scheduleItemId: "bot",
        title: "Continues Bottom",
        occurrenceDateStr: "2027-02-04",
        spanStartDateStr: "2027-02-04",
        spanEndDateStr: "2027-02-10",
      }),
      occ({
        occurrenceKey: "event:ovf:2027-02-05",
        scheduleItemId: "ovf",
        title: "Overflowed Then Appears",
        occurrenceDateStr: "2027-02-05",
        spanStartDateStr: "2027-02-05",
        spanEndDateStr: "2027-02-12",
      }),
    ])

    const week1 = [
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
    ]
    const week2 = [
      "2027-02-07",
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
      "2027-02-13",
    ]

    const [layout1, layout2] = layoutCalendarWeeksAllDayBars([week1, week2], spans, 3)
    expect(
      layout1?.bars
        .slice()
        .sort((a, b) => a.lane - b.lane)
        .map((bar) => [bar.lane, bar.span.occurrence.title]),
    ).toEqual([
      [0, "Ends Saturday"],
      [1, "Continues Bottom"],
      [2, "Continues Middle"],
    ])
    expect(
      layout2?.bars
        .slice()
        .sort((a, b) => a.lane - b.lane)
        .map((bar) => [bar.lane, bar.span.occurrence.title]),
    ).toEqual([
      [0, "Continues Bottom"],
      [1, "Continues Middle"],
      [2, "Overflowed Then Appears"],
    ])
  })

  test("orders multiple pre-existing spans consistently on the first visible week using full dates", () => {
    const spans = collectAllDaySpans([
      occ({
        occurrenceKey: "event:earlier:2027-01-25",
        scheduleItemId: "earlier",
        title: "Started Jan 25",
        occurrenceDateStr: "2027-01-25",
        spanStartDateStr: "2027-01-25",
        spanEndDateStr: "2027-02-03",
      }),
      occ({
        occurrenceKey: "event:later:2027-01-29",
        scheduleItemId: "later",
        title: "Started Jan 29",
        occurrenceDateStr: "2027-01-29",
        spanStartDateStr: "2027-01-29",
        spanEndDateStr: "2027-02-05",
      }),
    ])

    const firstWeekOfFeb = [
      "2027-01-31",
      "2027-02-01",
      "2027-02-02",
      "2027-02-03",
      "2027-02-04",
      "2027-02-05",
      "2027-02-06",
    ]
    const layout = layoutWeekAllDayBars(firstWeekOfFeb, spans, 3)
    expect(
      layout.bars
        .slice()
        .sort((a, b) => a.lane - b.lane)
        .map((bar) => [bar.lane, bar.span.occurrence.title]),
    ).toEqual([
      [0, "Started Jan 25"],
      [1, "Started Jan 29"],
    ])
  })
})

describe("event colours", () => {
  const WEEK_A = [
    "2026-12-20",
    "2026-12-21",
    "2026-12-22",
    "2026-12-23",
    "2026-12-24",
    "2026-12-25",
    "2026-12-26",
  ]
  const WEEK_B = [
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]

  function event(
    id: string,
    start: string,
    end = start,
    extra: Partial<ProjectedScheduleOccurrence> = {},
  ) {
    return occ({
      occurrenceKey: `${id}:${start}`,
      scheduleItemId: id,
      title: `Event ${id}`,
      occurrenceDateStr: start,
      spanStartDateStr: start,
      spanEndDateStr: end,
      ...extra,
    })
  }

  function colorsOf(occurrences: ProjectedScheduleOccurrence[]) {
    const spans = collectAllDaySpans(occurrences)
    const assigned = assignEventColors(spans)
    return { spans, assigned, of: (id: string) => assigned.get(`item:${id}`) }
  }

  function hueGap(a: number | undefined, b: number | undefined): number {
    const diff =
      Math.abs((CALENDAR_EVENT_HUES[a ?? 0] ?? 0) - (CALENDAR_EVENT_HUES[b ?? 0] ?? 0)) % 360
    return diff > 180 ? 360 - diff : diff
  }

  describe("sanitizeEventColor", () => {
    test("accepts palette indexes only", () => {
      expect(sanitizeEventColor(0)).toBe(0)
      expect(sanitizeEventColor(6)).toBe(6)
      for (const bad of [7, -1, 1.5, "2", null, undefined, Number.NaN]) {
        expect(sanitizeEventColor(bad)).toBeNull()
      }
    })
  })

  describe("pickEventColor (when an event is created)", () => {
    const range = (startDateStr: string, endDateStr: string, color: number | null) => ({
      startDateStr,
      endDateStr,
      color,
    })

    test("with nothing around, the pick is the seed's own colour and repeatable", () => {
      const target = { startDateStr: "2026-12-05", endDateStr: "2026-12-05" }
      expect(pickEventColor(target, [], "event:Pay rent:2026-12-05")).toBe(
        preferredEventColorIndex("event:Pay rent:2026-12-05"),
      )
      expect(pickEventColor(target, [], "x")).toBe(pickEventColor(target, [], "x"))
    })

    test("never matches an overlapping or back-to-back event, and stays far in hue", () => {
      const target = { startDateStr: "2026-12-09", endDateStr: "2026-12-13" }
      for (let seed = 0; seed < 200; seed += 1) {
        for (let taken = 0; taken < CALENDAR_EVENT_HUES.length; taken += 1) {
          const overlapping = pickEventColor(
            target,
            [range("2026-12-07", "2026-12-10", taken)],
            `s${seed}`,
          )
          const backToBack = pickEventColor(
            target,
            [range("2026-12-14", "2026-12-15", taken)],
            `s${seed}`,
          )
          for (const picked of [overlapping, backToBack]) {
            expect(picked).not.toBe(taken)
            expect(hueGap(picked, taken)).toBeGreaterThanOrEqual(60)
          }
        }
      }
    })

    test("three overlapping events end up with three well-separated colours", () => {
      // The reported case: trips overlapping in one week, created one after another.
      for (let seed = 0; seed < 100; seed += 1) {
        const first = pickEventColor(
          { startDateStr: "2026-12-07", endDateStr: "2026-12-10" },
          [],
          `a${seed}`,
        )
        const existing = [range("2026-12-07", "2026-12-10", first)]
        const second = pickEventColor(
          { startDateStr: "2026-12-08", endDateStr: "2026-12-11" },
          existing,
          `b${seed}`,
        )
        existing.push(range("2026-12-08", "2026-12-11", second))
        const third = pickEventColor(
          { startDateStr: "2026-12-09", endDateStr: "2026-12-13" },
          existing,
          `c${seed}`,
        )
        expect(new Set([first, second, third]).size).toBe(3)
        expect(hueGap(first, second)).toBeGreaterThanOrEqual(60)
        expect(hueGap(first, third)).toBeGreaterThanOrEqual(60)
        expect(hueGap(second, third)).toBeGreaterThanOrEqual(60)
      }
    })

    test("avoids repeating the colour of an event within the week when one is free", () => {
      const target = { startDateStr: "2026-12-10", endDateStr: "2026-12-11" }
      for (let seed = 0; seed < 100; seed += 1) {
        const nearby = preferredEventColorIndex(`s${seed}`)
        // The seed's own colour is taken three days earlier: move on.
        expect(
          pickEventColor(target, [range("2026-12-05", "2026-12-06", nearby)], `s${seed}`),
        ).not.toBe(nearby)
        // Three weeks earlier is far enough to reuse it.
        expect(
          pickEventColor(target, [range("2026-11-15", "2026-11-16", nearby)], `s${seed}`),
        ).toBe(nearby)
      }
    })

    test("ignores neighbours without a stored colour and survives a full palette", () => {
      const target = { startDateStr: "2026-12-01", endDateStr: "2026-12-05" }
      expect(pickEventColor(target, [range("2026-12-01", "2026-12-05", null)], "k")).toBe(
        preferredEventColorIndex("k"),
      )
      const everything = CALENDAR_EVENT_HUES.map((_, color) =>
        range("2026-12-01", "2026-12-05", color),
      )
      const picked = pickEventColor(target, everything, "k")
      expect(picked).toBeGreaterThanOrEqual(0)
      expect(picked).toBeLessThan(CALENDAR_EVENT_HUES.length)
    })
  })

  describe("assignEventColors (what the calendar shows)", () => {
    test("a stored colour is shown as stored", () => {
      const { of } = colorsOf([
        event("a", "2026-12-07", "2026-12-10", { color: 3 }),
        event("b", "2026-12-08", "2026-12-11", { color: 0 }),
      ])
      expect(of("a")).toBe(3)
      expect(of("b")).toBe(0)
    })

    test("an event keeps its colour whichever other events are on screen", () => {
      // December shows all four; January only loads the two that reach into it.
      const schoolBreak = event("break", "2026-12-21", "2027-01-03", { color: 2 })
      const trip = event("trip", "2026-12-27", "2026-12-30", { color: 3 })
      const december = colorsOf([
        event("tournament", "2026-12-19", "2026-12-20", { color: 6 }),
        schoolBreak,
        event("christmas", "2026-12-24", "2026-12-26", { color: 4 }),
        trip,
      ])
      const january = colorsOf([schoolBreak, trip])
      expect(january.of("break")).toBe(december.of("break"))
      expect(january.of("trip")).toBe(december.of("trip"))
      expect(december.of("break")).toBe(2)
    })

    test("touching events with the same stored colour are separated; the earlier one keeps it", () => {
      const { of } = colorsOf([
        event("first", "2026-12-07", "2026-12-10", { color: 4 }),
        event("second", "2026-12-09", "2026-12-12", { color: 4 }),
        event("third", "2026-12-13", "2026-12-14", { color: 4 }),
      ])
      expect(of("first")).toBe(4)
      expect(of("second")).not.toBe(4)
      expect(hueGap(of("second"), 4)).toBeGreaterThanOrEqual(60)
      // "third" is back to back with "second" only, which no longer shows colour 4.
      expect(of("third")).toBe(4)
    })

    test("similar but different stored colours are left alone", () => {
      // Blue (250) and teal (200) are close in hue; both were chosen, so both stay.
      const { of } = colorsOf([
        event("blue", "2026-12-07", "2026-12-10", { color: 0 }),
        event("teal", "2026-12-08", "2026-12-11", { color: 4 }),
      ])
      expect(of("blue")).toBe(0)
      expect(of("teal")).toBe(4)
    })

    test("rows without a stored colour still never share one when they touch", () => {
      for (let seed = 0; seed < 200; seed += 1) {
        const { of } = colorsOf([
          event(`a-${seed}`, "2026-12-07", "2026-12-12"),
          event(`b-${seed}`, "2026-12-08", "2026-12-11"),
          event(`c-${seed}`, "2026-12-09", "2026-12-10"),
          event(`d-${seed}`, "2026-12-13", "2026-12-14"),
        ])
        // a, b and c all overlap each other.
        expect(new Set([of(`a-${seed}`), of(`b-${seed}`), of(`c-${seed}`)]).size).toBe(3)
        // d starts the day after a ends, so it must differ from a. It is a free day
        // away from b and c, and may share a colour with them.
        expect(of(`d-${seed}`)).not.toBe(of(`a-${seed}`))
      }
    })

    test("one event keeps one colour across week rows and recurrences", () => {
      const { spans, assigned } = colorsOf([
        event("break", "2026-12-21", "2027-01-03", { color: 2 }),
        event("monthly", "2026-12-11", "2026-12-11", { occurrenceKey: "monthly:dec", color: 5 }),
        event("monthly", "2027-01-10", "2027-01-10", { occurrenceKey: "monthly:jan", color: 5 }),
      ])
      const monthly = spans.filter((span) => span.occurrence.scheduleItemId === "monthly")
      expect(monthly).toHaveLength(2)
      expect(new Set(monthly.map((span) => eventHueFor(span.occurrence, assigned))).size).toBe(1)

      const hueIn = (week: string[]) => {
        const bar = layoutWeekAllDayBars(week, spans).bars.find(
          (entry) => entry.span.occurrence.scheduleItemId === "break",
        )
        return bar ? eventHueFor(bar.span.occurrence, assigned) : "missing"
      }
      expect(hueIn(WEEK_A)).toBe(CALENDAR_EVENT_HUES[2])
      expect(hueIn(WEEK_B)).toBe(CALENDAR_EVENT_HUES[2])
    })

    test("birthdays are left to their own style", () => {
      const birthday = occ({
        occurrenceKey: "bday",
        source: "birthday",
        scheduleItemId: null,
        personId: "p-1",
        title: "Minh",
        occurrenceDateStr: "2026-12-08",
      })
      const { assigned } = colorsOf([
        birthday,
        event("trip", "2026-12-07", "2026-12-10", { color: 1 }),
      ])
      expect(assigned.size).toBe(1)
      expect(eventHueFor(birthday, assigned)).toBeNull()
    })

    test("more simultaneous events than colours still returns a colour for each", () => {
      const many = Array.from({ length: 12 }, (_, i) =>
        event(`busy-${i}`, "2026-12-01", "2026-12-05"),
      )
      const { assigned } = colorsOf(many)
      expect(assigned.size).toBe(12)
      for (const color of assigned.values()) {
        expect(color).toBeGreaterThanOrEqual(0)
        expect(color).toBeLessThan(CALENDAR_EVENT_HUES.length)
      }
    })
  })

  describe("eventHueFor", () => {
    test("timed events use their stored colour, else one derived from their identity", () => {
      const stored = event("coffee", "2026-12-16", "2026-12-16", {
        isAllDay: false,
        startTime: "10:00",
        color: 5,
      })
      expect(eventHueFor(stored, new Map())).toBe(CALENDAR_EVENT_HUES[5])
      const legacy = event("dentist", "2026-12-22", "2026-12-22", {
        isAllDay: false,
        startTime: "15:30",
      })
      expect(eventHueFor(legacy, new Map())).toBe(
        CALENDAR_EVENT_HUES[preferredEventColorIndex(scheduleColorIdentity(legacy))] ?? null,
      )
    })
  })

  test("the palette avoids the amber range reserved for birthdays, has names, and no near-duplicates", () => {
    expect(CALENDAR_EVENT_COLOR_NAMES).toHaveLength(CALENDAR_EVENT_HUES.length)
    for (const hue of CALENDAR_EVENT_HUES) expect(hue < 55 || hue > 95).toBe(true)
    for (let i = 0; i < CALENDAR_EVENT_HUES.length; i += 1) {
      for (let j = i + 1; j < CALENDAR_EVENT_HUES.length; j += 1) {
        expect(hueGap(i, j)).toBeGreaterThanOrEqual(30)
      }
      // Consecutive slots (what the migration's backfill hands out) are far apart.
      expect(hueGap(i, (i + 1) % CALENDAR_EVENT_HUES.length)).toBeGreaterThanOrEqual(60)
    }
  })
})
