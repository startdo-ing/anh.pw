import type { APIRoute } from "astro"
import { jsonData } from "../../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import { createMemory, listMemories } from "../../../../../lib/assistant/memory"
import { ASSISTANT_LIMITS } from "../../../../../lib/assistant/types"

const writeLimiter = createOwnerRateLimiter(30)

/** Everything the assistant remembers, oldest first. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  return jsonData({
    ok: true,
    memories: await listMemories(),
    limit: ASSISTANT_LIMITS.maxMemories,
    maxLength: ASSISTANT_LIMITS.maxMemoryChars,
  })
}

/** The owner adds a memory by hand. Body: `{ text }`. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 4096)
  if (!body.ok) return body.response
  const text = asObject(body.value).text
  const result = await createMemory({ text: typeof text === "string" ? text : "" })
  if (!result.ok) {
    return Response.json(
      { ok: false, code: result.code, message: result.error },
      {
        status: result.code === "invalid" ? 400 : 409,
        headers: { "Cache-Control": "private, no-store" },
      },
    )
  }
  return jsonData({ ok: true, memory: result.memory }, 201)
}
