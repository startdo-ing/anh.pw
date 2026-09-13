import type { APIRoute } from "astro"
import { improveArticle } from "../../../../lib/ai"

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      title?: string
      summary?: string
      body?: string
      seoTitle?: string
      seoDescription?: string
      tags?: string[]
      language?: string
      instructions?: string
    }

    if (!body.title?.trim() && !body.body?.trim()) {
      return Response.json(
        { ok: false, error: "Title or content body is required to review and improve." },
        { status: 400 },
      )
    }

    const improved = await improveArticle({
      title: body.title || "",
      summary: body.summary,
      body: body.body || "",
      seoTitle: body.seoTitle,
      seoDescription: body.seoDescription,
      tags: body.tags,
      language: body.language,
      instructions: body.instructions,
    })

    return Response.json({ ok: true, improved })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
