export interface ReleaseSnapshot {
  version: string
  sha: string
  shortSha: string
}

interface HealthPayload {
  ok?: unknown
  version?: unknown
  sha?: unknown
}

/**
 * Determine whether the server reports a different deployed build than the active client bundle.
 */
export function isNewReleaseAvailable(
  current: Pick<ReleaseSnapshot, "version" | "sha">,
  remote: HealthPayload | null | undefined,
): boolean {
  if (!remote || remote.ok === false) return false

  const remoteSha = typeof remote.sha === "string" ? remote.sha.trim() : ""
  const remoteVersion = typeof remote.version === "string" ? remote.version.trim() : ""
  if (!remoteSha && !remoteVersion) return false

  if (current.sha !== "dev" && remoteSha && remoteSha !== "dev") {
    if (remoteSha !== current.sha) return true
    return Boolean(remoteVersion) && remoteVersion !== current.version
  }

  // Avoid false positives when running local dev where both sides are "dev" with identical versions.
  if (remoteSha === "dev" && current.sha === "dev") {
    return Boolean(remoteVersion) && remoteVersion !== current.version
  }

  return Boolean(remoteVersion) && remoteVersion !== current.version
}

/**
 * Normalize a release label for display in the update prompt without duplicating the short SHA.
 */
export function formatUpdateLabel(
  remote: Partial<Pick<ReleaseSnapshot, "version" | "shortSha">> | null | undefined,
): string {
  const version = typeof remote?.version === "string" ? remote.version.trim().replace(/^v/, "") : ""
  const shortSha = typeof remote?.shortSha === "string" ? remote.shortSha.trim().slice(0, 7) : ""

  if (version) {
    if (shortSha && shortSha !== "dev" && !version.endsWith(`-${shortSha}`)) {
      return `v${version} · ${shortSha}`
    }
    return `v${version}`
  }

  if (shortSha && shortSha !== "dev") {
    return shortSha
  }

  return ""
}

/**
 * Poll `/health` with `no-store` to detect new deployments even when `sw.js` itself is unchanged.
 */
export async function checkRemoteRelease(
  current: Pick<ReleaseSnapshot, "version" | "sha">,
  fetcher: typeof fetch = fetch,
): Promise<ReleaseSnapshot | null> {
  try {
    const res = await fetcher("/health", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
    if (!res.ok) return null

    const data = (await res.json()) as HealthPayload
    if (!isNewReleaseAvailable(current, data)) return null

    const version =
      typeof data.version === "string" && data.version.trim()
        ? data.version.trim()
        : current.version
    const sha = typeof data.sha === "string" && data.sha.trim() ? data.sha.trim() : "dev"
    const shortSha = sha === "dev" ? "dev" : sha.slice(0, 7)

    return { version, sha, shortSha }
  } catch {
    return null
  }
}
