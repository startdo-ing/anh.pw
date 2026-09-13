import type { APIRoute } from "astro"
import { getAiConfig, saveAiConfig, testAiConnection } from "../../../../lib/ai"

export const GET: APIRoute = async () => {
  const config = await getAiConfig()
  return Response.json({
    ok: true,
    config: {
      endpoint: config.endpoint,
      model: config.model,
      hasApiKey: Boolean(config.apiKey),
      maskedApiKey: config.apiKey ? `••••••••${config.apiKey.slice(-4)}` : "",
    },
  })
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      endpoint?: string
      apiKey?: string
      model?: string
      test?: boolean
    }

    if (body.test) {
      const current = await getAiConfig()
      const testConfig = {
        endpoint: body.endpoint?.trim() || current.endpoint,
        apiKey:
          body.apiKey?.trim() !== undefined && body.apiKey.trim() !== ""
            ? body.apiKey.trim()
            : current.apiKey,
        model: body.model?.trim() || current.model,
      }
      const testResult = await testAiConnection(testConfig)
      return Response.json(testResult)
    }

    const toSave: Record<string, string> = {}
    if (body.endpoint !== undefined) toSave.endpoint = body.endpoint
    if (body.apiKey !== undefined && body.apiKey !== "") toSave.apiKey = body.apiKey
    if (body.model !== undefined) toSave.model = body.model

    await saveAiConfig(toSave)
    return Response.json({ ok: true, message: "AI settings saved successfully" })
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error }, { status: 500 })
  }
}
