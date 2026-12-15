import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { type UpsertLifeProfileInput, upsertLifeProfile } from "../../../../lib/models/lifeCalendar"

export const PUT: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertLifeProfileInput>
    if (typeof body.birthDateStr !== "string" || !body.birthDateStr.trim()) {
      return jsonError("birthDateStr is required.")
    }
    const profile = await upsertLifeProfile({
      birthDateStr: body.birthDateStr,
      expectedLifespanYears: body.expectedLifespanYears,
      defaultZoom: body.defaultZoom,
      motto: body.motto,
    })
    return jsonData({ ok: true, profile })
  } catch (err: unknown) {
    console.error("[PUT /api/notes/life/profile] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to save life profile."
    return jsonError(msg, { status: 400 })
  }
}
