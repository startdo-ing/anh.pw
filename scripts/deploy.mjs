#!/usr/bin/env bun
/**
 * Build and deploy anh.pw to the home server layout:
 *   /srv/startdoing/anh-pw/releases/<sha>/
 *   /srv/startdoing/anh-pw/current -> releases/<sha>
 *
 * Usage (on server or via SSH):
 *   DEPLOY_ROOT=/srv/startdoing/anh-pw bun ./scripts/deploy.mjs
 */

import { cp, mkdir, readlink, rm, symlink } from "node:fs/promises"
import path from "node:path"

const deployRoot = process.env.DEPLOY_ROOT ?? "/srv/startdoing/anh-pw"
const sha = process.env.GITHUB_SHA ?? (await Bun.$`git rev-parse --short HEAD`.text()).trim()
const releaseDir = path.join(deployRoot, "releases", sha)
const currentLink = path.join(deployRoot, "current")

console.log("Building...")
await Bun.$`bun run build`

console.log(`Deploying to ${releaseDir}...`)
await mkdir(releaseDir, { recursive: true })

await cp("apps/site/dist", path.join(releaseDir, "dist"), { recursive: true })
await cp("apps/site/package.json", path.join(releaseDir, "package.json"))
await cp("packages", path.join(releaseDir, "packages"), { recursive: true })
await cp("package.json", path.join(releaseDir, "root-package.json"))

try {
  const previous = await readlink(currentLink)
  console.log(`Previous release: ${previous}`)
} catch {
  console.log("No previous release")
}

await rm(currentLink, { force: true })
await symlink(releaseDir, currentLink)

console.log("Release ready. Restart service:")
console.log("  sudo systemctl restart startdoing.anh-pw")
