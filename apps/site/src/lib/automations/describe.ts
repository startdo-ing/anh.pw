/**
 * Plain-language lines for what a rule does, from a plan. Pure: the server
 * uses it for the run log and the action log, the settings page for a dry run.
 */
import type { PlannedStep } from "./plan"

/** `createTranslator(locale).t`, or anything shaped like it. */
export type StepTranslator = (key: StepMessageKey, vars?: Record<string, string | number>) => string

export type StepMessageKey =
  | "automations.step.setProperty"
  | "automations.step.addTags"
  | "automations.step.moveToSpace"
  | "automations.step.makeTask"
  | "automations.step.makeTaskDue"
  | "automations.step.createEvent"
  | "automations.step.createEventYearly"
  | "automations.step.moveEvent"
  | "automations.step.keepEvent"
  | "automations.step.skipEvent"
  | "automations.step.notify"
  | "automations.step.already"
  | "automations.summary"

export function describeStep(step: PlannedStep, t: StepTranslator): string {
  let line: string
  switch (step.type) {
    case "set_property":
      line = t("automations.step.setProperty", { key: step.key, value: step.value })
      break
    case "add_tags":
      line = t("automations.step.addTags", { tags: step.tags.map((tag) => `#${tag}`).join(" ") })
      break
    case "move_to_space":
      line = t("automations.step.moveToSpace", { space: step.space })
      break
    case "make_task":
      line = step.due
        ? t("automations.step.makeTaskDue", { date: step.due })
        : t("automations.step.makeTask")
      break
    case "create_event":
      if (step.mode === "skip") return t("automations.step.skipEvent", { key: step.key })
      if (step.mode === "keep") {
        return t("automations.step.keepEvent", { title: step.title, date: step.dateStr ?? "" })
      }
      line = t(
        step.mode === "move"
          ? "automations.step.moveEvent"
          : step.yearly
            ? "automations.step.createEventYearly"
            : "automations.step.createEvent",
        { title: step.title, date: step.dateStr ?? "" },
      )
      break
    case "notify":
      line = t("automations.step.notify", { message: step.message })
      break
  }
  return step.noop ? t("automations.step.already", { step: line }) : line
}

/** One line for the logs: only the steps that did something. */
export function describeRun(
  ruleName: string,
  steps: readonly PlannedStep[],
  t: StepTranslator,
  max = 280,
): string {
  const done = steps.filter((step) => !step.noop).map((step) => describeStep(step, t))
  const text = t("automations.summary", { rule: ruleName, steps: done.join("; ") })
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
