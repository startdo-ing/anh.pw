import { describe, expect, test } from "bun:test"
import { createTranslator } from "../i18n"
import { buildDailyBrief, type DailyBriefInput } from "./brief"
import {
  ALL_SECTIONS,
  FIXED_NOW,
  FIXED_TODAY,
  goal,
  note,
  person,
  renewalNote,
  scheduleItem,
  taskNote,
} from "./fixtures"
import { noteTitle } from "./items"
import { buildBriefRenderModel, renderBriefHtml, renderBriefText, renderBriefTitle } from "./render"
import { BRIEF_LIST_LIMIT } from "./types"

const en = createTranslator("en")
const vi = createTranslator("vi")
const renderEn = { t: en.t, dateLocale: en.dateLocale }

function input(partial: Partial<DailyBriefInput> = {}): DailyBriefInput {
  return {
    now: FIXED_NOW,
    sections: ALL_SECTIONS,
    renewalDays: 14,
    notes: [],
    scheduleItems: [],
    people: [],
    goals: [],
    ...partial,
  }
}

describe("buildDailyBrief", () => {
  test("an empty day is a short brief, not silence", () => {
    const brief = buildDailyBrief(input())
    expect(brief.dateKey).toBe(FIXED_TODAY)
    expect(brief.isEmpty).toBe(true)
    expect(brief.sections.events).toEqual({
      today: { items: [], total: 0 },
      tomorrow: { items: [], total: 0 },
    })
    expect(renderBriefText(brief, renderEn)).toBe("Nothing needs you today.")
    expect(renderBriefText(brief, { t: vi.t, dateLocale: vi.dateLocale })).toBe(
      "Hôm nay không có gì cần bạn lo.",
    )
    expect(renderBriefTitle(brief, renderEn)).toContain("Daily brief")
  })

  test("the date is the Vietnam date, not the UTC one", () => {
    // 23:30 UTC on the 24th is 06:30 on the 25th in Vietnam.
    const brief = buildDailyBrief(input({ now: new Date("2026-12-24T23:30:00.000Z") }))
    expect(brief.dateKey).toBe("2026-12-25")
  })

  test("events: today and tomorrow, timed after all-day, cancelled meetings left out", () => {
    const brief = buildDailyBrief(
      input({
        scheduleItems: [
          scheduleItem({
            title: "Standup",
            startTime: "09:00",
            endTime: "09:30",
            location: "Office",
          }),
          scheduleItem({ title: "Company day" }),
          scheduleItem({ title: "Dentist", dateStr: "2026-12-26", startTime: "14:00" }),
          scheduleItem({ title: "Next week", dateStr: "2026-12-30" }),
          scheduleItem({ title: "Cancelled 1:1", kind: "mr", mrStatus: "cancelled" }),
          scheduleItem({
            title: "Coffee",
            kind: "mr",
            mrStatus: "confirmed",
            startTime: "16:00",
            attendees: [{ id: "p1", name: "Lan", nickname: null, avatarUrl: null }],
          }),
        ],
      }),
    )
    const events = brief.sections.events
    expect(events?.today.items.map((event) => event.title)).toEqual([
      "Company day",
      "Standup",
      "Coffee",
    ])
    expect(events?.tomorrow.items.map((event) => event.title)).toEqual(["Dentist"])
    expect(events?.today.items[2]).toMatchObject({ kind: "mr", people: ["Lan"] })
    expect(events?.today.items[1].url).toBe("/notes?view=calendar&month=2026-12&day=2026-12-25")
    expect(brief.isEmpty).toBe(false)

    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("Today (3)")
    expect(text).toContain("• 09:00–09:30 Standup · Office")
    expect(text).toContain("• All day Company day")
    expect(text).toContain("• 16:00 Coffee · with Lan")
    expect(text).toContain("Tomorrow (1)")
    expect(text).not.toContain("Cancelled")
  })

  test("events: a yearly solar event recurs and a lunar one lands on its solar date", () => {
    // Mid-Autumn 2026 (15/08 lunar) is 25 September 2026.
    const brief = buildDailyBrief(
      input({
        now: new Date("2026-09-25T00:30:00.000Z"),
        scheduleItems: [
          scheduleItem({
            title: "Wedding anniversary",
            dateStr: "2020-09-25",
            recurrence: "yearly_solar",
            originYear: 2020,
          }),
          scheduleItem({
            title: "Trung thu",
            dateStr: "2020-10-01",
            recurrence: "yearly_lunar",
            lunarMonth: 8,
            lunarDay: 15,
          }),
        ],
      }),
    )
    const today = brief.sections.events?.today.items ?? []
    expect(today.map((event) => event.title).sort()).toEqual(["Trung thu", "Wedding anniversary"])
    expect(today.find((event) => event.title === "Trung thu")?.lunarBadge).toBe("15/08 ÂL")
    expect(today.find((event) => event.title === "Wedding anniversary")?.yearsCount).toBe(6)
  })

  test("tasks: due today and overdue; done, undated and future ones left out", () => {
    const brief = buildDailyBrief(
      input({
        notes: [
          taskNote("Pay rent", { dueAt: FIXED_TODAY, priority: "high" }),
          taskNote("Call the bank", { dueAt: "2026-12-25T03:00:00.000Z", dueHasTime: true }),
          taskNote("File taxes", { dueAt: "2026-12-22", priority: "urgent" }),
          taskNote("Old chore", { dueAt: "2026-12-01" }),
          taskNote("Finished", { dueAt: "2026-12-20", status: "done" }),
          taskNote("Someday", {}),
          taskNote("Next week", { dueAt: "2026-12-30" }),
          note({ content: "- [ ] Checklist without a date" }),
          note({ content: "Just a note" }),
        ],
      }),
    )
    const tasks = brief.sections.tasks
    expect(tasks?.today.items.map((task) => task.title)).toEqual(["Call the bank", "Pay rent"])
    expect(tasks?.today.items[0].dueTime).toBe("10:00")
    expect(tasks?.overdue.items.map((task) => [task.title, task.overdueDays])).toEqual([
      ["File taxes", 3],
      ["Old chore", 24],
    ])
    expect(tasks?.overdue.items[0].url).toMatch(/^\/notes\?view=tasks&note=memo-/)

    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("Due today (2)")
    expect(text).toContain("• 10:00 Call the bank")
    expect(text).toContain("• Pay rent · high priority")
    expect(text).toContain("• File taxes · 3 days late · urgent")
  })

  test("renewals: inside the window, recently expired, nothing further out", () => {
    const brief = buildDailyBrief(
      input({
        renewalDays: 7,
        notes: [
          renewalNote("Netflix", "renews", "2026-12-28", { space: "Subscriptions" }),
          renewalNote("Passport", "expires", FIXED_TODAY),
          renewalNote("Domain", "expires", "2026-12-23"),
          renewalNote("Gym", "renews", "2027-01-02"),
          renewalNote("Ancient", "expires", "2026-11-01"),
        ],
      }),
    )
    const renewals = brief.sections.renewals
    expect(renewals?.withinDays).toBe(7)
    expect(renewals?.items.map((item) => [item.title, item.daysLeft])).toEqual([
      ["Domain", -2],
      ["Passport", 0],
      ["Netflix", 3],
    ])
    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("Renewals and expiries (3)")
    expect(text).toContain("• Domain · 2 days ago · expires")
    expect(text).toContain("• Passport · today · expires")
    expect(text).toContain("• Netflix · in 3 days · renews")
    expect(text).toContain("Subscriptions")
  })

  test("goals: at risk or stale in the current period only", () => {
    const brief = buildDailyBrief(
      input({
        goals: [
          goal({ title: "Run 500 km", status: "at_risk", currentValue: 200, targetValue: 500 }),
          goal({ title: "Read 12 books", updatedAt: "2026-12-01T00:00:00.000Z" }),
          goal({ title: "Fresh goal" }),
          goal({ title: "Paused goal", status: "paused", updatedAt: "2026-10-01T00:00:00.000Z" }),
          goal({
            title: "Last quarter",
            status: "at_risk",
            startDateStr: "2026-07-01",
            endDateStr: "2026-09-30",
          }),
        ],
      }),
    )
    expect(brief.sections.goals?.items.map((item) => [item.title, item.reason])).toEqual([
      ["Run 500 km", "at_risk"],
      ["Read 12 books", "stale"],
    ])
    expect(brief.sections.goals?.items[0].progressPercent).toBe(40)
    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("• Run 500 km · at risk · 40%")
    expect(text).toContain("• Read 12 books · no check-in for 24 days")
  })

  test("people: only those past their cadence; archived and untracked left out", () => {
    const brief = buildDailyBrief(
      input({
        people: [
          person({ name: "Minh", cadenceDays: 14, lastContactedAt: "2026-11-20T03:00:00.000Z" }),
          person({ name: "Hoa", cadenceDays: 30, lastContactedAt: "2026-12-20T03:00:00.000Z" }),
          person({ name: "Never met", cadenceDays: 30 }),
          person({ name: "No cadence", lastContactedAt: "2025-01-01T00:00:00.000Z" }),
          person({ name: "Archived", cadenceDays: 7, isArchived: true }),
        ],
      }),
    )
    expect(brief.sections.people?.items.map((item) => item.name)).toEqual(["Minh", "Never met"])
    expect(brief.sections.people?.items[0]).toMatchObject({ daysSinceContact: 35, cadenceDays: 14 })
    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("• Minh · 35 days since last contact · every 14 days")
    expect(text).toContain("• Never met · no contact logged yet")
  })

  test("birthdays: the next 7 days, solar and lunar", () => {
    // Lunar new year 2027 (01/01 lunar) is 6 February 2027.
    const brief = buildDailyBrief(
      input({
        now: new Date("2027-02-03T00:30:00.000Z"),
        people: [
          person({ name: "Tết baby", birthdayMonth: 1, birthdayDay: 1, birthdayIsLunar: true }),
          person({ name: "Solar", birthdayMonth: 2, birthdayDay: 3, birthdayYear: 1990 }),
          person({ name: "Too far", birthdayMonth: 2, birthdayDay: 20 }),
          person({ name: "Solar January", birthdayMonth: 1, birthdayDay: 1 }),
        ],
      }),
    )
    const birthdays = brief.sections.birthdays?.items ?? []
    expect(birthdays.map((item) => [item.name, item.dateKey, item.daysUntil])).toEqual([
      ["Solar", "2027-02-03", 0],
      ["Tết baby", "2027-02-06", 3],
    ])
    expect(birthdays[0].age).toBe(37)
    expect(birthdays[1].lunarBadge).toBe("01/01 ÂL")
    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("• Solar · today")
    expect(text).toContain("turns 37")
    expect(text).toContain("• Tết baby · in 3 days")
    // Birthdays are their own section: they are not repeated as events.
    expect(brief.sections.events?.today.total).toBe(0)
  })

  test("notes in a locked Space never reach the brief", () => {
    const brief = buildDailyBrief(
      input({
        lockedSpaces: ["Vault ", "private"],
        notes: [
          taskNote("Secret task", { dueAt: FIXED_TODAY }, { space: "vault" }),
          renewalNote("Secret contract", "expires", FIXED_TODAY, { space: "Private" }),
          taskNote("Open task", { dueAt: FIXED_TODAY }, { space: "Work" }),
        ],
      }),
    )
    expect(brief.sections.tasks?.today.items.map((task) => task.title)).toEqual(["Open task"])
    expect(brief.sections.renewals?.total).toBe(0)
    const everything = JSON.stringify(brief) + renderBriefText(brief, renderEn)
    expect(everything).not.toContain("Secret")
  })

  test("a section that is switched off is absent", () => {
    const brief = buildDailyBrief(
      input({
        sections: { ...ALL_SECTIONS, tasks: false, birthdays: false },
        notes: [taskNote("Pay rent", { dueAt: FIXED_TODAY })],
        people: [person({ name: "Solar", birthdayMonth: 12, birthdayDay: 25 })],
      }),
    )
    expect(brief.sections.tasks).toBeUndefined()
    expect(brief.sections.birthdays).toBeUndefined()
    expect(brief.sections.events).toBeDefined()
    expect(brief.isEmpty).toBe(true)
  })

  test("the Inbox count is shown when it is known", () => {
    const brief = buildDailyBrief(input({ inboxWaiting: 4 }))
    expect(brief.counts.inboxWaiting).toBe(4)
    expect(brief.isEmpty).toBe(false)
    expect(renderBriefText(brief, renderEn)).toBe("Inbox: 4 waiting")
    expect(buildDailyBrief(input({ inboxWaiting: null })).counts.inboxWaiting).toBeNull()
  })

  test("200 tasks: the list is capped, the total is kept, the text stays short", () => {
    const notes = Array.from({ length: 200 }, (_, index) =>
      taskNote(`Task ${String(index).padStart(3, "0")}`, { dueAt: FIXED_TODAY }),
    )
    const brief = buildDailyBrief(input({ notes }))
    expect(brief.sections.tasks?.today.total).toBe(200)
    expect(brief.sections.tasks?.today.items).toHaveLength(BRIEF_LIST_LIMIT)
    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("Due today (200)")
    expect(text).toContain("and 194 more")
    expect(text.split("\n").length).toBeLessThan(12)
  })
})

describe("rendering", () => {
  test("titles lose their markdown and are capped", () => {
    expect(noteTitle("# Heading\nbody")).toBe("Heading")
    expect(noteTitle("\n\n- [ ] Buy milk\n- [x] Eggs")).toBe("Buy milk")
    expect(noteTitle("```js\ncode\n```")).toBe("code")
    expect(noteTitle("")).toBe("")
    expect(noteTitle("x".repeat(400)).length).toBe(140)
  })

  test("an untitled note still gets a readable line", () => {
    const brief = buildDailyBrief(
      input({
        notes: [note({ content: "", metadata: { task: { enabled: true, dueAt: FIXED_TODAY } } })],
      }),
    )
    expect(renderBriefText(brief, renderEn)).toContain("• Untitled note")
  })

  test("the HTML rendering escapes everything and links only same-origin paths", () => {
    const brief = buildDailyBrief(
      input({
        notes: [taskNote('<script>alert("x")</script> & co', { dueAt: FIXED_TODAY })],
        scheduleItems: [scheduleItem({ title: "Lunch", location: "<b>Bold</b> café" })],
      }),
    )
    const html = renderBriefHtml(brief, { ...renderEn, summary: "A <calm> day" })
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co")
    expect(html).toContain("&lt;b&gt;Bold&lt;/b&gt; café")
    expect(html).toContain("A &lt;calm&gt; day")
    expect(html).toContain('<a href="/notes?view=tasks&amp;note=')
    expect(html).toContain('<section data-block="tasks_today">')

    // A link that is not a path on this site is printed as text.
    const tampered = structuredClone(brief)
    const first = tampered.sections.tasks?.today.items[0]
    if (first) first.url = "javascript:alert(1)"
    expect(renderBriefHtml(tampered, renderEn)).not.toContain("javascript:")
  })

  test("the summary opens the text and the model keeps every item for the page", () => {
    const brief = buildDailyBrief(
      input({
        notes: Array.from({ length: 10 }, (_, index) =>
          taskNote(`Task ${index}`, { dueAt: FIXED_TODAY }),
        ),
      }),
    )
    const text = renderBriefText(brief, { ...renderEn, summary: "  Ten things today.  " })
    expect(text.startsWith("Ten things today.\n\nDue today (10)")).toBe(true)
    const model = buildBriefRenderModel(brief, renderEn)
    expect(model.blocks[0].lines).toHaveLength(10)
    expect(model.emptyText).toBeNull()
  })

  test("Vietnamese reads naturally", () => {
    const brief = buildDailyBrief(
      input({
        notes: [taskNote("Nộp báo cáo", { dueAt: "2026-12-24" })],
        scheduleItems: [scheduleItem({ title: "Họp nhóm", startTime: "09:00" })],
      }),
    )
    const options = { t: vi.t, dateLocale: vi.dateLocale }
    expect(renderBriefTitle(brief, options)).toContain("Bản tin")
    const text = renderBriefText(brief, options)
    expect(text).toContain("Hôm nay (1)")
    expect(text).toContain("• 09:00 Họp nhóm")
    expect(text).toContain("Việc quá hạn (1)")
    expect(text).toContain("• Nộp báo cáo · trễ 1 ngày")
  })
})
