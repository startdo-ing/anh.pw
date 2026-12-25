import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { countInboxItems } from "../../../../lib/inbox/service"

/** How many items are waiting: for a badge on the Inbox tab. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({ ok: true, count: await countInboxItems() })
  } catch (error) {
    console.error("[GET /api/notes/inbox/count] failed:", error)
    return jsonError("The Inbox could not be counted.", { status: 500 })
  }
}
