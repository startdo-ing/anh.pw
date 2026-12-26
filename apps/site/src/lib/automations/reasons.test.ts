import { expect, test } from "bun:test"
import { reasonKey, reasonText } from "./reasons"

test("the reasons a rule's change can be refused are recognised", () => {
  const cases = {
    "That note is in a locked Space, which automated features may not touch.": "locked",
    "Automated features may not move notes into a locked Space.": "locked",
    "The note is in the trash. Restore it first, then undo.": "trash",
    "The note no longer exists.": "gone",
    "That note does not exist.": "gone",
    "The note was deleted permanently. What it said was removed from this log too, so the change cannot be undone.":
      "gone",
    "The note's tags changed after this action, so undoing it would overwrite the newer version.":
      "changed",
    "The event was edited after it was created, so it was left alone. Delete it yourself if you no longer want it.":
      "changed",
    "The task was changed again after this action, so it was left as it is.": "changed",
    "This kind of change cannot be undone automatically.": "unsupported",
    "duplicate key value violates unique constraint": "other",
  }
  for (const [reason, kind] of Object.entries(cases)) {
    expect(reasonKey(reason)).toBe(`automations.reason.${kind}` as ReturnType<typeof reasonKey>)
  }
})

test("English keeps the exact sentence; other languages never show it", () => {
  const raw = "The note no longer exists."
  expect(reasonText(raw, "en", (key) => key)).toBe(raw)
  expect(reasonText(raw, "vi", (key) => key)).toBe("automations.reason.gone")
  expect(reasonText("", "en", (key) => key)).toBe("automations.reason.other")
})
