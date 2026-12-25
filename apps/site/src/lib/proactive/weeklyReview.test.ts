import { describe, expect, test } from "bun:test"
import { createTranslator } from "../i18n"
import { FIXED_NOW, goal, person, renewalNote, scheduleItem, taskNote } from "./fixtures"
import { renderBriefText, renderBriefTitle } from "./render"
import { buildWeeklyReview, type WeeklyReviewInput, weekBounds } from "./weeklyReview"

const en = createTranslator("en")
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
