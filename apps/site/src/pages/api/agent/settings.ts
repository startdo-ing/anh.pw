import type { APIRoute } from "astro"
import { getAiConfig, saveAiConfig } from "../../../lib/ai"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../lib/auth/managementToken"
import {
  GOOGLE_ANALYTICS_ID_KEY,
  getSetting,
  setGoogleAnalyticsInput,
} from "../../../lib/models/siteSettings"

export const GET: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:read")
  if (denied) return denied

  const [googleAnalyticsId, aiConfig] = await Promise.all([
    getSetting(GOOGLE_ANALYTICS_ID_KEY),
    getAiConfig(),
  ])

  return jsonOk({
    googleAnalyticsId,
    ai: {
      endpoint: aiConfig.endpoint,
      model: aiConfig.model,
      hasApiKey: Boolean(aiConfig.apiKey),
    },
  })
}

export const PATCH: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "site:write")
  if (denied) return denied

  const body = await readJsonBody<{
    googleAnalyticsId?: unknown
    aiEndpoint?: unknown
    aiModel?: unknown
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  if (
    data.googleAnalyticsId === undefined &&
    data.aiEndpoint === undefined &&
    data.aiModel === undefined
  ) {
    return jsonError(400, "Provide at least one of: googleAnalyticsId, aiEndpoint, aiModel")
  }

  if (data.googleAnalyticsId !== undefined) {
    const raw = data.googleAnalyticsId === null ? "" : String(data.googleAnalyticsId)
    const result = await setGoogleAnalyticsInput(raw)
    if (!result.ok) {
      return jsonError(400, result.error)
    }
  }

  const aiPatch: { endpoint?: string; model?: string } = {}
  if (data.aiEndpoint !== undefined) {
    aiPatch.endpoint = data.aiEndpoint === null ? "" : String(data.aiEndpoint)
  }
  if (data.aiModel !== undefined) {
    aiPatch.model = data.aiModel === null ? "" : String(data.aiModel)
  }
  if (aiPatch.endpoint !== undefined || aiPatch.model !== undefined) {
    await saveAiConfig(aiPatch)
  }

  const [googleAnalyticsId, aiConfig] = await Promise.all([
    getSetting(GOOGLE_ANALYTICS_ID_KEY),
    getAiConfig(),
  ])

  return jsonOk({
    googleAnalyticsId,
    ai: {
      endpoint: aiConfig.endpoint,
      model: aiConfig.model,
      hasApiKey: Boolean(aiConfig.apiKey),
    },
  })
}
