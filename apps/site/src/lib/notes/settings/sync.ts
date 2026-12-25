import { asRecord, parseBool, type SettingsSection } from "./helpers"

/** Calendar feeds in and out. */
export interface SyncSettings {
  enabled: boolean
}

export const syncSettings: SettingsSection<"sync", SyncSettings> = {
  key: "sync",
  defaults: { enabled: false },
  parse(raw) {
    return { enabled: parseBool(asRecord(raw).enabled, syncSettings.defaults.enabled) }
  },
}
