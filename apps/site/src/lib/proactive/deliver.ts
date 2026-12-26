/**
 * Builds a brief from live data, stores it and sends it through `notify()`.
 * Used by the jobs (trigger "schedule") and by "Send now" (trigger "manual").
 */
import { db } from "@anh-pw/db"
import { jobRuns } from "@anh-pw/db/schema"
import { and, eq, inArray } from "drizzle-orm"
import type { AiConfig } from "../ai/config"
import { isPrivateAiAllowed } from "../ai/guard"
import { createTranslator, type Locale } from "../i18n"
import { enabledChannels, getNotesSettings, type NotesSettings } from "../notes/settings"
import { isoWeekKey, shiftDateKey, zonedNow } from "../notes/zonedTime"
import { type NotifyDelivery, notify } from "../notify"
import { type AiSummaryStatus, writeBriefSummary } from "./aiSummary"
import { buildDailyBrief } from "./brief"
import { type BriefSources, loadBriefSources } from "./collect"
import { renderBriefText, renderBriefTitle } from "./render"
import { getLastDeliveredBrief, saveBrief, setBriefDelivered } from "./store"
import type {
  BriefData,
  DailyBriefData,
  ProactiveStatus,
  StoredBrief,
  WeeklyReviewData,
} from "./types"
import { buildWeeklyReview } from "./weeklyReview"
import {
  DAILY_BRIEF_JOB_KEY,
  nextDailyBrief,
  nextWeeklyReview,
  WEEKLY_REVIEW_JOB_KEY,
} from "./windows"

export type BriefTrigger = "schedule" | "manual"

export interface SendBriefOptions {
  now?: Date
  settings?: NotesSettings
  trigger: BriefTrigger
  /** Tests: data to build from instead of the database. */
  sources?: BriefSources
  /** Tests: point the AI call at a fake provider. */
  aiConfigOverride?: Partial<AiConfig>
}

export interface SendBriefResult {
  brief: StoredBrief
  /** Same-origin path of the stored brief. */
  url: string
  delivery: NotifyDelivery
  notificationId: string | null
  /** True when at least one channel reported "sent". */
  delivered: boolean
  ai: AiSummaryStatus
}

export function briefPageUrl(kind: "daily" | "weekly", periodKey: string): string {
  return kind === "weekly"
    ? `/notes/brief?kind=weekly&date=${encodeURIComponent(periodKey)}`
    : `/notes/brief?date=${encodeURIComponent(periodKey)}`
}

/** The language of everything the app sends on its own. */
export function proactiveLocale(settings: NotesSettings): Locale {
  return settings.brief.language
}

function renderOptions(settings: NotesSettings) {
  const translator = createTranslator(proactiveLocale(settings))
  return { t: translator.t, dateLocale: translator.dateLocale }
}

export function buildDailyBriefFromSources(
  sources: BriefSources,
  now: Date,
  settings: NotesSettings,
): DailyBriefData {
  return buildDailyBrief({
    now,
    sections: settings.brief.sections,
    renewalDays: settings.brief.renewalDays,
    notes: sources.notes,
    lockedSpaces: sources.lockedSpaces,
    scheduleItems: sources.scheduleItems,
    people: sources.people,
    goals: sources.goals,
    inboxWaiting: sources.inboxWaiting,
    // Habits switched off means no habit section, also for sources that carry them.
    habits: settings.habits.enabled ? sources.habits : null,
    documents: sources.documents,
  })
}

export function buildWeeklyReviewFromSources(
  sources: BriefSources,
  now: Date,
  settings: NotesSettings,
): WeeklyReviewData {
  return buildWeeklyReview({
    now,
    notes: sources.notes,
    lockedSpaces: sources.lockedSpaces,
    scheduleItems: sources.scheduleItems,
    people: sources.people,
    goals: sources.goals,
    habits: settings.habits.enabled ? sources.habits : null,
  })
}

/** Today's brief from live data. Nothing is stored, nothing is sent, no AI call is made. */
export async function previewBrief(
  kind: "daily" | "weekly",
  options: { now?: Date; settings?: NotesSettings } = {},
): Promise<{ data: BriefData; title: string; text: string }> {
  const now = options.now ?? new Date()
  const settings = options.settings ?? (await getNotesSettings())
  const sources = await loadBriefSources({ now, settings })
  const data =
    kind === "weekly"
      ? buildWeeklyReviewFromSources(sources, now, settings)
      : buildDailyBriefFromSources(sources, now, settings)
  const render = renderOptions(settings)
  return { data, title: renderBriefTitle(data, render), text: renderBriefText(data, render) }
}

async function storeAndSend(
  data: BriefData,
  options: SendBriefOptions & { now: Date; settings: NotesSettings },
): Promise<SendBriefResult> {
  const { settings, now } = options
  const kind = data.kind
  const periodKey = data.kind === "weekly" ? data.weekKey : data.dateKey
  const render = renderOptions(settings)

  const ai = await writeBriefSummary({
    enabled: kind === "weekly" ? settings.weeklyReview.useAi : settings.brief.useAi,
    feature: kind === "weekly" ? "weekly_review" : "brief",
    locale: proactiveLocale(settings),
    briefText: renderBriefText(data, render),
    configOverride: options.aiConfigOverride,
  })

  const brief = await saveBrief({ kind, periodKey, data, summary: ai.summary })
  const url = briefPageUrl(kind, periodKey)
  const result = await notify(
    {
      kind: kind === "weekly" ? "weekly_review" : "brief",
      title: renderBriefTitle(data, render),
      body: renderBriefText(data, { ...render, summary: ai.summary }),
      url,
      // The scheduled send of a period can only ever notify once.
      dedupeKey: options.trigger === "schedule" ? `${kind}-brief:${periodKey}` : undefined,
      // The brief has its own channel switches; the weekly review uses every channel that is on.
      channels: kind === "daily" ? enabledChannels(settings.brief.channels) : undefined,
    },
    { now, settings },
  )

  // A scheduled send that was already notified (same dedupe key) changes nothing:
  // the record of the first delivery stays.
  if (result.id === null && options.trigger === "schedule" && brief.delivered.at) {
    return {
      brief,
      url,
      delivery: result.delivery,
      notificationId: null,
      delivered: false,
      ai: ai.status,
    }
  }

  const delivered = Object.values(result.delivery).some((status) => status === "sent")
  const record = {
    at: now.toISOString(),
    trigger: options.trigger,
    notificationId: result.id,
    channels: result.delivery,
  }
  await setBriefDelivered(brief.id, record)
  return {
    brief: { ...brief, delivered: record },
    url,
    delivery: result.delivery,
    notificationId: result.id,
    delivered,
    ai: ai.status,
  }
}

export async function sendDailyBrief(options: SendBriefOptions): Promise<SendBriefResult> {
  const now = options.now ?? new Date()
  const settings = options.settings ?? (await getNotesSettings())
  const sources = options.sources ?? (await loadBriefSources({ now, settings }))
  const data = buildDailyBriefFromSources(sources, now, settings)
  return storeAndSend(data, { ...options, now, settings })
}

export async function sendWeeklyReview(options: SendBriefOptions): Promise<SendBriefResult> {
  const now = options.now ?? new Date()
  const settings = options.settings ?? (await getNotesSettings())
  const sources = options.sources ?? (await loadBriefSources({ now, settings }))
  const data = buildWeeklyReviewFromSources(sources, now, settings)
  return storeAndSend(data, { ...options, now, settings })
}

/** One line for `job_runs.detail`: channel results only, never content. */
export function describeDelivery(result: SendBriefResult): string {
  const channels = (Object.entries(result.delivery) as Array<[string, string]>)
    .map(([channel, status]) => `${channel}: ${status}`)
    .join(", ")
  return `${channels}; ai: ${result.ai}`
}

// ─── Status for the settings page ────────────────────────────────────────────

export type { ProactiveStatus }

/** The periods around today that the runner has already claimed for a job. */
async function claimedPeriods(jobKey: string, candidates: readonly string[]): Promise<Set<string>> {
  const rows = await db
    .select({ periodKey: jobRuns.periodKey })
    .from(jobRuns)
    .where(and(eq(jobRuns.jobKey, jobKey), inArray(jobRuns.periodKey, [...new Set(candidates)])))
  return new Set(rows.map((row) => row.periodKey))
}

export async function getProactiveStatus(options: {
  now?: Date
  settings?: NotesSettings
  timezone: string
  aiConfigured: boolean
}): Promise<ProactiveStatus> {
  const now = options.now ?? new Date()
  const settings = options.settings ?? (await getNotesSettings())
  // Yesterday (a window that runs past midnight) to a week ahead covers every next run.
  const today = zonedNow(now).dateKey
  const days = Array.from({ length: 10 }, (_, index) => shiftDateKey(today, index - 1))
  const [dailyClaims, weeklyClaims, lastDaily, lastWeekly, privateAllowed] = await Promise.all([
    claimedPeriods(DAILY_BRIEF_JOB_KEY, days),
    claimedPeriods(WEEKLY_REVIEW_JOB_KEY, days.map(isoWeekKey)),
    getLastDeliveredBrief("daily"),
    getLastDeliveredBrief("weekly"),
    isPrivateAiAllowed(),
  ])
  return {
    now: now.toISOString(),
    timezone: options.timezone,
    daily: {
      enabled: settings.brief.enabled,
      next: nextDailyBrief(now, settings, dailyClaims),
      last: lastDaily?.delivered ?? null,
    },
    weekly: {
      enabled: settings.weeklyReview.enabled,
      next: nextWeeklyReview(now, settings, weeklyClaims),
      last: lastWeekly?.delivered ?? null,
    },
    ai: { configured: options.aiConfigured, privateAllowed },
  }
}
