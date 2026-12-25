import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { getMoneyOverview } from "../../../../lib/money/model"

/**
 * Every unlocked note with a cost and/or a renewal or expiry date, already
 * read into `MoneyItem`s. Grouping, ranges and totals are computed in the
 * browser from this one list.
 */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({ ok: true, ...(await getMoneyOverview()) })
  } catch (error) {
    console.error("[GET /api/notes/money] failed:", (error as Error).message)
    return jsonError("Could not load renewals and spend.", { status: 500 })
  }
}
