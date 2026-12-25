/**
 * From suggestion to decision: the chips an Inbox item shows and what filing
 * it with some (or all) of them means. Pure: shared by the view and the tests.
 */
import type { InboxSuggestion } from "./triage"

/** What the owner accepted for one item. Every field is optional: an empty decision just files the note. */
export interface FilingDecision {
  /** Space to move the note to. Missing leaves it without a Space. */
  space?: string | null
  /** Tags to add (hashtags already in the text are kept anyway). */
  tags?: string[]
  due?: { date: string; time?: string } | null
  /** People to link, by id. */
  personIds?: string[]
  /** Make the note a task. A due date makes it one as well. */
  task?: boolean
  /** Also create a calendar event. */
  event?: { title: string; date: string; time?: string } | null
}

export type SuggestionChip =
  | { key: "space"; kind: "space"; space: string }
  | { key: string; kind: "tag"; tag: string }
  | { key: "due"; kind: "due"; date: string; time?: string }
  | { key: string; kind: "person"; id: string; name: string }
  | { key: "task"; kind: "task" }
  | { key: "event"; kind: "event"; title: string; date: string; time?: string }

/**
 * The chips of a suggestion, in display order. An event carries its own date,
 * so the separate due-date chip is left out unless the item is a task as well.
 */
export function suggestionChips(suggestion: InboxSuggestion): SuggestionChip[] {
  const chips: SuggestionChip[] = []
  if (suggestion.space) chips.push({ key: "space", kind: "space", space: suggestion.space })
  for (const tag of suggestion.tags) chips.push({ key: `tag:${tag}`, kind: "tag", tag })
  if (suggestion.event) chips.push({ key: "event", kind: "event", ...suggestion.event })
  if (suggestion.due && (!suggestion.event || suggestion.task)) {
    chips.push({
      key: "due",
      kind: "due",
      date: suggestion.due.date,
      ...(suggestion.due.time ? { time: suggestion.due.time } : {}),
    })
  }
  if (suggestion.task) chips.push({ key: "task", kind: "task" })
  for (const person of suggestion.people) {
    chips.push({ key: `person:${person.id}`, kind: "person", id: person.id, name: person.name })
  }
  return chips
}

/** The decision that applies the given chips (`"all"`: every chip of the suggestion). */
export function decisionFromSuggestion(
  suggestion: InboxSuggestion,
  accepted: ReadonlySet<string> | "all",
): FilingDecision {
  const decision: FilingDecision = {}
  const tags: string[] = []
  const personIds: string[] = []
  for (const chip of suggestionChips(suggestion)) {
    if (accepted !== "all" && !accepted.has(chip.key)) continue
    if (chip.kind === "space") decision.space = chip.space
    else if (chip.kind === "tag") tags.push(chip.tag)
    else if (chip.kind === "due") {
      decision.due = { date: chip.date, ...(chip.time ? { time: chip.time } : {}) }
    } else if (chip.kind === "person") personIds.push(chip.id)
    else if (chip.kind === "task") decision.task = true
    else if (chip.kind === "event") {
      decision.event = {
        title: chip.title,
        date: chip.date,
        ...(chip.time ? { time: chip.time } : {}),
      }
    }
  }
  if (tags.length > 0) decision.tags = tags
  if (personIds.length > 0) decision.personIds = personIds
  return decision
}

export function isEmptyDecision(decision: FilingDecision): boolean {
  return (
    !decision.space &&
    !decision.tags?.length &&
    !decision.due &&
    !decision.personIds?.length &&
    !decision.task &&
    !decision.event
  )
}

/** Splits "a, #b c" into clean tag names. */
export function parseTagInput(raw: string): string[] {
  const out: string[] = []
  for (const part of raw.split(/[\s,]+/)) {
    const tag = part.replace(/^#+/, "").trim()
    if (!tag || !/^[\p{L}\p{N}_-]{1,40}$/u.test(tag)) continue
    if (!out.some((existing) => existing.toLowerCase() === tag.toLowerCase())) out.push(tag)
  }
  return out.slice(0, 12)
}
