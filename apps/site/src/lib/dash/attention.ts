/**
 * "Needs attention" rules for the dash overview.
 *
 * Pure: everything comes in through `AttentionInput`, so the rules can be unit tested
 * without a database. The page gathers the facts and renders whatever comes back.
 */
import { countLabel, formatRelativeTime } from "./format"
import type { DashIconName } from "./icons"
import type { IntegrationStatus } from "./integrations"

const DAY_MS = 86_400_000

/** Scheduled posts inside this window are listed. */
export const SCHEDULE_WINDOW_DAYS = 7
/** A draft nobody has touched for this long is called stale. */
export const STALE_DRAFT_DAYS = 30
/** Tokens expiring inside this window are listed. */
export const TOKEN_EXPIRY_WINDOW_DAYS = 14
/** Inside this window an expiring token is urgent instead of upcoming. */
export const TOKEN_EXPIRY_URGENT_DAYS = 3
/** Pending comments older than this are urgent. */
export const COMMENT_URGENT_DAYS = 3

/**
 * `urgent`: something is wrong or waiting on the owner now.
 * `soon`:   coming up, worth a look.
 * `setup`:  a configuration gap; nothing is on fire.
 */
export type AttentionSeverity = "urgent" | "soon" | "setup"

export type AttentionIcon = Extract<
  DashIconName,
  "comments" | "calendar" | "posts" | "tokens" | "alert" | "plug"
>

export interface AttentionItem {
  id: string
  severity: AttentionSeverity
  icon: AttentionIcon
  title: string
  detail: string
  href: string
  /** Verb phrase for the link, e.g. "Review". */
  action: string
}

export interface AttentionInput {
  now: Date
  pendingComments: number
  oldestPendingCommentAt?: Date | null
  /** Every item with status "scheduled" (the rules pick the window). */
  scheduled: ReadonlyArray<{ id: string; title: string; scheduledAt: Date | null }>
  /** Every draft (the rules pick the stale ones). */
  drafts: ReadonlyArray<{ id: string; title: string; updatedAt: Date }>
  tokens: ReadonlyArray<{
    id: string
    name: string
    expiresAt: string | Date | null
    revokedAt: string | Date | null
  }>
  integrations: ReadonlyArray<IntegrationStatus>
  /** False when the database probe failed. */
  databaseReachable?: boolean
}

const SEVERITY_ORDER: Record<AttentionSeverity, number> = { urgent: 0, soon: 1, setup: 2 }

function toDate(value: string | Date | null): Date | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function quote(title: string): string {
  const clean = title.trim() || "Untitled"
  const chars = Array.from(clean)
  return `“${chars.length > 60 ? `${chars.slice(0, 59).join("").trimEnd()}…` : clean}”`
}

export function buildAttentionItems(input: AttentionInput): AttentionItem[] {
  const { now } = input
  const nowMs = now.getTime()
  const items: AttentionItem[] = []

  if (input.databaseReachable === false) {
    items.push({
      id: "database",
      severity: "urgent",
      icon: "alert",
      title: "The database is not responding",
      detail: "Counts on this page may be missing. Check the Postgres service.",
      href: "/dash/settings",
      action: "Open settings",
    })
  }

  // ── Comments waiting for moderation ──
  if (input.pendingComments > 0) {
    const oldest = input.oldestPendingCommentAt ?? null
    const waitingDays = oldest ? (nowMs - oldest.getTime()) / DAY_MS : 0
    items.push({
      id: "pending-comments",
      severity: waitingDays >= COMMENT_URGENT_DAYS ? "urgent" : "soon",
      icon: "comments",
      title: `${countLabel(input.pendingComments, "comment")} waiting for review`,
      detail: oldest
        ? `Oldest arrived ${formatRelativeTime(oldest, now)}.`
        : "Readers cannot see them until you approve.",
      href: "/dash/comments?status=pending",
      action: "Review",
    })
  }

  // ── Scheduled posts ──
  const scheduled = input.scheduled
    .map((item) => ({ ...item, at: item.scheduledAt }))
    .filter((item): item is typeof item & { at: Date } => item.at instanceof Date)
    .sort((a, b) => a.at.getTime() - b.at.getTime())

  const overdue = scheduled.filter((item) => item.at.getTime() <= nowMs)
  const upcoming = scheduled.filter(
    (item) =>
      item.at.getTime() > nowMs && item.at.getTime() <= nowMs + SCHEDULE_WINDOW_DAYS * DAY_MS,
  )
  const missingDate = input.scheduled.filter((item) => !item.scheduledAt)

  if (overdue.length > 0) {
    const first = overdue[0]
    items.push({
      id: "scheduled-overdue",
      severity: "urgent",
      icon: "calendar",
      title:
        overdue.length === 1 && first
          ? `${quote(first.title)} missed its publish time`
          : `${countLabel(overdue.length, "scheduled post")} missed their publish time`,
      detail: first
        ? `Due ${formatRelativeTime(first.at, now)}. Publish it by hand or pick a new time.`
        : "Publish by hand or pick a new time.",
      href: "/dash/posts?status=scheduled",
      action: "Open",
    })
  }

  if (missingDate.length > 0) {
    items.push({
      id: "scheduled-without-date",
      severity: "urgent",
      icon: "calendar",
      title: `${countLabel(missingDate.length, "scheduled post")} without a publish time`,
      detail: "It will never go live until a date is set.",
      href: "/dash/posts?status=scheduled",
      action: "Fix",
    })
  }

  if (upcoming.length > 0) {
    const first = upcoming[0]
    items.push({
      id: "scheduled-upcoming",
      severity: "soon",
      icon: "calendar",
      title:
        upcoming.length === 1 && first
          ? `${quote(first.title)} goes live ${formatRelativeTime(first.at, now)}`
          : `${countLabel(upcoming.length, "post")} go live in the next ${SCHEDULE_WINDOW_DAYS} days`,
      detail:
        upcoming.length === 1
          ? "Last chance to proofread."
          : first
            ? `Next: ${quote(first.title)}, ${formatRelativeTime(first.at, now)}.`
            : "",
      href:
        upcoming.length === 1 && first
          ? `/dash/posts/${first.id}/edit`
          : "/dash/posts?status=scheduled",
      action: upcoming.length === 1 ? "Proofread" : "Review",
    })
  }

  // ── Stale drafts ──
  const staleCutoff = nowMs - STALE_DRAFT_DAYS * DAY_MS
  const stale = input.drafts
    .filter((draft) => draft.updatedAt.getTime() <= staleCutoff)
    .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
  if (stale.length > 0) {
    const oldest = stale[0]
    items.push({
      id: "stale-drafts",
      severity: "soon",
      icon: "posts",
      title:
        stale.length === 1 && oldest
          ? `${quote(oldest.title)} has been a draft for ${STALE_DRAFT_DAYS}+ days`
          : `${countLabel(stale.length, "draft")} untouched for ${STALE_DRAFT_DAYS}+ days`,
      detail: oldest
        ? stale.length === 1
          ? `Last edited ${formatRelativeTime(oldest.updatedAt, now)}. Finish it or delete it.`
          : `Oldest: ${quote(oldest.title)}, last edited ${formatRelativeTime(oldest.updatedAt, now)}.`
        : "",
      href:
        stale.length === 1 && oldest
          ? `/dash/posts/${oldest.id}/edit`
          : "/dash/posts?status=draft&sort=oldest",
      action: stale.length === 1 ? "Open draft" : "Review",
    })
  }

  // ── API tokens about to expire ──
  const expiring = input.tokens
    .map((token) => ({
      ...token,
      expires: toDate(token.expiresAt),
      revoked: toDate(token.revokedAt),
    }))
    .filter(
      (token): token is typeof token & { expires: Date } =>
        !token.revoked &&
        token.expires instanceof Date &&
        token.expires.getTime() > nowMs &&
        token.expires.getTime() <= nowMs + TOKEN_EXPIRY_WINDOW_DAYS * DAY_MS,
    )
    .sort((a, b) => a.expires.getTime() - b.expires.getTime())
  if (expiring.length > 0) {
    const first = expiring[0]
    const urgent =
      first !== undefined && first.expires.getTime() <= nowMs + TOKEN_EXPIRY_URGENT_DAYS * DAY_MS
    items.push({
      id: "tokens-expiring",
      severity: urgent ? "urgent" : "soon",
      icon: "tokens",
      title:
        expiring.length === 1 && first
          ? `API token ${quote(first.name)} expires ${formatRelativeTime(first.expires, now)}`
          : `${countLabel(expiring.length, "API token")} expire in the next ${TOKEN_EXPIRY_WINDOW_DAYS} days`,
      detail:
        expiring.length === 1
          ? "Agents using it will lose access. Create a replacement first."
          : first
            ? `First: ${quote(first.name)}, ${formatRelativeTime(first.expires, now)}.`
            : "",
      href: "/dash/tokens",
      action: "Manage tokens",
    })
  }

  // ── Configuration gaps (never includes values, only fixed copy) ──
  for (const integration of input.integrations) {
    if (integration.configured) continue
    if (integration.level === "optional") continue
    items.push({
      id: `setup-${integration.key}`,
      severity: integration.level === "core" ? "urgent" : "setup",
      icon: "plug",
      title: `${integration.label} is not configured`,
      detail: integration.summary,
      href: integration.href ?? "/dash/settings",
      action: "Set up",
    })
  }

  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.item.severity] - SEVERITY_ORDER[b.item.severity] || a.index - b.index,
    )
    .map(({ item }) => item)
}

export interface AttentionSummary {
  total: number
  urgent: number
  soon: number
  setup: number
  /** One sentence for the page header. */
  headline: string
}

export function summarizeAttention(items: ReadonlyArray<AttentionItem>): AttentionSummary {
  const urgent = items.filter((item) => item.severity === "urgent").length
  const soon = items.filter((item) => item.severity === "soon").length
  const setup = items.filter((item) => item.severity === "setup").length
  const active = urgent + soon

  let headline: string
  if (items.length === 0) headline = "Nothing needs your attention."
  else if (active === 0) headline = `All clear. ${countLabel(setup, "setup step")} left.`
  else if (urgent > 0)
    headline = `${countLabel(active, "thing")} to look at, ${urgent} of them urgent.`
  else headline = `${countLabel(active, "thing")} to look at.`

  return { total: items.length, urgent, soon, setup, headline }
}
