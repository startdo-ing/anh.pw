import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

/**
 * Release version = MAJOR.MINOR from package.json + build number from git commit count.
 * Also writes apps/site/public/version.json (served at /version.json) with build metadata.
 *
 * Example: package.json "0.1.0" + 44 commits → "0.1.44"
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packageJsonPath = path.join(root, "package.json")
const versionJsonPath = path.join(root, "apps/site/public", "version.json")
const repository = "https://github.com/startdo-ing/anh.pw"

let packageJson
try {
  packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"))
} catch (error) {
  fail(`Failed to read ${packageJsonPath}: ${error.message}`)
}

const packageName = typeof packageJson.name === "string" ? packageJson.name : "anh-pw"
const baseVersion = typeof packageJson.version === "string" ? packageJson.version.trim() : ""
const parts = baseVersion.split(".")
if (parts.length < 2 || !parts[0] || !parts[1]) {
  fail(`package.json "version" must start with MAJOR.MINOR (got "${baseVersion || "<empty>"}").`)
}

const major = Number.parseInt(parts[0], 10)
const minor = Number.parseInt(parts[1], 10)
if (!Number.isFinite(major) || !Number.isFinite(minor)) {
  fail(`package.json MAJOR.MINOR must be numeric (got "${parts[0]}.${parts[1]}").`)
}

const build = Number.parseInt(git(["rev-list", "--count", "HEAD"]), 10)
if (!Number.isFinite(build) || build < 1) {
  fail(`Unexpected git commit count: "${build}". Ensure a full git history is available.`)
}

const sha =
  process.env.PUBLIC_APP_SHA?.trim() ||
  process.env.GITHUB_SHA?.trim() ||
  git(["rev-parse", "HEAD"])
const shortSha = sha.slice(0, 7)
const version = `${major}.${minor}.${build}`

const branch =
  process.env.GITHUB_REF_NAME?.trim() || git(["rev-parse", "--abbrev-ref", "HEAD"]) || "unknown"

const ref =
  process.env.GITHUB_REF?.trim() ||
  (branch !== "HEAD" && branch !== "unknown" ? `refs/heads/${branch}` : null)

const envName =
  process.env.DEPLOY_ENV?.trim() ||
  process.env.PUBLIC_APP_ENV?.trim() ||
  (process.env.CI === "true" ? "ci" : "development")

const builtAt = new Date().toISOString()
const commitUrl = `${repository}/commit/${sha}`

const ci = buildCiMetadata()

/** @type {Record<string, unknown>} */
const versionInfo = {
  name: packageName,
  version,
  major,
  minor,
  build,
  sha,
  shortSha,
  branch,
  ref,
  env: envName,
  builtAt,
  repository,
  commitUrl,
  ci,
}

mkdirSync(path.dirname(versionJsonPath), { recursive: true })
writeFileSync(versionJsonPath, `${JSON.stringify(versionInfo, null, 2)}\n`)

process.stdout.write(`${version}\n`)

/**
 * @param {string[]} args
 */
function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
    }).trim()
  } catch (error) {
    fail(`git ${args.join(" ")} failed: ${error.message}`)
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
