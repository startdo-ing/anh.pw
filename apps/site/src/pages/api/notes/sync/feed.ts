/**
 * The private calendar feed, as settings manages it. Owner only.
 * GET: whether a feed address exists (never the address itself).
 * POST: create or rotate it; the answer carries the new address, once.
 * DELETE: revoke it.
 */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import {
  feedPath,
  getFeedStatus,
  revokeFeedToken,
  rotateFeedToken,
} from "../../../../lib/sync/feedToken"

const rotateLimiter = createOwnerRateLimiter(10, 60_000)

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({ ok: true, feed: await getFeedStatus() })
  } catch {
    console.error("[GET /api/notes/sync/feed] failed")
    return jsonError("Could not load the feed.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(rotateLimiter)
  if (limited) return limited
  try {
    const { token, status } = await rotateFeedToken()
    // The path only: the page adds its own origin, so a proxy cannot poison the address.
    return jsonData({ ok: true, feed: status, path: feedPath(token) }, 201)
  } catch {
    console.error("[POST /api/notes/sync/feed] failed")
    return jsonError("Could not create the feed address.", { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    await revokeFeedToken()
    return jsonData({ ok: true, feed: await getFeedStatus() })
  } catch {
    console.error("[DELETE /api/notes/sync/feed] failed")
    return jsonError("Could not revoke the feed address.", { status: 500 })
  }
}
