import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { restoreAiPromptDefault, updateAiPrompt } from "../../../../lib/models/prompts"

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "site:write")
  if (denied) return denied

  const key = params.key?.trim() ?? ""
  if (!key) return jsonError(400, "key is required")

  const body = await readJsonBody<{ prompt?: unknown; restore?: unknown }>(request)
  if (!body.ok) return body.response

  if (body.data.restore === true) {
    const restored = await restoreAiPromptDefault(key)
    if (!restored) return jsonError(404, "Prompt not found")
    return jsonOk({
      prompt: {
        ...restored,
        updatedAt: restored.updatedAt.toISOString(),
      },
    })
  }

  if (typeof body.data.prompt !== "string" || !body.data.prompt.trim()) {
    return jsonError(400, "prompt (non-empty string) or restore: true is required")
  }

  const updated = await updateAiPrompt(key, body.data.prompt)
  if (!updated) return jsonError(404, "Prompt not found")

  return jsonOk({
    prompt: {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    },
  })
}
