import { describe, expect, test } from "bun:test"
import { describeRun, describeStep, type StepTranslator } from "./describe"
import { createRunCaps, isAutomationWrite, runAsAutomation } from "./guards"
import { emitNoteEvent, whenAutomationsIdle } from "./hook"
import { matchesCondition, matchesRule, noteFacts, type RuleNote } from "./match"
import {
  type AutomationAction,
  type AutomationCondition,
  normalizeRuleTag,
  RULE_MAX_ACTIONS,
  RULE_MAX_CONDITIONS,
  STARTER_RULES,
  sanitizeAction,
  sanitizeCondition,
  validateRuleInput,
} from "./model"
import { fillTemplate, planRule } from "./plan"

const TODAY = "2026-12-25"
const context = { todayKey: TODAY }

function note(patch: Partial<RuleNote> & { metadata?: Record<string, unknown> } = {}): RuleNote {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    content: "Netflix\n\nGói gia đình, xem https://netflix.com/account #subscription",
    space: "Money",
    metadata: {
      tags: ["subscription", "Video"],
      custom: { renewsOn: "2027-01-03", Price: 260000, autoRenew: true, empty: "" },
      customTypes: { renewsOn: "date" },
    },
    updatedAt: new Date("2026-12-25T02:00:00Z"),
    ...patch,
  }
}

const matches = (condition: AutomationCondition, target: RuleNote = note()) =>
  matchesCondition(condition, noteFacts(target), context)

/** Stands in for the catalogue: shows the key and the values. */
const t: StepTranslator = (key, vars) =>
  `${key.replace("automations.", "")}${vars ? `(${Object.values(vars).join("|")})` : ""}`

describe("rule validation", () => {
  const good = {
    name: "  Renewal   event ",
    enabled: true,
    trigger: "note.updated",
    conditions: [{ type: "has_tag", tag: "#Subscription" }],
    actions: [{ type: "create_event", key: "renewsOn", title: "", yearly: false }],
  }

  test("accepts a complete rule and normalises it", () => {
    const result = validateRuleInput(good)
    expect(result).toEqual({
      ok: true,
      rule: {
        name: "Renewal event",
        enabled: true,
        trigger: "note.updated",
        conditions: [{ type: "has_tag", tag: "subscription" }],
        actions: [{ type: "create_event", key: "renewsOn", title: "{title}", yearly: false }],
      },
    })
  })

  test("says what is wrong instead of dropping it", () => {
    const code = (patch: Record<string, unknown>) => {
      const result = validateRuleInput({ ...good, ...patch })
      return result.ok ? "ok" : result.code
    }
    expect(code({ name: "   " })).toBe("name")
    expect(code({ trigger: "note.deleted" })).toBe("trigger")
    expect(code({ conditions: [{ type: "has_tag", tag: " " }] })).toBe("conditions")
    expect(code({ conditions: [{ type: "run_script", code: "rm -rf /" }] })).toBe("conditions")
    expect(code({ actions: [] })).toBe("actions")
    expect(code({ actions: [{ type: "set_property", key: "status" }] })).toBe("actions")
    expect(code({ actions: [{ type: "http_post", url: "https://evil.example" }] })).toBe("actions")
    expect(code({ actions: [{ type: "ask_ai", prompt: "do things" }] })).toBe("actions")
    expect(
      code({
        conditions: Array.from({ length: RULE_MAX_CONDITIONS + 1 }, () => ({ type: "is_task" })),
      }),
    ).toBe("conditions")
    expect(
      code({
        actions: Array.from({ length: RULE_MAX_ACTIONS + 1 }, () => ({
          type: "notify",
          message: "x",
        })),
      }),
    ).toBe("actions")
    expect(code({ trigger: "schedule.daily", conditions: [] })).toBe("conditions")
    expect(validateRuleInput(null).ok).toBe(false)
    expect(validateRuleInput("rule").ok).toBe(false)
  })

  test("a rule is off unless enabled is exactly true", () => {
    const result = validateRuleInput({ ...good, enabled: "yes" })
    expect(result.ok && result.rule.enabled).toBe(false)
  })

  test("cleans every field of a condition and an action", () => {
    expect(normalizeRuleTag(" ##Sub scription, ")).toBe("subscription")
    expect(sanitizeCondition({ type: "date_within", key: " renewsOn ", days: "7" })).toEqual({
      type: "date_within",
      key: "renewsOn",
      days: 7,
    })
    expect(sanitizeCondition({ type: "date_within", key: "renewsOn", days: -3 })).toEqual({
      type: "date_within",
      key: "renewsOn",
      days: 0,
    })
    expect(sanitizeCondition({ type: "date_within", key: "renewsOn" })).toBeNull()
    expect(sanitizeAction({ type: "add_tags", tags: "#a, b  #a" })).toEqual({
      type: "add_tags",
      tags: ["a", "b"],
    })
    expect(
      sanitizeAction({ type: "make_task", due: { mode: "fixed", date: "2026-02-31" } }),
    ).toEqual({
      type: "make_task",
      due: { mode: "none" },
    })
    expect(sanitizeAction({ type: "make_task", due: { mode: "relative", days: 7.4 } })).toEqual({
      type: "make_task",
      due: { mode: "relative", days: 7 },
    })
    expect(sanitizeAction({ type: "notify", message: "line one\nline two\u0007" })).toEqual({
      type: "notify",
      message: "line one line two",
    })
    expect(
      sanitizeAction({ type: "set_property", key: "k", value: "x".repeat(500) }),
    ).toMatchObject({
      value: "x".repeat(200),
    })
  })

  test("the three starters are valid and switched off", () => {
    expect(STARTER_RULES.map((starter) => starter.key)).toEqual([
      "renewal-event",
      "link-to-reading",
      "task-due-week",
    ])
    for (const starter of STARTER_RULES) {
      const built = starter.build({ name: "Tên", eventTitle: "Gia hạn: {title}", space: "Việc" })
      const result = validateRuleInput(built)
      expect(result.ok).toBe(true)
      expect(built.enabled).toBe(false)
    }
  })
})

describe("matching", () => {
  test("tags, Spaces and text, without regard to case", () => {
    expect(matches({ type: "has_tag", tag: "subscription" })).toBe(true)
    expect(matches({ type: "has_tag", tag: "video" })).toBe(true)
    expect(matches({ type: "has_tag", tag: "sub" })).toBe(false)
    expect(matches({ type: "in_space", space: " money " })).toBe(true)
    expect(matches({ type: "in_space", space: "Reading" })).toBe(false)
    expect(matches({ type: "no_space" })).toBe(false)
    expect(matches({ type: "no_space" }, note({ space: null }))).toBe(true)
    expect(matches({ type: "no_space" }, note({ space: "  " }))).toBe(true)
    expect(matches({ type: "content_contains", text: "GÓI GIA ĐÌNH" })).toBe(true)
    expect(matches({ type: "content_contains", text: "hbo" })).toBe(false)
  })

  test("links in the text, in the link list or as the capture source", () => {
    expect(matches({ type: "has_link" })).toBe(true)
    expect(matches({ type: "has_link" }, note({ content: "no address here", metadata: {} }))).toBe(
      false,
    )
    expect(
      matches(
        { type: "has_link" },
        note({ content: "saved", metadata: { links: [{ url: "https://example.com" }] } }),
      ),
    ).toBe(true)
    expect(
      matches(
        { type: "has_link" },
        note({
          content: "clip",
          metadata: { source: { kind: "clipper", url: "https://example.com/a" } },
        }),
      ),
    ).toBe(true)
  })

  test("properties: present, equal, and dates within a number of days", () => {
    expect(matches({ type: "has_property", key: "RENEWSON" })).toBe(true)
    expect(matches({ type: "has_property", key: "empty" })).toBe(false)
    expect(matches({ type: "has_property", key: "missing" })).toBe(false)
    expect(matches({ type: "property_equals", key: "price", value: "260000" })).toBe(true)
    expect(matches({ type: "property_equals", key: "autoRenew", value: "TRUE" })).toBe(true)
    expect(matches({ type: "property_equals", key: "price", value: "1" })).toBe(false)

    // 3 January is nine days after 25 December.
    expect(matches({ type: "date_within", key: "renewsOn", days: 9 })).toBe(true)
    expect(matches({ type: "date_within", key: "renewsOn", days: 8 })).toBe(false)
    const on = (value: unknown) => note({ metadata: { custom: { renewsOn: value } } })
    expect(matches({ type: "date_within", key: "renewsOn", days: 0 }, on(TODAY))).toBe(true)
    expect(matches({ type: "date_within", key: "renewsOn", days: 30 }, on("2026-12-24"))).toBe(
      false,
    )
    expect(
      matches({ type: "date_within", key: "renewsOn", days: 30 }, on("2026-12-30T09:00:00+07:00")),
    ).toBe(true)
    expect(matches({ type: "date_within", key: "renewsOn", days: 30 }, on("next week"))).toBe(false)
    expect(matches({ type: "date_within", key: "renewsOn", days: 400 }, on("2027-02-30"))).toBe(
      false,
    )
  })

  test("tasks, with and without a due date", () => {
    const checklist = note({ content: "- [ ] gọi điện", metadata: {} })
    const explicit = note({
      content: "Gọi điện",
      metadata: { task: { enabled: true, status: "todo" } },
    })
    const due = note({
      content: "Gọi điện",
      metadata: { task: { enabled: true, status: "todo", dueAt: "2026-12-31" } },
    })
    expect(matches({ type: "is_task" })).toBe(false)
    for (const task of [checklist, explicit, due])
      expect(matches({ type: "is_task" }, task)).toBe(true)
    expect(matches({ type: "task_no_due" }, checklist)).toBe(true)
    expect(matches({ type: "task_no_due" }, explicit)).toBe(true)
    expect(matches({ type: "task_no_due" }, due)).toBe(false)
    expect(matches({ type: "task_no_due" })).toBe(false)
  })

  test("all conditions must hold; none means every note", () => {
    const facts = noteFacts(note())
    expect(matchesRule([], facts, context)).toBe(true)
    expect(
      matchesRule(
        [
          { type: "has_tag", tag: "subscription" },
          { type: "has_property", key: "renewsOn" },
        ],
        facts,
        context,
      ),
    ).toBe(true)
    expect(
      matchesRule(
        [
          { type: "has_tag", tag: "subscription" },
          { type: "in_space", space: "Reading" },
        ],
        facts,
        context,
      ),
    ).toBe(false)
  })

  test("a note waiting in the Inbox never matches", () => {
    const waiting = noteFacts(note({ metadata: { inbox: true, tags: ["subscription"] } }))
    expect(matchesRule([], waiting, context)).toBe(false)
    expect(matchesRule([{ type: "has_tag", tag: "subscription" }], waiting, context)).toBe(false)
    const filed = noteFacts(note({ metadata: { inbox: false, tags: ["subscription"] } }))
    expect(matchesRule([{ type: "has_tag", tag: "subscription" }], filed, context)).toBe(true)
  })

  test("odd metadata is harmless", () => {
    for (const metadata of [
      null,
      undefined,
      "text",
      7,
      [],
      { tags: "x", custom: [1], task: "no" },
    ]) {
      const facts = noteFacts(note({ metadata: metadata as never }))
      expect(facts.tags).toEqual([])
      expect(facts.custom).toEqual({})
      expect(matchesRule([{ type: "has_tag", tag: "a" }], facts, context)).toBe(false)
    }
  })
})

describe("planning", () => {
  const plan = (actions: AutomationAction[], target: RuleNote = note(), links = {}) =>
    planRule(actions, noteFacts(target), { ...context, links })

  test("changes to the note are merged into one patch", () => {
    const result = plan([
      { type: "set_property", key: "status", value: "active" },
      { type: "add_tags", tags: ["subscription", "money"] },
      { type: "move_to_space", space: "Subscriptions" },
    ])
    expect(result.changes).toBe(true)
    expect(result.steps.map((step) => [step.type, step.noop])).toEqual([
      ["set_property", false],
      ["add_tags", false],
      ["move_to_space", false],
    ])
    expect(result.notePatch).toEqual({
      space: "Subscriptions",
      tags: ["subscription", "video", "money"],
      metadata: {
        custom: {
          renewsOn: "2027-01-03",
          Price: 260000,
          autoRenew: true,
          empty: "",
          status: "active",
        },
        customTypes: { renewsOn: "date", status: "text" },
      },
    })
    // Only the tag that is new is listed.
    expect(result.steps[1]).toMatchObject({ tags: ["money"] })
  })

  test("what is already so changes nothing", () => {
    const result = plan([
      { type: "set_property", key: "RENEWSON", value: "2027-01-03" },
      { type: "add_tags", tags: ["video"] },
      { type: "move_to_space", space: "money" },
    ])
    expect(result.changes).toBe(false)
    expect(result.notePatch).toBeNull()
    expect(result.steps.every((step) => step.noop)).toBe(true)
  })

  test("an existing property keeps its own spelling; a date value gets the date type", () => {
    const result = plan([
      { type: "set_property", key: "price", value: "300000" },
      { type: "set_property", key: "reviewOn", value: "2027-06-01" },
    ])
    const metadata = result.notePatch?.metadata as {
      custom: Record<string, unknown>
      customTypes: Record<string, string>
    }
    expect(metadata.custom.Price).toBe("300000")
    expect("price" in metadata.custom).toBe(false)
    expect(metadata.customTypes.reviewOn).toBe("date")
  })

  test("make a task: relative and fixed due dates, never over an existing one", () => {
    const plain = note({ content: "Gia hạn tên miền", metadata: {} })
    const relative = plan([{ type: "make_task", due: { mode: "relative", days: 7 } }], plain)
    expect(relative.notePatch).toEqual({
      metadata: { task: { enabled: true, status: "todo", dueAt: "2027-01-01", dueHasTime: false } },
    })
    expect(relative.steps[0]).toMatchObject({ due: "2027-01-01", noop: false })

    const fixed = plan([{ type: "make_task", due: { mode: "fixed", date: "2027-03-01" } }], plain)
    expect(fixed.notePatch?.metadata).toMatchObject({ task: { dueAt: "2027-03-01" } })

    const bare = plan([{ type: "make_task", due: { mode: "none" } }], plain)
    expect(bare.notePatch).toEqual({ metadata: { task: { enabled: true, status: "todo" } } })

    const withDue = note({
      content: "x",
      metadata: { task: { enabled: true, status: "in_progress", dueAt: "2026-12-31" } },
    })
    const kept = plan([{ type: "make_task", due: { mode: "relative", days: 7 } }], withDue)
    expect(kept.changes).toBe(false)
    expect(kept.notePatch).toBeNull()

    // A checklist note without task details gets them, and keeps nothing it did not have.
    const checklist = note({ content: "- [ ] việc", metadata: {} })
    const fromChecklist = plan(
      [{ type: "make_task", due: { mode: "relative", days: 7 } }],
      checklist,
    )
    expect(fromChecklist.steps[0]).toMatchObject({ due: "2027-01-01", noop: false })

    // An in-progress task without a due date keeps its status.
    const started = note({
      content: "x",
      metadata: { task: { enabled: true, status: "in_progress" } },
    })
    const due = plan([{ type: "make_task", due: { mode: "relative", days: 1 } }], started)
    expect(due.notePatch?.metadata).toMatchObject({ task: { status: "in_progress" } })
  })

  test("an event from a date property: create, keep, move, or skip", () => {
    const action: AutomationAction = {
      type: "create_event",
      key: "renewsOn",
      title: "Gia hạn: {title}",
      yearly: false,
    }
    const created = plan([action])
    expect(created.steps[0]).toMatchObject({
      mode: "create",
      title: "Gia hạn: Netflix",
      dateStr: "2027-01-03",
      noop: false,
    })
    // An event does not change the note itself.
    expect(created.notePatch).toBeNull()
    expect(created.changes).toBe(true)

    const linked = { renewson: { scheduleItemId: "item-1", dateStr: "2027-01-03" } }
    const kept = plan([action], note(), linked)
    expect(kept.steps[0]).toMatchObject({ mode: "keep", noop: true })
    expect(kept.changes).toBe(false)

    const moved = plan([action], note(), {
      renewson: { scheduleItemId: "item-1", dateStr: "2026-01-03" },
    })
    expect(moved.steps[0]).toMatchObject({ mode: "move", scheduleItemId: "item-1", noop: false })

    // An event the owner removed is not made again for the same date.
    const removed = plan([action], note(), {
      renewson: { scheduleItemId: null, dateStr: "2027-01-03" },
    })
    expect(removed.steps[0]).toMatchObject({ mode: "keep", noop: true })

    const noDate = plan([action], note({ metadata: { custom: { renewsOn: "soon" } } }))
    expect(noDate.steps[0]).toMatchObject({ mode: "skip", dateStr: null, noop: true })
    expect(noDate.changes).toBe(false)
  })

  test("later actions see what earlier ones did", () => {
    const result = plan(
      [
        { type: "set_property", key: "reviewOn", value: "2027-02-01" },
        { type: "create_event", key: "reviewOn", title: "Review {title}", yearly: true },
        { type: "add_tags", tags: ["reviewed"] },
        { type: "add_tags", tags: ["reviewed"] },
      ],
      note(),
    )
    expect(result.steps[1]).toMatchObject({ mode: "create", dateStr: "2027-02-01", yearly: true })
    expect(result.steps[2]).toMatchObject({ noop: false })
    expect(result.steps[3]).toMatchObject({ noop: true })
  })

  test("a notification always counts as a change and carries the note's title", () => {
    const result = plan([{ type: "notify", message: "Sắp gia hạn: {title}" }])
    expect(result.steps[0]).toEqual({
      type: "notify",
      message: "Sắp gia hạn: Netflix",
      noop: false,
    })
    expect(result.changes).toBe(true)
    expect(result.notePatch).toBeNull()
  })

  test("templates are capped and never left empty", () => {
    expect(fillTemplate("{title}", "")).toBe("…")
    expect(fillTemplate("A {title} B {title}", "x")).toBe("A x B x")
    expect(fillTemplate("{title}", "long ".repeat(100)).length).toBeLessThanOrEqual(160)
  })
})

describe("describing a plan", () => {
  test("one line per step; only real changes go in the summary", () => {
    const steps = planRule(
      [
        { type: "move_to_space", space: "Money" },
        { type: "add_tags", tags: ["money"] },
        { type: "make_task", due: { mode: "relative", days: 7 } },
        { type: "create_event", key: "renewsOn", title: "Gia hạn {title}", yearly: false },
        { type: "create_event", key: "missing", title: "x", yearly: false },
        { type: "notify", message: "Xem {title}" },
      ],
      noteFacts(note()),
      context,
    ).steps
    expect(steps.map((step) => describeStep(step, t))).toEqual([
      "step.already(step.moveToSpace(Money))",
      "step.addTags(#money)",
      "step.makeTaskDue(2027-01-01)",
      "step.createEvent(Gia hạn Netflix|2027-01-03)",
      "step.skipEvent(missing)",
      "step.notify(Xem Netflix)",
    ])
    expect(describeRun("Quy tắc", steps, t)).toBe(
      "summary(Quy tắc|step.addTags(#money); step.makeTaskDue(2027-01-01); step.createEvent(Gia hạn Netflix|2027-01-03); step.notify(Xem Netflix))",
    )
    expect(describeRun("R", steps, t, 40).length).toBeLessThanOrEqual(40)
  })
})

describe("loop guard", () => {
  test("marks everything inside an automation write, across awaits and timers", async () => {
    expect(isAutomationWrite()).toBe(false)
    const seen: boolean[] = []
    await runAsAutomation("rule-1", async () => {
      seen.push(isAutomationWrite())
      await Promise.resolve()
      seen.push(isAutomationWrite())
      await new Promise((resolve) => setTimeout(resolve, 2))
      seen.push(isAutomationWrite())
      await Promise.all([1, 2].map(async () => seen.push(isAutomationWrite())))
    })
    expect(seen).toEqual([true, true, true, true, true])
    expect(isAutomationWrite()).toBe(false)
  })

  test("the mark does not leak into unrelated work running at the same time", async () => {
    let outside: boolean | null = null
    const inside = runAsAutomation("rule-1", async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      return isAutomationWrite()
    })
    await new Promise((resolve) => setTimeout(resolve, 1))
    outside = isAutomationWrite()
    expect(await inside).toBe(true)
    expect(outside).toBe(false)
  })

  test("a note written by an automation raises no event", async () => {
    await runAsAutomation("rule-1", async () => {
      emitNoteEvent("note.updated", { id: "00000000-0000-4000-8000-000000000009" })
      emitNoteEvent("note.created", { id: "00000000-0000-4000-8000-000000000009" })
    })
    // Nothing was queued, so there is nothing to wait for.
    let settled = false
    await Promise.race([
      whenAutomationsIdle().then(() => {
        settled = true
      }),
      new Promise((resolve) => setTimeout(resolve, 20)),
    ])
    expect(settled).toBe(true)
  })

  test("the hook never throws, whatever it is given", () => {
    for (const bad of [null, undefined, {}, { id: 7 }, { id: "" }, "note", 3]) {
      expect(() => emitNoteEvent("note.updated", bad as never)).not.toThrow()
    }
  })
})

describe("rate caps", () => {
  test("per rule and for all rules together, per window", () => {
    const caps = createRunCaps({ perRule: 2, global: 3, windowMs: 1_000 })
    const at = 10_000
    expect(caps.blockedBy("a", at)).toBeNull()
    caps.count("a", at)
    caps.count("a", at + 1)
    expect(caps.blockedBy("a", at + 2)).toBe("rule")
    // Another rule still runs…
    expect(caps.blockedBy("b", at + 2)).toBeNull()
    caps.count("b", at + 3)
    // …until all rules together reach the global cap.
    expect(caps.blockedBy("b", at + 4)).toBe("global")
    expect(caps.blockedBy("c", at + 4)).toBe("global")
    // Asking does not count.
    for (let i = 0; i < 10; i += 1) caps.blockedBy("c", at + 5)
    // A new window starts clean.
    expect(caps.blockedBy("a", at + 1_500)).toBeNull()
    expect(caps.blockedBy("c", at + 1_500)).toBeNull()
  })

  test("reset clears the counters", () => {
    const caps = createRunCaps({ perRule: 1, global: 1, windowMs: 60_000 })
    caps.count("a", 0)
    expect(caps.blockedBy("a", 1)).toBe("global")
    caps.reset()
    expect(caps.blockedBy("a", 1)).toBeNull()
  })
})
