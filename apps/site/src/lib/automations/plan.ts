/**
 * What a rule would do to one note. Pure: the engine executes the plan, the
 * dry run only shows it.
 *
 * Actions run in order on a working copy, so a later action sees what an
 * earlier one did. Everything that changes the note itself is merged into one
 * patch: one entry in the action log, one Undo.
 */
import type { MemoTaskMeta } from "../notes/metadata"
import {
  addDays,
  findPropertyKey,
  type MatchContext,
  type NoteFacts,
  normalizeName,
  propertyDate,
  propertyText,
} from "./match"
import type { AutomationAction } from "./model"

export type PlannedStep =
  | { type: "set_property"; key: string; value: string; from: string | null; noop: boolean }
  | { type: "add_tags"; tags: string[]; noop: boolean }
  | { type: "move_to_space"; space: string; from: string | null; noop: boolean }
  | { type: "make_task"; due: string | null; noop: boolean }
  | {
      type: "create_event"
      /** create: no event yet. move: the date changed. keep: already there. skip: no usable date. */
      mode: "create" | "move" | "keep" | "skip"
      key: string
      title: string
      dateStr: string | null
      yearly: boolean
      scheduleItemId: string | null
      noop: boolean
    }
  | { type: "notify"; message: string; noop: false }

/** The merged change to the note, in the shape `updateNoteLogged` takes. */
export interface NotePatch {
  space?: string
  tags?: string[]
  metadata?: Record<string, unknown>
}

export interface RulePlan {
  steps: PlannedStep[]
  notePatch: NotePatch | null
  /** True when at least one step would do something. */
  changes: boolean
}

/** The event a rule already made for this note from one property. */
export interface EventLink {
  scheduleItemId: string | null
  dateStr: string
}

export interface PlanContext extends MatchContext {
  /** Existing links of this rule and note, by lower-case property name. */
  links?: Readonly<Record<string, EventLink>>
}

const DATE_VALUE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Fills `{title}` in a template. The title is the note's own first line: text, never markup. */
export function fillTemplate(template: string, title: string, max = 160): string {
  const filled = template
    .replaceAll("{title}", title || "…")
    .replace(/\s+/g, " ")
    .trim()
  return filled.length > max ? `${filled.slice(0, max - 1).trimEnd()}…` : filled
}

export function planRule(
  actions: readonly AutomationAction[],
  facts: NoteFacts,
  context: PlanContext,
): RulePlan {
  const steps: PlannedStep[] = []
  // The working copy later actions see.
  let space = facts.space
  const tags = [...facts.tags]
  const custom = { ...facts.custom }
  const customTypes = { ...facts.customTypes }
  let task: MemoTaskMeta | null = facts.task ? { ...facts.task } : null
  let isTask = facts.isTask
  let hasDue = facts.hasDue

  let spaceChanged = false
  let tagsChanged = false
  let customChanged = false
  let taskChanged = false

  for (const action of actions) {
    switch (action.type) {
      case "set_property": {
        const storedKey = findPropertyKey(custom, action.key) ?? action.key
        const from = propertyText(custom, action.key)
        const noop = from === action.value
        if (!noop) {
          custom[storedKey] = action.value
          if (!(storedKey in customTypes)) {
            customTypes[storedKey] = DATE_VALUE_RE.test(action.value) ? "date" : "text"
          }
          customChanged = true
        }
        steps.push({ type: "set_property", key: storedKey, value: action.value, from, noop })
        break
      }
      case "add_tags": {
        const fresh = action.tags.filter((tag) => !tags.includes(tag))
        if (fresh.length > 0) {
          tags.push(...fresh)
          tagsChanged = true
        }
        steps.push({
          type: "add_tags",
          tags: fresh.length > 0 ? fresh : action.tags,
          noop: fresh.length === 0,
        })
        break
      }
      case "move_to_space": {
        const noop = normalizeName(space) === normalizeName(action.space)
        steps.push({ type: "move_to_space", space: action.space, from: space, noop })
        if (!noop) {
          space = action.space
          spaceChanged = true
        }
        break
      }
      case "make_task": {
        const due =
          action.due.mode === "fixed"
            ? action.due.date
            : action.due.mode === "relative"
              ? addDays(context.todayKey, action.due.days)
              : null
        // A due date the owner already set is never overwritten.
        const setsDue = due !== null && !hasDue
        const enables = !task?.enabled
        const noop = !setsDue && !enables && isTask
        if (!noop) {
          task = { ...(task ?? {}), enabled: true, status: task?.status ?? "todo" }
          if (setsDue) {
            task.dueAt = due
            task.dueHasTime = false
            hasDue = true
          }
          isTask = true
          taskChanged = true
        }
        steps.push({ type: "make_task", due: setsDue ? due : null, noop })
        break
      }
      case "create_event": {
        const dateStr = propertyDate(custom, action.key)
        const title = fillTemplate(action.title, facts.title)
        const link = context.links?.[action.key.trim().toLowerCase()] ?? null
        let mode: "create" | "move" | "keep" | "skip"
        if (!dateStr) mode = "skip"
        else if (!link) mode = "create"
        else if (link.dateStr === dateStr) mode = "keep"
        else mode = "move"
        steps.push({
          type: "create_event",
          mode,
          key: action.key,
          title,
          dateStr,
          yearly: action.yearly,
          scheduleItemId: link?.scheduleItemId ?? null,
          noop: mode === "keep" || mode === "skip",
        })
        break
      }
      case "notify":
        steps.push({
          type: "notify",
          message: fillTemplate(action.message, facts.title),
          noop: false,
        })
        break
    }
  }

  const notePatch: NotePatch = {}
  if (spaceChanged && space) notePatch.space = space
  if (tagsChanged) notePatch.tags = tags
  const metadata: Record<string, unknown> = {}
  if (customChanged) {
    metadata.custom = custom
    metadata.customTypes = customTypes
  }
  if (taskChanged && task) metadata.task = task
  if (Object.keys(metadata).length > 0) notePatch.metadata = metadata

  return {
    steps,
    notePatch: Object.keys(notePatch).length > 0 ? notePatch : null,
    changes: steps.some((step) => !step.noop),
  }
}
