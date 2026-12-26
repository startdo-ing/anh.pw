import { describe, expect, test } from "bun:test"
import { getMessages } from "../i18n"
import { fill } from "../sync/format"
import { STARTER_RULES } from "./model"
import { describeAction, describeRule, type MessageTranslator } from "./summary"

const messages = getMessages("en")
const t: MessageTranslator = (key, vars) => fill(messages[key], vars ?? {})

describe("rule sentence", () => {
  test("joins trigger, conditions and actions", () => {
    expect(
      describeRule(
        {
          name: "n",
          enabled: true,
          trigger: "note.updated",
          conditions: [{ type: "has_tag", tag: "a" }, { type: "is_task" }],
          actions: [
            { type: "add_tags", tags: ["x", "y"] },
            { type: "notify", message: "Look at {title}" },
          ],
        },
        t,
      ),
    ).toBe(
      "When a note is saved (new or edited), if it is tagged #a and it is a task, then add #x #y; notify you: “Look at …”.",
    )
  })

  test("leaves out the condition part when there is none", () => {
    const sentence = describeRule(
      {
        name: "n",
        enabled: true,
        trigger: "note.created",
        conditions: [],
        actions: [{ type: "move_to_space", space: "Reading" }],
      },
      t,
    )
    expect(sentence).toBe("When a note is created, then move to Reading.")
  })

  test("says how a task gets its date", () => {
    expect(describeAction({ type: "make_task", due: { mode: "none" } }, t)).toBe("make it a task")
    expect(describeAction({ type: "make_task", due: { mode: "relative", days: 7 } }, t)).toBe(
      "make it a task due in 7 days",
    )
    expect(
      describeAction({ type: "make_task", due: { mode: "fixed", date: "2027-01-02" } }, t),
    ).toBe("make it a task due 2027-01-02")
  })

  test("leaves no unfilled placeholder in any starter, in any language", () => {
    for (const locale of ["en", "zh", "vi"] as const) {
      const catalogue = getMessages(locale)
      for (const starter of STARTER_RULES) {
        const rule = starter.build({
          name: catalogue[starter.nameKey as keyof typeof catalogue],
          eventTitle: catalogue["automations.starter.renewal.event"],
          space: "Home",
        })
        const sentence = describeRule(rule, (key, vars) => fill(catalogue[key], vars ?? {}))
        expect(sentence).not.toMatch(/\{\w+\}/)
      }
    }
  })
})
