import type { APIRoute } from "astro"
import { buildAgentHelp } from "../../../lib/agent/help"
import { jsonOk, requireManagementToken } from "../../../lib/auth/managementToken"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const configured = process.env.APP_URL?.trim()
  const baseUrl = configured || url.origin
  return jsonOk(buildAgentHelp(baseUrl))
}
