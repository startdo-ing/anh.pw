import type { APIRoute } from "astro"
import {
  listAiPrompts,
  restoreAiPromptDefault,
  updateAiPrompt,
} from "../../../../lib/models/prompts"

export const GET: APIRoute = async () => {
  const prompts = await listAiPrompts()
  return Response.json({ ok: true, prompts })
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      action: "update" | "restore"
      key: string
      prompt?: string
    }

    if (!body.key) {
      return Response.json({ ok: false, error: "Missing prompt key" }, { status: 400 })
    }

    if (body.action === "restore") {
      const updated = await restoreAiPromptDefault(body.key)
      if (!updated) {
        return Response.json({ ok: false, error: "Prompt not found" }, { status: 404 })
      }
      return Response.json({ ok: true, prompt: updated })
    }

    if (body.action === "update") {
      if (typeof body.prompt !== "string") {
        return Response.json({ ok: false, error: "Prompt text is required" }, { status: 400 })
      }
      const updated = await updateAiPrompt(body.key, body.prompt)
      if (!updated) {
        return Response.json({ ok: false, error: "Prompt not found" }, { status: 404 })
      }
      return Response.json({ ok: true, prompt: updated })
    }

    return Response.json({ ok: false, error: "Unknown action" }, { status: 400 })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
