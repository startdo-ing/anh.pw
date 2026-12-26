/**
 * One brief, three renderings. `buildBriefRenderModel` turns the stored,
 * locale-neutral data into headings and lines in the reader's language; the
 * plain-text (Telegram, push, the bell), HTML and page renderings all read that
 * model, so they can never disagree. Pure and browser-safe.
 *
 * One deliberate difference: a vault document is named by its title only on
 * the page inside the app. The text and HTML renderings leave the app
 * (Telegram, web push, the AI opening), so they name its type instead
 * ("Passport"), never the title. See `redactDocuments`.
 */
import type { en as proactiveEn } from "../i18n/modules/proactive"
import type {
  BriefBirthdayItem,
  BriefData,
  BriefDocumentItem,
  BriefEventItem,
  BriefHabitItem,
  BriefList,
  BriefRenewalItem,
  BriefTaskItem,
  DailyBriefData,
  ReviewHabitItem,
  WeeklyReviewData,
} from "./types"

export type ProactiveMessageKey = keyof typeof proactiveEn
export type ProactiveT = (
  key: ProactiveMessageKey,
  vars?: Record<string, string | number>,
) => string

export interface BriefRenderOptions {
  t: ProactiveT
  /** BCP 47 tag for dates, e.g. "vi-VN". */
  dateLocale: string
  /** Optional opening paragraph (the AI summary). */
  summary?: string
  /**
   * Name vault documents by their type instead of their title. Off for the
   * model the page reads; on by default in `renderBriefText` and
   * `renderBriefHtml`, whose output is sent outside the app.
   */
  redactDocuments?: boolean
}

export type RenderTone = "warn" | "accent" | "good" | "neutral"

export interface RenderLine {
  /** Shown before the title: a time, "All day", a date. */
  lead?: string
  title: string
  badge?: { text: string; tone: RenderTone }
  meta: string[]
  url?: string
}

export type RenderBlockId =
  | "events_today"
  | "events_tomorrow"
  | "tasks_today"
  | "tasks_overdue"
  | "habits_today"
  | "renewals"
  | "goals"
  | "people"
  | "birthdays"
  | "review_done"
  | "review_missed"
  | "review_goals"
  | "review_habits"
  | "review_people"
  | "review_journal"
  | "next_events"
  | "next_tasks"
  | "next_renewals"
  | "next_birthdays"

export interface RenderBlock {
  id: RenderBlockId
  heading: string
  /** How many items there are in all; `lines` may hold fewer. */
  total: number
  lines: RenderLine[]
  /** A sentence under the list (e.g. "3 active goals had no check-in"). */
  note?: string
  /** Shown instead of the list when it is empty and the block is still worth showing. */
  emptyText?: string
}

export interface BriefRenderModel {
  kind: "daily" | "weekly"
  title: string
  summary: string
  /** Set when there is nothing to show: the whole brief is this sentence. */
  emptyText: string | null
  blocks: RenderBlock[]
  /** Short closing lines (e.g. the Inbox count), each with an optional link. */
  footer: Array<{ text: string; url?: string }>
}

// ─── Dates ───────────────────────────────────────────────────────────────────

function dateFromKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function formatDate(
  dateKey: string,
  dateLocale: string,
  options: Intl.DateTimeFormatOptions,
): string {
  try {
    return new Intl.DateTimeFormat(dateLocale, { ...options, timeZone: "UTC" }).format(
      dateFromKey(dateKey),
    )
  } catch {
    return dateKey
  }
}

export function formatLongDay(dateKey: string, dateLocale: string): string {
  return formatDate(dateKey, dateLocale, { weekday: "long", day: "numeric", month: "long" })
}

export function formatShortDay(dateKey: string, dateLocale: string): string {
  return formatDate(dateKey, dateLocale, { weekday: "short", day: "numeric", month: "numeric" })
}

function formatDayMonth(dateKey: string, dateLocale: string): string {
  return formatDate(dateKey, dateLocale, { day: "numeric", month: "numeric" })
}

/** "today", "tomorrow", "in 5 days", "yesterday", "3 days ago". */
export function relativeDay(t: ProactiveT, days: number): string {
  if (days === 0) return t("proactive.day.today")
  if (days === 1) return t("proactive.day.tomorrow")
  if (days === -1) return t("proactive.day.yesterday")
  return days > 0
    ? t("proactive.day.inDays", { days })
    : t("proactive.day.daysAgo", { days: Math.abs(days) })
}

// ─── Lines ───────────────────────────────────────────────────────────────────

function eventLine(
  event: BriefEventItem,
  options: BriefRenderOptions,
  withDay: boolean,
): RenderLine {
  const { t } = options
  const time = event.startTime
    ? event.endTime
      ? `${event.startTime}–${event.endTime}`
      : event.startTime
    : t("proactive.brief.allDay")
  const meta: string[] = []
  if (event.location) meta.push(event.location)
  if (event.people.length > 0) {
    meta.push(t("proactive.brief.withPeople", { names: event.people.slice(0, 4).join(", ") }))
  }
  if (event.lunarBadge) meta.push(event.lunarBadge)
  if (event.yearsCount && event.yearsCount > 0) {
    meta.push(t("proactive.brief.years", { count: event.yearsCount }))
  }
  return {
    lead: withDay ? `${formatShortDay(event.dateKey, options.dateLocale)} · ${time}` : time,
    title: event.title,
    meta,
    url: event.url,
  }
}

function taskLine(
  task: BriefTaskItem,
  options: BriefRenderOptions,
  mode: "today" | "overdue" | "dated" | "plain",
): RenderLine {
  const { t } = options
  const meta: string[] = []
  if (task.priority === "urgent") meta.push(t("proactive.priority.urgent"))
  else if (task.priority === "high") meta.push(t("proactive.priority.high"))
  if (task.space) meta.push(task.space)
  const line: RenderLine = { title: task.title || t("proactive.untitled"), meta, url: task.url }
  if (mode === "today" && task.dueTime) line.lead = task.dueTime
  if (mode === "dated" && task.dueDateKey) {
    line.lead = formatShortDay(task.dueDateKey, options.dateLocale)
  }
  if (mode === "overdue" && task.overdueDays > 0) {
    line.badge = {
      text:
        task.overdueDays === 1
          ? t("proactive.brief.lateOne")
          : t("proactive.brief.lateDays", { days: task.overdueDays }),
      tone: "warn",
    }
  }
  return line
}

function renewalLine(item: BriefRenewalItem, options: BriefRenderOptions): RenderLine {
  const { t } = options
  const meta = [item.propertyKey, formatDayMonth(item.dateKey, options.dateLocale)]
  if (item.space) meta.push(item.space)
  return {
    title: item.title || t("proactive.untitled"),
    badge: {
      text: relativeDay(t, item.daysLeft),
      tone: item.daysLeft < 0 ? "warn" : item.daysLeft <= 1 ? "accent" : "neutral",
    },
    meta,
    url: item.url,
  }
}

/** "Passport", "Insurance"… in the reader's language. */
export function documentTypeLabel(t: ProactiveT, docType: string): string {
  return t(`proactive.docType.${docType}` as ProactiveMessageKey)
}

function documentLine(item: BriefDocumentItem, options: BriefRenderOptions): RenderLine {
  const { t } = options
  const typeLabel = documentTypeLabel(t, item.docType)
  const date = formatDayMonth(item.dateKey, options.dateLocale)
  const marker = t("proactive.brief.document")
  const redact = options.redactDocuments === true
  // The type "other" is already called "Document": the marker would say it twice.
  const meta = redact
    ? item.docType === "other"
      ? [date]
      : [marker, date]
    : item.docType === "other"
      ? [marker, date]
      : [marker, typeLabel, date]
  return {
    title: redact ? typeLabel : item.title || typeLabel,
    badge: {
      text: relativeDay(t, item.daysLeft),
      tone: item.daysLeft < 0 ? "warn" : item.daysLeft <= 1 ? "accent" : "neutral",
    },
    meta,
    url: item.url,
  }
}

function streakText(t: ProactiveT, streak: number, unit: "day" | "week"): string | null {
  if (streak <= 0) return null
  return unit === "week"
    ? t("proactive.brief.streakWeeks", { count: streak })
    : t("proactive.brief.streakDays", { count: streak })
}

function habitLine(item: BriefHabitItem, options: BriefRenderOptions): RenderLine {
  const { t } = options
  const meta: string[] = []
  if (item.cadence === "weekly") {
    meta.push(t("proactive.brief.habitWeek", { done: item.weekDone, target: item.weekTarget }))
  }
  const streak = streakText(t, item.streak, item.streakUnit)
  if (streak) meta.push(streak)
  // A habit asked for several times a day shows how far it is ("3/8").
  const progress = `${item.count}/${item.target}`
  return {
    title: item.name,
    badge: item.done
      ? {
          text: item.target > 1 ? progress : t("proactive.brief.habitDone"),
          tone: "good",
        }
      : {
          text: item.target > 1 ? progress : t("proactive.brief.habitOpen"),
          tone: "neutral",
        },
    meta,
    url: item.url,
  }
}

function reviewHabitLine(item: ReviewHabitItem, options: BriefRenderOptions): RenderLine {
  const streak = streakText(options.t, item.streak, item.streakUnit)
  return {
    title: item.name,
    badge: {
      text: `${item.done}/${item.expected}`,
      tone: item.done >= item.expected ? "good" : "neutral",
    },
    meta: streak ? [streak] : [],
    url: item.url,
  }
}

/**
 * Renewals read from notes and document expiries from the vault as one list,
 * soonest first. Each list was capped on its own; the total counts both.
 */
function renewalsBlock(data: DailyBriefData, options: BriefRenderOptions): RenderBlock | null {
  const renewals = data.sections.renewals
  const documents = data.sections.documents
  const total = (renewals?.total ?? 0) + (documents?.total ?? 0)
  if (total === 0) return null
  const dated = [
    ...(renewals?.items ?? []).map((item) => ({
      dateKey: item.dateKey,
      line: renewalLine(item, options),
    })),
    ...(documents?.items ?? []).map((item) => ({
      dateKey: item.dateKey,
      line: documentLine(item, options),
    })),
  ]
  // A stable sort: on the same date the note-based renewals stay first.
  dated.sort((a, b) => a.dateKey.localeCompare(b.dateKey))
  return {
    id: "renewals",
    heading: options.t("proactive.brief.renewals"),
    total,
    lines: dated.map((entry) => entry.line),
  }
}

function birthdayLine(item: BriefBirthdayItem, options: BriefRenderOptions): RenderLine {
  const { t } = options
  const meta = [formatDayMonth(item.dateKey, options.dateLocale)]
  if (item.age && item.age > 0) meta.push(t("proactive.brief.turns", { age: item.age }))
  if (item.lunarBadge) meta.push(item.lunarBadge)
  return {
    title: item.name,
    badge: {
      text: relativeDay(t, item.daysUntil),
      tone: item.daysUntil <= 1 ? "accent" : "neutral",
    },
    meta,
    url: item.url,
  }
}

function block<T>(
  id: RenderBlockId,
  heading: string,
  list: BriefList<T> | undefined,
  toLine: (item: T) => RenderLine,
): RenderBlock | null {
  if (!list || list.total === 0) return null
  return { id, heading, total: list.total, lines: list.items.map(toLine) }
}

function compact(blocks: Array<RenderBlock | null>): RenderBlock[] {
  return blocks.filter((item): item is RenderBlock => item !== null)
}

// ─── Models ──────────────────────────────────────────────────────────────────

function dailyModel(data: DailyBriefData, options: BriefRenderOptions): BriefRenderModel {
  const { t } = options
  const s = data.sections
  const blocks = compact([
    block("events_today", t("proactive.brief.eventsToday"), s.events?.today, (item) =>
      eventLine(item, options, false),
    ),
    block("events_tomorrow", t("proactive.brief.eventsTomorrow"), s.events?.tomorrow, (item) =>
      eventLine(item, options, false),
    ),
    block("tasks_today", t("proactive.brief.tasksToday"), s.tasks?.today, (item) =>
      taskLine(item, options, "today"),
    ),
    block("tasks_overdue", t("proactive.brief.tasksOverdue"), s.tasks?.overdue, (item) =>
      taskLine(item, options, "overdue"),
    ),
    block("habits_today", t("proactive.brief.habits"), s.habits, (item) =>
      habitLine(item, options),
    ),
    renewalsBlock(data, options),
    block("goals", t("proactive.brief.goals"), s.goals, (goal) => ({
      title: goal.title,
      badge:
        goal.reason === "at_risk"
          ? { text: t("proactive.brief.goalAtRisk"), tone: "warn" as const }
          : {
              text: t("proactive.brief.goalStale", { days: goal.daysSinceTouch ?? 0 }),
              tone: "neutral" as const,
            },
      meta: [`${goal.progressPercent}%`],
      url: goal.url,
    })),
    block("people", t("proactive.brief.people"), s.people, (person) => ({
      title: person.name,
      meta: [
        person.daysSinceContact === null
          ? t("proactive.brief.personNever")
          : t("proactive.brief.personSince", { days: person.daysSinceContact }),
        t("proactive.brief.personCadence", { days: person.cadenceDays }),
      ],
      url: person.url,
    })),
    block("birthdays", t("proactive.brief.birthdays"), s.birthdays, (item) =>
      birthdayLine(item, options),
    ),
  ])

  const footer: BriefRenderModel["footer"] = []
  if (data.counts.inboxWaiting) {
    footer.push({
      text: t("proactive.brief.inbox", { count: data.counts.inboxWaiting }),
      url: "/notes?view=inbox",
    })
  }

  return {
    kind: "daily",
    title: t("proactive.brief.title", { date: formatLongDay(data.dateKey, options.dateLocale) }),
    summary: (options.summary ?? "").trim(),
    emptyText: blocks.length === 0 && footer.length === 0 ? t("proactive.brief.empty") : null,
    blocks,
    footer,
  }
}

export const REVIEW_PROMPT_COUNT = 6

function weeklyModel(data: WeeklyReviewData, options: BriefRenderOptions): BriefRenderModel {
  const { t } = options
  const goalsBlock = block("review_goals", t("proactive.review.goals"), data.goals, (goal) => {
    const meta = [t("proactive.review.checkins", { count: goal.checkins })]
    if (goal.valueDelta !== null && goal.valueDelta !== 0) {
      const sign = goal.valueDelta > 0 ? "+" : "−"
      meta.push(`${sign}${Math.abs(goal.valueDelta)}${goal.unit ? ` ${goal.unit}` : ""}`)
    }
    meta.push(`${goal.progressPercent}%`)
    return { title: goal.title, meta, url: goal.url }
  })
  const untouchedNote =
    data.goalsUntouched > 0
      ? t("proactive.review.goalsUntouched", { count: data.goalsUntouched })
      : undefined
  const goals: RenderBlock | null = goalsBlock
    ? { ...goalsBlock, note: untouchedNote }
    : untouchedNote
      ? {
          id: "review_goals",
          heading: t("proactive.review.goals"),
          total: 0,
          lines: [],
          note: untouchedNote,
        }
      : null

  const promptIndex = Math.abs(Math.round(data.journalPrompt)) % REVIEW_PROMPT_COUNT
  const journal: RenderBlock = {
    id: "review_journal",
    heading: t("proactive.review.journal"),
    total: 0,
    lines: [
      {
        title: t(`proactive.review.prompt.${promptIndex}` as ProactiveMessageKey),
        meta: [],
        url: data.journalUrl,
      },
    ],
  }

  const blocks = compact([
    block("review_done", t("proactive.review.done"), data.done, (item) =>
      taskLine(item, options, "plain"),
    ),
    block("review_missed", t("proactive.review.missed"), data.missed, (item) =>
      taskLine(item, options, "overdue"),
    ),
    goals,
    block("review_habits", t("proactive.review.habits"), data.habits, (item) =>
      reviewHabitLine(item, options),
    ),
    block("review_people", t("proactive.review.people"), data.people, (person) => ({
      lead: formatShortDay(person.dateKey, options.dateLocale),
      title: person.name,
      meta: [],
      url: person.url,
    })),
    journal,
    block("next_events", t("proactive.review.nextEvents"), data.nextWeek.events, (item) =>
      eventLine(item, options, true),
    ),
    block("next_tasks", t("proactive.review.nextTasks"), data.nextWeek.tasks, (item) =>
      taskLine(item, options, "dated"),
    ),
    block("next_renewals", t("proactive.review.nextRenewals"), data.nextWeek.renewals, (item) =>
      renewalLine(item, options),
    ),
    block("next_birthdays", t("proactive.review.nextBirthdays"), data.nextWeek.birthdays, (item) =>
      birthdayLine(item, options),
    ),
  ])

  return {
    kind: "weekly",
    title: t("proactive.review.title", {
      start: formatDayMonth(data.startDateKey, options.dateLocale),
      end: formatDayMonth(data.endDateKey, options.dateLocale),
    }),
    summary: (options.summary ?? "").trim(),
    // The journal prompt is always there, so an empty week still says something.
    emptyText: data.isEmpty ? t("proactive.review.empty") : null,
    blocks,
    footer: [],
  }
}

export function buildBriefRenderModel(
  data: BriefData,
  options: BriefRenderOptions,
): BriefRenderModel {
  return data.kind === "weekly" ? weeklyModel(data, options) : dailyModel(data, options)
}

/** The notification title: "Daily brief · Friday, 25 December". */
export function renderBriefTitle(data: BriefData, options: BriefRenderOptions): string {
  return buildBriefRenderModel(data, options).title
}

// ─── Plain text ──────────────────────────────────────────────────────────────

const TEXT_LINES_PER_BLOCK = 6

function lineText(line: RenderLine): string {
  const head = line.lead ? `${line.lead} ${line.title}` : line.title
  const tail = [line.badge?.text, ...line.meta].filter(Boolean)
  return tail.length > 0 ? `${head} · ${tail.join(" · ")}` : head
}

/**
 * The body of the notification (the title is separate). Lists are shortened to
 * a few lines each with "and N more": the page has the rest.
 */
export function renderBriefText(data: BriefData, options: BriefRenderOptions): string {
  const model = buildBriefRenderModel(data, {
    ...options,
    redactDocuments: options.redactDocuments ?? true,
  })
  const parts: string[] = []
  if (model.summary) parts.push(model.summary)
  if (model.emptyText) parts.push(model.emptyText)
  for (const item of model.blocks) {
    const lines = [item.total > 0 ? `${item.heading} (${item.total})` : item.heading]
    for (const line of item.lines.slice(0, TEXT_LINES_PER_BLOCK)) lines.push(`• ${lineText(line)}`)
    const hidden = item.total - Math.min(item.lines.length, TEXT_LINES_PER_BLOCK)
    if (hidden > 0) lines.push(options.t("proactive.brief.more", { count: hidden }))
    if (item.note) lines.push(item.note)
    parts.push(lines.join("\n"))
  }
  if (model.footer.length > 0) parts.push(model.footer.map((item) => item.text).join("\n"))
  return parts.join("\n\n")
}

// ─── HTML ────────────────────────────────────────────────────────────────────

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

/** Only same-origin paths become links; anything else is printed as plain text. */
function safeHref(url: string | undefined): string | null {
  if (!url?.startsWith("/") || url.startsWith("//") || url.includes("\\")) return null
  return escapeHtml(url)
}

function linkHtml(text: string, url: string | undefined): string {
  const href = safeHref(url)
  return href ? `<a href="${href}">${escapeHtml(text)}</a>` : escapeHtml(text)
}

/**
 * A self-contained, fully escaped HTML fragment of the whole brief. Like the
 * text, it is meant to be sent somewhere, so vault documents are named by type
 * unless `redactDocuments: false` is passed.
 */
export function renderBriefHtml(data: BriefData, options: BriefRenderOptions): string {
  const model = buildBriefRenderModel(data, {
    ...options,
    redactDocuments: options.redactDocuments ?? true,
  })
  const out: string[] = [
    `<article class="brief" data-kind="${model.kind}">`,
    `<h1>${escapeHtml(model.title)}</h1>`,
  ]
  if (model.summary) out.push(`<p class="brief-summary">${escapeHtml(model.summary)}</p>`)
  if (model.emptyText) out.push(`<p class="brief-empty">${escapeHtml(model.emptyText)}</p>`)
  for (const item of model.blocks) {
    out.push(`<section data-block="${item.id}">`)
    const count = item.total > 0 ? ` <span class="brief-count">${item.total}</span>` : ""
    out.push(`<h2>${escapeHtml(item.heading)}${count}</h2>`)
    if (item.lines.length > 0) {
      out.push("<ul>")
      for (const line of item.lines) {
        const pieces: string[] = []
        if (line.lead) pieces.push(`<span class="brief-lead">${escapeHtml(line.lead)}</span>`)
        pieces.push(linkHtml(line.title, line.url))
        if (line.badge) {
          pieces.push(
            `<span class="brief-badge" data-tone="${line.badge.tone}">${escapeHtml(line.badge.text)}</span>`,
          )
        }
        for (const meta of line.meta) {
          pieces.push(`<span class="brief-meta">${escapeHtml(meta)}</span>`)
        }
        out.push(`<li>${pieces.join(" ")}</li>`)
      }
      out.push("</ul>")
    }
    const hidden = item.total - item.lines.length
    if (hidden > 0) {
      out.push(
        `<p class="brief-more">${escapeHtml(options.t("proactive.brief.more", { count: hidden }))}</p>`,
      )
    }
    if (item.note) out.push(`<p class="brief-note">${escapeHtml(item.note)}</p>`)
    out.push("</section>")
  }
  for (const item of model.footer) {
    out.push(`<p class="brief-footer">${linkHtml(item.text, item.url)}</p>`)
  }
  out.push("</article>")
  return out.join("\n")
}
