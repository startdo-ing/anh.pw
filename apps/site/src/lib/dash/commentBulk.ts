/**
 * Bulk comment moderation: request parsing, limits and wording. No database access here
 * (see commentBulkStore.ts), so every rule in this file is unit-tested.
 */
import { countLabel } from "./format"

export const COMMENT_BULK_ACTIONS = ["approve", "spam", "delete"] as const
export type CommentBulkAction = (typeof COMMENT_BULK_ACTIONS)[number]

/** Most comments one bulk request may touch. A list page shows 25. */
export const COMMENT_BULK_MAX = 100
/** Most comments one "approve all pending" request approves. */
export const APPROVE_ALL_MAX = 200

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const COMMENTS_PATH = "/dash/comments"

export function isCommentId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value)
}

export type CommentBulkRequest =
  | { ok: true; action: CommentBulkAction; ids: string[] }
  | { ok: false; error: string }

/**
 * Validate a bulk request. Every id must be a UUID: one malformed id refuses the whole
 * request instead of quietly acting on the rest.
 */
export function parseCommentBulkRequest(input: {
  action: unknown
  ids: readonly unknown[]
}): CommentBulkRequest {
  const action = COMMENT_BULK_ACTIONS.find((candidate) => candidate === input.action)
  if (!action) return { ok: false, error: "Choose what to do with the selected comments." }

  if (input.ids.length === 0) return { ok: false, error: "Select at least one comment first." }
  if (!input.ids.every(isCommentId)) {
    return { ok: false, error: "That selection is not valid. Reload the page and try again." }
  }

  const ids = [...new Set((input.ids as string[]).map((id) => id.toLowerCase()))]
  if (ids.length > COMMENT_BULK_MAX) {
    return {
      ok: false,
      error: `Select at most ${COMMENT_BULK_MAX} comments at a time (${ids.length} were selected).`,
    }
  }
  return { ok: true, action, ids }
}

/**
 * The selection kept in the address (`?sel=id,id`). Unknown or malformed entries are
 * dropped; the page only ticks ids that are on it.
 */
export function parseCommentSelection(raw: string | null): string[] {
  if (!raw) return []
  const ids = raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(isCommentId)
  return [...new Set(ids)].slice(0, COMMENT_BULK_MAX)
}

/**
 * Where to send the owner after a bulk action: back to the comments list they came from,
 * same origin only, without the selection (those comments have just changed).
 */
export function commentsReturnPath(referer: string | null, requestUrl: string): string {
  if (!referer) return COMMENTS_PATH
  try {
    const target = new URL(referer)
    if (target.origin !== new URL(requestUrl).origin) return COMMENTS_PATH
    if (target.pathname !== COMMENTS_PATH && target.pathname !== `${COMMENTS_PATH}/`) {
      return COMMENTS_PATH
    }
    target.searchParams.delete("sel")
    const query = target.searchParams.toString()
    return query ? `${COMMENTS_PATH}?${query}` : COMMENTS_PATH
  } catch {
    return COMMENTS_PATH
  }
}

/**
 * "Approve all pending" only covers comments the owner could have seen: those created up
 * to the moment the page was rendered. A missing, malformed or future value means "now".
 */
export function parseApproveAllCutoff(raw: unknown, now: Date = new Date()): Date {
  if (typeof raw !== "string" || raw.trim() === "") return now
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() > now.getTime()) return now
  return parsed
}

/** The notice shown after a bulk action. `changed` is how many rows really changed. */
export function commentBulkNotice(
  action: CommentBulkAction,
  changed: number,
  requested: number,
): string {
  if (changed === 0) {
    if (action === "approve") return "Nothing to approve: those comments were already approved."
    if (action === "spam") return "Nothing changed: those comments were already marked as spam."
    return "Nothing deleted: those comments were already gone."
  }
  const label = countLabel(changed, "comment")
  const skipped = requested - changed
  const tail = skipped > 0 ? ` ${skipped} needed no change.` : ""
  if (action === "approve") return `${label} approved.${tail}`
  if (action === "spam") return `${label} marked as spam.${tail}`
  return `${label} deleted.${tail}`
}

export function approveAllNotice(approved: number, remaining: number): string {
  if (approved === 0) return "Nothing was waiting for review."
  const label = countLabel(approved, "comment")
  return remaining > 0
    ? `${label} approved. ${remaining.toLocaleString("en-US")} more ${remaining === 1 ? "is" : "are"} still waiting for review.`
    : `${label} approved. Nothing is waiting for review.`
}
