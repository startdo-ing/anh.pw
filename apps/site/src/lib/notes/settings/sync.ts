import { asRecord, parseBool, parseInt32, type SettingsSection } from "./helpers"

/** What the private feed of the owner's own calendar carries. */
export interface SyncFeedSettings {
  /** Meetings (MRs) as well as events. */
  includeMeetings: boolean
  includeBirthdays: boolean
  /** Agenda, outcome and attendee names. Off: title, time and place only. */
  includeDetails: boolean
  /** How far back one-off events go, in days. */
  pastDays: number
  /** How far ahead one-off and lunar events go, in days. */
  futureDays: number
}

/** Calendar feeds in and out. */
export interface SyncSettings {
  /** Gates the refresh job, the external events in the calendar and the feed. */
  enabled: boolean
  feed: SyncFeedSettings
}

export const syncSettings: SettingsSection<"sync", SyncSettings> = {
  key: "sync",
  defaults: {
    enabled: false,
    feed: {
      includeMeetings: true,
      includeBirthdays: true,
      includeDetails: false,
      pastDays: 30,
      futureDays: 365,
    },
  },
  parse(raw) {
    const source = asRecord(raw)
    const feed = asRecord(source.feed)
    const d = syncSettings.defaults
    return {
      enabled: parseBool(source.enabled, d.enabled),
      feed: {
        includeMeetings: parseBool(feed.includeMeetings, d.feed.includeMeetings),
        includeBirthdays: parseBool(feed.includeBirthdays, d.feed.includeBirthdays),
        includeDetails: parseBool(feed.includeDetails, d.feed.includeDetails),
        pastDays: parseInt32(feed.pastDays, { min: 0, max: 730, fallback: d.feed.pastDays }),
        futureDays: parseInt32(feed.futureDays, {
          min: 30,
          max: 1095,
          fallback: d.feed.futureDays,
        }),
      },
    }
  },
}
