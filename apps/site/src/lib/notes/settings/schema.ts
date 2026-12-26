/**
 * The owner's /notes settings: types, defaults and the parser. Pure (no database
 * imports), so browser code may import from here. Server code reads and writes
 * through `./index`.
 *
 * To extend a section, edit only that section's file. To add a section: create
 * the file, then add it to `NotesSettings` and `SECTIONS` below.
 */
import { type AiSettings, aiSettings, DEFAULT_JOURNAL_REWRITE_PROMPT } from "./ai"
import { type AutomationSettings, automationSettings } from "./automations"
import { type BriefSettings, briefSettings } from "./brief"
import { type CaptureSettings, captureSettings } from "./capture"
import { type HabitSettings, habitSettings } from "./habits"
import { asRecord, type SettingsSection } from "./helpers"
import { type InboxSettings, inboxSettings } from "./inbox"
import { type MoneySettings, moneySettings } from "./money"
import { type NotificationSettings, notificationSettings } from "./notifications"
import { type NudgeSettings, nudgeSettings } from "./nudges"
import { type OfflineSettings, offlineSettings } from "./offline"
import { type SyncSettings, syncSettings } from "./sync"
import { type WeeklyReviewSettings, weeklyReviewSettings } from "./weeklyReview"

export type { BriefSections } from "./brief"
export {
  type ChannelFlags,
  enabledChannels,
  NOTIFY_CHANNELS,
  type NotifyChannel,
  type SettingsSection,
  timeToMinutes,
} from "./helpers"
export type {
  AiSettings,
  AutomationSettings,
  BriefSettings,
  CaptureSettings,
  HabitSettings,
  InboxSettings,
  MoneySettings,
  NotificationSettings,
  NudgeSettings,
  OfflineSettings,
  SyncSettings,
  WeeklyReviewSettings,
}
export { DEFAULT_JOURNAL_REWRITE_PROMPT }

export interface NotesSettings {
  ai: AiSettings
  notifications: NotificationSettings
  brief: BriefSettings
  weeklyReview: WeeklyReviewSettings
  nudges: NudgeSettings
  inbox: InboxSettings
  capture: CaptureSettings
  habits: HabitSettings
  money: MoneySettings
  sync: SyncSettings
  automations: AutomationSettings
  offline: OfflineSettings
}

export type NotesSettingsKey = keyof NotesSettings

const SECTIONS: { [K in NotesSettingsKey]: SettingsSection<K, NotesSettings[K]> } = {
  ai: aiSettings,
  notifications: notificationSettings,
  brief: briefSettings,
  weeklyReview: weeklyReviewSettings,
  nudges: nudgeSettings,
  inbox: inboxSettings,
  capture: captureSettings,
  habits: habitSettings,
  money: moneySettings,
  sync: syncSettings,
  automations: automationSettings,
  offline: offlineSettings,
}

export const NOTES_SETTINGS_KEYS = Object.keys(SECTIONS) as NotesSettingsKey[]

/** Deep partial for patches: objects merge, arrays and scalars replace. */
export type NotesSettingsPatch = {
  [K in NotesSettingsKey]?: DeepPartial<NotesSettings[K]>
}

type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T

/** Validates every section. Unknown sections and keys are dropped; never throws. */
export function parseNotesSettings(raw: unknown): NotesSettings {
  const source = asRecord(raw)
  const out: Record<string, unknown> = {}
  for (const key of NOTES_SETTINGS_KEYS) {
    const section = SECTIONS[key]
    try {
      out[key] = section.parse(source[key])
    } catch {
      out[key] = section.parse(undefined)
    }
  }
  return out as unknown as NotesSettings
}

export const DEFAULT_NOTES_SETTINGS: NotesSettings = parseNotesSettings({})

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"])

/** Objects merge key by key; arrays, scalars and `null` replace. Does not mutate its inputs. */
export function deepMergeSettings(base: unknown, patch: unknown): unknown {
  if (patch === undefined) return base
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return patch
  const baseRecord = asRecord(base)
  const out: Record<string, unknown> = { ...baseRecord }
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(key)) continue
    out[key] = deepMergeSettings(baseRecord[key], value)
  }
  return out
}

/** The parsed result of applying a patch to a settings object. */
export function applyNotesSettingsPatch(current: NotesSettings, patch: unknown): NotesSettings {
  return parseNotesSettings(deepMergeSettings(current, asRecord(patch)))
}
