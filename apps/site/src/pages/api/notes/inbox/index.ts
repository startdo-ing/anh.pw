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
import { cleanText, INBOX_MAX_TEXT } from "../../../../lib/inbox/model"
import {
  captureToInbox,
  INBOX_MAX_PAGE_SIZE,
  INBOX_PAGE_SIZE,
  listInboxItems,
  loadTriageContext,
  parseSourceFilter,
  toInboxItemDto,
} from "../../../../lib/inbox/service"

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

/** A note typed straight into the Inbox composer. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(createLimiter)
  if (limited) return limited

  const body = await readJsonBody(request, 64 * 1024)
  if (!body.ok) return body.response
  const text = cleanText(asObject(body.value).text, INBOX_MAX_TEXT)
  if (!text) return jsonError("Write something first.", { status: 400 })

  const result = await captureToInbox({ kind: "manual", content: text })
  if (!result.ok) return jsonError(result.error, { status: 400 })
  return jsonData({
    ok: true,
    inInbox: result.inInbox,
    actionId: result.actionId,
    item: toInboxItemDto(result.memo, await loadTriageContext()),
  })
}
