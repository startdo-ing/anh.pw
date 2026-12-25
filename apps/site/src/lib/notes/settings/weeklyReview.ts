import { asRecord, parseBool, parseInt32, parseTime, type SettingsSection } from "./helpers"

export interface WeeklyReviewSettings {
  enabled: boolean
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  day: number
  /** "HH:MM" in the notes timezone. */
  time: string
  useAi: boolean
}

export const weeklyReviewSettings: SettingsSection<"weeklyReview", WeeklyReviewSettings> = {
  key: "weeklyReview",
  defaults: { enabled: false, day: 7, time: "18:00", useAi: false },
  parse(raw) {
    const source = asRecord(raw)
    const d = weeklyReviewSettings.defaults
    return {
      enabled: parseBool(source.enabled, d.enabled),
      day: parseInt32(source.day, { min: 1, max: 7, fallback: d.day }),
      time: parseTime(source.time, d.time),
      useAi: parseBool(source.useAi, d.useAi),
    }
  },
}
