import { describe, expect, test } from "bun:test"
import type { ProjectedScheduleOccurrence } from "../relationships/scheduleResolver"
import {
  allDayOccurrencesOnDate,
  collectAllDaySpans,
  dateInRange,
  layoutWeekAllDayBars,
  normalizeDateRange,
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
})
