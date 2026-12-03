import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import {
  POSSE_CHANNELS,
  type PosseChannel,
  verifyAll,
  verifyChannel,
} from "../../../../lib/posse/index"

function isChannel(value: unknown): value is PosseChannel {
  return typeof value === "string" && (POSSE_CHANNELS as string[]).includes(value)
}

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:write")
  if (denied) return denied

  const body = await readJsonBody<{ channel?: string; mode?: string }>(request)
  if (!body.ok) return body.response

  const mode = body.data.mode === "live" ? "live" : "check"

  if (body.data.channel === "all" || body.data.channel === undefined) {
    const results = await verifyAll(mode)
    return jsonOk({ mode, results })
  }

  if (!isChannel(body.data.channel)) {
    return jsonError(400, `Invalid channel. Expected one of: ${POSSE_CHANNELS.join(", ")}, all`)
  }

  const result = await verifyChannel(body.data.channel, mode)
  return jsonOk({ mode, results: [result] })
}
