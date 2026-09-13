import { describe, expect, it } from "bun:test"
import { extractJsonFromResponse, normalizeChatUrl } from "./client"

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

  it("extracts JSON safely from markdown fences", () => {
    const rawWithCodeFence = '```json\n{\n  "title": "Hello World",\n  "tags": ["ai"]\n}\n```'
    const parsed = extractJsonFromResponse<{ title: string; tags: string[] }>(rawWithCodeFence)
    expect(parsed.title).toBe("Hello World")
    expect(parsed.tags).toEqual(["ai"])

    const rawPlain = '{"title": "Direct", "tags": []}'
    const parsedPlain = extractJsonFromResponse<{ title: string }>(rawPlain)
    expect(parsedPlain.title).toBe("Direct")
  })
})
