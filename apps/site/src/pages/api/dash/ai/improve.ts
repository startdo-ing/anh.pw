import type { APIRoute } from "astro"
import { smartTransformArticle } from "../../../../lib/ai/smartContent"
import { runAiEndpoint } from "../../../../lib/ai/streamResponse"
import type { SmartImproveFocus } from "../../../../lib/ai/types"
import { parseContentType } from "../../../../lib/contentTypes"

const VALID_FOCUS = new Set<SmartImproveFocus>(["smart", "expand", "polish", "seo_only", "custom"])
const VALID_SCREENSHOT_MODE = new Set<"auto" | "always" | "never">(["auto", "always", "never"])

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      type?: string
      title?: string
      summary?: string
      body?: string
      externalUrl?: string
      seoTitle?: string
      seoDescription?: string
      tags?: string[]
      language?: string
      fallbackLanguage?: string
      focus?: string
      instructions?: string
      fetchLinks?: boolean
      captureScreenshot?: string
      hasCover?: boolean
      stream?: boolean
    }

    if (!body.title?.trim() && !body.body?.trim() && !body.externalUrl?.trim()) {
      return Response.json(
        {
          ok: false,
          error: "Title, content body, or external URL is required to review and improve.",
        },
        { status: 400 },
      )
    }

    const focus: SmartImproveFocus =
      body.focus && VALID_FOCUS.has(body.focus as SmartImproveFocus)
        ? (body.focus as SmartImproveFocus)
        : "smart"

    const captureScreenshot =
      body.captureScreenshot &&
      VALID_SCREENSHOT_MODE.has(body.captureScreenshot as "auto" | "always" | "never")
        ? (body.captureScreenshot as "auto" | "always" | "never")
        : "auto"

    return await runAiEndpoint({
      request,
      stream: body.stream,
      task: async ({ signal, onStage }) => {
        const improved = await smartTransformArticle({
          mode: "improve",
          postType: parseContentType(body.type) ?? "article",
          title: body.title || "",
          summary: body.summary,
          body: body.body || "",
          externalUrl: body.externalUrl,
          seoTitle: body.seoTitle,
          seoDescription: body.seoDescription,
          tags: Array.isArray(body.tags) ? body.tags : undefined,
          language: body.language,
          fallbackLanguage: body.fallbackLanguage,
          focus,
          instructions: body.instructions,
          fetchLinks: body.fetchLinks !== false,
          captureScreenshot,
          hasCover: body.hasCover === true,
          signal,
          onStage,
        })
        return { improved }
      },
    })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
