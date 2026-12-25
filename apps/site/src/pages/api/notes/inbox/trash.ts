import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { readIdList } from "../../../../lib/inbox/api"
import { type FilingResult, trashInboxItem } from "../../../../lib/inbox/filing"

const limiter = createOwnerRateLimiter(60)

/** Moves Inbox items to the trash: `{ ids: [...] }`. Never deletes permanently. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const ids = readIdList(asObject(body.value).ids, 50)
  if (ids.length === 0) return jsonError("Nothing to delete.", { status: 400 })

  const results: FilingResult[] = []
  for (const id of ids) results.push(await trashInboxItem(id))
  // Each entry says whether that item worked; the request itself succeeded.
  return jsonData({ ok: true, results })
}
