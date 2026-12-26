import { asRecord, parseBool, parseIntList, parseTime, type SettingsSection } from "./helpers"

export interface NudgeToggle {
  enabled: boolean
}

export interface NudgeSettings {
  /** "HH:MM" in the notes timezone: nudges are sent from this time until 12 hours later. */
  time: string
  renewals: NudgeToggle
  goals: NudgeToggle
  events: NudgeToggle
  people: NudgeToggle
  /**
   * Expiry reminders for documents in the vault, on the lead times stored on
   * each document. Telegram and web push never carry a document's title.
   */
  documents: NudgeToggle
  /** Days before a renewal or expiry date to nudge; 0 = on the day. */
  renewalDays: number[]
}

function parseToggle(raw: unknown, fallback: NudgeToggle): NudgeToggle {
  return { enabled: parseBool(asRecord(raw).enabled, fallback.enabled) }
}

export const nudgeSettings: SettingsSection<"nudges", NudgeSettings> = {
  key: "nudges",
  defaults: {
    time: "08:00",
    renewals: { enabled: false },
    goals: { enabled: false },
    events: { enabled: false },
    people: { enabled: false },
    documents: { enabled: false },
    renewalDays: [7, 1, 0],
  },
  parse(raw) {
    const source = asRecord(raw)
    const d = nudgeSettings.defaults
    return {
      time: parseTime(source.time, d.time),
      renewals: parseToggle(source.renewals, d.renewals),
      goals: parseToggle(source.goals, d.goals),
      events: parseToggle(source.events, d.events),
      people: parseToggle(source.people, d.people),
      documents: parseToggle(source.documents, d.documents),
      renewalDays: parseIntList(source.renewalDays, {
        min: 0,
        max: 90,
        fallback: d.renewalDays,
        maxLength: 8,
        order: "desc",
      }),
    }
  },
}
