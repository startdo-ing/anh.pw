import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  deleteGoal,
  getGoalDetailById,
  type UpsertGoalInput,
  updateGoal,
} from "../../../../lib/models/goals"

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const detail = await getGoalDetailById(params.id ?? "")
    if (!detail) return jsonError("Goal not found.", { status: 404 })
    return jsonData({ ok: true, ...detail })
  } catch (err: unknown) {
    console.error("[GET /api/notes/goals/[id]] failed:", err)
    return jsonError("Failed to load goal detail.", { status: 500 })
  }
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertGoalInput>
    const goal = await updateGoal(params.id ?? "", body)
    if (!goal) return jsonError("Goal not found.", { status: 404 })
    return jsonData({ ok: true, goal })
  } catch (err: unknown) {
    console.error("[PATCH /api/notes/goals/[id]] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to update goal."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const ok = await deleteGoal(params.id ?? "")
    if (!ok) return jsonError("Goal not found.", { status: 404 })
    return jsonData({ ok: true })
  } catch (err: unknown) {
    console.error("[DELETE /api/notes/goals/[id]] failed:", err)
    return jsonError("Failed to delete goal.", { status: 500 })
  }
}
