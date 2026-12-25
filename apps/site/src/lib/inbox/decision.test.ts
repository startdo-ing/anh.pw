import { describe, expect, test } from "bun:test"
import { decisionFromSuggestion, isEmptyDecision, parseTagInput, suggestionChips } from "./decision"
import { EMPTY_SUGGESTION, type InboxSuggestion } from "./triage"

const P = "11111111-1111-4111-8111-111111111111"
const full: InboxSuggestion = {
  ...EMPTY_SUGGESTION,
  kind: "task",
  space: "Work",
  tags: ["finance", "ideas"],
  due: { date: "2026-12-31", time: "09:00", phrase: "x" },
  people: [{ id: P, name: "Lan" }],
  task: true,
}

describe("suggestionChips", () => {
  test("lists every part in a stable order", () => {
    expect(suggestionChips(full).map((chip) => chip.key)).toEqual([
      "space",
      "tag:finance",
      "tag:ideas",
      "due",
      "task",
      `person:${P}`,
    ])
    expect(suggestionChips(EMPTY_SUGGESTION)).toEqual([])
  })

  test("an event carries its date: no separate due chip unless it is a task too", () => {
    const event = { title: "Họp", date: "2026-12-31", time: "09:00" }
    const due = { date: "2026-12-31", phrase: "" }
    const keys = (s: InboxSuggestion) => suggestionChips(s).map((chip) => chip.key)
    expect(keys({ ...EMPTY_SUGGESTION, event, due })).toEqual(["event"])
    expect(keys({ ...EMPTY_SUGGESTION, event, due, task: true })).toEqual(["event", "due", "task"])
  })
})

describe("decisionFromSuggestion", () => {
  test("all chips", () => {
    expect(decisionFromSuggestion(full, "all")).toEqual({
      space: "Work",
      tags: ["finance", "ideas"],
      due: { date: "2026-12-31", time: "09:00" },
      personIds: [P],
      task: true,
    })
  })

  test("only the accepted chips", () => {
    expect(decisionFromSuggestion(full, new Set(["tag:ideas", "task"]))).toEqual({
      tags: ["ideas"],
      task: true,
    })
    expect(decisionFromSuggestion(full, new Set(["nonsense"]))).toEqual({})
    expect(isEmptyDecision(decisionFromSuggestion(full, new Set()))).toBe(true)
    expect(isEmptyDecision(decisionFromSuggestion(full, "all"))).toBe(false)
  })

  test("an event suggestion files an event and no task", () => {
    const event = { title: "Họp", date: "2026-12-31" }
    expect(
      decisionFromSuggestion(
        { ...EMPTY_SUGGESTION, event, due: { date: "2026-12-31", phrase: "" } },
        "all",
      ),
    ).toEqual({ event })
  })
})

test("parseTagInput", () => {
  expect(parseTagInput(" #a, b  B #sức-khỏe bad/tag ,, ")).toEqual(["a", "b", "sức-khỏe"])
  expect(parseTagInput("")).toEqual([])
})
