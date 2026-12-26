import type { APIRoute } from "astro"
import { callAiChat, extractJsonFromResponse } from "../../../../lib/ai/client"
import { AiConsentError, assertPrivateAiAllowed } from "../../../../lib/ai/guard"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { aiErrorResponse } from "../../../../lib/inbox/api"
import { DEFAULT_JOURNAL_REWRITE_PROMPT, getNotesSettings } from "../../../../lib/notes/settings"

const MAX_BODY_LENGTH = 20_000
const MAX_HEADLINE_LENGTH = 500
const MAX_EXTRA_INSTRUCTION_LENGTH = 600

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const payload = (await request.json()) as {
      headline?: unknown
      body?: unknown
      rewriteHeadline?: unknown
      extraInstruction?: unknown
      horizon?: unknown
      periodKey?: unknown
    }

    const headline =
      typeof payload.headline === "string"
        ? payload.headline.trim().slice(0, MAX_HEADLINE_LENGTH)
        : ""
    const body =
      typeof payload.body === "string" ? payload.body.trim().slice(0, MAX_BODY_LENGTH) : ""
    const rewriteHeadline =
      typeof payload.rewriteHeadline === "boolean" ? payload.rewriteHeadline : true
    const extraInstruction =
      typeof payload.extraInstruction === "string"
        ? payload.extraInstruction.trim().slice(0, MAX_EXTRA_INSTRUCTION_LENGTH)
        : ""

    if (!body && !(rewriteHeadline && headline)) {
      return jsonError("Write some journal content before rewriting.", { status: 400 })
    }

    await assertPrivateAiAllowed()

    const settings = await getNotesSettings()
    const basePrompt = settings.ai.journalRewritePrompt.trim() || DEFAULT_JOURNAL_REWRITE_PROMPT

    const outputContract = rewriteHeadline
      ? [
          "Return strict JSON with exactly these keys:",
          '{ "headline": "<rewritten or suggested short headline>", "body": "<rewritten markdown body>" }',
          "- If the original headline is present, polish it while preserving its meaning and any @mentions.",
          "- If the original headline is empty, suggest a short, natural headline matching the entry's language and tone.",
          "- If the original body is empty, return an empty string for body.",
        ]
      : ["Return strict JSON with exactly this key:", '{ "body": "<rewritten markdown body>" }']

    const systemPromptParts = [basePrompt, "", "Output format:", ...outputContract]
    if (extraInstruction) {
      systemPromptParts.push(
        "",
        `Additional one-off instruction from the writer:\n${extraInstruction}`,
      )
    }

    const userParts: string[] = []
    if (typeof payload.horizon === "string" && typeof payload.periodKey === "string") {
      userParts.push(`Journal period: ${payload.horizon} (${payload.periodKey})`)
    }
    if (headline) {
      userParts.push(`Headline:\n${headline}`)
    }
    if (body) {
      userParts.push(`Body:\n${body}`)
    }

    const rawResponse = await callAiChat({
      systemPrompt: systemPromptParts.join("\n"),
      userPrompt: userParts.join("\n\n"),
      temperature: 0.35,
      jsonMode: true,
    })

    const parsed = extractJsonFromResponse<{ headline?: unknown; body?: unknown }>(rawResponse)
    const rewrittenBody =
      typeof parsed.body === "string" && parsed.body.trim().length > 0 ? parsed.body.trim() : body
    const rewrittenHeadline =
      rewriteHeadline && typeof parsed.headline === "string" && parsed.headline.trim().length > 0
        ? parsed.headline.trim().slice(0, MAX_HEADLINE_LENGTH)
        : headline

    return jsonData({
      ok: true,
      headline: rewrittenHeadline,
      body: rewrittenBody,
      rewriteHeadline,
    })
  } catch (err: unknown) {
    if (err instanceof AiConsentError) return aiErrorResponse(err)
    console.error("[POST /api/notes/journal/rewrite] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    return jsonError("Failed to rewrite journal entry.", { status: 500 })
  }
}
