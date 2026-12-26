import type { APIRoute } from "astro"
import { callAiChat, extractJsonFromResponse } from "../../../../lib/ai/client"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { asObject, readJsonBody } from "../../../../lib/api/ownerApi"
import { createRateLimiter, retryAfterSeconds } from "../../../../lib/http/rateLimit"
import { todayKeyInNotesZone } from "../../../../lib/notes/pulse"
import {
  buildViewSuggestionPrompt,
  parseViewSuggestion,
  SUGGEST_MAX_QUESTION,
  sanitizeSuggestProperties,
} from "../../../../lib/notes/viewSuggest"

// Admin-only already; this only stops a stuck client from looping on the AI provider.
const suggestLimiter = createRateLimiter({ max: 30, windowMs: 10 * 60 * 1000, maxBuckets: 8 })

/** A question and the property names, types and options of one Space. */
const MAX_BODY_BYTES = 64 * 1024

/** "Ask this Space": plain-language request → filter / sort / grouping for a view. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return jsonError("Unauthorized", { status: 401 })

  const limit = suggestLimiter.hit(locals.viewer?.id ?? "admin")
  if (!limit.allowed) {
    return jsonError("Too many requests. Try again in a few minutes.", {
      status: 429,
      headers: { "Retry-After": retryAfterSeconds(limit) },
    })
  }

  const read = await readJsonBody(request, MAX_BODY_BYTES)
  if (!read.ok) return read.response
  const body = asObject(read.value)

  const space = typeof body.space === "string" ? body.space.trim() : ""
  const question = typeof body.question === "string" ? body.question.trim() : ""
  if (!space) return jsonError("Space is required.", { status: 400 })
  if (question.length < 3 || question.length > SUGGEST_MAX_QUESTION) {
    return jsonError(`Describe the view in 3 to ${SUGGEST_MAX_QUESTION} characters.`, {
      status: 400,
    })
  }

  // Property names, types and options only. Note content is never sent to the model.
  const properties = sanitizeSuggestProperties(body.properties)
  const { systemPrompt, userPrompt } = buildViewSuggestionPrompt({
    space,
    question,
    properties,
    todayKey: todayKeyInNotesZone(),
  })

  let answer: string
  try {
    answer = await callAiChat({ systemPrompt, userPrompt, temperature: 0, jsonMode: true })
  } catch (err) {
    console.error("[POST /api/notes/views/suggest] AI call failed:", err)
    return jsonError("The AI provider did not answer. Check the AI settings and try again.", {
      status: 502,
    })
  }

  let parsed: unknown
  try {
    parsed = extractJsonFromResponse(answer)
  } catch {
    return jsonError("The AI answer could not be understood. Try rephrasing.", { status: 502 })
  }

  return Response.json(
    { ok: true, suggestion: parseViewSuggestion(parsed, properties) },
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
