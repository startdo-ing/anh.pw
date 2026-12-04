import type { APIRoute } from "astro"
import { draftArticleFromMemo } from "../../../../lib/ai/smartContent"
import { runAiEndpoint } from "../../../../lib/ai/streamResponse"
import { parseContentType } from "../../../../lib/contentTypes"
import { getMemoById } from "../../../../lib/models/memos"

const VALID_SCREENSHOT_MODE = new Set<"auto" | "always" | "never">(["auto", "always", "never"])

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      memoId?: string
      postType?: string
      language?: string
      fallbackLanguage?: string
      tone?: string
      instructions?: string
      captureScreenshot?: string
      stream?: boolean
    }

    const memoId = typeof body.memoId === "string" ? body.memoId.trim() : ""
    if (!memoId) {
      return Response.json({ ok: false, error: "memoId is required." }, { status: 400 })
    }

    const memo = await getMemoById(memoId)
    if (!memo) {
      return Response.json({ ok: false, error: "Note not found." }, { status: 404 })
    }

    const captureScreenshot =
      body.captureScreenshot &&
      VALID_SCREENSHOT_MODE.has(body.captureScreenshot as "auto" | "always" | "never")
        ? (body.captureScreenshot as "auto" | "always" | "never")
        : "auto"

    return await runAiEndpoint({
      request,
      stream: body.stream,
      task: async ({ signal, onStage }) => {
        const draft = await draftArticleFromMemo(memo, {
          postType: parseContentType(body.postType) ?? "article",
          language: body.language || "auto",
          fallbackLanguage: body.fallbackLanguage || "vi",
          tone: body.tone,
          instructions: body.instructions,
          captureScreenshot,
          signal,
          onStage,
        })
        return { draft }
      },
    })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
