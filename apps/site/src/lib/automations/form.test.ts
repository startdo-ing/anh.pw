import { describe, expect, test } from "bun:test"
import {
  actionRow,
  conditionRow,
  draftFromRule,
  draftSignature,
  emptyDraft,
  toRuleInput,
} from "./form"
import { type AutomationRuleInput, STARTER_RULES } from "./model"

const FULL: AutomationRuleInput = {
  name: "Everything",
  enabled: true,
  trigger: "note.filed",
  conditions: [
    { type: "has_tag", tag: "a" },
    { type: "in_space", space: "Reading" },
    { type: "no_space" },
    { type: "content_contains", text: "hoá đơn" },
    { type: "property_equals", key: "status", value: "on" },
    { type: "date_within", key: "renewsOn", days: 0 },
    { type: "task_no_due" },
  ],
  actions: [
    { type: "set_property", key: "status", value: "seen" },
    { type: "add_tags", tags: ["x", "y"] },
    { type: "move_to_space", space: "Reading" },
    { type: "make_task", due: { mode: "fixed", date: "2027-02-28" } },
    { type: "create_event", key: "renewsOn", title: "Renew {title}", yearly: true },
    { type: "notify", message: "Look at {title}" },
  ],
}

describe("rule form", () => {
  test("a saved rule survives a round trip through the form", () => {
    expect(toRuleInput(draftFromRule(FULL))).toEqual({ ok: true, rule: FULL })
    for (const due of [{ mode: "none" }, { mode: "relative", days: 0 }] as const) {
      const rule = { ...FULL, actions: [{ type: "make_task" as const, due }] }
      expect(toRuleInput(draftFromRule(rule))).toEqual({ ok: true, rule })
    }
  })

  test("every starter opens in the form as a valid rule", () => {
    for (const starter of STARTER_RULES) {
      const rule = starter.build({ name: "N", eventTitle: "Renew {title}", space: "Home" })
      expect(toRuleInput(draftFromRule(rule))).toEqual({ ok: true, rule })
    }
  })

  test("says which part is unfinished", () => {
    const base = draftFromRule(FULL)
    const problem = (change: Partial<typeof base>) => {
      const result = toRuleInput({ ...base, ...change })
      return result.ok ? null : result.problem
    }
    expect(problem({ name: "  " })).toBe("name")
    expect(problem({ conditions: [conditionRow("has_tag")] })).toBe("conditions")
    expect(
      problem({ conditions: [{ ...conditionRow("date_within"), key: "k", days: null }] }),
    ).toBe("conditions")
    expect(problem({ conditions: [] })).toBeNull()
    expect(problem({ conditions: [], trigger: "schedule.daily" })).toBe("dailyNeedsCondition")
    expect(problem({ actions: [] })).toBe("noActions")
    expect(problem({ actions: [actionRow("move_to_space")] })).toBe("actions")
  })

  test("an unusable due date is a mistake, not a task without a due date", () => {
    const base = draftFromRule(FULL)
    const task = actionRow("make_task")
    for (const row of [
      { ...task, dueMode: "fixed" as const, date: "" },
      { ...task, dueMode: "fixed" as const, date: "2027-02-30" },
      { ...task, dueMode: "relative" as const, days: null },
    ]) {
      expect(toRuleInput({ ...base, actions: [row] })).toEqual({ ok: false, problem: "actions" })
    }
  })

  test("the signature ignores row ids and notices edits", () => {
    expect(draftSignature(emptyDraft())).toBe(draftSignature(emptyDraft()))
    const draft = emptyDraft()
    const before = draftSignature(draft)
    for (const row of draft.actions) row.tags = "x"
    expect(draftSignature(draft)).not.toBe(before)
  })
})
