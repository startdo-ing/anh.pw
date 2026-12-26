import { describe, expect, test } from "bun:test"
import { createTranslator } from "../i18n"
import {
  applyNotesSettingsPatch,
  DEFAULT_NOTES_SETTINGS,
  type NotesSettingsPatch,
} from "../notes/settings/schema"
import {
  EXPIRED_REMINDER_DAY,
  lifecycleNotification,
  planLifecycleReminders,
} from "../scheduler/noteLifecycleReminders"
import { FIXED_TODAY, goal, person, renewalNote, scheduleItem } from "./fixtures"
import { collectGoalsNeedingAttention, collectOverduePeople } from "./items"
import {
  DOCUMENTS_LIST_URL,
  type DocumentNudge,
  documentInAppNotification,
  documentOutboundNotification,
  goalNotification,
  hasAnyChannel,
  nudgeDue,
  peopleNotification,
  planEventNudges,
} from "./nudges"

const en = createTranslator("en")

function settings(patch: NotesSettingsPatch = {}) {
  return applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, patch)
}

function vn(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+07:00`)
}

describe("nudge window", () => {
  test("every nudge is off until its own switch is on", () => {
    const s = DEFAULT_NOTES_SETTINGS
    expect([s.nudges.renewals, s.nudges.goals, s.nudges.events, s.nudges.people]).toEqual([
      { enabled: false },
      { enabled: false },
      { enabled: false },
      { enabled: false },
    ])
    expect(nudgeDue(vn("2026-12-25", "09:00"), s, s.nudges.goals.enabled)).toBeNull()
  })

  test("due only between the chosen time and 12 hours later, in half-hour periods", () => {
    const s = settings()
    expect(s.nudges.time).toBe("08:00")
    expect(nudgeDue(vn("2026-12-25", "07:59"), s, true)).toBeNull()
    expect(nudgeDue(vn("2026-12-25", "08:00"), s, true)).toBe("2026-12-25T01:00Z")
    expect(nudgeDue(vn("2026-12-25", "08:29"), s, true)).toBe("2026-12-25T01:00Z")
    expect(nudgeDue(vn("2026-12-25", "08:30"), s, true)).toBe("2026-12-25T01:30Z")
    expect(nudgeDue(vn("2026-12-25", "19:59"), s, true)).not.toBeNull()
    expect(nudgeDue(vn("2026-12-25", "20:00"), s, true)).toBeNull()
    expect(nudgeDue(vn("2026-12-25", "03:00"), s, true)).toBeNull()
  })

  test("with every channel off nothing can be delivered", () => {
    expect(hasAnyChannel(settings())).toBe(true)
    expect(
      hasAnyChannel(
        settings({
          notifications: { channels: { inapp: false, telegram: false, webpush: false } },
        }),
      ),
    ).toBe(false)
  })
})

describe("renewal reminders: what is due", () => {
  const notes = [
    renewalNote("In a week", "renews", "2027-01-01"),
    renewalNote("Tomorrow", "renews", "2026-12-26"),
    renewalNote("Today", "expires", FIXED_TODAY),
    renewalNote("Yesterday", "expires", "2026-12-24"),
    renewalNote("Two days ago", "expires", "2026-12-23"),
    renewalNote("In three days", "renews", "2026-12-28"),
    renewalNote("Locked", "expires", FIXED_TODAY, { space: "Vault" }),
  ]

  test("exactly N days before, on the day, and once after it has passed", () => {
    const plan = planLifecycleReminders(notes, {
      todayKey: FIXED_TODAY,
      reminderDays: [7, 1, 0],
      lockedSpaces: ["vault"],
    })
    expect(plan.map((reminder) => [reminder.item.title, reminder.daysBefore])).toEqual([
      ["Yesterday", EXPIRED_REMINDER_DAY],
      ["Today", 0],
      ["Tomorrow", 1],
      ["In a week", 7],
    ])
  })

  test("expired is its own reminder, not the same as due today", () => {
    expect(EXPIRED_REMINDER_DAY).toBe(-1)
    const plan = planLifecycleReminders(notes, { todayKey: FIXED_TODAY, reminderDays: [0] })
    const today = plan.find((reminder) => reminder.item.title === "Today")
    const yesterday = plan.find((reminder) => reminder.item.title === "Yesterday")
    expect(today?.daysBefore).toBe(0)
    expect(yesterday?.daysBefore).toBe(-1)
  })

  test("a note in a locked Space is never planned, so its title cannot be sent", () => {
    const plan = planLifecycleReminders(notes, {
      todayKey: FIXED_TODAY,
      reminderDays: [0],
      lockedSpaces: ["Vault"],
    })
    expect(plan.some((reminder) => reminder.item.title === "Locked")).toBe(false)
  })

  test("the owner's reminder days are used", () => {
    const plan = planLifecycleReminders(notes, { todayKey: FIXED_TODAY, reminderDays: [3] })
    expect(plan.map((reminder) => reminder.item.title)).toEqual(["Yesterday", "In three days"])
  })

  test("wording", () => {
    const plan = planLifecycleReminders(
      [...notes, renewalNote("Spaced", "renews", "2027-01-01", { space: "Subscriptions" })],
      { todayKey: FIXED_TODAY, reminderDays: [7, 1, 0], lockedSpaces: ["vault"] },
    )
    const titles = plan.map(
      (reminder) => lifecycleNotification(reminder, en.t, en.dateLocale).title,
    )
    expect(titles[0]).toContain("Yesterday: expires passed on")
    expect(titles[1]).toBe("Today: expires is today")
    expect(titles[2]).toBe("Tomorrow: renews tomorrow")
    expect(titles[3]).toBe("In a week: renews in 7 days")
    const spaced = lifecycleNotification(plan[4], en.t, en.dateLocale)
    expect(spaced.body).toContain("Space: Subscriptions")
    expect(spaced.url).toMatch(/^\/notes\?note=/)
    expect(spaced.kind).toBe("renewal")
  })
})

describe("event reminders: what is due", () => {
  test("uses the reminder days stored on each event", () => {
    const items = [
      scheduleItem({ title: "Today, reminds on the day", reminderDays: [1, 0] }),
      scheduleItem({ title: "Tomorrow", dateStr: "2026-12-26", reminderDays: [7, 1, 0] }),
      scheduleItem({ title: "In a week", dateStr: "2027-01-01", reminderDays: [7] }),
      scheduleItem({
        title: "In three days, no match",
        dateStr: "2026-12-28",
        reminderDays: [7, 1, 0],
      }),
      scheduleItem({ title: "No reminders", reminderDays: [] }),
      scheduleItem({ title: "Cancelled", kind: "mr", mrStatus: "cancelled", reminderDays: [0] }),
      scheduleItem({ title: "Already done", kind: "mr", mrStatus: "done", reminderDays: [0] }),
    ]
    const plan = planEventNudges(items, FIXED_TODAY)
    expect(plan.map((nudge) => [nudge.event.title, nudge.daysUntil])).toEqual([
      ["Today, reminds on the day", 0],
      ["Tomorrow", 1],
      ["In a week", 7],
    ])
    // The key names the occurrence and the distance: each is sent once.
    expect(plan[1].itemKey).toBe(`${items[1].id}:2026-12-26:1`)
  })

  test("a yearly lunar event reminds for this year's solar date", () => {
    // 15/08 lunar in 2026 is 25 September.
    const items = [
      scheduleItem({
        title: "Trung thu",
        dateStr: "2020-10-01",
        recurrence: "yearly_lunar",
        lunarMonth: 8,
        lunarDay: 15,
        reminderDays: [7],
      }),
    ]
    expect(planEventNudges(items, "2026-09-18").map((nudge) => nudge.event.dateKey)).toEqual([
      "2026-09-25",
    ])
    expect(planEventNudges(items, "2026-09-19")).toEqual([])
  })

  test("an event that already started today is not reminded about", () => {
    const items = [
      scheduleItem({ title: "Morning", startTime: "09:00", reminderDays: [0] }),
      scheduleItem({ title: "Evening", startTime: "19:00", reminderDays: [0] }),
      scheduleItem({ title: "All day", reminderDays: [0] }),
    ]
    const titles = (nowTime?: string) =>
      planEventNudges(items, FIXED_TODAY, nowTime).map((nudge) => nudge.event.title)
    expect(titles("08:00")).toEqual(["All day", "Morning", "Evening"])
    expect(titles("12:00")).toEqual(["All day", "Evening"])
  })

  test("a multi-day event reminds for its first day only", () => {
    const items = [
      scheduleItem({
        title: "Trip",
        dateStr: "2026-12-24",
        endDateStr: "2026-12-27",
        reminderDays: [0],
      }),
    ]
    expect(planEventNudges(items, FIXED_TODAY)).toEqual([])
    expect(planEventNudges(items, "2026-12-24")).toHaveLength(1)
  })
})

describe("goal and people nudges: wording", () => {
  test("one item names it, several become one digest", () => {
    const goals = collectGoalsNeedingAttention(
      [
        goal({ title: "Run 500 km", status: "at_risk" }),
        goal({ title: "Read 12 books", updatedAt: "2026-12-01T00:00:00.000Z" }),
      ],
      FIXED_TODAY,
    )
    expect(goalNotification(goals.slice(0, 1), en.t)).toMatchObject({
      kind: "goal",
      title: "Goal at risk: Run 500 km",
    })
    const digest = goalNotification(goals, en.t)
    expect(digest.title).toBe("Goals that need attention: 2")
    expect(digest.body).toContain("• Run 500 km · at risk")
    expect(digest.body).toContain("• Read 12 books · no check-in for 24 days")
    expect(digest.url).toBe("/notes?view=goals")

    const people = collectOverduePeople(
      [
        person({ name: "Minh", cadenceDays: 14, lastContactedAt: "2026-11-20T03:00:00.000Z" }),
        person({ name: "Never met", cadenceDays: 30 }),
      ],
      FIXED_TODAY,
    )
    expect(peopleNotification(people.slice(0, 1), en.t)).toMatchObject({
      kind: "people",
      title: "Time to reach out to Minh",
    })
    expect(peopleNotification(people, en.t).body).toContain("• Never met · no contact logged yet")
  })

  test("a digest of many stays short", () => {
    const people = collectOverduePeople(
      Array.from({ length: 30 }, (_, index) => person({ name: `P${index}`, cadenceDays: 7 })),
      FIXED_TODAY,
    )
    const body = peopleNotification(people, en.t).body ?? ""
    expect(body.split("\n")).toHaveLength(9)
    expect(body).toContain("and 22 more")
  })
})

describe("document reminders: wording and the privacy rule", () => {
  const vi = createTranslator("vi")
  const zh = createTranslator("zh")
  const TITLE = "Hộ chiếu của Nguyễn Văn A (số C1234567)"
  const HOLDER = "Nguyễn Văn A"

  // A full vault reminder, holder included, as `listVaultRemindersDue` returns it.
  function reminder(partial: Partial<DocumentNudge> = {}) {
    return {
      documentId: "0d7e6c7e-58a4-4b3e-9b55-2f6d0c1f7a10",
      title: TITLE,
      docType: "passport",
      holderName: HOLDER,
      expiryDateKey: "2027-01-24",
      reminderDays: [30, 7],
      daysLeft: 30,
      url: "/notes?view=money&m_tab=documents&m_doc=0d7e6c7e-58a4-4b3e-9b55-2f6d0c1f7a10",
      ...partial,
    }
  }

  test("the documents switch is off by default and has its own job period", () => {
    const morning = vn(FIXED_TODAY, "09:00")
    expect(settings().nudges.documents).toEqual({ enabled: false })
    expect(nudgeDue(morning, settings(), settings().nudges.documents.enabled)).toBeNull()
    const on = settings({ nudges: { documents: { enabled: true } } })
    expect(on.nudges.renewals.enabled).toBe(false)
    expect(nudgeDue(morning, on, on.nudges.documents.enabled)).not.toBeNull()
  })

  test("in the app: the document's title, its type and the date", () => {
    const inApp = documentInAppNotification(reminder(), en.t, en.dateLocale)
    expect(inApp).toMatchObject({
      kind: "renewal",
      title: `${TITLE} expires in 30 days`,
      channels: ["inapp"],
    })
    expect(inApp.body).toBe("Passport · Sunday, January 24")
    expect(inApp.url).toContain("m_doc=0d7e6c7e")
    // The holder's name is not needed anywhere, so it is not used at all.
    expect(inApp.body).not.toContain(HOLDER)
    expect(documentInAppNotification(reminder({ daysLeft: 1 }), en.t, en.dateLocale).title).toBe(
      `${TITLE} expires tomorrow`,
    )
    expect(documentInAppNotification(reminder({ daysLeft: 0 }), en.t, en.dateLocale).title).toBe(
      `${TITLE} expires today`,
    )
  })

  test("Telegram and web push: only the type and the days left", () => {
    const out = documentOutboundNotification(reminder(), en.t)
    expect(out).toEqual({
      kind: "renewal",
      title: "Passport expires in 30 days",
      body: "Open the app to see which document it is.",
      url: DOCUMENTS_LIST_URL,
      channels: ["telegram", "webpush"],
    })
    expect(documentOutboundNotification(reminder({ daysLeft: 1 }), vi.t).title).toBe(
      "Hộ chiếu sẽ hết hạn vào ngày mai",
    )
    expect(documentOutboundNotification(reminder({ daysLeft: 0 }), vi.t).title).toBe(
      "Hộ chiếu hết hạn hôm nay",
    )
    expect(documentOutboundNotification(reminder({ daysLeft: 7 }), vi.t).title).toBe(
      "Hộ chiếu sẽ hết hạn sau 7 ngày",
    )
    expect(documentOutboundNotification(reminder({ daysLeft: 7 }), zh.t).title).toBe(
      "护照将在 7 天后到期",
    )
    // A type the app does not know is called a document, not printed as it is.
    expect(documentOutboundNotification(reminder({ docType: "other" }), en.t).title).toBe(
      "Document expires in 30 days",
    )
  })

  test("nothing that leaves the app can carry the title, the holder or the document id", () => {
    for (const translator of [en, vi, zh]) {
      for (const daysLeft of [0, 1, 7, 30]) {
        for (const docType of ["passport", "id", "insurance", "warranty", "contract", "other"]) {
          const sent = JSON.stringify(
            documentOutboundNotification(reminder({ daysLeft, docType }), translator.t),
          )
          expect(sent).not.toContain("Nguyễn")
          expect(sent).not.toContain("C1234567")
          expect(sent).not.toContain("0d7e6c7e")
          expect(sent).not.toContain("2027")
        }
      }
    }
  })
})
