import { describe, expect, test } from "bun:test"
import {
  applyNotesSettingsPatch,
  DEFAULT_JOURNAL_REWRITE_PROMPT,
  DEFAULT_NOTES_SETTINGS,
  deepMergeSettings,
  enabledChannels,
  NOTES_SETTINGS_KEYS,
  parseNotesSettings,
} from "./schema"

describe("notes settings parser", () => {
  test("defaults are safe: nothing proactive or private is on", () => {
    const d = DEFAULT_NOTES_SETTINGS
    expect(d.ai).toEqual({
      allowPrivate: false,
      confirmWrites: true,
      memoryEnabled: true,
      journalRewritePrompt: DEFAULT_JOURNAL_REWRITE_PROMPT,
    })
    expect(d.notifications.channels).toEqual({ inapp: true, telegram: false, webpush: false })
    expect(d.notifications.quietHours.enabled).toBe(false)
    expect(d.brief).toMatchObject({
      enabled: false,
      time: "07:00",
      days: [1, 2, 3, 4, 5, 6, 7],
      graceMinutes: 240,
      useAi: false,
    })
    expect(Object.values(d.brief.sections).every(Boolean)).toBe(true)
    expect(d.weeklyReview).toEqual({ enabled: false, day: 7, time: "18:00", useAi: false })
    expect(d.nudges.renewalDays).toEqual([7, 1, 0])
    for (const key of ["renewals", "goals", "events", "people"] as const) {
      expect(d.nudges[key]).toEqual({ enabled: false })
    }
    expect(d.inbox).toEqual({ enabled: true, autoTriage: false })
    expect(d.capture).toEqual({
      telegramToInbox: true,
      voice: true,
      ocr: false,
      emailAllowedSenders: [],
    })
    expect(d.habits).toEqual({ enabled: true })
    expect(d.money).toEqual({ defaultCurrency: "VND" })
    expect(d.sync.enabled).toBe(false)
    expect(d.automations).toEqual({ enabled: false })
    expect(d.offline).toEqual({ enabled: true })
  })

  test("never throws and falls back to defaults on garbage", () => {
    for (const garbage of [null, undefined, 42, "x", [], { ai: "no" }, { brief: [1, 2] }]) {
      expect(parseNotesSettings(garbage)).toEqual(DEFAULT_NOTES_SETTINGS)
    }
  })

  test("parsing is idempotent and covers every section", () => {
    const once = parseNotesSettings({ brief: { enabled: true, time: "06:30" } })
    expect(parseNotesSettings(once)).toEqual(once)
    expect(Object.keys(once).sort()).toEqual([...NOTES_SETTINGS_KEYS].sort())
  })

  test("validates, clamps and drops unknown keys", () => {
    const parsed = parseNotesSettings({
      ai: { allowPrivate: "yes", confirmWrites: false, secret: "x" },
      brief: {
        enabled: true,
        time: "25:99",
        days: [7, 7, 0, 3, "2", 9, 1.5],
        graceMinutes: 99_999,
        sections: { events: false, bogus: true },
        channels: { telegram: false },
      },
      weeklyReview: { day: 12, time: "9:00" },
      nudges: { renewals: { enabled: true, extra: 1 }, renewalDays: [0, 30, 30, -1, 400] },
      money: { defaultCurrency: " usd " },
      unknownSection: { enabled: true },
    }) as unknown as Record<string, Record<string, unknown>>

    expect(parsed.ai).toEqual({
      allowPrivate: false,
      confirmWrites: false,
      memoryEnabled: true,
      journalRewritePrompt: DEFAULT_JOURNAL_REWRITE_PROMPT,
    })
    expect(parsed.brief.time).toBe("07:00")
    expect(parsed.brief.days).toEqual([3, 7])
    expect(parsed.brief.graceMinutes).toBe(720)
    expect(parsed.brief.sections).toEqual({
      events: false,
      tasks: true,
      renewals: true,
      goals: true,
      people: true,
      birthdays: true,
      habits: true,
      documents: true,
    })
    expect(parsed.brief.channels).toEqual({ inapp: true, telegram: false, webpush: true })
    expect(parsed.weeklyReview).toMatchObject({ day: 7, time: "18:00" })
    expect(parsed.nudges.renewals).toEqual({ enabled: true })
    expect(parsed.nudges.renewalDays).toEqual([30, 0])
    expect(parsed.money).toEqual({ defaultCurrency: "USD" })
    expect("unknownSection" in parsed).toBe(false)
  })

  test("a bad currency or an empty day list falls back", () => {
    expect(
      parseNotesSettings({ money: { defaultCurrency: "dollars" } }).money.defaultCurrency,
    ).toBe("VND")
    expect(parseNotesSettings({ brief: { days: [] } }).brief.days).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  test("journalRewritePrompt trims, clamps, and falls back to default when blank", () => {
    expect(
      parseNotesSettings({ ai: { journalRewritePrompt: "  Keep it punchy.  " } }).ai
        .journalRewritePrompt,
    ).toBe("Keep it punchy.")
    expect(
      parseNotesSettings({ ai: { journalRewritePrompt: "   " } }).ai.journalRewritePrompt,
    ).toBe(DEFAULT_JOURNAL_REWRITE_PROMPT)
    expect(
      parseNotesSettings({ ai: { journalRewritePrompt: "a".repeat(5000) } }).ai.journalRewritePrompt
        .length,
    ).toBe(4000)
  })
})

describe("notes settings patches", () => {
  test("deep-merges objects, replaces arrays, keeps the rest", () => {
    const next = applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, {
      brief: { enabled: true, days: [1, 2, 3, 4, 5], sections: { birthdays: false } },
      notifications: { channels: { telegram: true } },
    })
    expect(next.brief.enabled).toBe(true)
    expect(next.brief.time).toBe("07:00")
    expect(next.brief.days).toEqual([1, 2, 3, 4, 5])
    expect(next.brief.sections.birthdays).toBe(false)
    expect(next.brief.sections.events).toBe(true)
    expect(next.notifications.channels).toEqual({ inapp: true, telegram: true, webpush: false })
    expect(next.ai).toEqual(DEFAULT_NOTES_SETTINGS.ai)
    // The input is not mutated.
    expect(DEFAULT_NOTES_SETTINGS.brief.enabled).toBe(false)
  })

  test("ignores prototype-polluting keys and non-object patches", () => {
    const patch = JSON.parse('{"__proto__":{"polluted":true},"ai":{"allowPrivate":true}}')
    const next = applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, patch)
    expect(next.ai.allowPrivate).toBe(true)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, "nope")).toEqual(DEFAULT_NOTES_SETTINGS)
    expect(deepMergeSettings({ a: { b: 1, c: 2 } }, { a: { b: 5 } })).toEqual({ a: { b: 5, c: 2 } })
  })

  test("enabledChannels lists the channels that are on, in a stable order", () => {
    expect(enabledChannels({ inapp: true, telegram: false, webpush: true })).toEqual([
      "inapp",
      "webpush",
    ])
  })
})
