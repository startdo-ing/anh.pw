import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import { db } from "@anh-pw/db"
import { aiUsage } from "@anh-pw/db/schema"
import { eq, like } from "drizzle-orm"
import { getSetting, setSetting } from "../models/siteSettings"
import { invalidateNotesSettingsCache, updateNotesSettings } from "../notes/settings"
import { type AiMessage, AiProviderError, type AiTool, callAiChat, callAiMessages } from "./client"
import {
  AI_GLOBAL_CEILING,
  AI_RATE_LIMITS,
  AiConsentError,
  AiRateLimitError,
  aiRateLimit,
  assertAiRateLimit,
  assertPrivateAiAllowed,
  isPrivateAiAllowed,
  recordAiUsage,
  resetAiRateLimits,
} from "./guard"

const RUN = `test-ai-${Date.now()}`
const CONFIG = { endpoint: "https://ai.test/v1", apiKey: "test-key", model: "test-model" }
const realFetch = globalThis.fetch

interface Captured {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

function mockProvider(
  respond: (call: Captured, index: number) => Response | Promise<Response>,
): Captured[] {
  const calls: Captured[] = []
  globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    const captured: Captured = {
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: JSON.parse(String(init?.body ?? "{}")),
    }
    calls.push(captured)
    return respond(captured, calls.length - 1)
  }) as unknown as typeof fetch
  return calls
}

function completion(message: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return Response.json({ choices: [{ message, finish_reason: "stop" }], ...extra })
}

async function usageRows(feature: string) {
  return db.select().from(aiUsage).where(eq(aiUsage.feature, feature))
}

// Usage rows written by both suites below carry this run's marker.
afterAll(async () => {
  await db.delete(aiUsage).where(like(aiUsage.feature, `${RUN}%`))
})

describe("callAiMessages", () => {
  beforeEach(() => resetAiRateLimits())
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  test("a tool-call round trip keeps ids and maps messages to the wire format", async () => {
    const feature = `${RUN}-tools`
    const tools: AiTool[] = [
      {
        name: "list_tasks",
        description: "List tasks due in a date range",
        parameters: {
          type: "object",
          properties: { range: { type: "string" } },
          required: ["range"],
        },
      },
    ]
    const calls = mockProvider((_call, index) =>
      index === 0
        ? Response.json({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_abc",
                      type: "function",
                      function: { name: "list_tasks", arguments: '{"range":"this_week"}' },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 18 },
          })
        : completion(
            { role: "assistant", content: " Two tasks are due this week. " },
            { usage: { prompt_tokens: 160, completion_tokens: 9 } },
          ),
    )

    const messages: AiMessage[] = [
      { role: "system", content: "You are the notes assistant." },
      { role: "user", content: "What is due this week?" },
    ]
    const first = await callAiMessages({
      feature,
      messages,
      tools,
      toolChoice: "auto",
      maxTokens: 400,
      configOverride: CONFIG,
    })
    expect(first.content).toBe("")
    expect(first.finishReason).toBe("tool_calls")
    expect(first.toolCalls).toEqual([
      { id: "call_abc", name: "list_tasks", arguments: '{"range":"this_week"}' },
    ])
    expect(first.usage).toEqual({ promptTokens: 120, completionTokens: 18 })

    messages.push(
      { role: "assistant", content: first.content, toolCalls: first.toolCalls },
      {
        role: "tool",
        toolCallId: "call_abc",
        content: '[{"title":"Pay rent"},{"title":"Renew visa"}]',
      },
    )
    const second = await callAiMessages({ feature, messages, tools, configOverride: CONFIG })
    expect(second.content).toBe("Two tasks are due this week.")
    expect(second.toolCalls).toEqual([])
    expect(second.finishReason).toBe("stop")

    expect(calls[0].url).toBe("https://ai.test/v1/chat/completions")
    expect(calls[0].headers.Authorization).toBe("Bearer test-key")
    expect(calls[0].body.model).toBe("test-model")
    expect(calls[0].body.max_tokens).toBe(400)
    expect(calls[0].body.tool_choice).toBe("auto")
    expect(calls[0].body.tools).toEqual([
      {
        type: "function",
        function: {
          name: "list_tasks",
          description: "List tasks due in a date range",
          parameters: tools[0].parameters,
        },
      },
    ])
    const sent = calls[1].body.messages as Array<Record<string, unknown>>
    expect(sent[2]).toEqual({
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call_abc",
          type: "function",
          function: { name: "list_tasks", arguments: '{"range":"this_week"}' },
        },
      ],
    })
    expect(sent[3]).toEqual({
      role: "tool",
      tool_call_id: "call_abc",
      content: '[{"title":"Pay rent"},{"title":"Renew visa"}]',
    })

    // Both requests were logged: counts only.
    const rows = await usageRows(feature)
    expect(rows.length).toBe(2)
    expect(rows.every((row) => row.ok && row.model === "test-model")).toBe(true)
    expect(rows.map((row) => row.promptTokens).sort()).toEqual([120, 160])
    expect(rows.map((row) => row.completionTokens).sort()).toEqual([18, 9])
    expect(Object.keys(rows[0]).sort()).toEqual(
      [
        "completionTokens",
        "createdAt",
        "durationMs",
        "feature",
        "id",
        "model",
        "ok",
        "promptTokens",
      ].sort(),
    )
  })

  test("sends image parts, a forced tool and JSON mode", async () => {
    const calls = mockProvider(() =>
      completion({ role: "assistant", content: [{ type: "text", text: '{"total":120000}' }] }),
    )
    const result = await callAiMessages({
      feature: `${RUN}-image`,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Read this receipt." },
            { type: "image_url", image_url: { url: "data:image/png;base64,AAAA", detail: "low" } },
          ],
        },
      ],
      tools: [{ name: "save_receipt", parameters: { type: "object" } }],
      toolChoice: { name: "save_receipt" },
      jsonMode: true,
      temperature: 0,
      configOverride: CONFIG,
    })
    expect(result.content).toBe('{"total":120000}')
    expect(result.usage).toBeNull()
    const body = calls[0].body
    expect(body.temperature).toBe(0)
    expect(body.response_format).toEqual({ type: "json_object" })
    expect(body.tool_choice).toEqual({ type: "function", function: { name: "save_receipt" } })
    const sent = body.messages as Array<Record<string, unknown>>
    expect(sent[0]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "Read this receipt." },
        { type: "image_url", image_url: { url: "data:image/png;base64,AAAA", detail: "low" } },
      ],
    })
    // JSON mode needs the word "JSON" somewhere in the conversation.
    expect(sent[1]).toEqual({ role: "system", content: "Respond in valid JSON." })
  })

  test("a provider error is typed, truncated and logged as failed", async () => {
    const feature = `${RUN}-error`
    mockProvider(() => new Response(`{"error":"${"x".repeat(2000)}"}`, { status: 429 }))
    let error: unknown
    try {
      await callAiMessages({
        feature,
        messages: [{ role: "user", content: "hi" }],
        configOverride: CONFIG,
      })
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(AiProviderError)
    expect((error as AiProviderError).kind).toBe("http")
    expect((error as AiProviderError).status).toBe(429)
    expect((error as AiProviderError).message.length).toBeLessThan(400)
    const rows = await usageRows(feature)
    expect(rows.length).toBe(1)
    expect(rows[0].ok).toBe(false)
  })

  test("a malformed response is an invalid_response error", async () => {
    mockProvider(() => Response.json({ choices: [] }))
    await expect(
      callAiMessages({
        feature: `${RUN}-invalid`,
        messages: [{ role: "user", content: "hi" }],
        configOverride: CONFIG,
      }),
    ).rejects.toMatchObject({ name: "AiProviderError", kind: "invalid_response" })
  })

  test("times out, and honours the caller's abort signal", async () => {
    // A provider that never answers: only the signal can end the request.
    globalThis.fetch = mock(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason ?? new Error("aborted")),
          )
        }),
    ) as unknown as typeof fetch

    const timeoutFeature = `${RUN}-timeout`
    await expect(
      callAiMessages({
        feature: timeoutFeature,
        messages: [{ role: "user", content: "hi" }],
        configOverride: CONFIG,
        timeoutMs: 30,
      }),
    ).rejects.toMatchObject({ name: "AiProviderError", kind: "timeout" })
    expect((await usageRows(timeoutFeature)).map((row) => row.ok)).toEqual([false])

    const controller = new AbortController()
    const pending = callAiMessages({
      feature: `${RUN}-abort`,
      messages: [{ role: "user", content: "hi" }],
      configOverride: CONFIG,
      signal: controller.signal,
    })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: "AiProviderError", kind: "aborted" })
  })

  test("a network failure is reported without leaking details", async () => {
    globalThis.fetch = mock(async () => {
      throw new TypeError("fetch failed: connect ECONNREFUSED 10.0.0.5:443")
    }) as unknown as typeof fetch
    let error: unknown
    try {
      await callAiMessages({
        feature: `${RUN}-network`,
        messages: [{ role: "user", content: "hi" }],
        configOverride: CONFIG,
      })
    } catch (caught) {
      error = caught
    }
    expect((error as AiProviderError).kind).toBe("network")
    expect((error as AiProviderError).message).not.toContain("10.0.0.5")
  })

  test("the global ceiling stops a runaway loop before it reaches the provider", async () => {
    const calls = mockProvider(() => completion({ role: "assistant", content: "ok" }))
    const feature = `${RUN}-ceiling`
    for (let i = 0; i < AI_GLOBAL_CEILING.max; i++) {
      await callAiMessages({
        feature,
        messages: [{ role: "user", content: "hi" }],
        configOverride: CONFIG,
      })
    }
    await expect(
      callAiMessages({
        feature,
        messages: [{ role: "user", content: "hi" }],
        configOverride: CONFIG,
      }),
    ).rejects.toBeInstanceOf(AiRateLimitError)
    expect(calls.length).toBe(AI_GLOBAL_CEILING.max)
  })

  test("callAiChat still works as before", async () => {
    const calls = mockProvider(() => completion({ role: "assistant", content: " pong " }))
    const text = await callAiChat({
      systemPrompt: "You are a ping assistant.",
      userPrompt: "ping",
      configOverride: CONFIG,
    })
    expect(text).toBe("pong")
    expect(calls[0].body.messages).toEqual([
      { role: "system", content: "You are a ping assistant." },
      { role: "user", content: "ping" },
    ])
  })
})

describe("AI guard", () => {
  beforeEach(() => resetAiRateLimits())

  test("the per-feature limiter counts hits and reports when the limit is reached", () => {
    const rule = AI_RATE_LIMITS.brief
    for (let i = 0; i < rule.max; i++) expect(aiRateLimit("brief").allowed).toBe(true)
    const blocked = aiRateLimit("brief")
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterMs).toBeGreaterThan(0)
    expect(() => assertAiRateLimit("brief")).toThrow(AiRateLimitError)
    // Other features are counted on their own; a namespaced feature uses its family's rule.
    expect(aiRateLimit("assistant").allowed).toBe(true)
    for (let i = 0; i < rule.max; i++) expect(aiRateLimit("brief.preview").allowed).toBe(true)
    expect(aiRateLimit("brief.preview").allowed).toBe(false)
    expect(aiRateLimit("something-new").remaining).toBe(AI_RATE_LIMITS.default.max - 1)
  })

  test("recordAiUsage clamps bad numbers and never throws", async () => {
    const feature = `${RUN}-record`
    await recordAiUsage({
      feature,
      model: "m",
      promptTokens: -5,
      completionTokens: Number.NaN,
      durationMs: 12.6,
      ok: true,
    })
    const [row] = await usageRows(feature)
    expect(row.promptTokens).toBe(0)
    expect(row.completionTokens).toBe(0)
    expect(row.durationMs).toBe(13)
  })

  test("the consent gate follows settings.ai.allowPrivate", async () => {
    const stored = await getSetting("notes_settings")
    try {
      await updateNotesSettings({ ai: { allowPrivate: false } })
      expect(await isPrivateAiAllowed()).toBe(false)
      await expect(assertPrivateAiAllowed()).rejects.toBeInstanceOf(AiConsentError)

      await updateNotesSettings({ ai: { allowPrivate: true } })
      expect(await isPrivateAiAllowed()).toBe(true)
      await expect(assertPrivateAiAllowed()).resolves.toBeUndefined()
    } finally {
      await setSetting("notes_settings", stored)
      invalidateNotesSettingsCache()
    }
  })
})
