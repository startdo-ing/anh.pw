import { afterEach, describe, expect, test } from "bun:test"
import { assistantConfigOverride, getAssistantTestEndpoint, isAssistantConfigured } from "./config"

const KEYS = [
  "ASSISTANT_AI_TEST_ENDPOINT",
  "NODE_ENV",
  "AI_API_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
] as const
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]))

function setEnv(values: Partial<Record<(typeof KEYS)[number], string>>) {
  for (const key of KEYS) delete process.env[key]
  Object.assign(process.env, values)
}

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
})

describe("assistant test endpoint", () => {
  test("accepts loopback http addresses only", () => {
    setEnv({ ASSISTANT_AI_TEST_ENDPOINT: "http://127.0.0.1:38735/v1/" })
    expect(getAssistantTestEndpoint()).toBe("http://127.0.0.1:38735/v1")
    expect(assistantConfigOverride()).toEqual({
      endpoint: "http://127.0.0.1:38735/v1",
      apiKey: "local-test",
      model: "local-test",
    })
    expect(isAssistantConfigured()).toBe(true)

    for (const value of [
      "https://127.0.0.1:38735/v1",
      "http://example.com/v1",
      "http://127.0.0.1.example.com/v1",
      "http://user@evil.example/127.0.0.1",
      "not a url",
      "",
    ]) {
      setEnv({ ASSISTANT_AI_TEST_ENDPOINT: value })
      expect(getAssistantTestEndpoint()).toBeNull()
      expect(assistantConfigOverride()).toBeUndefined()
      expect(isAssistantConfigured()).toBe(false)
    }
  })

  test("is ignored in production", () => {
    setEnv({ ASSISTANT_AI_TEST_ENDPOINT: "http://127.0.0.1:38735/v1", NODE_ENV: "production" })
    expect(getAssistantTestEndpoint()).toBeNull()
    expect(isAssistantConfigured()).toBe(false)
  })

  test("a provider key alone counts as configured", () => {
    setEnv({ AI_API_KEY: "k" })
    expect(isAssistantConfigured()).toBe(true)
    expect(assistantConfigOverride()).toBeUndefined()
  })
})
