import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { getCaptureStatus } from "../../../../lib/capture/status"

/** What capture can do on this server (booleans only), for settings and the composer. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({ ok: true, status: await getCaptureStatus() })
  } catch (error) {
    console.error("[GET /api/notes/capture/status] failed:", error)
    return jsonError("The capture status could not be read.", { status: 500 })
  }
}
