#!/usr/bin/env bun
/**
 * Apply database migrations on the VPS over SSH.
 *
 * Home keeps DATABASE_URL=…@127.0.0.1:5432/… (source of truth, synced to the VPS).
 * That URL is correct on the VPS, not on the home runner — so this script never
 * connects from home. It rsyncs the migrate payload and runs migrate.mjs on the
 * VPS after sourcing /etc/startdoing/anh.pw.env there.
 *
 * Usage (from the home runner):
 *   bun ./scripts/migrate-vps.mjs --remote-host bizchain
 *   bun ./scripts/migrate-vps.mjs --remote-host bizchain \
 *     --env-file /etc/startdoing/anh.pw.env
 *
 * Requires:
 *   - bun install (node_modules/postgres) and packages/db/migrations
 *   - working `ssh <host>` (CI uses the `bizchain` alias → ~/.ssh/vps_deploy)
 *   - bun on the VPS (same binary the systemd unit uses)
 *
 * Never prints DATABASE_URL or the env file.
 */

import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import process from "node:process"

const DEFAULT_ENV_FILE = "/etc/startdoing/anh.pw.env"
const ALLOWED_ENV_FILE = /^\/etc\/startdoing\/[A-Za-z0-9._-]+\.env$/

const args = parseArgs(process.argv.slice(2))
const remoteHost = requireArg(args, "remote-host")
const envFile = args.get("env-file") ?? DEFAULT_ENV_FILE
const dryRun = args.has("dry-run")

assertSafeSshHost(remoteHost)
assertSafeEnvFile(envFile)

const projectRoot = process.cwd()
const migrateScript = path.join(projectRoot, "packages/db/scripts/migrate.mjs")
const checkScript = path.join(projectRoot, "packages/db/scripts/check-schema.mjs")
const remoteScript = path.join(projectRoot, "scripts/remote-migrate.sh")
const migrationsDir = path.join(projectRoot, "packages/db/migrations")
const postgresPkg = resolvePostgresPkg(projectRoot)

assertMigratePayload({
  migrateScript,
  checkScript,
  remoteScript,
  migrationsDir,
  postgresPkg,
})

const remoteDir = `/tmp/anh-pw-migrate-${process.env.GITHUB_SHA?.slice(0, 12) || process.pid}-${Date.now()}`

if (dryRun) {
  console.log("Dry run: would apply migrations on the VPS over SSH.")
  console.log(`  host: ${remoteHost}`)
  console.log(`  env file on VPS: ${envFile} (sourced remotely; contents not printed)`)
  console.log(`  remote workdir: ${remoteDir}`)
  console.log("  payload:")
  console.log("    - scripts/remote-migrate.sh")
  console.log("    - packages/db/scripts/migrate.mjs")
  console.log("    - packages/db/scripts/check-schema.mjs")
  console.log("    - packages/db/migrations/*.sql")
  console.log(`    - ${path.relative(projectRoot, postgresPkg)}/`)
  console.log("  remote: bash remote-migrate.sh (source env → bun migrate → check)")
  process.exit(0)
}

try {
  try {
    sshRun(remoteHost, `mkdir -p ${shellQuote(remoteDir)}`)
    rsyncMigratePayload(remoteHost, remoteDir)
    sshRun(
      remoteHost,
      `bash ${shellQuote(`${remoteDir}/scripts/remote-migrate.sh`)} ${shellQuote(remoteDir)} ${shellQuote(envFile)}`,
    )
    console.log(`✓ Migrations applied on ${remoteHost} (env sourced from ${envFile})`)
  } finally {
    try {
      sshRun(remoteHost, `rm -rf ${shellQuote(remoteDir)}`)
    } catch {
      // Best-effort cleanup; migrate result already determined above.
    }
  }
} catch (error) {
  const err = /** @type {NodeJS.ErrnoException} */ (error)
  fail(err?.stack || err?.message || String(error))
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

/**
 * @param {{
 *   migrateScript: string
 *   checkScript: string
 *   remoteScript: string
 *   migrationsDir: string
 *   postgresPkg: string | null
 * }} files
 */
function assertMigratePayload({
  migrateScript,
  checkScript,
  remoteScript,
  migrationsDir,
  postgresPkg,
}) {
  if (!existsSync(migrateScript)) fail(`Missing migrate script: ${migrateScript}`)
  if (!existsSync(checkScript)) fail(`Missing schema check script: ${checkScript}`)
  if (!existsSync(remoteScript)) fail(`Missing remote migrate script: ${remoteScript}`)
  if (!existsSync(migrationsDir) || !statSync(migrationsDir).isDirectory()) {
    fail(`Missing migrations directory: ${migrationsDir}`)
  }
  const sqlFiles = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql"))
  if (sqlFiles.length === 0) fail(`No .sql migrations in ${migrationsDir}`)
  if (!postgresPkg) {
    fail("Missing the postgres package. Run 'bun install' before migrating.")
  }
}

/**
 * Bun's isolated linker puts postgres under packages/db/node_modules (often a
 * symlink into node_modules/.bun). Older/hoisted layouts use the repo root.
 */
function resolvePostgresPkg(root) {
  const candidates = [
    path.join(root, "packages/db/node_modules/postgres"),
    path.join(root, "node_modules/postgres"),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function rsyncMigratePayload(host, remoteDir) {
  execFileSync(
    "rsync",
    [
      "-az",
      "-L",
      "-R",
      "--exclude",
      "packages/db/migrations/meta/",
      "-e",
      "ssh -o BatchMode=yes -o ConnectTimeout=15",
      "scripts/remote-migrate.sh",
      "packages/db/scripts/migrate.mjs",
      "packages/db/scripts/check-schema.mjs",
      "packages/db/migrations/",
      `${path.relative(projectRoot, postgresPkg)}/`,
      `${host}:${remoteDir}/`,
    ],
    { cwd: projectRoot, stdio: "inherit" },
  )
}

// ---------------------------------------------------------------------------
// SSH helpers (same contract as scripts/deploy.mjs)
// ---------------------------------------------------------------------------

function assertSafeSshHost(host) {
  if (!/^[A-Za-z0-9._@-]+$/.test(host)) {
    fail(`Invalid --remote-host (expected an SSH alias or user@host): ${host}`)
  }
}

function assertSafeEnvFile(filePath) {
  if (!ALLOWED_ENV_FILE.test(filePath)) {
    fail(`Invalid --env-file (expected ${DEFAULT_ENV_FILE}): ${filePath}`)
  }
}

function sshArgs(host) {
  return ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15", host]
}

function sshRun(host, command, positionalArgs = []) {
  const ssh = [...sshArgs(host)]
  if (positionalArgs.length > 0) {
    ssh.push("bash", "-s", "--", ...positionalArgs)
    execFileSync("ssh", ssh, { input: `${command}\n`, stdio: ["pipe", "inherit", "inherit"] })
    return
  }
  ssh.push(command)
  execFileSync("ssh", ssh, { stdio: "inherit" })
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs(rawArgs) {
  const parsed = new Map()
  for (let i = 0; i < rawArgs.length; i++) {
    const key = rawArgs[i]
    if (!key?.startsWith("--")) fail(`Unexpected argument: ${key ?? "<empty>"}`)
    const name = key.slice(2)
    if (name === "dry-run") {
      parsed.set(name, "1")
      continue
    }
    const value = rawArgs[i + 1]
    if (!value || value.startsWith("--")) fail(`Missing value for ${key}`)
    parsed.set(name, value)
    i++
  }
  return parsed
}

function requireArg(argsMap, name) {
  const value = argsMap.get(name)
  if (!value) fail(`--${name} is required.`)
  return value
}

function fail(message) {
  console.error(`✗ ${message}`)
  process.exit(1)
}
