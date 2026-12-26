import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { buildOfflineSnapshot } from "../../../../lib/offline/snapshot"

const readLimiter = createOwnerRateLimiter(60)

/** The copy of /notes a device keeps for offline use. `enabled: false` when it is switched off. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(readLimiter)
  if (limited) return limited
  try {
    const snapshot = await buildOfflineSnapshot()
    return jsonData(snapshot ? { ok: true, enabled: true, snapshot } : { ok: true, enabled: false })
  } catch (error) {
    console.error("[GET /api/notes/offline/snapshot] failed:", (error as Error).message)
    return jsonError("The offline copy could not be prepared.", { status: 500 })
  }
}
