/**
 * `GET ?kind=daily|weekly` → the brief built from the owner's data right now.
 * Nothing is stored, nothing is sent and the AI provider is not called.
 */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { previewBrief } from "../../../../lib/proactive/deliver"
import { isBriefKind } from "../../../../lib/proactive/store"

// Each preview scans the notes: plenty for a person, a brake for a loop.
const limiter = createOwnerRateLimiter(30)

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const kind = url.searchParams.get("kind") ?? "daily"
  if (!isBriefKind(kind)) return jsonError("Unknown kind of brief.")
  const limited = rateLimitResponse(limiter)
  if (limited) return limited
  try {
    const preview = await previewBrief(kind)
    return jsonData({ ok: true, kind, ...preview })
  } catch (error) {
    console.error("[Brief] preview failed:", error)
    return jsonError("The preview could not be built.", { status: 500 })
  }
}
