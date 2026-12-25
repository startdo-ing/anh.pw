import { asRecord, parseBool, type SettingsSection } from "./helpers"

/** "When X then Y" rules. */
export interface AutomationSettings {
  enabled: boolean
}

export const automationSettings: SettingsSection<"automations", AutomationSettings> = {
  key: "automations",
  defaults: { enabled: false },
  parse(raw) {
    return { enabled: parseBool(asRecord(raw).enabled, automationSettings.defaults.enabled) }
  },
}
