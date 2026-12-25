/**
 * Whether the assistant has an AI provider to talk to.
 *
 * `ASSISTANT_AI_TEST_ENDPOINT` points the assistant at a local stand-in for the
 * provider (browser tests on a developer machine). It is ignored in a
 * production build and accepts loopback addresses only, so it can never send
 * private data anywhere but this machine.
 */
import type { AiConfig } from "../ai/config"

function isProductionBuild(): boolean {
  // Vite replaces `import.meta.env.PROD` at build time; it must be written exactly like this.
  return import.meta.env.PROD === true || process.env.NODE_ENV === "production"
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"])

/** The local test endpoint, or `null` (always `null` in production). */
export function getAssistantTestEndpoint(): string | null {
  if (isProductionBuild()) return null
  const raw = process.env.ASSISTANT_AI_TEST_ENDPOINT?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== "http:" || !LOOPBACK_HOSTS.has(url.hostname)) return null
    return url.toString().replace(/\/$/, "")
  } catch {
    return null
  }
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
