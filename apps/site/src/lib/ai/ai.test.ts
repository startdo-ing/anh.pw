import { describe, expect, it } from "bun:test"
import { extractJsonFromResponse, normalizeChatUrl } from "./client"
import {
  analyzeContentIntent,
  localeCodeToLanguageName,
  resolveTargetLanguage,
  stripUrlsAndFormatting,
} from "./smartContent"
import { consumeAiNdjsonStream } from "./streamClient"
import { type AiStreamStage, runAiEndpoint, wantsAiStream } from "./streamResponse"

describe("AI Client helpers", () => {
  it("normalizes chat completion endpoints correctly", () => {
    expect(normalizeChatUrl("https://api.openai.com/v1")).toBe(
      "https://api.openai.com/v1/chat/completions",
    )
    expect(normalizeChatUrl("https://api.openai.com/v1/")).toBe(
      "https://api.openai.com/v1/chat/completions",
    )
    expect(normalizeChatUrl("https://api.openai.com/v1/chat/completions")).toBe(
      "https://api.openai.com/v1/chat/completions",
    )
    expect(normalizeChatUrl("http://localhost:11434/v1")).toBe(
      "http://localhost:11434/v1/chat/completions",
    )
    expect(normalizeChatUrl("https://openrouter.ai/api/v1/")).toBe(
      "https://openrouter.ai/api/v1/chat/completions",
    )
  })

  it("extracts JSON safely from markdown fences and stray wrapper text", () => {
    const rawWithCodeFence = '```json\n{\n  "title": "Hello World",\n  "tags": ["ai"]\n}\n```'
    const parsed = extractJsonFromResponse<{ title: string; tags: string[] }>(rawWithCodeFence)
    expect(parsed.title).toBe("Hello World")
    expect(parsed.tags).toEqual(["ai"])

    const rawPlain = '{"title": "Direct", "tags": []}'
    const parsedPlain = extractJsonFromResponse<{ title: string }>(rawPlain)
    expect(parsedPlain.title).toBe("Direct")

    const rawWithPrefix = 'Here is the JSON:\n{"title": "Wrapped", "tags": ["bun"]}\nDone.'
    const parsedWrapped = extractJsonFromResponse<{ title: string; tags: string[] }>(rawWithPrefix)
    expect(parsedWrapped.title).toBe("Wrapped")
    expect(parsedWrapped.tags).toEqual(["bun"])
  })
})

describe("Smart content intent and language resolution", () => {
  it("detects link_showcase for link-only or sparse-link notes", () => {
    expect(
      analyzeContentIntent({
        mode: "from_note",
        title: "https://github.com/oven-sh/bun",
        body: "https://github.com/oven-sh/bun",
        hasUrls: true,
      }),
    ).toBe("link_showcase")

    expect(
      analyzeContentIntent({
        mode: "improve",
        title: "",
        body: "Hay quá anh em thử tool này đi: https://example.com/tool",
        hasUrls: true,
      }),
    ).toBe("link_showcase")
  })

  it("detects sparse_expand for short rough notes and full_polish for long articles", () => {
    expect(
      analyzeContentIntent({
        mode: "from_note",
        title: "My dev stack",
        body: "- Bun runtime\n- Astro 7 SSR\n- Svelte 5 runes",
        hasUrls: false,
      }),
    ).toBe("sparse_expand")

    const longBody = Array.from({ length: 160 }, () => "word").join(" ")
    expect(
      analyzeContentIntent({
        mode: "improve",
        title: "A Deep Dive into Modern Web Tooling",
        body: longBody,
        hasUrls: false,
      }),
    ).toBe("full_polish")

    expect(
      analyzeContentIntent({
        mode: "improve",
        title: "Any",
        body: longBody,
        hasUrls: true,
        focus: "seo_only",
      }),
    ).toBe("seo_only")
  })

  it("resolves language from prose when auto and falls back to primary language for URL-only notes", () => {
    expect(resolveTargetLanguage("https://github.com/oven-sh/bun", "auto", "vi")).toBe("Vietnamese")
    expect(resolveTargetLanguage("https://github.com/oven-sh/bun", "auto", "en")).toBe("English")
    expect(
      resolveTargetLanguage(
        "Mình vừa thử công cụ này thấy cực kỳ hữu ích cho workflow hằng ngày https://example.com",
        "auto",
        "en",
      ),
    ).toBe("Vietnamese")
    expect(
      resolveTargetLanguage(
        "I tested this new open source database tool and it reduced latency significantly https://example.com",
        "auto",
        "vi",
      ),
    ).toBe("English")
    expect(
      resolveTargetLanguage(
        "这是一个非常实用的开源工具推荐给大家 https://example.com",
        "auto",
        "vi",
      ),
    ).toBe("Chinese")
    expect(resolveTargetLanguage("https://example.com", "English", "vi")).toBe("English")
    expect(localeCodeToLanguageName("zh")).toBe("Chinese")
    expect(stripUrlsAndFormatting("[Example](https://example.com) #tag")).toBe("Example tag")
  })
})

describe("AI streaming keepalive helpers", () => {
  it("detects stream preference via Accept header or body flag", () => {
    const jsonReq = new Request("https://anh.pw/api/dash/ai/draft-from-note", {
      method: "POST",
      headers: { Accept: "application/json" },
    })
    expect(wantsAiStream(jsonReq)).toBe(false)
    expect(wantsAiStream(jsonReq, { stream: true })).toBe(true)

    const ndjsonReq = new Request("https://anh.pw/api/dash/ai/draft-from-note", {
      method: "POST",
      headers: { Accept: "application/x-ndjson, application/json" },
    })
    expect(wantsAiStream(ndjsonReq)).toBe(true)
  })

  it("returns standard JSON when streaming is not requested", async () => {
    const req = new Request("https://anh.pw/api/dash/ai/draft-from-note", {
      method: "POST",
      headers: { Accept: "application/json" },
    })
    const res = await runAiEndpoint({
      request: req,
      task: async ({ onStage }) => {
        onStage("researching")
        onStage("generating")
        return { draft: { title: "Hello" } }
      },
    })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(await res.json()).toEqual({ ok: true, draft: { title: "Hello" } })
  })

  it("streams stages, keepalive pings, and final result over NDJSON", async () => {
    const req = new Request("https://anh.pw/api/dash/ai/draft-from-note", {
      method: "POST",
      headers: { Accept: "application/x-ndjson, application/json" },
    })
    const res = await runAiEndpoint({
      request: req,
      heartbeatMs: 50,
      task: async ({ onStage }) => {
        onStage("researching")
        await new Promise((r) => setTimeout(r, 80))
        onStage("generating")
        return { draft: { title: "Streamed" } }
      },
    })

    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/x-ndjson")
    expect(res.body).toBeTruthy()

    const stages: AiStreamStage[] = []
    if (!res.body) throw new Error("Expected stream body")
    const result = await consumeAiNdjsonStream<{ draft: { title: string } }>(res.body, {
      onStage: (stage) => stages.push(stage),
    })

    expect(stages).toEqual(["starting", "researching", "generating"])
    expect(result).toEqual({ ok: true, draft: { title: "Streamed" } })
  })

  it("propagates task errors cleanly in NDJSON stream", async () => {
    const req = new Request("https://anh.pw/api/dash/ai/draft-from-note", {
      method: "POST",
      headers: { Accept: "application/x-ndjson" },
    })
    const res = await runAiEndpoint({
      request: req,
      task: async () => {
        throw new Error("Upstream model failed")
      },
    })

    expect(res.status).toBe(200)
    if (!res.body) throw new Error("Expected stream body")
    await expect(consumeAiNdjsonStream(res.body)).rejects.toThrow("Upstream model failed")
  })
})
