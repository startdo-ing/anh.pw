import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  deleteLifeChapter,
  isValidLifeUuid,
  type UpsertLifeChapterInput,
  updateLifeChapter,
} from "../../../../../lib/models/lifeCalendar"

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  if (!isValidLifeUuid(id)) {
    return jsonError("Invalid chapter id.", { status: 400 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertLifeChapterInput>
    const chapter = await updateLifeChapter(id, body)
    if (!chapter) return jsonError("Chapter not found.", { status: 404 })
    return jsonData({ ok: true, chapter })
  } catch (err: unknown) {
    console.error("[PATCH /api/notes/life/chapters/:id] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to update life chapter."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  if (!isValidLifeUuid(id)) {
    return jsonError("Invalid chapter id.", { status: 400 })
  }

  try {
    const deleted = await deleteLifeChapter(id)
    if (!deleted) return jsonError("Chapter not found.", { status: 404 })
    return jsonData({ ok: true })
  } catch (err: unknown) {
    console.error("[DELETE /api/notes/life/chapters/:id] failed:", err)
    return jsonError("Failed to delete life chapter.", { status: 500 })
  }
}
