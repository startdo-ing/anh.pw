import type { APIRoute } from "astro"
import {
  POSSE_CHANNELS,
  type PosseChannel,
  verifyAll,
  verifyChannel,
} from "../../../../lib/posse/index"

function isChannel(value: unknown): value is PosseChannel {
  return typeof value === "string" && (POSSE_CHANNELS as string[]).includes(value)
}

export const POST: APIRoute = async ({ locals, request }) => {
  if (!locals.session) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  let body: { channel?: string; mode?: string } = {}
  try {
    body = (await request.json()) as typeof body
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 })
  }

  const mode = body.mode === "live" ? "live" : "check"

  if (body.channel === "all" || body.channel === undefined) {
    const results = await verifyAll(mode)
    return Response.json({ ok: true, mode, results })
  }

  if (!isChannel(body.channel)) {
    return Response.json(
      { ok: false, error: `Invalid channel. Expected one of: ${POSSE_CHANNELS.join(", ")}, all` },
      { status: 400 },
    )
  }

  const result = await verifyChannel(body.channel, mode)
  return Response.json({ ok: true, mode, results: [result] })
}
