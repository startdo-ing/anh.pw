/**
 * Module views of /notes: `assistant`, `inbox`, `habits`, `money`.
 *
 * Each is one lazily loaded component in `components/notes-modules/` that
 * receives exactly `NotesModuleProps`. `NotesApp` knows nothing else about them,
 * so a feature team works inside its own component and never edits `NotesApp`.
 *
 * A module keeps its filters, search and selection in the address through
 * `params` / `onParamsChange`: the bag is written as `m_<key>=<value>` query
 * parameters, survives reloads and back/forward, and is cleared when the user
 * leaves the view.
 */
import type { Locale, Messages } from "../i18n"
import type { NotesSettings, NotesSettingsKey } from "./settings/schema"
import type { NotesPrimaryView } from "./urlState"

export const NOTES_MODULE_VIEWS = ["assistant", "inbox", "habits", "money"] as const
export type NotesModuleView = (typeof NOTES_MODULE_VIEWS)[number]

const MODULE_VIEW_SET = new Set<string>(NOTES_MODULE_VIEWS)

export function isNotesModuleView(view: string | null | undefined): view is NotesModuleView {
  return typeof view === "string" && MODULE_VIEW_SET.has(view)
}

export type NotesModuleParams = Record<string, string>

/** The one props contract every module component receives. */
export interface NotesModuleProps {
  locale: Locale
  messages: Messages
  /** Today as YYYY-MM-DD: the same date key every other /notes view receives. */
  todayDateStr: string
  /** The module's own URL state (`m_*` parameters without the prefix). Never mutate it. */
  params: NotesModuleParams
  /**
   * Replaces the whole bag and writes it to the address. Adds a history entry
   * by default; pass `{ replace: true }` for changes that should not (typing in a search box).
   */
  onParamsChange(next: NotesModuleParams, options?: { replace?: boolean }): void
  /** Opens a note in the detail drawer. */
  onOpenNote(id: string): void
  /** Switches to another /notes view, optionally with module params for it. */
  onNavigate(view: NotesPrimaryView, params?: NotesModuleParams): void
  /** Shows a toast. */
  onNotify(message: string, tone?: "info" | "success" | "error"): void
}

// ─── URL parameters ──────────────────────────────────────────────────────────

export const MODULE_PARAM_PREFIX = "m_"
export const MODULE_PARAM_MAX_KEYS = 24
export const MODULE_PARAM_MAX_VALUE_LENGTH = 500
const MODULE_PARAM_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/

/** Keeps valid keys with non-empty values, trimmed, in a stable (sorted) order. */
export function sanitizeModuleParams(input: unknown): NotesModuleParams {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return {}
  const out: NotesModuleParams = {}
  const keys = Object.keys(input as Record<string, unknown>).sort()
  for (const key of keys) {
    if (Object.keys(out).length >= MODULE_PARAM_MAX_KEYS) break
    if (!MODULE_PARAM_KEY_RE.test(key)) continue
    const raw = (input as Record<string, unknown>)[key]
    if (typeof raw !== "string") continue
    const value = raw.trim().slice(0, MODULE_PARAM_MAX_VALUE_LENGTH)
    if (value) out[key] = value
  }
  return out
}

/** Reads every `m_*` parameter into a bag (prefix removed). A repeated key keeps its first value. */
export function parseModuleParams(input: string | URLSearchParams): NotesModuleParams {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input
  const raw: Record<string, string> = {}
  for (const [name, value] of params) {
    if (!name.startsWith(MODULE_PARAM_PREFIX)) continue
    const key = name.slice(MODULE_PARAM_PREFIX.length)
    if (!(key in raw)) raw[key] = value
  }
  return sanitizeModuleParams(raw)
}

/** Writes a bag as `m_*` parameters, replacing any that are already there. */
export function writeModuleParams(
  target: URLSearchParams,
  bag: NotesModuleParams,
): URLSearchParams {
  for (const name of [...target.keys()]) {
    if (name.startsWith(MODULE_PARAM_PREFIX)) target.delete(name)
  }
  for (const [key, value] of Object.entries(sanitizeModuleParams(bag))) {
    target.set(`${MODULE_PARAM_PREFIX}${key}`, value)
  }
  return target
}

export function moduleParamsEqual(a: NotesModuleParams, b: NotesModuleParams): boolean {
  const left = sanitizeModuleParams(a)
  const right = sanitizeModuleParams(b)
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key])
}

/** The address of a module view, e.g. for links and notifications. */
export function buildModuleViewHref(view: NotesModuleView, params: NotesModuleParams = {}): string {
  const search = new URLSearchParams({ view })
  writeModuleParams(search, params)
  return `/notes?${search.toString()}`
}

// ─── Settings ────────────────────────────────────────────────────────────────

/** The /notes/settings section that belongs to each module view. */
export const MODULE_SETTINGS_SECTION: Record<NotesModuleView, NotesSettingsKey> = {
  assistant: "ai",
  inbox: "inbox",
  habits: "habits",
  money: "money",
}

/** False when the owner switched the feature behind a view off. */
export function isModuleViewEnabled(
  view: NotesModuleView,
  settings: Pick<NotesSettings, "inbox" | "habits">,
): boolean {
  if (view === "inbox") return settings.inbox.enabled
  if (view === "habits") return settings.habits.enabled
  return true
}

/** The module views to hide from the tabs for these settings. */
export function disabledModuleViews(
  settings: Pick<NotesSettings, "inbox" | "habits">,
): NotesModuleView[] {
  return NOTES_MODULE_VIEWS.filter((view) => !isModuleViewEnabled(view, settings))
}

// ─── Cross-component navigation ──────────────────────────────────────────────

/**
 * Dispatched on `window` to switch the running /notes app to a view without a
 * page load (the command panel uses it). Detail: `NotesOpenViewDetail`.
 */
export const NOTES_OPEN_VIEW_EVENT = "anh:notes-open-view"

export interface NotesOpenViewDetail {
  view: NotesPrimaryView
  params?: NotesModuleParams
}
