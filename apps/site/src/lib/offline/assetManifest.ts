/**
 * Works out, from the built files, which assets the /notes page can need. Run
 * at build time by `scripts/generate-offline-worker.mjs`.
 */
import { createHash } from "node:crypto"

/** Components the /notes page mounts, and the ones every page's layout mounts. */
export const ENTRY_NAMES = [
  "NotesApp",
  "KnowledgeGraphOverlay",
  "CommandPanel",
  "Toaster",
  "BaseLayout",
  "client.svelte",
]

/**
 * A file with this many lazy imports is a registry of languages or diagram
 * types (Shiki has 300). Those load on demand and are kept once used; storing
 * all of them would cost megabytes nobody asked for.
 */
const REGISTRY_IMPORTS = 40

/** Several megabytes, needed only by a note with a diagram: kept once such a note was opened. */
const ON_DEMAND_RE = /^mermaid\./

const ASSET_RE = /[\w.~$@-]+\.(?:js|css|woff2?)\b/g
/** Vite's list of everything any lazy import in the file ends up loading, registries included. */
const PRELOAD_LIST_RE = /\.f=\[("[^\]]*")\]/g
const LAZY_IMPORT_RE = /import\(\s*["'`]\.\/([^"'`]+)["'`]\s*\)/g

export function collectAssets(
  files: readonly string[],
  read: (file: string) => string,
  entries: readonly string[] = ENTRY_NAMES,
): string[] {
  const known = new Set(files)
  const queue = files.filter((file) => entries.some((name) => file.startsWith(`${name}.`)))
  for (const name of entries) {
    if (!queue.some((file) => file.startsWith(`${name}.`) && file.endsWith(".js"))) {
      throw new Error(`No built file for ${name}: the offline list would be incomplete.`)
    }
  }
  const seen = new Set<string>()
  while (queue.length > 0) {
    const file = queue.pop() as string
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.(?:js|css)$/.test(file)) continue
    // Scripts in that list are found again by following the imports; stylesheets are named only there.
    const source = read(file).replace(PRELOAD_LIST_RE, (_, list: string) =>
      list
        .split(",")
        .filter((name) => name.endsWith('.css"'))
        .join(","),
    )
    const lazy = new Set([...source.matchAll(LAZY_IMPORT_RE)].map((match) => match[1]))
    const registry = lazy.size >= REGISTRY_IMPORTS
    for (const name of source.match(ASSET_RE) ?? []) {
      if (!known.has(name) || seen.has(name)) continue
      if (ON_DEMAND_RE.test(name) || (registry && lazy.has(name))) continue
      queue.push(name)
    }
  }
  return [...seen].sort().map((file) => `/_astro/${file}`)
}

/** The same input gives the same id, so building twice without changes is not an update. */
export function buildId(parts: readonly string[]): string {
  return createHash("sha256")
    .update([...parts].sort().join("\n"))
    .digest("hex")
    .slice(0, 12)
}
