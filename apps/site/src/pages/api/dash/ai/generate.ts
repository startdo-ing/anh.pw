import type { APIRoute } from "astro"
import { generateArticleDraft } from "../../../../lib/ai"
import { runAiEndpoint } from "../../../../lib/ai/streamResponse"

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      topic: string
      language?: string
      tone?: string
      outline?: string
      stream?: boolean
    }

    if (!body.topic?.trim()) {
      return Response.json({ ok: false, error: "Topic is required" }, { status: 400 })
    }

    return await runAiEndpoint({
      request,
      stream: body.stream,
      task: async ({ signal, onStage }) => {
        onStage("generating")
        const draft = await generateArticleDraft({
          topic: body.topic,
          language: body.language,
          tone: body.tone,
          outline: body.outline,
          signal,
        })
        return { draft }
      },
    })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
