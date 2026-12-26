import { describe, expect, test } from "bun:test"
import { createTranslator } from "../i18n"
import { buildDailyBrief, type DailyBriefInput } from "./brief"
import {
  ALL_SECTIONS,
  FIXED_NOW,
  FIXED_TODAY,
  goal,
  habit,
  note,
  person,
  renewalNote,
  scheduleItem,
  taskNote,
  vaultDocument,
} from "./fixtures"
import { noteTitle, taskTitle } from "./items"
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

describe("habits in the daily brief", () => {
  const run = habit({
    name: "Run",
    streak: { current: 5, best: 9, unit: "day" },
    today: { count: 0, target: 1, done: false, due: true, weekDone: 3, weekTarget: 7 },
  })
  const read = habit({
    name: "Read",
    streak: { current: 12, best: 12, unit: "day" },
    today: { count: 1, target: 1, done: true, due: true, weekDone: 5, weekTarget: 7 },
  })
  const water = habit({
    name: "Water",
    dailyTarget: 8,
    today: { count: 3, target: 8, done: false, due: true, weekDone: 0, weekTarget: 7 },
  })
  const gym = habit({
    name: "Gym",
    cadence: "weekly",
    streak: { current: 2, best: 4, unit: "week" },
    today: { count: 0, target: 1, done: false, due: true, weekDone: 1, weekTarget: 3 },
  })
  const restDay = habit({
    name: "Rest day",
    cadence: "weekdays",
    weekdays: [1],
    today: { count: 0, target: 1, done: false, due: false, weekDone: 1, weekTarget: 1 },
  })
  const archived = habit({ name: "Old habit", archived: true, archivedDateKey: "2026-12-20" })

  test("due habits with done / not done and streak; open ones first", () => {
    const brief = buildDailyBrief(input({ habits: [read, run, water, gym, restDay, archived] }))
    const items = brief.sections.habits?.items ?? []
    expect(items.map((item) => [item.name, item.done])).toEqual([
      ["Run", false],
      ["Water", false],
      ["Gym", false],
      ["Read", true],
    ])
    expect(items[0]).toMatchObject({ streak: 5, streakUnit: "day", count: 0, target: 1 })
    expect(items[0].url).toBe(`/notes?view=habits&m_habit=${run.id}`)
    expect(brief.isEmpty).toBe(false)

    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("Habits today (4)")
    expect(text).toContain("• Run · not yet · 5-day streak")
    expect(text).toContain("• Water · 3/8")
    expect(text).toContain("• Gym · not yet · this week 1/3 · 2-week streak")
    expect(text).toContain("• Read · done · 12-day streak")
    expect(text).not.toContain("Rest day")
    expect(text).not.toContain("Old habit")

    const model = buildBriefRenderModel(brief, renderEn)
    const block = model.blocks.find((entry) => entry.id === "habits_today")
    expect(block?.lines.map((line) => line.badge?.tone)).toEqual([
      "neutral",
      "neutral",
      "neutral",
      "good",
    ])
    expect(renderBriefHtml(brief, renderEn)).toContain('<section data-block="habits_today">')
  })

  test("Habits switched off: no section, whatever the brief switch says", () => {
    for (const habits of [null, undefined]) {
      const brief = buildDailyBrief(input({ habits }))
      expect(brief.sections.habits).toBeUndefined()
      expect(brief.isEmpty).toBe(true)
      expect(renderBriefText(brief, renderEn)).toBe("Nothing needs you today.")
    }
  })

  test("the brief's own switch hides the section", () => {
    const brief = buildDailyBrief(
      input({ habits: [run], sections: { ...ALL_SECTIONS, habits: false } }),
    )
    expect(brief.sections.habits).toBeUndefined()
    expect(brief.isEmpty).toBe(true)
  })

  test("no habit is due: the section stays hidden", () => {
    const brief = buildDailyBrief(input({ habits: [restDay, archived] }))
    expect(brief.sections.habits).toEqual({ items: [], total: 0 })
    expect(brief.isEmpty).toBe(true)
    expect(buildBriefRenderModel(brief, renderEn).blocks).toEqual([])
  })

  test("Vietnamese reads naturally", () => {
    const brief = buildDailyBrief(input({ habits: [run, read] }))
    const text = renderBriefText(brief, { t: vi.t, dateLocale: vi.dateLocale })
    expect(text).toContain("Thói quen hôm nay (2)")
    expect(text).toContain("• Run · chưa làm · chuỗi 5 ngày")
    expect(text).toContain("• Read · đã làm · chuỗi 12 ngày")
  })
})

describe("vault documents in the daily brief", () => {
  const passport = vaultDocument({
    title: "Passport of Nguyen Van A",
    docType: "passport",
    expiryDateKey: "2027-01-04",
  })
  const insurance = vaultDocument({
    title: "Health policy 2026",
    docType: "insurance",
    expiryDateKey: "2026-12-22",
  })
  const farAway = vaultDocument({ title: "Driving licence", expiryDateKey: "2027-06-01" })
  const longGone = vaultDocument({ title: "Old warranty", expiryDateKey: "2026-12-01" })
  const misc = vaultDocument({ title: "Lease", docType: "other", expiryDateKey: "2026-12-26" })

  test("inside the look-ahead and recently expired, soonest first", () => {
    const brief = buildDailyBrief(
      input({ documents: [farAway, passport, longGone, insurance], renewalDays: 14 }),
    )
    const documents = brief.sections.documents
    expect(documents?.withinDays).toBe(14)
    expect(documents?.items.map((item) => [item.title, item.docType, item.daysLeft])).toEqual([
      ["Health policy 2026", "insurance", -3],
      ["Passport of Nguyen Van A", "passport", 10],
    ])
    expect(brief.isEmpty).toBe(false)
    // Only what the page shows is stored: nothing else about the document.
    expect(Object.keys(documents?.items[0] ?? {}).sort()).toEqual([
      "dateKey",
      "daysLeft",
      "docType",
      "documentId",
      "title",
      "url",
    ])
  })

  test("shown with the renewals, by date, and marked as documents", () => {
    const brief = buildDailyBrief(
      input({
        documents: [passport, misc],
        notes: [renewalNote("Domain", "renews", "2026-12-30")],
      }),
    )
    const model = buildBriefRenderModel(brief, renderEn)
    expect(model.blocks.map((entry) => entry.id)).toEqual(["renewals"])
    const [block] = model.blocks
    expect(block.total).toBe(3)
    expect(block.lines.map((line) => [line.title, line.meta])).toEqual([
      ["Lease", ["Document", "12/26"]],
      ["Domain", ["renews", "12/30"]],
      ["Passport of Nguyen Van A", ["Document", "Passport", "1/4"]],
    ])
    expect(block.lines[0].badge).toEqual({ text: "tomorrow", tone: "accent" })
    expect(block.lines[2].url).toBe(passport.url)
  })

  test("text and HTML leave the app: they name the type, never the title", () => {
    const brief = buildDailyBrief(input({ documents: [passport, insurance, misc] }))
    const text = renderBriefText(brief, renderEn)
    expect(text).toContain("Renewals and expiries (3)")
    expect(text).toContain("• Insurance · 3 days ago · Document · 12/22")
    expect(text).toContain("• Document · tomorrow · 12/26")
    expect(text).toContain("• Passport · in 10 days · Document · 1/4")
    const html = renderBriefHtml(brief, renderEn)
    expect(html).toContain(">Passport</a>")
    for (const rendering of [text, html, renderBriefText(brief, { ...renderEn, summary: "Hi" })]) {
      expect(rendering).not.toContain("Nguyen")
      expect(rendering).not.toContain("Health policy")
      expect(rendering).not.toContain("Lease")
    }
    // Asked for explicitly (an in-app rendering), the title is there.
    expect(renderBriefText(brief, { ...renderEn, redactDocuments: false })).toContain(
      "• Passport of Nguyen Van A · in 10 days · Document · Passport · 1/4",
    )
    const viText = renderBriefText(brief, { t: vi.t, dateLocale: vi.dateLocale })
    expect(viText).toContain("• Hộ chiếu · còn 10 ngày · Giấy tờ · 4/1")
  })

  test("no documents: nothing is added, the renewals stay as they were", () => {
    const withNote = input({ notes: [renewalNote("Domain", "renews", "2026-12-30")] })
    const brief = buildDailyBrief(withNote)
    expect(brief.sections.documents).toEqual({ items: [], total: 0, withinDays: 14 })
    expect(renderBriefText(brief, renderEn)).toBe(
      "Renewals and expiries (1)\n• Domain · in 5 days · renews · 12/30",
    )
    expect(buildDailyBrief(input()).isEmpty).toBe(true)
  })

  test("each switch works on its own", () => {
    const sources = {
      documents: [passport],
      notes: [renewalNote("Domain", "renews", "2026-12-30")],
    }
    const onlyDocuments = buildDailyBrief(
      input({ ...sources, sections: { ...ALL_SECTIONS, renewals: false } }),
    )
    expect(onlyDocuments.sections.renewals).toBeUndefined()
    expect(renderBriefText(onlyDocuments, renderEn)).toBe(
      "Renewals and expiries (1)\n• Passport · in 10 days · Document · 1/4",
    )
    const onlyRenewals = buildDailyBrief(
      input({ ...sources, sections: { ...ALL_SECTIONS, documents: false } }),
    )
    expect(onlyRenewals.sections.documents).toBeUndefined()
    expect(JSON.stringify(onlyRenewals)).not.toContain("Nguyen")
    expect(renderBriefText(onlyRenewals, renderEn)).toContain("Renewals and expiries (1)")
  })

  test("a locked Space stays out when habits and documents are in the brief", () => {
    const brief = buildDailyBrief(
      input({
        lockedSpaces: ["Private"],
        notes: [
          taskNote("Secret task", { dueAt: FIXED_TODAY }, { space: "private" }),
          renewalNote("Secret contract", "expires", "2026-12-28", { space: "Private" }),
          renewalNote("Domain", "renews", "2026-12-30", { space: "Work" }),
        ],
        documents: [passport],
        habits: [habit({ name: "Run" })],
      }),
    )
    expect(brief.sections.renewals?.items.map((item) => item.title)).toEqual(["Domain"])
    expect(brief.sections.documents?.total).toBe(1)
    expect(brief.sections.habits?.total).toBe(1)
    const everything =
      JSON.stringify(brief) +
      renderBriefText(brief, renderEn) +
      renderBriefHtml(brief, renderEn) +
      JSON.stringify(buildBriefRenderModel(brief, renderEn))
    expect(everything).not.toContain("Secret")
  })
})

describe("rendering", () => {
  test("task titles drop the hashtags that trail them", () => {
    expect(taskTitle("- [ ] Buy gifts #todo #xmas")).toBe("Buy gifts")
    expect(taskTitle("Fix issue #42 in the parser")).toBe("Fix issue #42 in the parser")
    expect(taskTitle("#todo")).toBe("#todo")
    const brief = buildDailyBrief(
      input({
        notes: [
          taskNote("Mua quà Giáng sinh #việc-nhà #todo", { dueAt: FIXED_TODAY }),
          taskNote("Renew visa #admin", { dueAt: "2026-12-20" }),
        ],
      }),
    )
    expect(brief.sections.tasks?.today.items[0].title).toBe("Mua quà Giáng sinh")
    expect(brief.sections.tasks?.overdue.items[0].title).toBe("Renew visa")
    expect(renderBriefText(brief, renderEn)).not.toContain("#")
  })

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
