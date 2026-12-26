/**
 * Puts the offline runtime into the built service worker: bundles
 * `apps/site/src/lib/offline/workerEntry.ts` with the list of files /notes can
 * need, and writes it over the marker line in `dist/client/sw.js`.
 *
 * The worker's bytes therefore change exactly when the build changes, which is
 * how browsers notice an update.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { buildId, collectAssets } from "../apps/site/src/lib/offline/assetManifest.ts"

const MARKER = "/* @notes-offline-runtime */"

export async function generateOfflineWorker(repoRoot) {
  const site = path.join(repoRoot, "apps/site")
  const client = path.join(site, "dist/client")
  const assetDir = path.join(client, "_astro")
  const files = readdirSync(assetDir)
  const assets = collectAssets(files, (file) => readFileSync(path.join(assetDir, file), "utf8"))

  const workerPath = path.join(client, "sw.js")
  const worker = readFileSync(workerPath, "utf8")
  if (!worker.includes(MARKER)) throw new Error("dist/client/sw.js has no offline marker line.")

  // Server chunks carry hashes too: a change in the page's markup is a new build.
  const serverChunks = readdirSync(path.join(site, "dist/server/chunks"))
  const release = [process.env.PUBLIC_APP_VERSION ?? "", process.env.PUBLIC_APP_SHA ?? ""]
  const manifest = { id: buildId([...files, ...serverChunks, ...release]), assets }

  const bundle = await Bun.build({
    entrypoints: [path.join(site, "src/lib/offline/workerEntry.ts")],
    target: "browser",
    format: "iife",
    minify: true,
    define: { __NOTES_BUILD__: JSON.stringify(manifest) },
  })
  if (!bundle.success) throw new AggregateError(bundle.logs, "The service worker did not bundle.")
  const runtime = await bundle.outputs[0].text()
  writeFileSync(
    workerPath,
    worker.replace(MARKER, () => runtime),
  )
  const kb = Math.round(
    assets.reduce((sum, name) => sum + Bun.file(path.join(client, name)).size, 0) / 1024,
  )
  console.log(`Offline worker: build ${manifest.id}, ${assets.length} files (${kb} KB).`)
}
