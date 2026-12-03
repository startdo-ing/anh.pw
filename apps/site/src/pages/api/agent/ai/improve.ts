import type { APIRoute } from "astro"
import { asStringArray } from "../../../../lib/agent/serialize"
import { improveArticle } from "../../../../lib/ai"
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
    title?: unknown
    summary?: unknown
    body?: unknown
    seoTitle?: unknown
    seoDescription?: unknown
    tags?: unknown
    language?: unknown
    instructions?: unknown
  }>(request)
  if (!body.ok) return body.response

  const title = typeof body.data.title === "string" ? body.data.title : ""
  const contentBody = typeof body.data.body === "string" ? body.data.body : ""
  if (!title.trim() && !contentBody.trim()) {
    return jsonError(400, "title or body is required")
  }

  try {
    const improved = await improveArticle({
      title,
      summary: typeof body.data.summary === "string" ? body.data.summary : undefined,
      body: contentBody,
      seoTitle: typeof body.data.seoTitle === "string" ? body.data.seoTitle : undefined,
      seoDescription:
        typeof body.data.seoDescription === "string" ? body.data.seoDescription : undefined,
      tags: asStringArray(body.data.tags),
      language: typeof body.data.language === "string" ? body.data.language : undefined,
      instructions: typeof body.data.instructions === "string" ? body.data.instructions : undefined,
    })
    return jsonOk({ improved })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI improvement failed"
    return jsonError(502, message)
  }
}
