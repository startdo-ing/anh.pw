import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { isGoalHorizon, isGoalPillar } from "../../../../lib/goals/goalHelpers"
import { createGoal, listGoals, type UpsertGoalInput } from "../../../../lib/models/goals"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const rawHorizon = url.searchParams.get("horizon")
    const rawPeriod = url.searchParams.get("period")?.trim() || undefined
    const rawPillar = url.searchParams.get("pillar")

    const goalsList = await listGoals({
      horizon: isGoalHorizon(rawHorizon) ? rawHorizon : undefined,
      periodKey: rawPeriod,
      pillar: isGoalPillar(rawPillar) ? rawPillar : undefined,
    })

    return jsonData({ ok: true, goals: goalsList })
  } catch (err: unknown) {
    console.error("[GET /api/notes/goals] failed:", err)
    return jsonError("Failed to load goals.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertGoalInput>
    if (typeof body.title !== "string" || !body.title.trim()) {
      return jsonError("Goal title is required.")
    }
    if (typeof body.periodKey !== "string" || !body.periodKey.trim()) {
      return jsonError("Goal periodKey is required.")
    }
    const goal = await createGoal({
      ...body,
      title: body.title,
      horizon: isGoalHorizon(body.horizon) ? body.horizon : "quarter",
      periodKey: body.periodKey,
    })
    return jsonData({ ok: true, goal }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/goals] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to create goal."
    return jsonError(msg, { status: 400 })
  }
}
