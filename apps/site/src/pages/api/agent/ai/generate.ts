import type { APIRoute } from "astro"
import { generateArticleDraft } from "../../../../lib/ai"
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
    topic?: unknown
    language?: unknown
    tone?: unknown
    outline?: unknown
  }>(request)
  if (!body.ok) return body.response

  const topic = typeof body.data.topic === "string" ? body.data.topic.trim() : ""
  if (!topic) return jsonError(400, "topic is required")

  try {
    const draft = await generateArticleDraft({
      topic,
      language: typeof body.data.language === "string" ? body.data.language : undefined,
      tone: typeof body.data.tone === "string" ? body.data.tone : undefined,
      outline: typeof body.data.outline === "string" ? body.data.outline : undefined,
    })
    return jsonOk({ draft })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI generation failed"
    return jsonError(502, message)
  }
}
