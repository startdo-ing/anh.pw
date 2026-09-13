import { getSetting, setSetting } from "../models/siteSettings"

export const AI_ENDPOINT_KEY = "ai_endpoint"
export const AI_API_KEY_KEY = "ai_api_key"
export const AI_MODEL_KEY = "ai_model"

export interface AiConfig {
  endpoint: string
  apiKey: string
  model: string
}

export async function getAiConfig(): Promise<AiConfig> {
  const dbEndpoint = await getSetting(AI_ENDPOINT_KEY)
  const dbApiKey = await getSetting(AI_API_KEY_KEY)
  const dbModel = await getSetting(AI_MODEL_KEY)

  const endpoint =
    dbEndpoint.trim() ||
    process.env.AI_ENDPOINT?.trim() ||
    process.env.OPENAI_BASE_URL?.trim() ||
    "https://api.openai.com/v1"

  const apiKey =
    dbApiKey.trim() ||
    process.env.AI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ""

  const model =
    dbModel.trim() ||
    process.env.AI_MODEL?.trim() ||
    (endpoint.includes("googleapis.com") ? "gemini-2.0-flash" : "gpt-4o-mini")

  return { endpoint, apiKey, model }
}

export async function saveAiConfig(config: Partial<AiConfig>): Promise<void> {
  if (config.endpoint !== undefined) {
    await setSetting(AI_ENDPOINT_KEY, config.endpoint.trim())
  }
  if (config.apiKey !== undefined) {
    await setSetting(AI_API_KEY_KEY, config.apiKey.trim())
  }
  if (config.model !== undefined) {
    await setSetting(AI_MODEL_KEY, config.model.trim())
  }
}
