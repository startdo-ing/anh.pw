/**
 * Local stand-ins for the AI provider (browser tests on a developer machine).
 *
 * An environment variable may name an `http://` address on this machine that is
 * used instead of the provider. It is ignored in a production build and accepts
 * loopback addresses only, so it can never send private data anywhere else.
 * The same rule as `../sync/config.ts`.
 */
function isProductionBuild(): boolean {
  // Vite replaces `import.meta.env.PROD` at build time; it must be written exactly like this.
  return import.meta.env.PROD === true || process.env.NODE_ENV === "production"
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"])

/** The endpoint in `process.env[name]`, or `null` (always `null` in production). */
export function getLoopbackTestEndpoint(
  name: "ASSISTANT_AI_TEST_ENDPOINT" | "INBOX_AI_TEST_ENDPOINT",
): string | null {
  if (isProductionBuild()) return null
  const raw = process.env[name]?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== "http:" || !LOOPBACK_HOSTS.has(url.hostname) || url.username) return null
    return url.toString().replace(/\/$/, "")
  } catch {
    return null
  }
}
