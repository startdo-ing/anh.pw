import { asRecord, parseBool, type SettingsSection } from "./helpers"

/** Offline data and queued writes for /notes. */
export interface OfflineSettings {
  enabled: boolean
}

export const offlineSettings: SettingsSection<"offline", OfflineSettings> = {
  key: "offline",
  defaults: { enabled: true },
  parse(raw) {
    return { enabled: parseBool(asRecord(raw).enabled, offlineSettings.defaults.enabled) }
  },
}
