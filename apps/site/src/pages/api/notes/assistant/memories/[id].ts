import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import { deleteMemory, updateMemory } from "../../../../../lib/assistant/memory"

const writeLimiter = createOwnerRateLimiter(60)

/** Rewords a memory or switches it on or off. Body: `{ text?, enabled? }`. */
export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 4096)
  if (!body.ok) return body.response
  const payload = asObject(body.value)
  const patch: { text?: string; enabled?: boolean } = {}
  if (typeof payload.text === "string") patch.text = payload.text
  if (typeof payload.enabled === "boolean") patch.enabled = payload.enabled
  if (patch.text === undefined && patch.enabled === undefined) {
    return jsonError("Send the text or the enabled state to change.")
  }
  const result = await updateMemory(params.id ?? "", patch)
  if (!result.ok) {
    const status = result.code === "not_found" ? 404 : result.code === "invalid" ? 400 : 409
    return Response.json(
      { ok: false, code: result.code, message: result.error },
      { status, headers: { "Cache-Control": "private, no-store" } },
    )
  }
  return jsonData({ ok: true, memory: result.memory })
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  if (!(await deleteMemory(params.id ?? ""))) {
    return jsonError("That memory does not exist.", { status: 404 })
  }
  return jsonData({ ok: true })
}
