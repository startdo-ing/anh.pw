/**
 * Server access to the owner's /notes settings (stored as JSON under the
 * `site_settings` key `notes_settings`). Browser code imports from `./schema`.
 */
import { getSetting, setSetting } from "../../models/siteSettings"
import {
  applyNotesSettingsPatch,
  DEFAULT_NOTES_SETTINGS,
  type NotesSettings,
  type NotesSettingsPatch,
  parseNotesSettings,
} from "./schema"

export * from "./schema"

export const NOTES_SETTINGS_KEY = "notes_settings"

const CACHE_TTL_MS = 5_000
let cached: { value: NotesSettings; at: number } | null = null

function parseStored(raw: string): NotesSettings {
  if (!raw.trim()) return parseNotesSettings({})
  try {
    return parseNotesSettings(JSON.parse(raw))
  } catch {
    return parseNotesSettings({})
  }
}

async function readFresh(): Promise<NotesSettings> {
  const value = parseStored(await getSetting(NOTES_SETTINGS_KEY))
  cached = { value, at: Date.now() }
  return value
}

/** Parsed settings. Cached in-process for a few seconds; a write invalidates the cache. */
export async function getNotesSettings(): Promise<NotesSettings> {
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value
  return readFresh()
}

/** Like `getNotesSettings`, but falls back to the defaults when the database is unreachable. */
export async function getNotesSettingsOrDefaults(): Promise<NotesSettings> {
  try {
    return await getNotesSettings()
  } catch {
    return DEFAULT_NOTES_SETTINGS
  }
}

/** Deep-merges the patch into the stored settings, validates and saves. Returns the result. */
export async function updateNotesSettings(patch: NotesSettingsPatch): Promise<NotesSettings> {
  const current = await readFresh()
  const next = applyNotesSettingsPatch(current, patch)
  await setSetting(NOTES_SETTINGS_KEY, JSON.stringify(next))
  cached = { value: next, at: Date.now() }
  return next
}

/** Drops the in-process cache (tests, or after writing the row some other way). */
export function invalidateNotesSettingsCache(): void {
  cached = null
}
