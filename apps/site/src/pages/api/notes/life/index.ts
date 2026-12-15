import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { getLifeCalendarWorkspace } from "../../../../lib/models/lifeCalendar"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const workspace = await getLifeCalendarWorkspace()
    return jsonData({ ok: true, workspace })
  } catch (err: unknown) {
    console.error("[GET /api/notes/life] failed:", err)
    return jsonError("Failed to load life calendar workspace.", { status: 500 })
  }
}
