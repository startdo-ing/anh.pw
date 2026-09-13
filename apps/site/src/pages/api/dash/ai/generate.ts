import type { APIRoute } from "astro"
import { generateArticleDraft } from "../../../../lib/ai"

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      topic: string
      language?: string
      tone?: string
      outline?: string
    }

    if (!body.topic?.trim()) {
      return Response.json({ ok: false, error: "Topic is required" }, { status: 400 })
    }

    const draft = await generateArticleDraft({
      topic: body.topic,
      language: body.language,
      tone: body.tone,
      outline: body.outline,
    })

    return Response.json({ ok: true, draft })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
