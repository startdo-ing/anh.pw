import packageJson from "../../package.json"

export interface ReleaseInfo {
  /** Deploy version: YYYY.MM.<month-commit-count>-<short-sha> (baked via PUBLIC_APP_VERSION) */
  version: string
  /** Full git SHA when deployed; "dev" locally */
  sha: string
  /** First 7 characters of the SHA (or "dev") */
  shortSha: string
  /** Compact footer label, e.g. "v2026.11.52-9560ffb" */
  label: string
}

/**
 * Build-time release identity.
 * CI bakes PUBLIC_APP_VERSION (YYYY.MM.<month-commit-count>-<short-sha>) and PUBLIC_APP_SHA.
 */
export function getReleaseInfo(): ReleaseInfo {
  const version =
    (typeof import.meta.env.PUBLIC_APP_VERSION === "string" &&
      import.meta.env.PUBLIC_APP_VERSION.trim()) ||
    packageJson.version

  const sha =
    (typeof import.meta.env.PUBLIC_APP_SHA === "string" && import.meta.env.PUBLIC_APP_SHA.trim()) ||
    "dev"

  const shortSha = sha === "dev" ? "dev" : sha.slice(0, 7)
  const hasEmbeddedSha = shortSha !== "dev" && version.endsWith(`-${shortSha}`)
  const label = shortSha === "dev" || hasEmbeddedSha ? `v${version}` : `v${version} · ${shortSha}`

  return { version, sha, shortSha, label }
}
