import type { APIRoute } from "astro"
import { hasTokenScope } from "../../../lib/auth/apiTokenScopes"
import {
  authenticateManagementToken,
  jsonError,
  jsonOk,
  readJsonBody,
} from "../../../lib/auth/managementToken"
import { unfurlUrl } from "../../../lib/unfurl"

export const POST: APIRoute = async ({ request }) => {
  const authResult = await authenticateManagementToken(request)
  if (!authResult.ok) return authResult.response

  const { scopes } = authResult.auth
  if (
    !hasTokenScope(scopes, "content:read") &&
    !hasTokenScope(scopes, "notes:read") &&
    !hasTokenScope(scopes, "site:read")
  ) {
    return jsonError(403, "Forbidden: token lacks content:read, notes:read, or site:read scope.")
  }

  const body = await readJsonBody<{ url?: unknown }>(request)
  if (!body.ok) return body.response

  const targetUrl = typeof body.data.url === "string" ? body.data.url.trim() : ""
  if (!targetUrl) return jsonError(400, "url is required")

  try {
    const result = await unfurlUrl(targetUrl)
    return jsonOk({
      title: result.title,
      description: result.description,
      imageAsset: result.imageAsset,
      finalUrl: result.finalUrl,
    })
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "Timed out loading that URL."
        : error instanceof Error
          ? error.message
          : "Could not load URL metadata."
    const status =
      message.includes("not allowed") ||
      message.includes("valid http") ||
      message.includes("resolve") ||
      message.includes("Timed out")
        ? 400
        : 502
    return jsonError(status, message)
  }
}
