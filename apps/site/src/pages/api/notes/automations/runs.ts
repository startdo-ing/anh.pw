/**
 * The run log: when a rule ran, on which note, what it did, and whether each
 * change can still be undone (through `POST /api/notes/actions/<id>/undo`).
 * Owner only.
 */
import { db } from "@anh-pw/db"
import { assistantActions } from "@anh-pw/db/schema"
import type { APIRoute } from "astro"
import { inArray } from "drizzle-orm"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { intParam, unauthorized } from "../../../../lib/api/ownerApi"
import { isUuid, listRuns } from "../../../../lib/automations/rules"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const ruleId = url.searchParams.get("rule")?.trim() ?? ""
  if (ruleId && !isUuid(ruleId)) return jsonError("rule must be a rule id.")
  try {
    const { items, total } = await listRuns({
      ruleId: ruleId || undefined,
      limit: intParam(url.searchParams.get("limit"), { min: 1, max: 50, fallback: 20 }),
      offset: intParam(url.searchParams.get("offset"), { min: 0, max: 100_000, fallback: 0 }),
    })
    const actionIds = [...new Set(items.flatMap((run) => run.actionIds))]
    const logged = new Map<string, { status: string; summary: string; undoError: string | null }>()
    if (actionIds.length > 0) {
      const rows = await db
        .select({
          id: assistantActions.id,
          status: assistantActions.status,
          summary: assistantActions.summary,
          undoError: assistantActions.undoError,
        })
        .from(assistantActions)
        .where(inArray(assistantActions.id, actionIds))
      for (const { id, ...row } of rows) logged.set(id, row)
    }
    return jsonData({
      ok: true,
      total,
      runs: items.map((run) => ({
        ...run,
        // "applied" can be undone; "undone" already was; "missing" was pruned from the log.
        actions: run.actionIds.map((id) => ({
          id,
          ...(logged.get(id) ?? { status: "missing", summary: "", undoError: null }),
        })),
      })),
    })
  } catch {
    console.error("[GET /api/notes/automations/runs] failed")
    return jsonError("Could not load the run log.", { status: 500 })
  }
}
