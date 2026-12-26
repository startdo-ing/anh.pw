#!/usr/bin/env bun
/**
 * Generate a runtime package.json for the self-contained SSR dist.
 *
 * The production VPS runs dist/server/entry.mjs without node_modules, so Bun
 * auto-installs any externalized server imports. Without version pins that
 * resolves to the latest packages at runtime. This script scans the built
 * server for bare imports, resolves their exact versions and full dependency
 * closure from bun.lock, and writes dist/package.json with:
 *
 *   - dependencies: exact versions of every external server import
 *   - overrides:    exact versions of their whole installed closure
 *
 * Bun then auto-installs the same versions that `bun install` used locally.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { generateOfflineWorker } from "./generate-offline-worker.mjs"

const repoRoot = path.resolve(new URL("..", import.meta.url).pathname)
const distServer = path.join(repoRoot, "apps/site/dist/server")
const lockPath = path.join(repoRoot, "bun.lock")
const outputPath = path.join(repoRoot, "apps/site/dist/package.json")

const lock = Bun.JSONC.parse(readFileSync(lockPath, "utf8"))
const lockedPackages = lock.packages ?? {}

function packageNameFromSpecifier(specifier) {
  if (!specifier || specifier.startsWith(".") || specifier.startsWith("/")) return null
  if (specifier.startsWith("node:")) return null
  const parts = specifier.split("/")
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

function readLockedPackage(name) {
  const entry = lockedPackages[name]
  if (!Array.isArray(entry) || typeof entry[0] !== "string") return null

  // Bun lock resolutions look like "jsdom@30.0.1" or "@scope/pkg@1.2.3".
  const resolution = entry[0]
  const at = resolution.lastIndexOf("@")
  if (at <= 0) return null

  const metadata = entry[2] && typeof entry[2] === "object" ? entry[2] : {}
  const dependencies = {
    ...(metadata.dependencies ?? {}),
    ...(metadata.optionalDependencies ?? {}),
  }
  return {
    version: resolution.slice(at + 1),
    dependencies: Object.keys(dependencies),
  }
}

function collectBareImports(dir) {
  const specifiers = new Set()
  const importRe = /(?:\bfrom\s*["']|\bimport\s*\(\s*["'])([^"']+)["']/g

  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      for (const nested of collectBareImports(fullPath)) specifiers.add(nested)
      continue
    }
    if (!/\.(?:mjs|js)$/.test(entry)) continue
    const source = readFileSync(fullPath, "utf8")
    for (const match of source.matchAll(importRe)) {
      specifiers.add(match[1])
    }
  }
  return specifiers
}

const roots = new Set()
for (const specifier of collectBareImports(distServer)) {
  const name = packageNameFromSpecifier(specifier)
  if (name && readLockedPackage(name)) roots.add(name)
}

if (roots.size === 0) {
  throw new Error("No external server dependencies found in dist/server.")
}

const closure = new Map()
const queue = [...roots]
while (queue.length > 0) {
  const name = queue.shift()
  if (closure.has(name)) continue
  const locked = readLockedPackage(name)
  if (!locked) continue
  closure.set(name, locked.version)
  for (const dependency of locked.dependencies) queue.push(dependency)
}

const sortedEntries = (names) =>
  [...names]
    .sort((left, right) => left.localeCompare(right))
    .map((name) => [name, closure.get(name)])

const runtimePackage = {
  name: "anh-pw-ssr-runtime",
  private: true,
  type: "module",
  dependencies: Object.fromEntries(sortedEntries(roots)),
  overrides: Object.fromEntries(sortedEntries(closure.keys())),
}

writeFileSync(outputPath, `${JSON.stringify(runtimePackage, null, 2)}\n`, "utf8")
console.log(
  `Wrote ${path.relative(repoRoot, outputPath)}: ${roots.size} external imports, ${closure.size} pinned packages.`,
)

// Same moment, same reason: the build output is complete and nothing has served it yet.
await generateOfflineWorker(repoRoot)
