/**
 * Where encrypted vault files live: a private directory on disk. Server only.
 *
 * Never the media bucket or anything under `public/`: nothing here has a URL.
 * Files are named by a random key, so neither the name nor the type of a
 * document shows on disk, and they are written owner-readable only.
 */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { isVaultStorageKey } from "./files"

type VaultEnv = Record<string, string | undefined>

/** `VAULT_DIR`, or `data/vault` under the directory the server runs from. */
export function vaultDir(env: VaultEnv = process.env): string {
  const configured = env.VAULT_DIR?.trim()
  return path.resolve(configured || path.join(process.cwd(), "data", "vault"))
}

/** `VAULT_DIR` points somewhere the web server hands out to anyone. */
export class VaultStorageError extends Error {
  constructor() {
    super("VAULT_DIR is inside a publicly served folder. Point it at a private directory.")
    this.name = "VaultStorageError"
  }
}

/** Folders under the server's working directory whose files get a public address. */
const PUBLIC_FOLDERS = ["public", path.join("dist", "client")]

/** True when `dir` is one of the publicly served folders or inside one. */
export function isPublicVaultDir(dir: string, cwd: string = process.cwd()): boolean {
  const target = path.resolve(dir)
  return PUBLIC_FOLDERS.some((folder) => {
    const root = path.resolve(cwd, folder)
    return target === root || target.startsWith(`${root}${path.sep}`)
  })
}

function blobPath(storageKey: string, env?: VaultEnv): string {
  if (!isVaultStorageKey(storageKey)) throw new Error("Invalid vault storage key.")
  return path.join(vaultDir(env), storageKey.slice(0, 2), `${storageKey}.bin`)
}

/**
 * Creates the directory (owner-only) and makes it ignore itself for git.
 * Throws `VaultStorageError` when it would sit inside a publicly served folder.
 */
export async function ensureVaultDir(env?: VaultEnv): Promise<string> {
  const dir = vaultDir(env)
  if (isPublicVaultDir(dir)) throw new VaultStorageError()
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const ignore = path.join(dir, ".gitignore")
  try {
    await writeFile(ignore, "*\n", { flag: "wx", mode: 0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
  }
  return dir
}

/** Writes a blob through a temporary file, so a crash never leaves half a file under its key. */
export async function writeVaultBlob(
  storageKey: string,
  blob: Uint8Array,
  env?: VaultEnv,
): Promise<void> {
  const target = blobPath(storageKey, env)
  await ensureVaultDir(env)
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  const temporary = `${target}.${process.pid}.tmp`
  try {
    await writeFile(temporary, blob, { flag: "wx", mode: 0o600 })
    await rename(temporary, target)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}

/** The stored bytes, or `null` when the file is not on disk. */
export async function readVaultBlob(storageKey: string, env?: VaultEnv): Promise<Buffer | null> {
  try {
    return await readFile(blobPath(storageKey, env))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
    throw error
  }
}

/** Removes a blob. A file that is already gone is not an error. */
export async function deleteVaultBlob(storageKey: string, env?: VaultEnv): Promise<void> {
  await rm(blobPath(storageKey, env), { force: true })
}

export async function vaultBlobExists(storageKey: string, env?: VaultEnv): Promise<boolean> {
  try {
    return (await stat(blobPath(storageKey, env))).isFile()
  } catch {
    return false
  }
}

/** Files and bytes on disk (encrypted size). Zero when the directory does not exist yet. */
export async function vaultDiskUsage(env?: VaultEnv): Promise<{ files: number; bytes: number }> {
  const dir = vaultDir(env)
  let files = 0
  let bytes = 0
  let entries: import("node:fs").Dirent[]
  try {
    entries = await readdir(dir, { withFileTypes: true, recursive: true })
  } catch {
    return { files, bytes }
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".bin")) continue
    try {
      bytes += (await stat(path.join(entry.parentPath, entry.name))).size
      files += 1
    } catch {
      // Removed while we were counting.
    }
  }
  return { files, bytes }
}
