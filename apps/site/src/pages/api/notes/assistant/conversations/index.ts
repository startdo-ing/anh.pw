import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  intParam,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import {
  createConversation,
  deleteAllConversations,
  listConversations,
} from "../../../../../lib/assistant/store"

const writeLimiter = createOwnerRateLimiter(30)

/** The owner's conversations, most recently used first. `limit` 1–100, `offset`. */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limit = intParam(url.searchParams.get("limit"), { min: 1, max: 100, fallback: 50 })
  const offset = intParam(url.searchParams.get("offset"), { min: 0, max: 100_000, fallback: 0 })
  const { items, total } = await listConversations({ limit, offset })
  return jsonData({ ok: true, conversations: items, total, limit, offset })
}

/** Starts an empty conversation. Body: `{ title? }`. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 2048)
  if (!body.ok) return body.response
  const title = asObject(body.value).title
  const conversation = await createConversation(typeof title === "string" ? title : "")
  return jsonData({ ok: true, conversation }, 201)
}

/**
 * Deletes every conversation. Body must be `{ "confirm": "all" }`, so a stray
 * request cannot wipe the history. The action log is kept.
 */
export const DELETE: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 512)
  if (!body.ok) return body.response
  if (asObject(body.value).confirm !== "all") {
    return jsonError('Send { "confirm": "all" } to delete every conversation.')
  }
  const deleted = await deleteAllConversations()
  return jsonData({ ok: true, deleted })
}
