/** A saved rule in one plain sentence, in the reader's language. Pure. */
import type { Messages } from "../i18n"
import type {
  AutomationAction,
  AutomationCondition,
  AutomationRuleInput,
  AutomationTrigger,
} from "./model"

export type MessageTranslator = (
  key: keyof Messages,
  vars?: Record<string, string | number>,
) => string

export const TRIGGER_LABELS = {
  "note.created": "automations.trigger.created",
  "note.updated": "automations.trigger.updated",
  "note.filed": "automations.trigger.filed",
  "schedule.daily": "automations.trigger.daily",
} as const satisfies Record<AutomationTrigger, keyof Messages>

export function describeCondition(condition: AutomationCondition, t: MessageTranslator): string {
  switch (condition.type) {
    case "has_tag":
      return t("automations.if.hasTag", { tag: condition.tag })
    case "in_space":
      return t("automations.if.inSpace", { space: condition.space })
    case "no_space":
      return t("automations.if.noSpace")
    case "content_contains":
      return t("automations.if.contains", { text: condition.text })
    case "has_link":
      return t("automations.if.hasLink")
    case "has_property":
      return t("automations.if.hasProperty", { key: condition.key })
    case "property_equals":
      return t("automations.if.equals", { key: condition.key, value: condition.value })
    case "date_within":
      return t("automations.if.dateWithin", { key: condition.key, days: condition.days })
    case "is_task":
      return t("automations.if.isTask")
    case "task_no_due":
      return t("automations.if.taskNoDue")
  }
}

export function describeAction(action: AutomationAction, t: MessageTranslator): string {
  // "{title}" stands for the note's own title: shown as an ellipsis here.
  const plain = (text: string) => text.replaceAll("{title}", "…")
  switch (action.type) {
    case "set_property":
      return t("automations.step.setProperty", { key: action.key, value: action.value })
    case "add_tags":
      return t("automations.step.addTags", { tags: action.tags.map((tag) => `#${tag}`).join(" ") })
    case "move_to_space":
      return t("automations.step.moveToSpace", { space: action.space })
    case "make_task":
      if (action.due.mode === "fixed") {
        return t("automations.step.makeTaskDue", { date: action.due.date })
      }
      return action.due.mode === "relative"
        ? t("automations.do.taskRelative", { days: action.due.days })
        : t("automations.step.makeTask")
    case "create_event":
      return t(action.yearly ? "automations.do.eventYearly" : "automations.do.event", {
        title: plain(action.title),
        key: action.key,
      })
    case "notify":
      return t("automations.step.notify", { message: plain(action.message) })
  }
}

export function describeRule(rule: AutomationRuleInput, t: MessageTranslator): string {
  const parts = [t(TRIGGER_LABELS[rule.trigger])]
  if (rule.conditions.length > 0) {
    parts.push(
      t("automations.summary.if", {
        conditions: rule.conditions
          .map((condition) => describeCondition(condition, t))
          .join(t("automations.summary.and")),
      }),
    )
  }
  parts.push(
    t("automations.summary.then", {
      actions: rule.actions.map((action) => describeAction(action, t)).join("; "),
    }),
  )
  return `${parts.join(", ")}.`
}
