import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import { intParam, unauthorized } from "../../../../lib/api/ownerApi"
import { listActions, toActionSummary } from "../../../../lib/assistant/actionLog"

/**
 * The activity list: what automated writers changed, newest first.
 * `limit` (1–100), `offset`, optional `source`. Snapshots are not sent to the browser.
 */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limit = intParam(url.searchParams.get("limit"), { min: 1, max: 100, fallback: 20 })
  const offset = intParam(url.searchParams.get("offset"), { min: 0, max: 1_000_000, fallback: 0 })
  const source = url.searchParams.get("source")?.trim().slice(0, 60) || undefined
  const { items, total } = await listActions({ limit, offset, source })
  return jsonData({ ok: true, actions: items.map(toActionSummary), total, limit, offset })
}
