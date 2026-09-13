import type { APIRoute } from "astro"
import { translateArticle } from "../../../../lib/ai"

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      sourceTitle: string
      sourceSummary?: string
      sourceBody: string
      sourceLocale: string
      targetLocale: string
    }

    if (!body.sourceTitle || !body.sourceBody || !body.targetLocale) {
      return Response.json(
        { ok: false, error: "sourceTitle, sourceBody, and targetLocale are required" },
        { status: 400 },
      )
    }

    const translated = await translateArticle({
      sourceTitle: body.sourceTitle,
      sourceSummary: body.sourceSummary,
      sourceBody: body.sourceBody,
      sourceLocale: body.sourceLocale || "vi",
      targetLocale: body.targetLocale,
    })

    return Response.json({ ok: true, translation: translated })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
