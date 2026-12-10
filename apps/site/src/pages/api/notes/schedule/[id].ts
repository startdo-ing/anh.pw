import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  deleteScheduleItem,
  getScheduleItemById,
  type UpsertScheduleItemInput,
  updateScheduleItem,
} from "../../../../lib/models/relationships"

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const item = await getScheduleItemById(params.id ?? "")
    if (!item) return jsonError("Schedule item not found.", { status: 404 })
    return jsonData({ ok: true, item })
  } catch (err: unknown) {
    console.error("[GET /api/notes/schedule/[id]] failed:", err)
    return jsonError("Failed to load schedule item.", { status: 500 })
  }
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertScheduleItemInput>
    const item = await updateScheduleItem(params.id ?? "", body)
    if (!item) return jsonError("Schedule item not found.", { status: 404 })
    return jsonData({ ok: true, item })
  } catch (err: unknown) {
    console.error("[PATCH /api/notes/schedule/[id]] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to update schedule item."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const ok = await deleteScheduleItem(params.id ?? "")
    if (!ok) return jsonError("Schedule item not found.", { status: 404 })
    return jsonData({ ok: true })
  } catch (err: unknown) {
    console.error("[DELETE /api/notes/schedule/[id]] failed:", err)
    return jsonError("Failed to delete schedule item.", { status: 500 })
  }
}
