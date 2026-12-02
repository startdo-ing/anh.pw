import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { resolveMediaAssetsByUrls } from "../../../../lib/media/storage"

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  let body: { urls?: unknown; excludeMemoId?: unknown } | null = null
  try {
    body = (await request.json()) as { urls?: unknown; excludeMemoId?: unknown }
  } catch {
    return jsonError("Invalid JSON.", { status: 400 })
  }

  const urls = Array.isArray(body?.urls)
    ? body.urls
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
        .slice(0, 100)
    : []
  const excludeMemoId =
    typeof body?.excludeMemoId === "string" && body.excludeMemoId.trim()
      ? body.excludeMemoId.trim()
      : null

  try {
    const assets = await resolveMediaAssetsByUrls(urls, { excludeMemoId })
    return Response.json({ ok: true, assets })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to resolve media assets."
    return jsonError(msg, { status: 500 })
  }
}
