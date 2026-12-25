import { asRecord, parseBool, type SettingsSection } from "./helpers"

export interface InboxSettings {
  /** Off hides the Inbox view; captures land in the timeline as before. */
  enabled: boolean
  /** Suggest a Space, tags and dates as soon as an item arrives. */
  autoTriage: boolean
}

export const inboxSettings: SettingsSection<"inbox", InboxSettings> = {
  key: "inbox",
  defaults: { enabled: true, autoTriage: false },
  parse(raw) {
    const source = asRecord(raw)
    const d = inboxSettings.defaults
    return {
      enabled: parseBool(source.enabled, d.enabled),
      autoTriage: parseBool(source.autoTriage, d.autoTriage),
    }
  },
}
