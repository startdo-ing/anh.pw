import {
  asRecord,
  type ChannelFlags,
  parseBool,
  parseFlags,
  parseInt32,
  parseIntList,
  parseOneOf,
  parseTime,
  type SettingsSection,
} from "./helpers"

export interface BriefSections {
  events: boolean
  tasks: boolean
  renewals: boolean
  goals: boolean
  people: boolean
  birthdays: boolean
  /** Habits due today. Shown only while `habits.enabled` is on too. */
  habits: boolean
  /** Document expiries from the vault, listed with the renewals. */
  documents: boolean
}

export const BRIEF_LANGUAGES = ["vi", "en", "zh"] as const
export type BriefLanguage = (typeof BRIEF_LANGUAGES)[number]

export interface BriefSettings {
  enabled: boolean
  /** "HH:MM" in the notes timezone. */
  time: string
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  days: number[]
  /** How long after `time` a missed brief is still sent (e.g. after a restart). */
  graceMinutes: number
  sections: BriefSections
  /** Renewals and expiries are listed when they fall within this many days. */
  renewalDays: number
  /** Language of everything the app sends on its own: brief, weekly review, nudges. */
  language: BriefLanguage
  /** Off: assembled from the data, nothing is sent to the AI provider. */
  useAi: boolean
  /** Channels for the brief; the master switches in `notifications.channels` still apply. */
  channels: ChannelFlags
}

export const briefSettings: SettingsSection<"brief", BriefSettings> = {
  key: "brief",
  defaults: {
    enabled: false,
    time: "07:00",
    days: [1, 2, 3, 4, 5, 6, 7],
    graceMinutes: 240,
    sections: {
      events: true,
      tasks: true,
      renewals: true,
      goals: true,
      people: true,
      birthdays: true,
      habits: true,
      documents: true,
    },
    renewalDays: 14,
    language: "vi",
    useAi: false,
    channels: { inapp: true, telegram: true, webpush: true },
  },
  parse(raw) {
    const source = asRecord(raw)
    const d = briefSettings.defaults
    return {
      enabled: parseBool(source.enabled, d.enabled),
      time: parseTime(source.time, d.time),
      days: parseIntList(source.days, { min: 1, max: 7, fallback: d.days }),
      graceMinutes: parseInt32(source.graceMinutes, {
        min: 15,
        max: 720,
        fallback: d.graceMinutes,
      }),
      sections: parseFlags(source.sections, d.sections),
      renewalDays: parseInt32(source.renewalDays, { min: 1, max: 90, fallback: d.renewalDays }),
      language: parseOneOf(source.language, BRIEF_LANGUAGES, d.language),
      useAi: parseBool(source.useAi, d.useAi),
      channels: parseFlags(source.channels, d.channels),
    }
  },
}
