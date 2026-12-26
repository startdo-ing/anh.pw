/**
 * Contracts of the /notes/settings page. Types and pure helpers only: safe to
 * import from Svelte components.
 */
import type { Locale, Messages } from "../../i18n"
import { isValidNotesPrimaryView } from "../urlState"
import type { NotesSettings, NotesSettingsPatch } from "./schema"

/** What the server is configured for (see `./status.ts`). Booleans and the public VAPID key only. */
export interface NotesSettingsStatus {
  timezone: string
  telegramConfigured: boolean
  webPushConfigured: boolean
  /** Public key for `pushManager.subscribe`, or null when web push is not configured. */
  vapidPublicKey: string | null
  /** True when an AI API key is set in the environment. */
  aiConfigured: boolean
}

/** Sections in display order. `activity` is the action log; every other id is a `NotesSettings` key. */
export const SETTINGS_SECTION_IDS = [
  "ai",
  "activity",
  "notifications",
  "brief",
  "weeklyReview",
  "nudges",
  "inbox",
  "capture",
  "habits",
  "money",
  "sync",
  "automations",
  "offline",
] as const

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number]

export const SETTINGS_SECTION_GROUPS: ReadonlyArray<{
  id: "assistant" | "proactive" | "features"
  sections: readonly SettingsSectionId[]
}> = [
  { id: "assistant", sections: ["ai", "activity"] },
  { id: "proactive", sections: ["notifications", "brief", "weeklyReview", "nudges"] },
  {
    id: "features",
    sections: ["inbox", "capture", "habits", "money", "sync", "automations", "offline"],
  },
]

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = "ai"

export function parseSettingsSection(raw: string | null | undefined): SettingsSectionId {
  return (SETTINGS_SECTION_IDS as readonly string[]).includes(raw ?? "")
    ? (raw as SettingsSectionId)
    : DEFAULT_SETTINGS_SECTION
}

/** Query parameters the page shell owns; everything else belongs to the open section. */
const SHELL_PARAMS = new Set(["section", "lang"])

/** The open section's own URL parameters (e.g. `page` of the activity list). */
export function parseSectionParams(input: string | URLSearchParams): Record<string, string> {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input
  const out: Record<string, string> = {}
  for (const [key, value] of params) {
    if (SHELL_PARAMS.has(key) || key in out || !value.trim()) continue
    if (Object.keys(out).length >= 16) break
    out[key] = value.trim().slice(0, 300)
  }
  return out
}

/** The address of a settings section; the default section and empty values are left out. */
export function buildSettingsHref(
  section: SettingsSectionId,
  params: Record<string, string> = {},
): string {
  const search = new URLSearchParams()
  if (section !== DEFAULT_SETTINGS_SECTION) search.set("section", section)
  for (const key of Object.keys(params).sort()) {
    const value = params[key]?.trim()
    if (value && !SHELL_PARAMS.has(key)) search.set(key, value)
  }
  const qs = search.toString()
  return qs ? `/notes/settings?${qs}` : "/notes/settings"
}

export const DEFAULT_NOTES_BACK_HREF = "/notes"
export const SETTINGS_BACK_STORAGE_KEY = "anh:notes:settingsBackHref"
export const NOTES_LAST_MAIN_PAGE_STORAGE_KEY = "anh:notes:lastMainPage"

function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname
}

/**
 * Validates a candidate return target for the /notes/settings Back button.
 * Only accepts same-origin /notes pages (with no view param or a known Notes view).
 */
export function parseNotesReturnHref(
  candidate: string | null | undefined,
  currentOrigin: string,
): string | null {
  const trimmed = candidate?.trim()
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed, currentOrigin)
  } catch {
    return null
  }
  if (url.origin !== currentOrigin) return null
  const pathname = normalizePathname(url.pathname)
  if (pathname !== "/notes") return null
  const rawView = url.searchParams.get("view")
  if (rawView !== null && !isValidNotesPrimaryView(rawView)) return null
  return `${pathname}${url.search}`
}

/** True when `candidate` is a same-origin /notes/settings URL. */
export function isSettingsUrl(
  candidate: string | null | undefined,
  currentOrigin: string,
): boolean {
  const trimmed = candidate?.trim()
  if (!trimmed) return false
  let url: URL
  try {
    url = new URL(trimmed, currentOrigin)
  } catch {
    return false
  }
  return url.origin === currentOrigin && normalizePathname(url.pathname) === "/notes/settings"
}

/**
 * Resolves where the /notes/settings Back button should return the user.
 * Prefers the previous /notes page from `referrer`, preserves it across
 * internal settings navigations/reloads via sessionStorage, and falls back
 * to Timeline (`/notes`) when no previous /notes page can be detected.
 */
export function resolveSettingsBackHref(options: {
  referrer?: string | null
  origin: string
  storedBackHref?: string | null
  lastMainPage?: string | null
}): { href: string; persist: string | null } {
  const fromReferrer = parseNotesReturnHref(options.referrer, options.origin)
  if (fromReferrer) {
    return { href: fromReferrer, persist: fromReferrer }
  }

  const validStored = parseNotesReturnHref(options.storedBackHref, options.origin)
  const validLastMain = parseNotesReturnHref(options.lastMainPage, options.origin)
  if (isSettingsUrl(options.referrer, options.origin)) {
    const kept = validStored ?? validLastMain
    return {
      href: kept ?? DEFAULT_NOTES_BACK_HREF,
      persist: kept,
    }
  }

  if (options.referrer?.trim()) {
    // Arrived from a non-Notes page (e.g. /dash, /, external link): do not reuse stale Notes state.
    return { href: DEFAULT_NOTES_BACK_HREF, persist: null }
  }

  if (validStored) {
    return { href: validStored, persist: validStored }
  }

  if (validLastMain) {
    return { href: validLastMain, persist: validLastMain }
  }

  return { href: DEFAULT_NOTES_BACK_HREF, persist: null }
}

export type SettingsSaveResult = { ok: true } | { ok: false; error: string }

/** The one props contract every section component receives. */
export interface NotesSettingsSectionProps {
  /** The saved settings. Sections edit a draft and call `onSave` with their own slice. */
  settings: NotesSettings
  status: NotesSettingsStatus
  messages: Messages
  locale: Locale
  /** Saves a partial patch; resolves once the page shows the saved settings. */
  onSave(patch: NotesSettingsPatch): Promise<SettingsSaveResult>
  /** The section's own URL parameters (selection, page, filters). Never mutate. */
  params: Record<string, string>
  /** Replaces the section's URL parameters. Pushes a history entry unless `replace` is set. */
  onParamsChange(next: Record<string, string>, options?: { replace?: boolean }): void
}
