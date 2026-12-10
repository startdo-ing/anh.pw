import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import { isGoalStatus } from "../../../../../lib/goals/goalHelpers"
import { recordGoalCheckin } from "../../../../../lib/models/goals"
import { toSaigonDateKey } from "../../../../../lib/relationships/peopleHelpers"

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as {
      periodKey?: unknown
      status?: unknown
      currentValue?: unknown
      note?: unknown
    }
    const todayStr = toSaigonDateKey(new Date()) ?? new Date().toISOString().slice(0, 10)
    const periodKey =
      typeof body.periodKey === "string" && body.periodKey.trim() ? body.periodKey.trim() : todayStr

    const result = await recordGoalCheckin({
      goalId: params.id ?? "",
      periodKey,
      status: isGoalStatus(body.status) ? body.status : undefined,
      currentValue:
        typeof body.currentValue === "number"
          ? body.currentValue
          : typeof body.currentValue === "string" && body.currentValue.trim()
            ? Number.parseInt(body.currentValue, 10)
            : undefined,
      note: typeof body.note === "string" ? body.note : "",
    })

    if (!result) return jsonError("Goal not found.", { status: 404 })
    return jsonData({ ok: true, goal: result.goal, checkin: result.checkin }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/goals/[id]/checkins] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to record goal check-in."
    return jsonError(msg, { status: 400 })
  }
}
