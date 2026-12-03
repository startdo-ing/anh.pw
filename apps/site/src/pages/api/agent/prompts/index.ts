import type { APIRoute } from "astro"
import { jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { listAiPrompts } from "../../../../lib/models/prompts"

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:read")
  if (denied) return denied

  const prompts = await listAiPrompts()
  return jsonOk({
    prompts: prompts.map((p) => ({
      key: p.key,
      name: p.name,
      description: p.description,
      prompt: p.prompt,
      defaultPrompt: p.defaultPrompt,
      updatedAt: p.updatedAt.toISOString(),
    })),
  })
}
