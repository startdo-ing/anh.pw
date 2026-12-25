import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { cleanHttpUrl, oneLine } from "../../../../lib/inbox/model"
import { LINK_PREVIEW_MEDIA_TAG, unfurlUrl } from "../../../../lib/unfurl"

// Fetches a page from the server: keep it slow enough that it cannot be used to scan.
const limiter = createOwnerRateLimiter(20)

/**
 * Title, description and cover image of a page, for the capture preview.
 * Uses the SSRF-safe `unfurlUrl` (public http(s) only, every redirect hop
 * re-checked, size and time capped). What comes back is shown as text only.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const body = await readJsonBody(request, 8 * 1024)
  if (!body.ok) return body.response
  const url = cleanHttpUrl(asObject(body.value).url)
  if (!url) return jsonError("A valid http(s) address is required.", { status: 400 })

  try {
    const result = await unfurlUrl(url, { tagNames: [LINK_PREVIEW_MEDIA_TAG] })
    return jsonData({
      ok: true,
      title: oneLine(result.title, 300),
      description: oneLine(result.description, 400),
      image: result.imageAsset?.previewUrl ?? result.imageAsset?.url ?? null,
    })
  } catch {
    // Never echo the fetch error: it can describe the inside of the network.
    return jsonError("That page could not be read. The link is saved as it is.", { status: 422 })
  }
}
