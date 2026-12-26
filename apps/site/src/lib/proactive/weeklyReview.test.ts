import { describe, expect, test } from "bun:test"
import { createTranslator } from "../i18n"
import { FIXED_NOW, goal, habit, person, renewalNote, scheduleItem, taskNote } from "./fixtures"
import { buildBriefRenderModel, renderBriefText, renderBriefTitle } from "./render"
import { buildWeeklyReview, type WeeklyReviewInput, weekBounds } from "./weeklyReview"

const en = createTranslator("en")
const vi = createTranslator("vi")
const renderEn = { t: en.t, dateLocale: en.dateLocale }

function input(partial: Partial<WeeklyReviewInput> = {}): WeeklyReviewInput {
  return { now: FIXED_NOW, notes: [], scheduleItems: [], people: [], goals: [], ...partial }
}

function checkin(createdAt: string, valueSnapshot: number) {
  return {
    id: createdAt,
    goalId: "g",
    periodKey: "2026-Q4",
    status: "on_track" as const,
    valueSnapshot,
    note: "",
    createdAt,
  }
}

describe("buildWeeklyReview", () => {
  test("the week runs Monday to Sunday around today", () => {
    expect(weekBounds("2026-12-25")).toEqual({
      startDateKey: "2026-12-21",
      endDateKey: "2026-12-27",
    })
    expect(weekBounds("2026-12-21")).toEqual({
      startDateKey: "2026-12-21",
      endDateKey: "2026-12-27",
    })
    expect(weekBounds("2026-12-27")).toEqual({
      startDateKey: "2026-12-21",
      endDateKey: "2026-12-27",
    })
    const review = buildWeeklyReview(input())
    expect(review).toMatchObject({
      kind: "weekly",
      weekKey: "2026-W52",
      startDateKey: "2026-12-21",
      endDateKey: "2026-12-27",
      isEmpty: true,
    })
    expect(review.nextWeek).toMatchObject({ startDateKey: "2026-12-28", endDateKey: "2027-01-03" })
    expect(review.journalUrl).toBe("/notes?view=journal&horizon=week&period=2026-W52")
  })

  test("an empty week still carries a journal prompt", () => {
    const text = renderBriefText(buildWeeklyReview(input()), renderEn)
    expect(text).toContain("A quiet week")
    expect(text).toContain("Journal prompt")
    expect(renderBriefTitle(buildWeeklyReview(input()), renderEn)).toContain("Weekly review")
  })

  test("done this week, missed, and next week's tasks", () => {
    const review = buildWeeklyReview(
      input({
        notes: [
          taskNote("Shipped the report", {
            status: "done",
            completedAt: "2026-12-23T04:00:00.000Z",
          }),
          taskNote("Done last week", { status: "done", completedAt: "2026-12-18T04:00:00.000Z" }),
          taskNote("Cancelled", { status: "cancelled", completedAt: "2026-12-23T04:00:00.000Z" }),
          taskNote("Missed on Tuesday", { dueAt: "2026-12-22" }),
          taskNote("Due today", { dueAt: "2026-12-25" }),
          taskNote("Overdue from before", { dueAt: "2026-12-10" }),
          taskNote("Due on Sunday", { dueAt: "2026-12-27" }),
          taskNote("Next Tuesday", { dueAt: "2026-12-29" }),
          taskNote(
            "Secret done",
            { status: "done", completedAt: "2026-12-23T04:00:00.000Z" },
            { space: "Vault" },
          ),
        ],
        lockedSpaces: ["vault"],
      }),
    )
    expect(review.done.items.map((task) => task.title)).toEqual(["Shipped the report"])
    expect(review.missed.items.map((task) => [task.title, task.overdueDays])).toEqual([
      ["Missed on Tuesday", 3],
      ["Due today", 0],
    ])
    expect(review.nextWeek.tasks.items.map((task) => task.title)).toEqual(["Next Tuesday"])
    expect(JSON.stringify(review)).not.toContain("Secret")
    expect(review.isEmpty).toBe(false)
  })

  test("goal movement counts this week's check-ins against the value before the week", () => {
    const review = buildWeeklyReview(
      input({
        goals: [
          goal({
            title: "Run 500 km",
            unit: "km",
            currentValue: 230,
            targetValue: 500,
            recentCheckins: [
              checkin("2026-12-24T03:00:00.000Z", 230),
              checkin("2026-12-22T03:00:00.000Z", 215),
              checkin("2026-12-15T03:00:00.000Z", 200),
            ],
          }),
          goal({ title: "No check-in" }),
          goal({ title: "Paused", status: "paused" }),
        ],
      }),
    )
    expect(review.goals.items).toHaveLength(1)
    expect(review.goals.items[0]).toMatchObject({
      title: "Run 500 km",
      checkins: 2,
      valueDelta: 30,
      progressPercent: 46,
    })
    expect(review.goalsUntouched).toBe(1)
    const text = renderBriefText(review, renderEn)
    expect(text).toContain("• Run 500 km · check-ins: 2 · +30 km · 46%")
    expect(text).toContain("Active goals with no check-in this week: 1")
  })

  test("people seen this week and what next week holds", () => {
    const review = buildWeeklyReview(
      input({
        people: [
          person({ name: "Lan", lastContactedAt: "2026-12-22T05:00:00.000Z" }),
          person({ name: "Long ago", lastContactedAt: "2026-11-01T05:00:00.000Z" }),
          person({ name: "New year baby", birthdayMonth: 1, birthdayDay: 1 }),
        ],
        scheduleItems: [
          scheduleItem({ title: "This week", dateStr: "2026-12-26" }),
          scheduleItem({ title: "Countdown", dateStr: "2026-12-31", startTime: "22:00" }),
          scheduleItem({ title: "Trip", dateStr: "2026-12-29", endDateStr: "2027-01-02" }),
        ],
        notes: [
          renewalNote("Domain", "renews", "2026-12-30"),
          renewalNote("This week", "renews", "2026-12-26"),
        ],
      }),
    )
    expect(review.people.items.map((item) => item.name)).toEqual(["Lan"])
    // The five-day trip is listed once, on its first day.
    expect(review.nextWeek.events.items.map((item) => [item.title, item.dateKey])).toEqual([
      ["Trip", "2026-12-29"],
      ["Countdown", "2026-12-31"],
    ])
    expect(review.nextWeek.renewals.items.map((item) => item.title)).toEqual(["Domain"])
    expect(review.nextWeek.birthdays.items.map((item) => [item.name, item.daysUntil])).toEqual([
      ["New year baby", 7],
    ])
    const text = renderBriefText(review, renderEn)
    expect(text).toContain("People you saw (1)")
    expect(text).toContain("Next week: events (2)")
    expect(text).toContain("22:00 Countdown")
  })
})

describe("habits in the weekly review", () => {
  // The reviewed week is Monday 21 to Sunday 27 December 2026; today is Friday 25.
  const run = habit({
    name: "Run",
    checkins: {
      "2026-12-20": 1, // last week: not counted
      "2026-12-21": 1,
      "2026-12-22": 1,
      "2026-12-24": 1,
    },
    streak: { current: 1, best: 6, unit: "day" },
  })
  const water = habit({
    name: "Water",
    dailyTarget: 8,
    checkins: { "2026-12-21": 8, "2026-12-22": 5, "2026-12-23": 9 },
  })
  const weekdaysOnly = habit({
    name: "Stretch",
    cadence: "weekdays",
    weekdays: [1, 3, 5],
    checkins: { "2026-12-21": 1, "2026-12-23": 1, "2026-12-25": 1 },
    streak: { current: 9, best: 9, unit: "day" },
  })
  const gym = habit({
    name: "Gym",
    cadence: "weekly",
    weeklyTarget: 3,
    checkins: { "2026-12-22": 1, "2026-12-24": 1 },
    streak: { current: 4, best: 4, unit: "week" },
  })
  const startedThursday = habit({
    name: "Journal",
    startDateKey: "2026-12-24",
    checkins: { "2026-12-24": 1, "2026-12-25": 1 },
    streak: { current: 2, best: 2, unit: "day" },
  })
  const archived = habit({ name: "Old habit", archived: true, archivedDateKey: "2026-12-10" })

  test("per habit: complete days out of the days it asked for, and the streak", () => {
    const review = buildWeeklyReview(
      input({ habits: [run, water, weekdaysOnly, gym, startedThursday, archived] }),
    )
    expect(
      review.habits?.items.map((item) => [item.name, item.done, item.expected, item.streak]),
    ).toEqual([
      ["Run", 3, 7, 1],
      ["Water", 2, 7, 0], // 5 of 8 glasses is not a complete day
      ["Stretch", 3, 3, 9],
      ["Gym", 2, 3, 4],
      ["Journal", 2, 4, 2], // only asked for since Thursday
    ])
    expect(review.isEmpty).toBe(false)

    const text = renderBriefText(review, renderEn)
    expect(text).toContain("Habits this week (5)")
    expect(text).toContain("• Run · 3/7 · 1-day streak")
    expect(text).toContain("• Water · 2/7")
    expect(text).toContain("• Gym · 2/3 · 4-week streak")
    expect(text).not.toContain("Old habit")

    const model = buildBriefRenderModel(review, renderEn)
    expect(model.blocks.map((block) => block.id)).toEqual(["review_habits", "review_journal"])
    const tones = model.blocks[0].lines.map((line) => line.badge?.tone)
    expect(tones).toEqual(["neutral", "neutral", "good", "neutral", "neutral"])
    expect(model.blocks[0].lines[0].url).toBe(`/notes?view=habits&m_habit=${run.id}`)

    expect(renderBriefText(review, { t: vi.t, dateLocale: vi.dateLocale })).toContain(
      "Thói quen trong tuần (5)\n• Run · 3/7 · chuỗi 1 ngày",
    )
  })

  test("Habits switched off, or no habits: no section and the week can still be empty", () => {
    for (const habits of [null, undefined, []]) {
      const review = buildWeeklyReview(input({ habits }))
      expect(review.habits?.total ?? 0).toBe(0)
      expect(review.isEmpty).toBe(true)
      expect(renderBriefText(review, renderEn)).not.toContain("Habits this week")
    }
    expect("habits" in buildWeeklyReview(input({ habits: null }))).toBe(false)
  })

  test("a review stored before habits existed still renders", () => {
    const { habits: _habits, ...stored } = buildWeeklyReview(input({ habits: [run] }))
    expect(renderBriefText(stored, renderEn)).toContain("Journal prompt")
  })

  test("task titles drop trailing hashtags; locked Spaces stay out next to habits", () => {
    const review = buildWeeklyReview(
      input({
        lockedSpaces: ["Private"],
        habits: [run],
        notes: [
          taskNote("Ship report #work", {
            status: "done",
            completedAt: "2026-12-23T04:00:00.000Z",
          }),
          taskNote("Call bank #admin #todo", { dueAt: "2026-12-22" }),
          taskNote("Secret plan #x", { dueAt: "2026-12-22" }, { space: "private" }),
        ],
      }),
    )
    expect(review.done.items.map((item) => item.title)).toEqual(["Ship report"])
    expect(review.missed.items.map((item) => item.title)).toEqual(["Call bank"])
    expect(JSON.stringify(review) + renderBriefText(review, renderEn)).not.toContain("Secret")
  })
})
