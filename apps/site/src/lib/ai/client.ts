import { getAiPrompt } from "../models/prompts"
import { type AiConfig, getAiConfig } from "./config"

export interface CallAiOptions {
  systemPrompt?: string
  userPrompt: string
  temperature?: number
  jsonMode?: boolean
  configOverride?: Partial<AiConfig>
}

export function normalizeChatUrl(rawEndpoint: string): string {
  const trimmed = rawEndpoint.trim().replace(/\/+$/, "")
  if (trimmed.endsWith("/chat/completions")) {
    return trimmed
  }
  return `${trimmed}/chat/completions`
}

export function extractJsonFromResponse<T = unknown>(text: string): T {
  let cleaned = text.trim()
  // Remove markdown code fences if present
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, "")
    cleaned = cleaned.replace(/```$/, "").trim()
  }
  return JSON.parse(cleaned) as T
}

export async function callAiChat(options: CallAiOptions): Promise<string> {
  const baseConfig = await getAiConfig()
  const config = {
    endpoint: options.configOverride?.endpoint ?? baseConfig.endpoint,
    apiKey: options.configOverride?.apiKey ?? baseConfig.apiKey,
    model: options.configOverride?.model ?? baseConfig.model,
  }

  if (!config.endpoint) {
    throw new Error("AI endpoint is not configured. Please set it in Settings or via AI_ENDPOINT.")
  }

  const url = normalizeChatUrl(config.endpoint)
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  }
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = []
  if (options.systemPrompt) {
    messages.push({ role: "system", content: options.systemPrompt })
  }
  messages.push({ role: "user", content: options.userPrompt })

  const bodyPayload: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: options.temperature ?? 0.3,
  }

  if (options.jsonMode) {
    bodyPayload.response_format = { type: "json_object" }
    const hasJsonWord = messages.some((m) => /json/i.test(m.content))
    if (!hasJsonWord && messages.length > 0) {
      messages[messages.length - 1].content += "\nRespond in valid JSON."
    }
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(bodyPayload),
  })

  if (!res.ok) {
    const errorText = await res.text().catch(() => "")
    throw new Error(`AI Provider returned error ${res.status} (${res.statusText}): ${errorText}`)
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }

  const content = json.choices?.[0]?.message?.content
  if (typeof content !== "string") {
    throw new Error("Invalid response format from AI provider (choices[0].message.content missing)")
  }

  return content.trim()
}

export async function testAiConnection(
  config: AiConfig,
): Promise<{ ok: boolean; message: string }> {
  try {
    const response = await callAiChat({
      systemPrompt: "You are a helpful ping assistant that responds in JSON format.",
      userPrompt: 'Respond with a valid JSON object: {"status":"ok","ping":"pong"}',
      temperature: 0.1,
      jsonMode: true,
      configOverride: config,
    })
    return { ok: true, message: `Connected successfully! Response: ${response.slice(0, 100)}` }
  } catch (err: unknown) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}

export interface GeneratedArticleDraft {
  title: string
  summary: string
  body: string
  tags: string[]
}

export async function generateArticleDraft(params: {
  topic: string
  language?: string
  tone?: string
  outline?: string
}): Promise<GeneratedArticleDraft> {
  const promptRecord = await getAiPrompt("article_writing")
  const systemPrompt =
    promptRecord?.prompt ||
    "You are an expert personal blog writer. Respond with valid JSON containing title, summary, body (Markdown), and tags."

  const userPrompt = `
Generate a complete draft article for a personal blog.
Topic: ${params.topic}
Language: ${params.language || "Vietnamese"}
Tone: ${params.tone || "Professional yet personal, authentic, clear"}
${params.outline ? `Outline / Notes:\n${params.outline}` : ""}

Return ONLY a valid JSON object matching this exact schema:
{
  "title": "Article Title",
  "summary": "Brief 1-2 sentence overview or hook",
  "body": "# Heading 1\\n\\nFull article content written in rich Markdown...",
  "tags": ["tag1", "tag2"]
}
`.trim()

  const raw = await callAiChat({
    systemPrompt,
    userPrompt,
    temperature: 0.7,
    jsonMode: true,
  })

  return extractJsonFromResponse<GeneratedArticleDraft>(raw)
}

export interface TranslatedArticleResult {
  title: string
  summary: string
  body: string
  seoTitle?: string
  seoDescription?: string
}

export async function translateArticle(params: {
  sourceTitle: string
  sourceSummary?: string
  sourceBody: string
  sourceLocale: string
  targetLocale: string
}): Promise<TranslatedArticleResult> {
  const promptRecord = await getAiPrompt("article_translation")
  const systemPrompt =
    promptRecord?.prompt ||
    "You are a professional multilingual translator. Translate articles accurately into the target language and return valid JSON."

  const userPrompt = `
Translate the following article from locale "${params.sourceLocale}" to locale "${params.targetLocale}".
Preserve all Markdown formatting, links, code blocks, images, and embedded URLs exactly.
Tone should be natural and culturally appropriate for the target language.

Source Title: ${params.sourceTitle}
Source Summary: ${params.sourceSummary || ""}
Source Body:
${params.sourceBody}

Return ONLY a valid JSON object matching this exact schema:
{
  "title": "Translated Title",
  "summary": "Translated Summary",
  "body": "Translated Body in Markdown",
  "seoTitle": "Optimized SEO title in target language",
  "seoDescription": "Brief meta description in target language"
}
`.trim()

  const raw = await callAiChat({
    systemPrompt,
    userPrompt,
    temperature: 0.3,
    jsonMode: true,
  })

  return extractJsonFromResponse<TranslatedArticleResult>(raw)
}
