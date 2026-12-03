import type { APIRoute } from "astro"
import { jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { getPosseStatus, isPosseDryRun } from "../../../../lib/posse/index"

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:read")
  if (denied) return denied

  return jsonOk({
    dryRun: isPosseDryRun(),
    channels: getPosseStatus(),
  })
}
