import type { APIRoute } from "astro"
import { translateArticle } from "../../../../lib/ai"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const body = await readJsonBody<{
    sourceTitle?: unknown
    sourceSummary?: unknown
    sourceBody?: unknown
    sourceLocale?: unknown
    targetLocale?: unknown
  }>(request)
  if (!body.ok) return body.response

  const sourceTitle = typeof body.data.sourceTitle === "string" ? body.data.sourceTitle.trim() : ""
  const sourceBody = typeof body.data.sourceBody === "string" ? body.data.sourceBody : ""
  const targetLocale =
    typeof body.data.targetLocale === "string" ? body.data.targetLocale.trim() : ""

  if (!sourceTitle || !sourceBody || !targetLocale) {
    return jsonError(400, "sourceTitle, sourceBody, and targetLocale are required")
  }

  try {
    const translation = await translateArticle({
      sourceTitle,
      sourceSummary:
        typeof body.data.sourceSummary === "string" ? body.data.sourceSummary : undefined,
      sourceBody,
      sourceLocale:
        typeof body.data.sourceLocale === "string" && body.data.sourceLocale.trim()
          ? body.data.sourceLocale.trim()
          : "vi",
      targetLocale,
    })
    return jsonOk({ translation })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI translation failed"
    return jsonError(502, message)
  }
}
