import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

/**
 * Release version = YYYY.MM.<commit-count-in-month>-<short-sha>
 * using Asia/Ho_Chi_Minh (+07:00) calendar year/month boundaries.
 * Also writes apps/site/public/version.json (served at /version.json) with build metadata.
 *
 * Example: 2026.11.52-9560ffb
 */
const RELEASE_TIMEZONE = "Asia/Ho_Chi_Minh"
const REPOSITORY_URL = "https://github.com/startdo-ing/anh.pw"

const monthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: RELEASE_TIMEZONE,
  year: "numeric",
  month: "2-digit",
})

/**
 * Extract `{ year, month, key }` in Asia/Ho_Chi_Minh for a commit timestamp.
 * @param {string | Date} timestamp
 */
export function getReleaseYearMonth(timestamp) {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid commit timestamp: "${String(timestamp)}"`)
  }
  const parts = monthFormatter.formatToParts(date)
  const year = parts.find((part) => part.type === "year")?.value
  const month = parts.find((part) => part.type === "month")?.value
  if (!year || !month) {
    throw new Error(`Could not resolve year/month for timestamp: "${String(timestamp)}"`)
  }
  return {
    year,
    month,
    key: `${year}-${month}`,
  }
}

/**
 * Count how many commit ISO timestamps fall in `targetKey` ("YYYY-MM") in Asia/Ho_Chi_Minh.
 * @param {string[]} commitTimestamps
 * @param {string} targetKey
 */
export function countCommitsInMonth(commitTimestamps, targetKey) {
  let count = 0
  for (const raw of commitTimestamps) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    if (getReleaseYearMonth(trimmed).key === targetKey) {
      count++
    }
  }
  return count
}

/**
 * Format release version as `YYYY.MM.<monthCommitCount>-<shortSha>`.
 * @param {{ year: string, month: string, monthCommitCount: number, shortSha: string }} params
 */
export function formatReleaseVersion({ year, month, monthCommitCount, shortSha }) {
  return `${year}.${month}.${monthCommitCount}-${shortSha}`
}

function runScript() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
  const packageJsonPath = path.join(root, "package.json")
  const versionJsonPath = path.join(root, "apps/site/public", "version.json")

  let packageJson
  try {
    packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"))
  } catch (error) {
    fail(`Failed to read ${packageJsonPath}: ${error.message}`)
  }

  const packageName = typeof packageJson.name === "string" ? packageJson.name : "anh-pw"
  const headSha = git(root, ["rev-parse", "HEAD"])
  const requestedSha = process.env.PUBLIC_APP_SHA?.trim() || process.env.GITHUB_SHA?.trim()
  const sha = requestedSha || headSha
  const shortSha = sha.slice(0, 7)

  const targetRef = requestedSha && gitCommitExists(root, requestedSha) ? requestedSha : "HEAD"
  const targetCommitIso = git(root, ["show", "-s", "--format=%cI", targetRef])
  const { year, month, key: monthKey } = getReleaseYearMonth(targetCommitIso)

  const commitTimestampsRaw = git(root, ["log", "--format=%cI", targetRef])
  const monthCommitCount = Math.max(
    1,
    countCommitsInMonth(commitTimestampsRaw.split(/\r?\n/), monthKey),
  )

  const totalBuild = Number.parseInt(git(root, ["rev-list", "--count", targetRef]), 10)
  if (!Number.isFinite(totalBuild) || totalBuild < 1) {
    fail(`Unexpected git commit count: "${totalBuild}". Ensure a full git history is available.`)
  }

  const version = formatReleaseVersion({ year, month, monthCommitCount, shortSha })

  const branch =
    process.env.GITHUB_REF_NAME?.trim() ||
    git(root, ["rev-parse", "--abbrev-ref", "HEAD"]) ||
    "unknown"

  const ref =
    process.env.GITHUB_REF?.trim() ||
    (branch !== "HEAD" && branch !== "unknown" ? `refs/heads/${branch}` : null)

  const envName =
    process.env.DEPLOY_ENV?.trim() ||
    process.env.PUBLIC_APP_ENV?.trim() ||
    (process.env.CI === "true" ? "ci" : "development")

  const builtAt = new Date().toISOString()
  const commitUrl = `${REPOSITORY_URL}/commit/${sha}`
  const ci = buildCiMetadata()

  /** @type {Record<string, unknown>} */
  const versionInfo = {
    name: packageName,
    version,
    year: Number.parseInt(year, 10),
    month: Number.parseInt(month, 10),
    monthCommitCount,
    build: totalBuild,
    sha,
    shortSha,
    branch,
    ref,
    env: envName,
    builtAt,
    repository: REPOSITORY_URL,
    commitUrl,
    ci,
  }

  mkdirSync(path.dirname(versionJsonPath), { recursive: true })
  writeFileSync(versionJsonPath, `${JSON.stringify(versionInfo, null, 2)}\n`)

  process.stdout.write(`${version}\n`)
}

/**
 * @param {string} root
 * @param {string[]} args
 */
function git(root, args) {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
    }).trim()
  } catch (error) {
    fail(`git ${args.join(" ")} failed: ${error.message}`)
  }
}

/**
 * @param {string} root
 * @param {string} rev
 */
function gitCommitExists(root, rev) {
  try {
    execFileSync("git", ["rev-parse", "--verify", `${rev}^{commit}`], {
      cwd: root,
      stdio: "ignore",
    })
    return true
  } catch {
    return false
  }
}

function buildCiMetadata() {
  if (process.env.GITHUB_ACTIONS !== "true") {
    return null
  }

  const serverUrl = process.env.GITHUB_SERVER_URL?.trim() || "https://github.com"
  const runId = process.env.GITHUB_RUN_ID?.trim() || null
  const repositorySlug = process.env.GITHUB_REPOSITORY?.trim() || "startdo-ing/anh.pw"

  return {
    provider: "github-actions",
    workflow: process.env.GITHUB_WORKFLOW?.trim() || null,
    runId,
    runNumber: process.env.GITHUB_RUN_NUMBER?.trim() || null,
    attempt: process.env.GITHUB_RUN_ATTEMPT?.trim() || null,
    actor: process.env.GITHUB_ACTOR?.trim() || null,
    eventName: process.env.GITHUB_EVENT_NAME?.trim() || null,
    runnerOs: process.env.RUNNER_OS?.trim() || null,
    runUrl: runId ? `${serverUrl}/${repositorySlug}/actions/runs/${runId}` : null,
  }
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

const isEntrypoint =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isEntrypoint) {
  runScript()
}
