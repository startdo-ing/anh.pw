import type { APIRoute } from "astro"
import { jsonError } from "../../../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../../lib/api/ownerApi"
import { cleanUserText, runAssistantTurn } from "../../../../../../lib/assistant/service"
import { isUuid } from "../../../../../../lib/assistant/store"
import { assistantStreamResponse } from "../../../../../../lib/assistant/stream"
import { isLocale } from "../../../../../../lib/i18n/locale"

/**
 * A second limit in front of the AI one (`AI_RATE_LIMITS.assistant`): it also
 * counts requests that are refused before they reach the provider.
 */
const limiter = createOwnerRateLimiter(20)

/**
 * Sends one message of the owner and streams the turn as NDJSON
 * (`AssistantStreamEvent`): a `tool` event per tool call, then `result` or
 * `error`. Body: `{ text, locale? }`. Closing the request stops the turn.
 *
 * The consent switch, the provider configuration and the AI rate limit are
 * checked in `runAssistantTurn` before anything is stored or sent.
 */
export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const conversationId = params.id ?? ""
  if (!isUuid(conversationId)) {
    return jsonError("That conversation does not exist.", { status: 404 })
  }
  const body = await readJsonBody(request, 24_576)
  if (!body.ok) return body.response
  const payload = asObject(body.value)
  const text = cleanUserText(payload.text)
  if (!text) return jsonError("Write a message first.")
  const locale =
    typeof payload.locale === "string" && isLocale(payload.locale) ? payload.locale : "vi"

  return assistantStreamResponse(request, async ({ send, signal }) => {
    const result = await runAssistantTurn({
      conversationId,
      text,
      locale,
      signal,
      onEvent: (event) => {
        if (event.type === "tool") send({ type: "tool", tool: event.tool })
        else send({ type: "stage", stage: event.stage })
      },
    })
    if (result.ok) {
      send({
        type: "result",
        ok: true,
        turn: result.turn,
        conversation: result.conversation,
        stopped: result.stopped,
      })
    } else {
      send({
        type: "error",
        ok: false,
        code: result.code,
        error: result.error,
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
        ...(result.turn !== undefined ? { turn: result.turn } : {}),
        ...(result.conversation ? { conversation: result.conversation } : {}),
      })
    }
  })
}
