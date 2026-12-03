import type { APIRoute } from "astro"
import { buildOpenApiSpec } from "../../../lib/agent/openapi"
import { jsonOk, requireManagementToken } from "../../../lib/auth/managementToken"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request)
  if (denied) return denied

  const configured = process.env.APP_URL?.trim()
  const baseUrl = configured || url.origin
  return jsonOk(buildOpenApiSpec(baseUrl))
}
