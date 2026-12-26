/**
 * Whether the assistant has an AI provider to talk to.
 *
 * `ASSISTANT_AI_TEST_ENDPOINT` points the assistant at a local stand-in for the
 * provider (browser tests on a developer machine). It is ignored in a
 * production build and accepts loopback addresses only, so it can never send
 * private data anywhere but this machine.
 */
import type { AiConfig } from "../ai/config"
import { getLoopbackTestEndpoint } from "../ai/testEndpoint"

/** The local test endpoint, or `null` (always `null` in production). */
export function getAssistantTestEndpoint(): string | null {
  return getLoopbackTestEndpoint("ASSISTANT_AI_TEST_ENDPOINT")
}

/** Passed to `callAiMessages` so the test endpoint replaces the stored provider. */
export function assistantConfigOverride(): Partial<AiConfig> | undefined {
  const endpoint = getAssistantTestEndpoint()
  return endpoint ? { endpoint, apiKey: "local-test", model: "local-test" } : undefined
}

/** True when an AI provider key is present (or the local test endpoint is set). */
export function isAssistantConfigured(): boolean {
  if (getAssistantTestEndpoint()) return true
  return Boolean(
    process.env.AI_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim(),
  )
}
