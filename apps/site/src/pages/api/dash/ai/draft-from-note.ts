import type { APIRoute } from "astro"
import { AiConsentError, assertPrivateAiAllowed } from "../../../../lib/ai/guard"
import { draftArticleFromMemo } from "../../../../lib/ai/smartContent"
import { runAiEndpoint } from "../../../../lib/ai/streamResponse"
import { parseContentType } from "../../../../lib/contentTypes"
import { getMemoById } from "../../../../lib/models/memos"
import { isLockedSpace } from "../../../../lib/notes/privateScope"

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
    if (!memo || memo.deletedAt) {
      return Response.json({ ok: false, error: "Note not found." }, { status: 404 })
    }
    if (await isLockedSpace(memo.space)) {
      return Response.json(
        {
          ok: false,
          code: "locked_space",
          error: "This note is in a locked Space. Notes in locked Spaces are never sent to the AI.",
        },
        { status: 403 },
      )
    }
    // Checked before the stream starts, so the composer gets a plain 403 with a code.
    await assertPrivateAiAllowed()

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
    if (err instanceof AiConsentError) {
      return Response.json(
        {
          ok: false,
          code: "ai_consent",
          error:
            "Drafting sends this note to the AI provider. Switch on “Allow AI to read my private notes” in Notes settings, then try again.",
        },
        { status: 403 },
      )
    }
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
