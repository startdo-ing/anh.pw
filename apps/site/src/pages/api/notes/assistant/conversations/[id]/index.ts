import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../../lib/api/ownerApi"
import {
  buildThread,
  cleanTitle,
  deleteConversation,
  getConversation,
  renameConversation,
} from "../../../../../../lib/assistant/store"

const writeLimiter = createOwnerRateLimiter(60)

const NOT_FOUND = "That conversation does not exist."

/** One conversation with its thread: questions, tool activity, proposals, changes, answers. */
export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const conversation = await getConversation(params.id ?? "")
  if (!conversation) return jsonError(NOT_FOUND, { status: 404 })
  return jsonData({ ok: true, conversation, turns: await buildThread(conversation.id) })
}

/** Renames a conversation. Body: `{ title }`. */
export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 2048)
  if (!body.ok) return body.response
  const title = asObject(body.value).title
  if (typeof title !== "string" || !cleanTitle(title)) {
    return jsonError("Give the conversation a name.")
  }
  const conversation = await renameConversation(params.id ?? "", title)
  if (!conversation) return jsonError(NOT_FOUND, { status: 404 })
  return jsonData({ ok: true, conversation })
}

/** Deletes a conversation with its messages. What it changed stays in the action log. */
export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  if (!(await deleteConversation(params.id ?? ""))) return jsonError(NOT_FOUND, { status: 404 })
  return jsonData({ ok: true })
}
