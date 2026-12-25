import { asRecord, parseBool, parseIntList, type SettingsSection } from "./helpers"

export interface NudgeToggle {
  enabled: boolean
}

export interface NudgeSettings {
  renewals: NudgeToggle
  goals: NudgeToggle
  events: NudgeToggle
  people: NudgeToggle
  /** Days before a renewal or expiry date to nudge; 0 = on the day. */
  renewalDays: number[]
}

function parseToggle(raw: unknown, fallback: NudgeToggle): NudgeToggle {
  return { enabled: parseBool(asRecord(raw).enabled, fallback.enabled) }
}

export const nudgeSettings: SettingsSection<"nudges", NudgeSettings> = {
  key: "nudges",
  defaults: {
    renewals: { enabled: false },
    goals: { enabled: false },
    events: { enabled: false },
    people: { enabled: false },
    renewalDays: [7, 1, 0],
  },
  parse(raw) {
    const source = asRecord(raw)
    const d = nudgeSettings.defaults
    return {
      renewals: parseToggle(source.renewals, d.renewals),
      goals: parseToggle(source.goals, d.goals),
      events: parseToggle(source.events, d.events),
      people: parseToggle(source.people, d.people),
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
