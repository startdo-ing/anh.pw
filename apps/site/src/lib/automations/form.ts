/**
 * The rule form's working copy. Pure.
 *
 * A row keeps every field it could need, so switching its type and back does
 * not lose what was typed. `toRuleInput` picks the fields of the chosen type
 * and hands the result to the same validator the server uses.
 */
import {
  type ActionType,
  type AutomationAction,
  type AutomationCondition,
  type AutomationRuleInput,
  type AutomationTrigger,
  type ConditionType,
  isRealDate,
  validateRuleInput,
} from "./model"

export interface ConditionRow {
  uid: number
  type: ConditionType
  tag: string
  space: string
  text: string
  key: string
  value: string
  days: number | null
}

export interface ActionRow {
  uid: number
  type: ActionType
  key: string
  value: string
  tags: string
  space: string
  dueMode: "none" | "fixed" | "relative"
  date: string
  days: number | null
  title: string
  yearly: boolean
  message: string
}

export interface RuleDraft {
  name: string
  enabled: boolean
  trigger: AutomationTrigger
  conditions: ConditionRow[]
  actions: ActionRow[]
}

export type DraftProblem =
  | "name"
  | "trigger"
  | "conditions"
  | "dailyNeedsCondition"
  | "actions"
  | "noActions"

let nextUid = 1

export function conditionRow(type: ConditionType, from?: AutomationCondition): ConditionRow {
  const row = { tag: "", space: "", text: "", key: "", value: "", days: 30 }
  return { ...row, ...from, type, uid: nextUid++ }
}

export function actionRow(type: ActionType, from?: AutomationAction): ActionRow {
  const row: ActionRow = {
    uid: nextUid++,
    type,
    key: "",
    value: "",
    tags: "",
    space: "",
    dueMode: "relative",
    date: "",
    days: 7,
    title: "{title}",
    yearly: false,
    message: "{title}",
  }
  if (!from) return row
  switch (from.type) {
    case "set_property":
      return { ...row, key: from.key, value: from.value }
    case "add_tags":
      return { ...row, tags: from.tags.join(" ") }
    case "move_to_space":
      return { ...row, space: from.space }
    case "make_task":
      return {
        ...row,
        dueMode: from.due.mode,
        date: from.due.mode === "fixed" ? from.due.date : "",
        days: from.due.mode === "relative" ? from.due.days : 7,
      }
    case "create_event":
      return { ...row, key: from.key, title: from.title, yearly: from.yearly }
    case "notify":
      return { ...row, message: from.message }
  }
}

export function draftFromRule(rule: AutomationRuleInput): RuleDraft {
  return {
    name: rule.name,
    enabled: rule.enabled,
    trigger: rule.trigger,
    conditions: rule.conditions.map((condition) => conditionRow(condition.type, condition)),
    actions: rule.actions.map((action) => actionRow(action.type, action)),
  }
}

export function emptyDraft(): RuleDraft {
  return {
    name: "",
    enabled: true,
    trigger: "note.updated",
    conditions: [conditionRow("has_tag")],
    actions: [actionRow("add_tags")],
  }
}

function rawAction(row: ActionRow): unknown {
  if (row.type !== "make_task") return row
  return {
    type: row.type,
    due:
      row.dueMode === "fixed"
        ? { mode: "fixed", date: row.date }
        : row.dueMode === "relative"
          ? { mode: "relative", days: row.days }
          : { mode: "none" },
  }
}

/** The server reads an unusable due date as "no due date"; in the form it is a mistake to fix. */
function dueIsIncomplete(row: ActionRow): boolean {
  if (row.type !== "make_task") return false
  if (row.dueMode === "fixed") return !isRealDate(row.date)
  return row.dueMode === "relative" && typeof row.days !== "number"
}

export function toRuleInput(
  draft: RuleDraft,
): { ok: true; rule: AutomationRuleInput } | { ok: false; problem: DraftProblem } {
  const checked = validateRuleInput({
    name: draft.name,
    enabled: draft.enabled,
    trigger: draft.trigger,
    conditions: draft.conditions,
    actions: draft.actions.map(rawAction),
  })
  if (!checked.ok) {
    if (checked.code === "actions" && draft.actions.length === 0) {
      return { ok: false, problem: "noActions" }
    }
    if (checked.code === "conditions" && draft.conditions.length === 0) {
      return { ok: false, problem: "dailyNeedsCondition" }
    }
    return { ok: false, problem: checked.code }
  }
  if (draft.actions.some(dueIsIncomplete)) return { ok: false, problem: "actions" }
  return checked
}

/** What the form holds, without row ids: equal strings mean nothing was changed. */
export function draftSignature(draft: RuleDraft): string {
  return JSON.stringify(draft, (key, value) => (key === "uid" ? undefined : value))
}
