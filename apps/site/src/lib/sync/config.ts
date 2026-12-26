/**
 * Test-only switch for the calendar subscriptions.
 *
 * `SYNC_ICS_TEST_ALLOW_LOOPBACK=1` lets a subscription point at
 * `http://127.0.0.1:<port>/…` or `http://localhost:<port>/…`, so a browser test
 * on a developer machine can serve a calendar file itself. It is ignored in a
 * production build, and it opens loopback only: every other address still goes
 * through the https and private-network checks.
 */
function isProductionBuild(): boolean {
  // Vite replaces `import.meta.env.PROD` at build time; it must be written exactly like this.
  return import.meta.env.PROD === true || process.env.NODE_ENV === "production"
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost"])

export function isLoopbackTestMode(): boolean {
  if (isProductionBuild()) return false
  return process.env.SYNC_ICS_TEST_ALLOW_LOOPBACK?.trim() === "1"
}

/** True for an `http://127.0.0.1` or `http://localhost` address while the test switch is on. */
export function isAllowedLoopbackTestUrl(url: URL): boolean {
  if (!isLoopbackTestMode()) return false
  return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname) && !url.username
}
