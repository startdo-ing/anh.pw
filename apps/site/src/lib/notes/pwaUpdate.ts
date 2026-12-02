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

export interface PendingPwaUpdate {
  kind: "release" | "sw"
  fromVersion: string
  fromSha: string
  targetVersion?: string
  targetSha?: string
  targetLabel?: string
  createdAt: number
}

export interface AutoReloadGuard {
  key: string
  at: number
}

export const PENDING_PWA_UPDATE_KEY = "notes_pwa_pending_update"
export const AUTO_RELOAD_GUARD_KEY = "notes_pwa_auto_reload_guard"
export const AUTO_RELOAD_COOLDOWN_MS = 60_000
export const PENDING_UPDATE_MAX_AGE_MS = 5 * 60_000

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

function toReleaseSnapshot(
  current: Pick<ReleaseSnapshot, "version">,
  data: HealthPayload | null | undefined,
  currentSha: string,
): ReleaseSnapshot | null {
  if (!isNewReleaseAvailable({ version: current.version, sha: currentSha }, data)) return null

  const version =
    typeof data?.version === "string" && data.version.trim() ? data.version.trim() : current.version
  const sha = typeof data?.sha === "string" && data.sha.trim() ? data.sha.trim() : "dev"
  const shortSha = sha === "dev" ? "dev" : sha.slice(0, 7)

  return { version, sha, shortSha }
}

async function fetchJsonPayload(url: string, fetcher: typeof fetch): Promise<HealthPayload | null> {
  try {
    const res = await fetcher(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
    if (!res.ok) return null
    const data = (await res.json()) as unknown
    if (!data || typeof data !== "object") return null
    return data as HealthPayload
  } catch {
    return null
  }
}

/**
 * Poll `/health` with `no-store` to detect new deployments even when `sw.js` itself is unchanged.
 * Falls back to `/version.json` in production if `/health` returns non-JSON (e.g. an upstream proxy static 200).
 */
export async function checkRemoteRelease(
  current: Pick<ReleaseSnapshot, "version" | "sha">,
  fetcher: typeof fetch = fetch,
): Promise<ReleaseSnapshot | null> {
  const healthData = await fetchJsonPayload("/health", fetcher)
  if (healthData) {
    return toReleaseSnapshot(current, healthData, current.sha)
  }

  if (current.sha !== "dev") {
    const versionData = await fetchJsonPayload("/version.json", fetcher)
    if (versionData) {
      return toReleaseSnapshot(current, versionData, current.sha)
    }
  }

  return null
}

/**
 * Prevent an infinite reload loop if the server/cache keeps serving the previous bundle for the same release key.
 */
export function shouldAutoReload(
  targetKey: string,
  guard: AutoReloadGuard | null | undefined,
  now = Date.now(),
): boolean {
  if (!guard) return true
  if (guard.key !== targetKey) return true
  return now - guard.at >= AUTO_RELOAD_COOLDOWN_MS
}

/**
 * Resolve the post-reload confirmation toast after an update finishes, or null if no update occurred.
 */
export function resolveCompletedUpdateToast(
  pending: PendingPwaUpdate | null | undefined,
  current: Pick<ReleaseSnapshot, "version" | "sha">,
  now = Date.now(),
): string | null {
  if (!pending) return null
  if (now - pending.createdAt > PENDING_UPDATE_MAX_AGE_MS) return null

  const releaseChanged = current.sha !== pending.fromSha || current.version !== pending.fromVersion

  if (pending.kind === "release" && !releaseChanged) {
    return null
  }

  if (releaseChanged) {
    const currentLabel = formatUpdateLabel({
      version: current.version,
      shortSha: current.sha === "dev" ? "dev" : current.sha.slice(0, 7),
    })
    if (currentLabel) return `Updated to ${currentLabel}`
  }

  if (pending.targetLabel) {
    return `Updated to ${pending.targetLabel}`
  }

  return "Updated to latest version"
}

function getSessionStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function consumePendingPwaUpdate(): PendingPwaUpdate | null {
  const storage = getSessionStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(PENDING_PWA_UPDATE_KEY)
    storage.removeItem(PENDING_PWA_UPDATE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingPwaUpdate>
    if (
      (parsed.kind !== "release" && parsed.kind !== "sw") ||
      typeof parsed.fromVersion !== "string" ||
      typeof parsed.fromSha !== "string" ||
      typeof parsed.createdAt !== "number"
    ) {
      return null
    }
    return parsed as PendingPwaUpdate
  } catch {
    return null
  }
}

export function writePendingPwaUpdate(pending: PendingPwaUpdate): void {
  const storage = getSessionStorage()
  if (!storage) return
  try {
    storage.setItem(PENDING_PWA_UPDATE_KEY, JSON.stringify(pending))
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function readAutoReloadGuard(): AutoReloadGuard | null {
  const storage = getSessionStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(AUTO_RELOAD_GUARD_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AutoReloadGuard>
    if (typeof parsed.key !== "string" || typeof parsed.at !== "number") return null
    return { key: parsed.key, at: parsed.at }
  } catch {
    return null
  }
}

export function writeAutoReloadGuard(key: string, now = Date.now()): void {
  const storage = getSessionStorage()
  if (!storage) return
  try {
    storage.setItem(AUTO_RELOAD_GUARD_KEY, JSON.stringify({ key, at: now }))
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function clearAutoReloadGuard(): void {
  const storage = getSessionStorage()
  if (!storage) return
  try {
    storage.removeItem(AUTO_RELOAD_GUARD_KEY)
  } catch {
    // Ignore
  }
}
