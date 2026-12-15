import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  deleteLifeMilestone,
  isValidLifeUuid,
  type UpsertLifeMilestoneInput,
  updateLifeMilestone,
} from "../../../../../lib/models/lifeCalendar"

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  if (!isValidLifeUuid(id)) {
    return jsonError("Invalid milestone id.", { status: 400 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertLifeMilestoneInput>
    const milestone = await updateLifeMilestone(id, body)
    if (!milestone) return jsonError("Milestone not found.", { status: 404 })
    return jsonData({ ok: true, milestone })
  } catch (err: unknown) {
    console.error("[PATCH /api/notes/life/milestones/:id] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to update life milestone."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  if (!isValidLifeUuid(id)) {
    return jsonError("Invalid milestone id.", { status: 400 })
  }

  try {
    const deleted = await deleteLifeMilestone(id)
    if (!deleted) return jsonError("Milestone not found.", { status: 404 })
    return jsonData({ ok: true })
  } catch (err: unknown) {
    console.error("[DELETE /api/notes/life/milestones/:id] failed:", err)
    return jsonError("Failed to delete life milestone.", { status: 500 })
  }
}
