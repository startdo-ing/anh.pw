import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  intParam,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { getCaptureStatus } from "../../../../lib/capture/status"
import { cleanText, INBOX_MAX_TEXT, isInboxMemo } from "../../../../lib/inbox/model"
import {
  captureToInbox,
  INBOX_MAX_PAGE_SIZE,
  INBOX_PAGE_SIZE,
  listInboxItems,
  loadTriageContext,
  parseSourceFilter,
  toInboxItemDto,
} from "../../../../lib/inbox/service"
import { getMemoById, type MemoItem } from "../../../../lib/models/memos"
import { withIdempotency } from "../../../../lib/offline/idempotency"
import { parseWrittenAt } from "../../../../lib/offline/types"

const createLimiter = createOwnerRateLimiter(60)

/** The Inbox, newest first, with a rule-based suggestion for each item. */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    const [listing, status] = await Promise.all([
      listInboxItems({
        source: parseSourceFilter(url.searchParams.get("source")),
        q: url.searchParams.get("q") ?? "",
        limit: intParam(url.searchParams.get("limit"), {
          min: 1,
          max: INBOX_MAX_PAGE_SIZE,
          fallback: INBOX_PAGE_SIZE,
        }),
        offset: intParam(url.searchParams.get("offset"), { min: 0, max: 5_000, fallback: 0 }),
      }),
      getCaptureStatus(),
    ])
    return jsonData({ ok: true, ...listing, status })
  } catch (error) {
    console.error("[GET /api/notes/inbox] failed:", error)
    return jsonError("The Inbox could not be loaded.", { status: 500 })
  }
}

async function capturedResponse(memo: MemoItem, inInbox: boolean, actionId: string) {
  return jsonData({
    ok: true,
    inInbox,
    actionId,
    item: toInboxItemDto(memo, await loadTriageContext()),
  })
}

/** A note typed straight into the Inbox composer. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(createLimiter)
  if (limited) return limited

  const body = await readJsonBody(request, 64 * 1024)
  if (!body.ok) return body.response
  const input = asObject(body.value)
  const text = cleanText(input.text, INBOX_MAX_TEXT)
  if (!text) return jsonError("Write something first.", { status: 400 })

  return withIdempotency(request, {
    scope: "inbox.create",
    async run(key) {
      const existing = key ? await getMemoById(key) : null
      if (existing) {
        return {
          response: await capturedResponse(existing, isInboxMemo(existing), ""),
          entityId: existing.id,
        }
      }
      const writtenAt = key ? parseWrittenAt(input.writtenAt) : undefined
      const result = await captureToInbox({
        kind: "manual",
        content: text,
        id: key ?? undefined,
        createdAt: writtenAt,
        now: writtenAt,
      })
      if (!result.ok) return { response: jsonError(result.error, { status: 400 }) }
      return {
        response: await capturedResponse(result.memo, result.inInbox, result.actionId),
        entityId: result.memo.id,
      }
    },
    async replay(id) {
      const memo = id ? await getMemoById(id) : null
      if (!memo) return jsonData({ ok: true, inInbox: false, actionId: "", item: null })
      return capturedResponse(memo, isInboxMemo(memo), "")
    },
  })
}
