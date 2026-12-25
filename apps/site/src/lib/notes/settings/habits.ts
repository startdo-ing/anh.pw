import { asRecord, parseBool, type SettingsSection } from "./helpers"

export interface HabitSettings {
  /** Off hides the Habits view. */
  enabled: boolean
}

export const habitSettings: SettingsSection<"habits", HabitSettings> = {
  key: "habits",
  defaults: { enabled: true },
  parse(raw) {
    return { enabled: parseBool(asRecord(raw).enabled, habitSettings.defaults.enabled) }
  },
}
