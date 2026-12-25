import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../lib/api/ownerApi"
import { getNotesSettings, updateNotesSettings } from "../../../lib/notes/settings"
import { getNotesSettingsStatus } from "../../../lib/notes/settings/status"

const writeLimiter = createOwnerRateLimiter(30)

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  return jsonData({
    ok: true,
    settings: await getNotesSettings(),
    status: getNotesSettingsStatus(),
  })
}

/** Body: a partial patch, e.g. `{ "brief": { "enabled": true } }`. Returns the full settings. */
export const PUT: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  if (body.value === null || typeof body.value !== "object" || Array.isArray(body.value)) {
    return jsonError("Send a JSON object with the settings to change.")
  }

  try {
    const settings = await updateNotesSettings(asObject(body.value))
    return jsonData({ ok: true, settings, status: getNotesSettingsStatus() })
  } catch (error) {
    console.error("[Settings] save failed:", error)
    return jsonError("Could not save the settings.", { status: 500 })
  }
}
