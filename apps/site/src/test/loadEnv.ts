import { readFileSync } from "node:fs"
import { resolve } from "node:path"

/** Load repo root `.env` then `.env.local` into process.env (does not override existing). */
export function loadTestEnv() {
  const root = resolve(import.meta.dir, "../../../../")
  parseEnvFile(resolve(root, ".env"))
  parseEnvFile(resolve(root, ".env.local"))
}

function parseEnvFile(path: string) {
  try {
    const text = readFileSync(path, "utf8")
    for (const line of text.split("\n")) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith("#")) continue
      const eq = trimmed.indexOf("=")
      if (eq <= 0) continue
      const key = trimmed.slice(0, eq).trim()
      let value = trimmed.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined) process.env[key] = value
    }
  } catch {
    // file missing
  }
}
