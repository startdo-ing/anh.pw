import { describe, expect, it } from "bun:test"
import { buildLifeCalendarSvg } from "./exportGrid"
import {
  buildAllDayMatrix,
  buildDayBlocksForMonth,
  buildMonthBlocksForCalendarYear,
  buildWeekMatrix,
  buildYearBlocks,
  computeLifeStats,
  computePeopleTimeline,
  inspectPeriodRange,
} from "./lifeCalendar"
import type {
  LifeActivitySummary,
  LifeChapterDto,
  LifeMilestoneDto,
  LifePersonSnapshot,
} from "./types"

const EMPTY_ACTIVITY: LifeActivitySummary = {
  memoCountsByYear: { "2026": 42 },
  memoCountsByMonth: { "2026-12": 10 },
  memoCountsByDay: { "2026-12-15": 3 },
  journalEntries: [
    {
      id: "j-1",
      horizon: "day",
      periodKey: "2026-12-15",
      startDateStr: "2026-12-15",
      endDateStr: "2026-12-15",
      headline: "Building Life Calendar",
      mood: 5,
    },
  ],
  goals: [
    {
      id: "g-1",
      title: "Ship Personal OS",
      pillar: "craft",
      status: "on_track",
      horizon: "quarter",
      periodKey: "2026-Q4",
      startDateStr: "2026-10-01",
      endDateStr: "2026-12-31",
      currentValue: 80,
      targetValue: 100,
      unit: "%",
    },
  ],
}

const SAMPLE_CHAPTERS: LifeChapterDto[] = [
  {
    id: "ch-1",
    title: "University",
    startDateStr: "2013-09-01",
    endDateStr: "2017-06-30",
    color: "indigo",
    description: "CS degree",
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
]

const SAMPLE_MILESTONES: LifeMilestoneDto[] = [
  {
    id: "m-1",
    title: "Graduated",
    kind: "milestone",
    dateStr: "2017-06-15",
    category: "education",
    icon: "🎓",
    note: "",
    isDone: true,
    completedDateStr: null,
    linkedMemoId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
]

describe("lifeCalendar engine", () => {
  it("computes accurate life stats for an 80-year lifespan", () => {
    const stats = computeLifeStats("1995-05-10", 80, "2026-12-15")
    expect(stats.totalYears).toBe(80)
    expect(stats.totalMonths).toBe(960)
    expect(stats.totalWeeks).toBe(4160)
    expect(stats.ageYears).toBe(31)
    expect(stats.ageMonths).toBe(7)
    expect(stats.ageDays).toBe(5)
    expect(stats.estimatedEndDateStr).toBe("2075-05-10")
    expect(stats.percentLived).toBeGreaterThan(39)
    expect(stats.percentLived).toBeLessThan(40)
    expect(stats.weeksLived + stats.weeksRemaining).toBe(stats.totalWeeks)
    expect(stats.daysLived + stats.daysRemaining).toBe(stats.totalDays)
  })

  it("builds year blocks with past/current/future states, chapters, and milestones", () => {
    const years = buildYearBlocks(
      "1995-05-10",
      80,
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    expect(years).toHaveLength(80)
    expect(years[0]?.state).toBe("past")
    expect(years[31]?.state).toBe("current")
    expect(years[31]?.memoCount).toBe(42)
    expect(years[32]?.state).toBe("future")
    expect(years[22]?.milestoneCount).toBe(1)
    expect(years[22]?.chapterColor).toBe("indigo")
  })

  it("builds 4160 week cells with current week highlighted and activity indexed", () => {
    const weeks = buildWeekMatrix(
      "1995-05-10",
      80,
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    expect(weeks).toHaveLength(4160)
    const currentWeeks = weeks.filter((w) => w.state === "current")
    expect(currentWeeks).toHaveLength(1)
    expect(currentWeeks[0]?.memoCount).toBe(3)
    expect(currentWeeks[0]?.hasJournal).toBe(true)
    expect(weeks.some((w) => w.hasMilestone)).toBe(true)
  })

  it("builds month and day drill-down blocks accurately", () => {
    const months = buildMonthBlocksForCalendarYear(
      2026,
      "1995-05-10",
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    expect(months).toHaveLength(12)
    expect(months[11]?.state).toBe("current")
    expect(months[11]?.memoCount).toBe(10)
    expect(months[11]?.avgMood).toBe(5)

    const days = buildDayBlocksForMonth(
      "1995-05-10",
      2026,
      12,
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    expect(days).toHaveLength(31)
    const today = days[14]
    expect(today?.dateStr).toBe("2026-12-15")
    expect(today?.state).toBe("current")
    expect(today?.memoCount).toBe(3)
    expect(today?.journalEntry?.headline).toBe("Building Life Calendar")
  })

  it("builds full-life day matrix across entire lifespan", () => {
    const allDays = buildAllDayMatrix(
      "1995-05-10",
      80,
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    expect(allDays.length).toBeGreaterThan(29200)
    const currentDays = allDays.filter((d) => d.state === "current")
    expect(currentDays).toHaveLength(1)
    expect(currentDays[0]?.dateStr).toBe("2026-12-15")
    expect(currentDays[0]?.memoCount).toBe(3)
    expect(currentDays[0]?.hasJournal).toBe(true)
  })

  it("inspects a period range across chapters, milestones, journals, goals, and memos", () => {
    const result = inspectPeriodRange({
      title: "December 2026",
      subtitle: "Month",
      startDateStr: "2026-12-01",
      endDateStr: "2026-12-31",
      todayDateStr: "2026-12-15",
      chapters: SAMPLE_CHAPTERS,
      milestones: SAMPLE_MILESTONES,
      activity: EMPTY_ACTIVITY,
      journalHorizon: "month",
      journalPeriodKey: "2026-12",
    })
    expect(result.memoCount).toBe(3)
    expect(result.journalEntries).toHaveLength(1)
    expect(result.goals).toHaveLength(1)
  })

  it("computes People Timeline estimates sorted by fewest remaining days", () => {
    const people: LifePersonSnapshot[] = [
      {
        id: "p-1",
        name: "Mom",
        nickname: null,
        avatarUrl: null,
        circle: "family",
        cadenceDays: 14,
        birthdayYear: 1966,
        birthdayMonth: 3,
        birthdayDay: 10,
        birthdayIsLunar: false,
        lastContactedAt: null,
      },
      {
        id: "p-2",
        name: "Best Friend",
        nickname: null,
        avatarUrl: null,
        circle: "inner",
        cadenceDays: null,
        birthdayYear: 1995,
        birthdayMonth: 8,
        birthdayDay: 20,
        birthdayIsLunar: false,
        lastContactedAt: null,
      },
    ]
    const estimates = computePeopleTimeline(people, "2026-12-15", 82)
    expect(estimates).toHaveLength(2)
    expect(estimates[0]?.person.name).toBe("Mom")
    expect(estimates[0]?.ageYears).toBe(60)
    expect(estimates[0]?.estimatedRemainingVisits).toBeGreaterThan(500)
    expect(estimates[1]?.cadenceSource).toBe("circle")
  })

  it("exports valid standalone SVG for both years and weeks modes", () => {
    const stats = computeLifeStats("1995-05-10", 80, "2026-12-15")
    const years = buildYearBlocks(
      "1995-05-10",
      80,
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    const weeks = buildWeekMatrix(
      "1995-05-10",
      80,
      "2026-12-15",
      SAMPLE_CHAPTERS,
      SAMPLE_MILESTONES,
      EMPTY_ACTIVITY,
    )
    const svgYears = buildLifeCalendarSvg({
      stats,
      mode: "years",
      yearBlocks: years,
      weekCells: weeks,
      chapters: SAMPLE_CHAPTERS,
      motto: "Memento mori",
    })
    expect(svgYears).toContain("<svg")
    expect(svgYears).toContain("LIFE IN YEARS")
    expect(svgYears).toContain("Memento mori")

    const svgWeeks = buildLifeCalendarSvg({
      stats,
      mode: "weeks",
      yearBlocks: years,
      weekCells: weeks,
      chapters: SAMPLE_CHAPTERS,
    })
    expect(svgWeeks).toContain("LIFE IN WEEKS")
  })
})
