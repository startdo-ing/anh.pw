import {
  asRecord,
  type ChannelFlags,
  parseBool,
  parseFlags,
  parseTime,
  type SettingsSection,
} from "./helpers"

export interface NotificationSettings {
  /** Master switch per channel. A channel that is off here is never used. */
  channels: ChannelFlags
  /** While active, in-app notifications are still stored; Telegram and push are skipped. */
  quietHours: { enabled: boolean; start: string; end: string }
}

export const notificationSettings: SettingsSection<"notifications", NotificationSettings> = {
  key: "notifications",
  defaults: {
    channels: { inapp: true, telegram: false, webpush: false },
    quietHours: { enabled: false, start: "22:00", end: "07:00" },
  },
  parse(raw) {
    const source = asRecord(raw)
    const quiet = asRecord(source.quietHours)
    const d = notificationSettings.defaults
    return {
      channels: parseFlags(source.channels, d.channels),
      quietHours: {
        enabled: parseBool(quiet.enabled, d.quietHours.enabled),
        start: parseTime(quiet.start, d.quietHours.start),
        end: parseTime(quiet.end, d.quietHours.end),
      },
    }
  },
}
