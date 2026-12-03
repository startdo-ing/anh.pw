import type { APIRoute } from "astro"
import { buildAgentHelp } from "../../../lib/agent/help"
import { markdownResponse, wantsMarkdownResponse } from "../../../lib/agent/markdownNegotiation"
import { jsonOk, requireManagementToken } from "../../../lib/auth/managementToken"
import { CACHE_NO_STORE } from "../../../lib/http/cacheControl"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request)
  if (denied) return denied

  const configured = process.env.APP_URL?.trim()
  const baseUrl = configured || url.origin
  const help = buildAgentHelp(baseUrl)

  if (wantsMarkdownResponse(request, url)) {
    return markdownResponse(help.markdown, CACHE_NO_STORE)
  }

  return jsonOk(help)
}
