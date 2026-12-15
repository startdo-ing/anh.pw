import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  createLifeChapter,
  type UpsertLifeChapterInput,
} from "../../../../../lib/models/lifeCalendar"

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertLifeChapterInput>
    if (typeof body.title !== "string" || !body.title.trim()) {
      return jsonError("Chapter title is required.")
    }
    if (typeof body.startDateStr !== "string" || !body.startDateStr.trim()) {
      return jsonError("Chapter startDateStr is required.")
    }
    const chapter = await createLifeChapter({
      title: body.title,
      startDateStr: body.startDateStr,
      endDateStr: body.endDateStr,
      color: body.color,
      description: body.description,
      sortOrder: body.sortOrder,
    })
    return jsonData({ ok: true, chapter }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/life/chapters] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to create life chapter."
    return jsonError(msg, { status: 400 })
  }
}
