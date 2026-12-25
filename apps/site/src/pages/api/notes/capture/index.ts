import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import {
  composeCaptureContent,
  isEmptyCapture,
  parseCaptureParams,
} from "../../../../lib/capture/compose"
import { captureToInbox } from "../../../../lib/inbox/service"

const limiter = createOwnerRateLimiter(60)

function field(source: Record<string, unknown>, name: string): string {
  const value = source[name]
  return typeof value === "string" ? value : ""
}

/**
 * Saves what the capture page shows: `{ title, url, text, note, via, meta? }`.
 * `meta` is the page metadata the capture page fetched (`title`, `description`,
 * `image`); it is treated as plain text for the link card, like everything else here.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const body = await readJsonBody(request, 64 * 1024)
  if (!body.ok) return body.response
  const data = asObject(body.value)
  // Same parser as the page, so the same caps and the same http(s)-only rule apply.
  const input = parseCaptureParams(
    new URLSearchParams({
      title: field(data, "title"),
      url: field(data, "url"),
      text: field(data, "text"),
      note: field(data, "note"),
      via: field(data, "via"),
    }),
  )
  if (isEmptyCapture(input)) return jsonError("There is nothing to save.", { status: 400 })

  const meta = asObject(data.meta)
  const content = composeCaptureContent(input, {
    title: field(meta, "title"),
    description: field(meta, "description"),
    image: field(meta, "image"),
  })
  const result = await captureToInbox({
    kind: input.via,
    content,
    url: input.url,
    title: input.title || field(meta, "title"),
  })
  if (!result.ok) return jsonError(result.error, { status: 400 })
  return jsonData({
    ok: true,
    id: result.memo.id,
    inInbox: result.inInbox,
    actionId: result.actionId,
  })
}
