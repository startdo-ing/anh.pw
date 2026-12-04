import { getAiPrompt } from "../models/prompts"
import { type AiConfig, getAiConfig } from "./config"
import type { ImprovedArticleResult } from "./types"

export type { ImprovedArticleResult } from "./types"

export interface CallAiOptions {
  systemPrompt?: string
  userPrompt: string
  temperature?: number
  jsonMode?: boolean
  configOverride?: Partial<AiConfig>
  signal?: AbortSignal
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
  try {
    return JSON.parse(cleaned) as T
  } catch {
    const firstBrace = cleaned.indexOf("{")
    const lastBrace = cleaned.lastIndexOf("}")
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T
    }
    throw new Error("AI response was not valid JSON.")
  }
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

  const timeoutSignal = AbortSignal.timeout(90_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(bodyPayload),
    signal,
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
  signal?: AbortSignal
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
    signal: params.signal,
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
  signal?: AbortSignal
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
    signal: params.signal,
  })

  return extractJsonFromResponse<TranslatedArticleResult>(raw)
}

export async function improveArticle(params: {
  title: string
  summary?: string
  body: string
  seoTitle?: string
  seoDescription?: string
  tags?: string[]
  language?: string
  instructions?: string
  signal?: AbortSignal
}): Promise<ImprovedArticleResult> {
  const promptRecord = await getAiPrompt("article_improve")
  const systemPrompt =
    promptRecord?.prompt ||
    "You are an expert content editor, writing coach, and SEO specialist. Review and improve the article, polish clarity, fix typos, and fill in missing metadata. Return valid JSON."

  const userPrompt = `
Review and improve the following article draft.
Language: ${params.language || "Vietnamese"}
${params.instructions ? `Special Instructions / Focus: ${params.instructions}` : ""}

Current Title: ${params.title || "(Untitled)"}
Current Summary: ${params.summary || "(None - please generate a compelling 1-2 sentence summary)"}
Current SEO Title: ${params.seoTitle || "(None - please generate an optimized SEO title under 60 chars)"}
Current SEO Description: ${params.seoDescription || "(None - please generate an enticing SEO meta description under 160 chars)"}
Current Tags: ${params.tags?.length ? params.tags.join(", ") : "(None - please suggest 2-5 relevant tags)"}

Current Content Body (Markdown):
${params.body || ""}

Guidelines:
1. Preserve all markdown formatting, embeds, image syntax, code blocks, links, and the core author voice/ideas.
2. Fix any spelling, typos, grammatical awkwardness, and improve sentence flow.
3. If summary is missing or weak, create a concise, hooky 1-2 sentence summary.
4. If seoTitle is missing, create a search-friendly title (under 60 characters).
5. If seoDescription is missing, create an engaging meta description (under 160 characters).
6. Provide recommended tags for categorization.
7. Optionally provide 1-3 brief editorial notes on what was improved.

Return ONLY a valid JSON object matching this exact schema:
{
  "title": "Polished Title",
  "summary": "Compelling summary / hook",
  "body": "Improved article body in Markdown",
  "seoTitle": "Optimized SEO title",
  "seoDescription": "Optimized SEO meta description snippet",
  "tags": ["tag1", "tag2"],
  "notes": ["Brief note on improvements made"]
}
`.trim()

  const raw = await callAiChat({
    systemPrompt,
    userPrompt,
    temperature: 0.4,
    jsonMode: true,
    signal: params.signal,
  })

  return extractJsonFromResponse<ImprovedArticleResult>(raw)
}
