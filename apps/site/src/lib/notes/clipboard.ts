import { convertIframeToMarkdown } from "../embeds"

export type ClipboardCaptureMode = "modal" | "quick"

export const NOTES_CLIPBOARD_EVENT = "anh:notes-from-clipboard"
export const CLIPBOARD_PREFILL_STORAGE_KEY = "notes_clipboard_prefill"

export interface ClipboardReadResult {
  text: string
  images: File[]
  permissionDenied: boolean
  unsupported: boolean
}

const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/avif": "avif",
}

export function extensionForImageMime(mime: string): string {
  return IMAGE_MIME_EXTENSIONS[mime.toLowerCase()] ?? "png"
}

export function normalizeClipboardText(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  return convertIframeToMarkdown(trimmed).trim()
}

export function combineClipboardParts(parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n")
}

export function appendClipboardContent(existing: string, incoming: string): string {
  const cleanedIncoming = incoming.trim()
  if (!cleanedIncoming) return existing
  if (!existing.trim()) return cleanedIncoming
  return `${existing.replace(/\s+$/, "")}\n\n${cleanedIncoming}`
}

export function isClipboardPermissionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false
  const name = (err as { name?: unknown }).name
  return name === "NotAllowedError" || name === "SecurityError"
}

export async function readClipboardContent(
  clipboardApi?: Partial<Clipboard>,
): Promise<ClipboardReadResult> {
  const clipboard =
    clipboardApi ?? (typeof navigator !== "undefined" ? navigator.clipboard : undefined)

  if (
    !clipboard ||
    (typeof clipboard.read !== "function" && typeof clipboard.readText !== "function")
  ) {
    return { text: "", images: [], permissionDenied: false, unsupported: true }
  }

  const textParts: string[] = []
  const images: File[] = []

  if (typeof clipboard.read === "function") {
    try {
      const items = await clipboard.read()
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith("image/"))
        if (imageType) {
          const blob = await item.getType(imageType)
          const ext = extensionForImageMime(imageType)
          const suffix = images.length > 0 ? `-${images.length + 1}` : ""
          images.push(
            new File([blob], `clipboard-image${suffix}.${ext}`, {
              type: imageType,
            }),
          )
        }
        if (item.types.includes("text/plain")) {
          const textBlob = await item.getType("text/plain")
          const normalized = normalizeClipboardText(await textBlob.text())
          if (normalized) textParts.push(normalized)
        }
      }

      if (images.length > 0 || textParts.length > 0) {
        return {
          text: combineClipboardParts(textParts),
          images,
          permissionDenied: false,
          unsupported: false,
        }
      }
    } catch (err) {
      if (isClipboardPermissionError(err)) {
        return { text: "", images: [], permissionDenied: true, unsupported: false }
      }
      // Fall through to readText() when clipboard.read() is unsupported or fails with a non-permission error.
    }
  }

  if (typeof clipboard.readText === "function") {
    try {
      const rawText = await clipboard.readText()
      return {
        text: normalizeClipboardText(rawText),
        images: [],
        permissionDenied: false,
        unsupported: false,
      }
    } catch (err) {
      if (isClipboardPermissionError(err)) {
        return { text: "", images: [], permissionDenied: true, unsupported: false }
      }
      return { text: "", images: [], permissionDenied: false, unsupported: true }
    }
  }

  return { text: "", images: [], permissionDenied: false, unsupported: false }
}

export async function uploadNoteMediaFile(
  file: File,
  fetchImpl: typeof fetch = fetch,
): Promise<{ url: string | null; error?: string }> {
  try {
    const fd = new FormData()
    fd.append("file", file)
    const res = await fetchImpl("/api/dash/media/upload.json", {
      method: "POST",
      body: fd,
    })
    const data = (await res.json()) as { ok?: boolean; url?: string; error?: string }
    if (res.ok && data.ok && data.url) {
      return { url: data.url }
    }
    return { url: null, error: data.error || "Upload failed" }
  } catch (err: unknown) {
    return {
      url: null,
      error: err instanceof Error ? err.message : "Upload error",
    }
  }
}

export function stashClipboardPrefill(markdown: string): void {
  if (typeof sessionStorage === "undefined") return
  try {
    sessionStorage.setItem(CLIPBOARD_PREFILL_STORAGE_KEY, markdown)
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function consumeClipboardPrefill(): string {
  if (typeof sessionStorage === "undefined") return ""
  try {
    const value = sessionStorage.getItem(CLIPBOARD_PREFILL_STORAGE_KEY) ?? ""
    if (value) {
      sessionStorage.removeItem(CLIPBOARD_PREFILL_STORAGE_KEY)
    }
    return value
  } catch {
    return ""
  }
}
