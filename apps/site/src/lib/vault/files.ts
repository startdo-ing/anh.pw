/**
 * What the vault accepts as a file, and how it names one. Pure: safe in the
 * browser (the upload form checks the same limits before it sends anything).
 *
 * The type is decided from the file's first bytes, never from the name or the
 * type the browser reports.
 */

export const VAULT_MAX_FILE_BYTES = 15 * 1024 * 1024
export const VAULT_MAX_FILES_PER_DOCUMENT = 12

/** The fixed allow-list: PDF and images. */
export const VAULT_FILE_TYPES = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
} as const

export type VaultMime = keyof typeof VAULT_FILE_TYPES

export const VAULT_MIMES = Object.keys(VAULT_FILE_TYPES) as VaultMime[]

/** Value for a file input's `accept`. */
export const VAULT_ACCEPT = VAULT_MIMES.join(",")

export function isVaultMime(value: unknown): value is VaultMime {
  return typeof value === "string" && Object.hasOwn(VAULT_FILE_TYPES, value)
}

export function isVaultImage(mime: string): boolean {
  return isVaultMime(mime) && mime.startsWith("image/")
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false
  return signature.every((value, index) => bytes[offset + index] === value)
}

/** The file type by its magic bytes, or `null` when it is not on the allow-list. */
export function sniffVaultMime(bytes: Uint8Array): VaultMime | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf" // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg"
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png"
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39)) {
    return bytes[5] === 0x61 ? "image/gif" : null // GIF87a / GIF89a
  }
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp" // RIFF....WEBP
  }
  return null
}

export type VaultUploadRejection = "empty" | "too_large" | "type"

export type VaultUploadCheck =
  | { ok: true; mime: VaultMime; name: string }
  | { ok: false; code: VaultUploadRejection }

/** Size and type check of an upload; on success the detected type and a safe name. */
export function checkVaultUpload(bytes: Uint8Array, declaredName: string): VaultUploadCheck {
  if (bytes.length === 0) return { ok: false, code: "empty" }
  if (bytes.length > VAULT_MAX_FILE_BYTES) return { ok: false, code: "too_large" }
  const mime = sniffVaultMime(bytes)
  if (!mime) return { ok: false, code: "type" }
  return { ok: true, mime, name: sanitizeVaultFilename(declaredName, mime) }
}

const NAME_MAX_LENGTH = 120

/**
 * Removes C0 and C1 control characters. With `keepLineBreaks`, tabs and line
 * breaks stay (for multi-line notes); otherwise they go too.
 */
export function stripControlCharacters(text: string, keepLineBreaks = false): string {
  let out = ""
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    const isControl = code < 0x20 || (code >= 0x7f && code <= 0x9f)
    if (!isControl || (keepLineBreaks && (code === 0x09 || code === 0x0a || code === 0x0d))) {
      out += char
    }
  }
  return out
}

/**
 * A display name that is safe to keep and to send back: no path, no control or
 * quoting characters, a bounded length, and an extension that matches the
 * detected type ("scan.pdf.exe" stored as a PDF becomes "scan.pdf.exe.pdf").
 */
export function sanitizeVaultFilename(raw: string, mime: VaultMime): string {
  const extensions: readonly string[] = VAULT_FILE_TYPES[mime]
  const base = stripControlCharacters(String(raw ?? "").normalize("NFC"))
    .split(/[\\/]/)
    .pop() as string
  let name = base
    // Bidi overrides and characters that are unsafe in headers or on disk.
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/["<>:|?*;%]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .trim()

  const dot = name.lastIndexOf(".")
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : ""
  const hasRightExtension = extensions.includes(extension)
  let stem = hasRightExtension ? name.slice(0, dot) : name
  stem = stem.replace(/[. ]+$/, "")
  if (!stem) stem = "document"
  const suffix = `.${hasRightExtension ? extension : extensions[0]}`
  const room = NAME_MAX_LENGTH - suffix.length
  // Cut on a code point, not in the middle of a surrogate pair.
  name = Array.from(stem).slice(0, room).join("").trimEnd() + suffix
  return name
}

/**
 * `Content-Disposition` for a download. The plain `filename` is ASCII only;
 * `filename*` carries the real name percent-encoded (RFC 6266 / RFC 5987).
 */
export function vaultContentDisposition(
  name: string,
  disposition: "attachment" | "inline" = "attachment",
): string {
  const ascii =
    name
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/["\\;%]/g, "")
      .replace(/\s+/g, " ")
      .trim() || "document"
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

const STORAGE_KEY_RE = /^[a-f0-9]{32}$/

export function isVaultStorageKey(value: unknown): value is string {
  return typeof value === "string" && STORAGE_KEY_RE.test(value)
}

/** "1.4 MB", "320 KB": for lists and limits. */
export function formatVaultBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB"
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`
}
