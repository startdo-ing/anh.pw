import type { APIRoute } from "astro"
import { getPosseStatus, isPosseDryRun } from "../../../../lib/posse/index"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.session) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  return Response.json({
    ok: true,
    dryRun: isPosseDryRun(),
    channels: getPosseStatus(),
  })
}
