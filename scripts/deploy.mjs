#!/usr/bin/env bun
/**
 * Deploy anh.pw to the VPS using a symlink-rotation strategy.
 *
 * Directory layout on the VPS:
 *   /srv/startdoing/anh.pw/
 *     releases/<sha>/
 *       dist/              ← Astro SSR build (self-contained; postgres/drizzle/marked/shiki bundled)
 *       deploy-meta.json   ← audit trail
 *     current -> releases/<sha>   ← atomic symlink, what systemd points to
 *
 * Usage:
 *   bun ./scripts/deploy.mjs \
 *     --source apps/site/dist \
 *     --target-path /srv/startdoing/anh.pw \
 *     --sha <git-sha> \
 *     [--env production] \
 *     [--version 1.2.3] \
 *     [--keep 3]
 *
 * Requires:
 *   - 'bun run build' already run (apps/site/dist must exist)
 *   - postgres/drizzle/marked/shiki bundled via vite.ssr.noExternal (no node_modules shipped)
 */

import { execFileSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import process from "node:process"

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const ALLOWED_DEPLOY_ROOTS = ["/srv/startdoing/anh.pw/"]
const DEFAULT_KEEP = 3
const MIN_FREE_BYTES = 64 * 1024 * 1024

// ---------------------------------------------------------------------------
// Parse args
// ---------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2))
const source = requireArg(args, "source")
const basePath = requireArg(args, "target-path")
const sha = requireArg(args, "sha").slice(0, 40)
const envName = args.get("env") ?? "unknown"
const keep = Number.parseInt(args.get("keep") ?? String(DEFAULT_KEEP), 10)

if (!Number.isFinite(keep) || keep < 1) fail("--keep must be a positive integer.")

const sourcePath = path.resolve(process.cwd(), source)
const deployBasePath = assertSafeDeployPath(basePath)
const projectRoot = process.cwd()

// ---------------------------------------------------------------------------
// Validate source
// ---------------------------------------------------------------------------

if (!existsSync(sourcePath)) {
  fail(`Build output not found at ${sourcePath}. Run 'bun run build' before deploying.`)
}
if (!statSync(sourcePath).isDirectory()) {
  fail(`--source must be a directory: ${sourcePath}`)
}

// Astro @astrojs/node standalone adapter emits dist/server/entry.mjs
const serverEntry = path.join(sourcePath, "server", "entry.mjs")
if (!existsSync(serverEntry)) {
  fail(
    `SSR server entry not found at ${serverEntry}.\n` +
      `Expected Astro Node standalone build output with vite.ssr.noExternal.\n` +
      `Hint: ensure astro.config.mjs has vite.ssr.noExternal: ["postgres", "drizzle-orm", "@anh-pw/db"] then rebuild.`,
  )
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const releasesPath = path.join(deployBasePath, "releases")
const releasePath = path.join(releasesPath, sha)
const currentPath = path.join(deployBasePath, "current")

// ---------------------------------------------------------------------------
// Deploy
// ---------------------------------------------------------------------------

try {
  mkdirSync(releasesPath, { recursive: true })

  // Reclaim space before staging (handles same-sha retry + old releases).
  removePath(releasePath)
  cleanupOldReleases(releasesPath, currentPath, Math.max(keep - 1, 0), releasePath)
  assertEnoughDiskSpace(deployBasePath)

  mkdirSync(releasePath, { recursive: true })

  // Production artifact is dist/ only.
  // postgres + drizzle-orm are bundled via vite.ssr.noExternal — no node_modules needed.
  copyTree(sourcePath, path.join(releasePath, "dist"))

  // Write audit trail.
  const version = resolveReleaseVersion(args.get("version"), projectRoot)
  writeFileSync(
    path.join(releasePath, "deploy-meta.json"),
    `${JSON.stringify(
      {
        env: envName,
        version,
        sha,
        deployedAt: new Date().toISOString(),
        mode: "ssr",
        entrypoint: "dist/server/entry.mjs",
      },
      null,
      2,
    )}\n`,
  )

  // Atomically flip the `current` symlink.
  flipCurrentSymlink(currentPath, releasePath)

  // Trim old releases now that `current` is updated.
  cleanupOldReleases(releasesPath, currentPath, keep, releasePath)

  const shortSha = sha.slice(0, 7)
  console.log(`✓ Deployed anh.pw → ${releasePath} (${envName}, v${version}, ${shortSha})`)
  console.log(`✓ current → ${releasePath}`)
  console.log(`\nRestart the service:`)
  console.log(`  sudo systemctl restart startdoing.anh-pw`)
  logDiskSpace(deployBasePath)
} catch (error) {
  fail(formatFsError(error, deployBasePath))
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Atomically swap the `current` symlink using a temp path + rename.
 * rename(2) is atomic on POSIX — no gap between rm and symlink.
 */
function flipCurrentSymlink(currentPathValue, targetPath) {
  const tempPath = `${currentPathValue}.next`
  removePath(tempPath)
  symlinkSync(targetPath, tempPath, "dir")
  renameSync(tempPath, currentPathValue)
}

function readCurrentTarget(currentPathValue) {
  try {
    const linked = readlinkSync(currentPathValue)
    return path.resolve(path.dirname(currentPathValue), linked)
  } catch {
    return null
  }
}

/**
 * Keep the newest `keepCount` releases; never delete the active current target.
 * @param {string} releasesPathValue
 * @param {string} currentPathValue
 * @param {number} keepCount
 * @param {string | null} protectPath
 */
function cleanupOldReleases(releasesPathValue, currentPathValue, keepCount, protectPath = null) {
  if (!existsSync(releasesPathValue)) return

  const currentTarget = readCurrentTarget(currentPathValue)
  const releases = readdirSync(releasesPathValue)
    .map((release) => path.join(releasesPathValue, release))
    .filter((candidate) => {
      try {
        return statSync(candidate).isDirectory()
      } catch {
        return false
      }
    })
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)

  const keepSet = new Set(releases.slice(0, keepCount).map((c) => path.resolve(c)))
  if (currentTarget) keepSet.add(path.resolve(currentTarget))
  if (protectPath) keepSet.add(path.resolve(protectPath))

  for (const candidate of releases) {
    if (keepSet.has(path.resolve(candidate))) continue
    console.log(`Removing old release: ${candidate}`)
    removePath(candidate)
  }
}

/**
 * @param {string} from
 * @param {string} to
 */
function copyTree(from, to) {
  removePath(to)
  cpSync(from, to, { recursive: true, force: true, errorOnExist: false })
}

function removePath(targetPath) {
  rmSync(targetPath, { force: true, recursive: true })
}

function assertEnoughDiskSpace(targetPath) {
  const free = getFreeBytes(targetPath)
  if (free == null) return
  if (free < MIN_FREE_BYTES) {
    fail(
      `Not enough free disk space under ${targetPath}: ${formatBytes(free)} free ` +
        `(need at least ${formatBytes(MIN_FREE_BYTES)}). ` +
        `Prune /srv/startdoing/anh.pw/releases before redeploying.`,
    )
  }
}

function logDiskSpace(targetPath) {
  const free = getFreeBytes(targetPath)
  if (free == null) return
  console.log(`Free disk after deploy (${targetPath}): ${formatBytes(free)}`)
}

async function getFreeBytes(targetPath) {
  try {
    const { statfsSync } = await import("node:fs").catch(() => ({}))
    if (typeof statfsSync === "function") {
      const stats = statfsSync(targetPath)
      return Number(stats.bavail) * Number(stats.bsize)
    }
  } catch {
    // Older runtime or unavailable — ignore
  }
  return null
}

/**
 * Only allow deploy under declared VPS roots.
 * @param {string} targetPathArg
 */
function assertSafeDeployPath(targetPathArg) {
  if (!targetPathArg || typeof targetPathArg !== "string") fail("Missing --target-path.")

  const resolved = path.resolve(targetPathArg)

  if (resolved === "/" || resolved.length < 2) {
    fail(`Refusing to deploy to unsafe target path: ${resolved}`)
  }

  const allowed = ALLOWED_DEPLOY_ROOTS.some((root) => {
    const normalizedRoot = path.resolve(root.endsWith("/") ? root.slice(0, -1) : root)
    return resolved === normalizedRoot || resolved.startsWith(`${normalizedRoot}${path.sep}`)
  })

  if (!allowed) {
    fail(`Refusing deploy path outside allowlist (${ALLOWED_DEPLOY_ROOTS.join(", ")}): ${resolved}`)
  }

  if (existsSync(resolved)) {
    const info = lstatSync(resolved)
    if (info.isSymbolicLink()) {
      const real = realpathSync(resolved)
      const realAllowed = ALLOWED_DEPLOY_ROOTS.some((root) => {
        const normalizedRoot = path.resolve(root.endsWith("/") ? root.slice(0, -1) : root)
        return real === normalizedRoot || real.startsWith(`${normalizedRoot}${path.sep}`)
      })
      if (!realAllowed) {
        fail(`Refusing symlink deploy target outside allowlist: ${resolved} -> ${real}`)
      }
    }
  }

  return resolved
}

/**
 * Prefer explicit --version; otherwise read from root package.json.
 * Falls back to the optional resolve-release-version.mjs script (parity with bizchain).
 * @param {string | undefined} explicitVersion
 * @param {string} root
 */
function resolveReleaseVersion(explicitVersion, root) {
  if (explicitVersion?.trim()) return explicitVersion.trim()

  // Optional resolver script — same pattern as bizchain.vn
  const resolver = path.join(root, "scripts", "resolve-release-version.mjs")
  if (existsSync(resolver)) {
    try {
      return execFileSync(process.execPath, [resolver], { cwd: root, encoding: "utf8" }).trim()
    } catch (error) {
      console.warn(
        `Warning: version resolver failed (${error.message}), falling back to package.json`,
      )
    }
  }

  // Fallback: read version field from root package.json
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
    if (pkg.version) return pkg.version
  } catch {
    // ignore
  }

  return "0.0.0"
}

// ---------------------------------------------------------------------------
// Arg parsing
// ---------------------------------------------------------------------------

function parseArgs(rawArgs) {
  const parsed = new Map()
  for (let i = 0; i < rawArgs.length; i++) {
    const key = rawArgs[i]
    if (!key?.startsWith("--")) fail(`Unexpected argument: ${key ?? "<empty>"}`)
    const value = rawArgs[i + 1]
    if (!value || value.startsWith("--")) fail(`Missing value for ${key}`)
    parsed.set(key.slice(2), value)
    i++
  }
  return parsed
}

function requireArg(argsMap, name) {
  const value = argsMap.get(name)
  if (!value) fail(`--${name} is required.`)
  return value
}

// ---------------------------------------------------------------------------
// Error formatting
// ---------------------------------------------------------------------------

/**
 * @param {unknown} error
 * @param {string} deployPath
 */
function formatFsError(error, deployPath) {
  const err = /** @type {NodeJS.ErrnoException} */ (error)
  const code = err?.code
  const free = getFreeBytes(deployPath)
  const freeText = free == null ? "unknown" : formatBytes(free)

  if (code === "ENOSPC") {
    return (
      `Deploy failed: no space left on device while writing under ${deployPath} ` +
      `(${freeText} free). Prune old releases under /srv/startdoing/anh.pw/releases then redeploy.`
    )
  }
  if (code === "EACCES" || code === "EPERM") {
    return (
      `Deploy failed: permission denied (${code}) at ${err.path ?? deployPath}. ` +
      `Ensure the runner user can write to releases/ and update the current symlink. ` +
      `Original error: ${err.message}`
    )
  }
  return err?.stack || err?.message || String(error)
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes}B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes
  let ui = -1
  do {
    value /= 1024
    ui++
  } while (value >= 1024 && ui < units.length - 1)
  return `${value.toFixed(1)}${units[ui]}`
}

function fail(message) {
  console.error(`✗ ${message}`)
  process.exit(1)
}
