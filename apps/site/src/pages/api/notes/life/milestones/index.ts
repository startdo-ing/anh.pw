import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  createLifeMilestone,
  type UpsertLifeMilestoneInput,
} from "../../../../../lib/models/lifeCalendar"

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertLifeMilestoneInput>
    if (typeof body.title !== "string" || !body.title.trim()) {
      return jsonError("Title is required.")
    }
    const milestone = await createLifeMilestone({
      title: body.title,
      kind: body.kind,
      dateStr: body.dateStr,
      category: body.category,
      icon: body.icon,
      note: body.note,
      isDone: body.isDone,
      completedDateStr: body.completedDateStr,
      linkedMemoId: body.linkedMemoId,
    })
    return jsonData({ ok: true, milestone }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/life/milestones] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to create life milestone."
    return jsonError(msg, { status: 400 })
  }
}
