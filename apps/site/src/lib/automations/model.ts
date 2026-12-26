/**
 * The automation rule model: what a rule can look at and what it can do.
 * Pure (no database imports): safe to import from Svelte components.
 *
 * A rule is data, never code: a trigger, a list of conditions that must all
 * hold, and an ordered list of actions from a fixed set. There is no outbound
 * HTTP, no AI and nothing free-form, so a rule can only ever do what the owner
 * picked in the form.
 */

export const AUTOMATION_TRIGGERS = [
  "note.created",
  "note.updated",
  "note.filed",
  "schedule.daily",
] as const
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number]
/** Triggers that come from a note being written. */
export type NoteTrigger = Exclude<AutomationTrigger, "schedule.daily">

export const CONDITION_TYPES = [
  "has_tag",
  "in_space",
  "no_space",
  "content_contains",
  "has_link",
  "has_property",
  "property_equals",
  "date_within",
  "is_task",
  "task_no_due",
] as const
export type ConditionType = (typeof CONDITION_TYPES)[number]

export type AutomationCondition =
  | { type: "has_tag"; tag: string }
  | { type: "in_space"; space: string }
  | { type: "no_space" }
  | { type: "content_contains"; text: string }
  | { type: "has_link" }
  | { type: "has_property"; key: string }
  | { type: "property_equals"; key: string; value: string }
  /** A date property that falls today or within the next `days` days. */
  | { type: "date_within"; key: string; days: number }
  | { type: "is_task" }
  | { type: "task_no_due" }

export const ACTION_TYPES = [
  "set_property",
  "add_tags",
  "move_to_space",
  "make_task",
  "create_event",
  "notify",
] as const
export type ActionType = (typeof ACTION_TYPES)[number]

export type TaskDue =
  | { mode: "none" }
  | { mode: "fixed"; date: string }
  /** Today plus `days`. */
  | { mode: "relative"; days: number }

export type AutomationAction =
  | { type: "set_property"; key: string; value: string }
  | { type: "add_tags"; tags: string[] }
  | { type: "move_to_space"; space: string }
  | { type: "make_task"; due: TaskDue }
  /** A calendar event on the date in property `key`. `title` may contain `{title}`. */
  | { type: "create_event"; key: string; title: string; yearly: boolean }
  /** `message` may contain `{title}`. */
  | { type: "notify"; message: string }

export interface AutomationRuleInput {
  name: string
  enabled: boolean
  trigger: AutomationTrigger
  conditions: AutomationCondition[]
  actions: AutomationAction[]
}

export interface AutomationRuleDto extends AutomationRuleInput {
  id: string
  starterKey: string | null
  failureCount: number
  /** Set when the engine switched the rule off; a reason code. */
  disabledReason: string | null
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

export type AutomationRunStatus = "running" | "applied" | "no_change" | "failed" | "skipped"

export interface AutomationRunDto {
  id: string
  ruleId: string
  memoId: string
  trigger: string
  status: AutomationRunStatus
  summary: string
  noteTitle: string
  actionIds: string[]
  error: string | null
  createdAt: string
}

export const RULE_MAX_COUNT = 50
export const RULE_NAME_MAX = 80
export const RULE_MAX_CONDITIONS = 8
export const RULE_MAX_ACTIONS = 6
export const RULE_TAG_MAX = 40
export const RULE_TAGS_PER_ACTION = 8
export const RULE_TEXT_MAX = 200
export const RULE_KEY_MAX = 60
export const RULE_SPACE_MAX = 60
export const RULE_DAYS_MAX = 3650

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function oneLine(raw: unknown, max: number): string {
  if (typeof raw !== "string") return ""
  return (
    raw
      // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
      .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
      .trim()
  )
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}
}

function wholeNumber(raw: unknown, min: number, max: number): number | null {
  const value = typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : raw
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** "#Sub Scription " → "subscription": the way tags are stored on notes. */
export function normalizeRuleTag(raw: unknown): string {
  return oneLine(raw, RULE_TAG_MAX + 8)
    .replace(/^#+/, "")
    .replace(/[\s,#]+/g, "")
    .toLowerCase()
    .slice(0, RULE_TAG_MAX)
}

export function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const [year, month, day] = value.split("-").map(Number)
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1))
  return date.getUTCMonth() === (month ?? 1) - 1 && date.getUTCDate() === day
}

/** One valid condition, or `null` when it is incomplete or unknown. */
export function sanitizeCondition(raw: unknown): AutomationCondition | null {
  const source = asRecord(raw)
  switch (source.type) {
    case "has_tag": {
      const tag = normalizeRuleTag(source.tag)
      return tag ? { type: "has_tag", tag } : null
    }
    case "in_space": {
      const space = oneLine(source.space, RULE_SPACE_MAX)
      return space ? { type: "in_space", space } : null
    }
    case "no_space":
      return { type: "no_space" }
    case "content_contains": {
      const text = oneLine(source.text, RULE_TEXT_MAX)
      return text ? { type: "content_contains", text } : null
    }
    case "has_link":
      return { type: "has_link" }
    case "has_property": {
      const key = oneLine(source.key, RULE_KEY_MAX)
      return key ? { type: "has_property", key } : null
    }
    case "property_equals": {
      const key = oneLine(source.key, RULE_KEY_MAX)
      const value = oneLine(source.value, RULE_TEXT_MAX)
      return key && value ? { type: "property_equals", key, value } : null
    }
    case "date_within": {
      const key = oneLine(source.key, RULE_KEY_MAX)
      const days = wholeNumber(source.days, 0, RULE_DAYS_MAX)
      return key && days !== null ? { type: "date_within", key, days } : null
    }
    case "is_task":
      return { type: "is_task" }
    case "task_no_due":
      return { type: "task_no_due" }
    default:
      return null
  }
}

function sanitizeDue(raw: unknown): TaskDue {
  const source = asRecord(raw)
  if (source.mode === "fixed") {
    const date = oneLine(source.date, 10)
    return isRealDate(date) ? { mode: "fixed", date } : { mode: "none" }
  }
  if (source.mode === "relative") {
    const days = wholeNumber(source.days, 0, RULE_DAYS_MAX)
    return days !== null ? { mode: "relative", days } : { mode: "none" }
  }
  return { mode: "none" }
}

/** One valid action, or `null` when it is incomplete or unknown. */
export function sanitizeAction(raw: unknown): AutomationAction | null {
  const source = asRecord(raw)
  switch (source.type) {
    case "set_property": {
      const key = oneLine(source.key, RULE_KEY_MAX)
      const value = oneLine(source.value, RULE_TEXT_MAX)
      return key && value ? { type: "set_property", key, value } : null
    }
    case "add_tags": {
      const list = Array.isArray(source.tags)
        ? source.tags
        : typeof source.tags === "string"
          ? source.tags.split(/[\s,]+/)
          : []
      const tags = [...new Set(list.map(normalizeRuleTag).filter(Boolean))].slice(
        0,
        RULE_TAGS_PER_ACTION,
      )
      return tags.length > 0 ? { type: "add_tags", tags } : null
    }
    case "move_to_space": {
      const space = oneLine(source.space, RULE_SPACE_MAX)
      return space ? { type: "move_to_space", space } : null
    }
    case "make_task":
      return { type: "make_task", due: sanitizeDue(source.due) }
    case "create_event": {
      const key = oneLine(source.key, RULE_KEY_MAX)
      const title = oneLine(source.title, RULE_TEXT_MAX) || "{title}"
      return key ? { type: "create_event", key, title, yearly: source.yearly === true } : null
    }
    case "notify": {
      const message = oneLine(source.message, RULE_TEXT_MAX)
      return message ? { type: "notify", message } : null
    }
    default:
      return null
  }
}

export type RuleValidation =
  | { ok: true; rule: AutomationRuleInput }
  | { ok: false; code: "name" | "trigger" | "conditions" | "actions"; error: string }

/**
 * Validates a rule from the form. Incomplete rows are an error, not silently
 * dropped: a rule that lost a condition would match more notes than intended.
 */
export function validateRuleInput(raw: unknown): RuleValidation {
  const source = asRecord(raw)
  const name = oneLine(source.name, RULE_NAME_MAX)
  if (!name) return { ok: false, code: "name", error: "Give the rule a name." }
  const trigger = AUTOMATION_TRIGGERS.find((value) => value === source.trigger)
  if (!trigger) return { ok: false, code: "trigger", error: "Pick when the rule runs." }

  const rawConditions = Array.isArray(source.conditions) ? source.conditions : []
  if (rawConditions.length > RULE_MAX_CONDITIONS) {
    return {
      ok: false,
      code: "conditions",
      error: `A rule can have at most ${RULE_MAX_CONDITIONS} conditions.`,
    }
  }
  const conditions: AutomationCondition[] = []
  for (const entry of rawConditions) {
    const condition = sanitizeCondition(entry)
    if (!condition) {
      return { ok: false, code: "conditions", error: "Fill in or remove the unfinished condition." }
    }
    conditions.push(condition)
  }

  const rawActions = Array.isArray(source.actions) ? source.actions : []
  if (rawActions.length === 0) {
    return { ok: false, code: "actions", error: "Add at least one thing for the rule to do." }
  }
  if (rawActions.length > RULE_MAX_ACTIONS) {
    return {
      ok: false,
      code: "actions",
      error: `A rule can have at most ${RULE_MAX_ACTIONS} actions.`,
    }
  }
  const actions: AutomationAction[] = []
  for (const entry of rawActions) {
    const action = sanitizeAction(entry)
    if (!action) {
      return { ok: false, code: "actions", error: "Fill in or remove the unfinished action." }
    }
    actions.push(action)
  }
  // A daily rule with no condition would touch every note, every day.
  if (trigger === "schedule.daily" && conditions.length === 0) {
    return { ok: false, code: "conditions", error: "A daily rule needs at least one condition." }
  }

  return {
    ok: true,
    rule: { name, enabled: source.enabled === true, trigger, conditions, actions },
  }
}

/** Reads stored JSON back; anything that no longer validates is dropped. */
export function parseStoredConditions(raw: unknown): AutomationCondition[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map(sanitizeCondition)
    .filter((c): c is AutomationCondition => c !== null)
    .slice(0, RULE_MAX_CONDITIONS)
}

export function parseStoredActions(raw: unknown): AutomationAction[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map(sanitizeAction)
    .filter((a): a is AutomationAction => a !== null)
    .slice(0, RULE_MAX_ACTIONS)
}

// ─── Starter rules ────────────────────────────────────────────────────────────

export const STARTER_KEYS = ["renewal-event", "link-to-reading", "task-due-week"] as const
export type StarterKey = (typeof STARTER_KEYS)[number]

export interface StarterRule {
  key: StarterKey
  /** Message keys for the name and the one-line explanation. */
  nameKey: string
  descriptionKey: string
  /** Built with names in the owner's language; always added switched off. */
  build(text: { name: string; eventTitle: string; space: string }): AutomationRuleInput
  /** Whether the owner should name a Space before adding it. */
  needsSpace: boolean
}

export const STARTER_RULES: readonly StarterRule[] = [
  {
    key: "renewal-event",
    nameKey: "automations.starter.renewal.name",
    descriptionKey: "automations.starter.renewal.desc",
    needsSpace: false,
    build: ({ name, eventTitle }) => ({
      name,
      enabled: false,
      trigger: "note.updated",
      conditions: [
        { type: "has_tag", tag: "subscription" },
        { type: "has_property", key: "renewsOn" },
      ],
      actions: [{ type: "create_event", key: "renewsOn", title: eventTitle, yearly: false }],
    }),
  },
  {
    key: "link-to-reading",
    nameKey: "automations.starter.reading.name",
    descriptionKey: "automations.starter.reading.desc",
    needsSpace: false,
    build: ({ name, space }) => ({
      name,
      enabled: false,
      trigger: "note.filed",
      conditions: [{ type: "has_link" }, { type: "no_space" }],
      actions: [{ type: "move_to_space", space: space || "Reading" }],
    }),
  },
  {
    key: "task-due-week",
    nameKey: "automations.starter.taskDue.name",
    descriptionKey: "automations.starter.taskDue.desc",
    needsSpace: true,
    build: ({ name, space }) => ({
      name,
      enabled: false,
      trigger: "note.updated",
      conditions: [
        ...(space ? [{ type: "in_space", space } as const] : []),
        { type: "task_no_due" },
      ],
      actions: [{ type: "make_task", due: { mode: "relative", days: 7 } }],
    }),
  },
]

export function isStarterKey(value: unknown): value is StarterKey {
  return typeof value === "string" && (STARTER_KEYS as readonly string[]).includes(value)
}
