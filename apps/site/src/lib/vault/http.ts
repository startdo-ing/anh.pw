/**
 * Responses and request reading shared by the vault routes. Server only.
 * Errors carry a stable `code` so the browser can show its own wording.
 */
import { CACHE_NO_STORE } from "../http/cacheControl"
import { VAULT_KEY_MIN_LENGTH, VaultIntegrityError, VaultKeyError } from "./crypto"
import { VAULT_MAX_FILE_BYTES } from "./files"
import { VaultStorageError } from "./storage"

export type VaultErrorCode =
  | "key_missing"
  | "key_weak"
  | "not_found"
  | "file_missing"
  | "integrity"
  | "empty"
  | "too_large"
  | "type"
  | "too_many"
  | "title"
  | "dates"
  | "person"
  | "storage"
  | "failed"

const MESSAGES: Record<VaultErrorCode, { status: number; message: string }> = {
  key_missing: {
    status: 503,
    message:
      "The vault is not set up: VAULT_KEY is not set on the server, so files cannot be stored or opened.",
  },
  key_weak: {
    status: 503,
    message: `The vault is not set up: VAULT_KEY must be at least ${VAULT_KEY_MIN_LENGTH} characters.`,
  },
  not_found: { status: 404, message: "Not found." },
  file_missing: { status: 404, message: "The file is no longer in storage." },
  integrity: {
    status: 422,
    message:
      "The stored file could not be verified. It was changed on disk, or VAULT_KEY is not the key it was stored with.",
  },
  empty: { status: 400, message: "The file is empty." },
  too_large: {
    status: 413,
    message: `The file is too large. The limit is ${Math.round(VAULT_MAX_FILE_BYTES / (1024 * 1024))} MB.`,
  },
  type: { status: 415, message: "Only PDF and image files (JPEG, PNG, WebP, GIF) can be stored." },
  too_many: { status: 409, message: "This document already has the maximum number of files." },
  title: { status: 400, message: "A document needs a title." },
  dates: {
    status: 400,
    message: "Check the dates: they must be real dates, with expiry after issue.",
  },
  person: { status: 400, message: "The linked person was not found." },
  storage: {
    status: 503,
    message:
      "The vault is not set up: VAULT_DIR points inside a publicly served folder. Point it at a private directory.",
  },
  failed: { status: 500, message: "Something went wrong. Try again." },
}

export function vaultError(code: VaultErrorCode): Response {
  const { status, message } = MESSAGES[code]
  return Response.json(
    { ok: false, code, message },
    { status, headers: { "Cache-Control": CACHE_NO_STORE } },
  )
}

/** Maps a thrown error to a response. Never includes the error's own text. */
export function vaultErrorFrom(error: unknown, where: string): Response {
  if (error instanceof VaultKeyError) {
    return vaultError(error.state === "weak" ? "key_weak" : "key_missing")
  }
  if (error instanceof VaultStorageError) return vaultError("storage")
  if (error instanceof VaultIntegrityError) {
    console.error(`[Vault] ${where}: a stored file failed verification.`)
    return vaultError("integrity")
  }
  console.error(`[Vault] ${where} failed:`, error instanceof Error ? error.message : "unknown")
  return vaultError("failed")
}

export type CappedBody =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; code: "too_large" | "failed" }

/**
 * Reads a request body up to `maxBytes` and stops as soon as it is exceeded,
 * so an oversized upload is never held in memory.
 */
export async function readCappedBody(request: Request, maxBytes: number): Promise<CappedBody> {
  const declared = Number(request.headers.get("content-length") ?? "")
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, code: "too_large" }
  if (!request.body) return { ok: true, bytes: new Uint8Array(0) }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return { ok: false, code: "too_large" }
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, code: "failed" }
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, bytes }
}

/** The filename a client sent in `X-Vault-Filename` (percent-encoded UTF-8). */
export function readUploadFilename(request: Request): string {
  const raw = (request.headers.get("x-vault-filename") ?? "").slice(0, 1000)
  try {
    return decodeURIComponent(raw)
  } catch {
    return ""
  }
}
