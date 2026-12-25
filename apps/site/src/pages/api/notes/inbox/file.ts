import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { UUID_RE } from "../../../../lib/inbox/api"
import { type FilingResult, fileInboxItem } from "../../../../lib/inbox/filing"

const limiter = createOwnerRateLimiter(60)
const FILE_MAX_ITEMS = 50

/**
 * Files Inbox items with what the owner accepted:
 * `{ items: [{ id, decision: { space?, tags?, due?, personIds?, task?, event? } }] }`.
 * Each item succeeds or fails on its own; the answer lists both.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const body = await readJsonBody(request, 128 * 1024)
  if (!body.ok) return body.response
  const rawItems = asObject(body.value).items
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return jsonError("Nothing to file.", { status: 400 })
  }
  if (rawItems.length > FILE_MAX_ITEMS) {
    return jsonError(`File at most ${FILE_MAX_ITEMS} items at a time.`, { status: 400 })
  }

  const results: FilingResult[] = []
  const seen = new Set<string>()
  for (const raw of rawItems) {
    const entry = asObject(raw)
    const id = typeof entry.id === "string" ? entry.id.toLowerCase() : ""
    if (!UUID_RE.test(id) || seen.has(id)) continue
    seen.add(id)
    results.push(await fileInboxItem(id, entry.decision))
  }
  if (results.length === 0) return jsonError("Nothing to file.", { status: 400 })
  // Each entry says whether that item worked; the request itself succeeded.
  return jsonData({ ok: true, results })
}
