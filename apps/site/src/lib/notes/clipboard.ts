import { convertIframeToMarkdown } from "../embeds"
import {
  type ClipboardHtmlImage,
  convertClipboardHtmlToMarkdown,
  type HtmlDocumentParser,
} from "./htmlToMarkdown"

export type { ClipboardHtmlImage }
export type ClipboardCaptureMode = "modal" | "quick"

export const NOTES_CLIPBOARD_EVENT = "anh:notes-from-clipboard"
export const CLIPBOARD_PREFILL_STORAGE_KEY = "notes_clipboard_prefill"
export const DEFAULT_UPLOAD_CONCURRENCY = 3

export interface ClipboardReadResult {
  text: string
  images: File[]
  htmlImages: ClipboardHtmlImage[]
  permissionDenied: boolean
  unsupported: boolean
}

export interface ClipboardUploadProgress {
  completed: number
  total: number
  uploaded: number
  failed: number
  percent: number
  currentLabel?: string
  cancelled: boolean
}

export interface UploadedMediaAsset {
  id?: string
  url: string
  thumbnailUrl?: string | null
  filename?: string
  mime?: string
  width?: number | null
  height?: number | null
  size?: number | null
}

export interface MediaUploadOptions {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  onByteProgress?: (percent: number) => void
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

export function isLikelyTouchDevice(): boolean {
  if (typeof window === "undefined") return false
  if (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) {
    return true
  }
  return typeof navigator !== "undefined" && navigator.maxTouchPoints > 0
}

export function getClipboardPermissionDeniedMessage(isTouch = isLikelyTouchDevice()): string {
  if (isTouch) {
    return "Clipboard access blocked by browser. Tap and hold in the editor, then choose Paste."
  }
  return "Clipboard permission denied. Press ⌘V / Ctrl+V to paste manually."
}

export function formatClipboardProgressLabel(
  progress: ClipboardUploadProgress,
  noun = "clipboard",
): string {
  const pct = Math.max(0, Math.min(100, Math.round(progress.percent)))
  if (progress.total <= 1) {
    return pct > 0 && pct < 100
      ? `Uploading ${noun} image (${pct}%)...`
      : `Uploading ${noun} image...`
  }
  return `Uploading ${noun} images (${progress.completed}/${progress.total} · ${pct}%)...`
}

function isSingleImageOnlyHtml(markdown: string, htmlImages: ClipboardHtmlImage[]): boolean {
  if (htmlImages.length !== 1) return false
  const withoutImage = markdown.replace(/!\[[^\]]*\]\(__ANH_CLIP_IMG_\d+__\)/g, "").trim()
  return withoutImage === ""
}

export function isResolvableHtmlImageSrc(src: string): boolean {
  const trimmed = src.trim()
  return /^(?:data:|blob:|https?:\/\/|\/)/i.test(trimmed)
}

function finalizeClipboardParts(
  plainParts: string[],
  htmlParts: string[],
  images: File[],
  parseHtml?: HtmlDocumentParser,
): ClipboardReadResult {
  const plainText = combineClipboardParts(plainParts)
  if (htmlParts.length > 0) {
    const htmlResult = convertClipboardHtmlToMarkdown(htmlParts.join("\n"), plainText, parseHtml)
    if (htmlResult.usedHtml) {
      // When copying a single image from a browser, Chrome/Safari supplies both <img src> HTML and an image/* blob.
      // Prefer the in-memory image blob to avoid duplicate uploads or hotlink/webkit-fake-url failures.
      if (images.length >= 1 && isSingleImageOnlyHtml(htmlResult.markdown, htmlResult.images)) {
        return {
          text: "",
          images,
          htmlImages: [],
          permissionDenied: false,
          unsupported: false,
        }
      }

      // Drop unresolvable local image schemes (e.g., iOS Safari webkit-fake-url://) up front so
      // we don't end up with empty markdown when plainText or direct image blobs are available.
      let cleanedMarkdown = htmlResult.markdown
      const resolvableHtmlImages: ClipboardHtmlImage[] = []
      for (const img of htmlResult.images) {
        if (isResolvableHtmlImageSrc(img.src)) {
          resolvableHtmlImages.push(img)
        } else {
          cleanedMarkdown = replaceHtmlImagePlaceholder(cleanedMarkdown, img.placeholder, null)
        }
      }

      if (cleanedMarkdown.trim() || resolvableHtmlImages.length > 0) {
        return {
          text: cleanedMarkdown,
          images,
          htmlImages: resolvableHtmlImages,
          permissionDenied: false,
          unsupported: false,
        }
      }
    }
  }

  return {
    text: plainText,
    images,
    htmlImages: [],
    permissionDenied: false,
    unsupported: false,
  }
}

/**
 * Extract text, rich HTML, and image files from a native DOM `paste` event's DataTransfer.
 * Checks both `clipboardData.files` and `clipboardData.items` because iOS Safari/WebKit
 * sometimes exposes pasted images only in `items` on a `<textarea>`.
 */
export function extractClipboardEventPayload(
  clipboardData: Pick<DataTransfer, "getData" | "files" | "items"> | null | undefined,
  parseHtml?: HtmlDocumentParser,
): ClipboardReadResult {
  if (!clipboardData) {
    return { text: "", images: [], htmlImages: [], permissionDenied: false, unsupported: false }
  }

  const images: File[] = []
  const seenFileKeys = new Set<string>()
  const pushImageFile = (file: File | null) => {
    if (!file?.type.startsWith("image/")) return
    const key = `${file.name}:${file.type}:${file.size}`
    if (seenFileKeys.has(key)) return
    seenFileKeys.add(key)
    const ext = extensionForImageMime(file.type)
    const name = file.name?.trim()
      ? file.name
      : `clipboard-image${images.length > 0 ? `-${images.length + 1}` : ""}.${ext}`
    images.push(
      name === file.name
        ? file
        : new File([file], name, {
            type: file.type,
          }),
    )
  }

  if (clipboardData.files) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      pushImageFile(clipboardData.files[i] ?? null)
    }
  }

  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i]
      if (item && item.kind === "file" && item.type.startsWith("image/")) {
        pushImageFile(item.getAsFile())
      }
    }
  }

  const rawText = clipboardData.getData("text/plain") || ""
  const normalizedText = normalizeClipboardText(rawText)
  const rawHtml = clipboardData.getData("text/html") || ""

  return finalizeClipboardParts(
    normalizedText ? [normalizedText] : [],
    rawHtml.trim() ? [rawHtml] : [],
    images,
    parseHtml,
  )
}

export async function readClipboardContent(
  clipboardApi?: Partial<Clipboard>,
  parseHtml?: HtmlDocumentParser,
): Promise<ClipboardReadResult> {
  const clipboard =
    clipboardApi ?? (typeof navigator !== "undefined" ? navigator.clipboard : undefined)

  if (
    !clipboard ||
    (typeof clipboard.read !== "function" && typeof clipboard.readText !== "function")
  ) {
    return { text: "", images: [], htmlImages: [], permissionDenied: false, unsupported: true }
  }

  const plainParts: string[] = []
  const htmlParts: string[] = []
  const images: File[] = []

  if (typeof clipboard.read === "function") {
    let items: ClipboardItems | null = null
    try {
      items = await clipboard.read()
    } catch (err) {
      if (isClipboardPermissionError(err)) {
        return {
          text: "",
          images: [],
          htmlImages: [],
          permissionDenied: true,
          unsupported: false,
        }
      }
      // Fall through to readText() when clipboard.read() is unsupported or fails with a non-permission error.
    }

    if (items) {
      // Kick off all `item.getType()` calls synchronously in the same microtask right after
      // `clipboard.read()` resolves. On iOS Safari/PWA (WebKit), awaiting `blob.text()` between
      // sequential `getType()` calls can expire the transient paste activation and throw NotAllowedError.
      type TypeRequest = {
        kind: "image" | "html" | "plain"
        mime: string
        promise: Promise<Blob>
      }
      const requests: TypeRequest[] = []
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith("image/"))
        if (imageType) {
          requests.push({ kind: "image", mime: imageType, promise: item.getType(imageType) })
        }
        if (item.types.includes("text/html")) {
          requests.push({ kind: "html", mime: "text/html", promise: item.getType("text/html") })
        }
        if (item.types.includes("text/plain")) {
          requests.push({ kind: "plain", mime: "text/plain", promise: item.getType("text/plain") })
        }
      }

      const settled = await Promise.allSettled(requests.map((req) => req.promise))
      let sawPermissionError = false

      for (let i = 0; i < requests.length; i++) {
        const req = requests[i]
        const outcome = settled[i]
        if (!req || !outcome) continue

        if (outcome.status === "rejected") {
          if (isClipboardPermissionError(outcome.reason)) {
            sawPermissionError = true
          }
          continue
        }

        const blob = outcome.value
        if (req.kind === "image") {
          const ext = extensionForImageMime(req.mime)
          const suffix = images.length > 0 ? `-${images.length + 1}` : ""
          images.push(
            new File([blob], `clipboard-image${suffix}.${ext}`, {
              type: req.mime,
            }),
          )
        } else if (req.kind === "html") {
          try {
            const rawHtml = await blob.text()
            if (rawHtml.trim()) htmlParts.push(rawHtml)
          } catch {
            // Ignore unreadable HTML blob if other representations succeeded.
          }
        } else if (req.kind === "plain") {
          try {
            const normalized = normalizeClipboardText(await blob.text())
            if (normalized) plainParts.push(normalized)
          } catch {
            // Ignore unreadable plain text blob if other representations succeeded.
          }
        }
      }

      const finalized = finalizeClipboardParts(plainParts, htmlParts, images, parseHtml)
      if (finalized.images.length > 0 || finalized.htmlImages.length > 0 || finalized.text) {
        return finalized
      }

      if (sawPermissionError) {
        return {
          text: "",
          images: [],
          htmlImages: [],
          permissionDenied: true,
          unsupported: false,
        }
      }
    }
  }

  if (typeof clipboard.readText === "function") {
    try {
      const rawText = await clipboard.readText()
      return {
        text: normalizeClipboardText(rawText),
        images: [],
        htmlImages: [],
        permissionDenied: false,
        unsupported: false,
      }
    } catch (err) {
      if (isClipboardPermissionError(err)) {
        return {
          text: "",
          images: [],
          htmlImages: [],
          permissionDenied: true,
          unsupported: false,
        }
      }
      return { text: "", images: [], htmlImages: [], permissionDenied: false, unsupported: true }
    }
  }

  return { text: "", images: [], htmlImages: [], permissionDenied: false, unsupported: false }
}

function toUploadedAsset(data: Record<string, unknown>): UploadedMediaAsset | undefined {
  if (typeof data.url !== "string" || !data.url) return undefined
  return {
    id: typeof data.id === "string" ? data.id : undefined,
    url: data.url,
    thumbnailUrl: typeof data.thumbnailUrl === "string" ? data.thumbnailUrl : null,
    filename: typeof data.filename === "string" ? data.filename : undefined,
    mime: typeof data.mime === "string" ? data.mime : undefined,
    width: typeof data.width === "number" ? data.width : null,
    height: typeof data.height === "number" ? data.height : null,
    size: typeof data.size === "number" ? data.size : null,
  }
}

function uploadWithXhr(
  file: File,
  signal?: AbortSignal,
  onByteProgress?: (percent: number) => void,
): Promise<{ url: string | null; asset?: UploadedMediaAsset; error?: string }> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ url: null, error: "Upload cancelled" })
      return
    }

    const xhr = new XMLHttpRequest()
    const onAbort = () => xhr.abort()
    signal?.addEventListener("abort", onAbort, { once: true })

    xhr.open("POST", "/api/dash/media/upload.json")
    xhr.responseType = "json"

    if (onByteProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onByteProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
        }
      }
    }

    xhr.onload = () => {
      signal?.removeEventListener("abort", onAbort)
      const data = (
        typeof xhr.response === "object" && xhr.response !== null
          ? xhr.response
          : (() => {
              try {
                return JSON.parse(xhr.responseText || "{}")
              } catch {
                return {}
              }
            })()
      ) as Record<string, unknown>

      if (xhr.status >= 200 && xhr.status < 300 && data.ok && typeof data.url === "string") {
        onByteProgress?.(100)
        resolve({ url: data.url, asset: toUploadedAsset(data) })
      } else {
        resolve({
          url: null,
          error: typeof data.error === "string" ? data.error : "Upload failed",
        })
      }
    }

    xhr.onerror = () => {
      signal?.removeEventListener("abort", onAbort)
      resolve({ url: null, error: "Upload error" })
    }

    xhr.onabort = () => {
      signal?.removeEventListener("abort", onAbort)
      resolve({ url: null, error: "Upload cancelled" })
    }

    const fd = new FormData()
    fd.append("file", file)
    xhr.send(fd)
  })
}

export async function uploadNoteMediaFile(
  file: File,
  optionsOrFetch: MediaUploadOptions | typeof fetch = fetch,
): Promise<{ url: string | null; asset?: UploadedMediaAsset; error?: string }> {
  const options: MediaUploadOptions =
    typeof optionsOrFetch === "function" ? { fetchImpl: optionsOrFetch } : optionsOrFetch

  if (options.signal?.aborted) {
    return { url: null, error: "Upload cancelled" }
  }

  if (options.onByteProgress && !options.fetchImpl && typeof XMLHttpRequest !== "undefined") {
    return uploadWithXhr(file, options.signal, options.onByteProgress)
  }

  const fetchImpl = options.fetchImpl ?? fetch
  try {
    const fd = new FormData()
    fd.append("file", file)
    const res = await fetchImpl("/api/dash/media/upload.json", {
      method: "POST",
      body: fd,
      signal: options.signal,
    })
    const data = (await res.json()) as Record<string, unknown>
    if (res.ok && data.ok && typeof data.url === "string") {
      options.onByteProgress?.(100)
      return { url: data.url, asset: toUploadedAsset(data) }
    }
    return {
      url: null,
      error: typeof data.error === "string" ? data.error : "Upload failed",
    }
  } catch (err: unknown) {
    return {
      url: null,
      error: err instanceof Error ? err.message : "Upload error",
    }
  }
}

export async function importRemoteMediaUrl(
  url: string,
  optionsOrFetch: { fetchImpl?: typeof fetch; signal?: AbortSignal } | typeof fetch = fetch,
): Promise<{ url: string | null; asset?: UploadedMediaAsset; error?: string }> {
  const options =
    typeof optionsOrFetch === "function" ? { fetchImpl: optionsOrFetch } : optionsOrFetch
  if (options.signal?.aborted) {
    return { url: null, error: "Import cancelled" }
  }

  const fetchImpl = options.fetchImpl ?? fetch
  try {
    const res = await fetchImpl("/api/dash/media/import-url.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal: options.signal,
    })
    const data = (await res.json()) as Record<string, unknown>
    if (res.ok && data.ok && typeof data.url === "string") {
      return { url: data.url, asset: toUploadedAsset(data) }
    }
    return {
      url: null,
      error: typeof data.error === "string" ? data.error : "Remote image import failed",
    }
  } catch (err: unknown) {
    return {
      url: null,
      error: err instanceof Error ? err.message : "Remote image import error",
    }
  }
}

export function dataUriToImageFile(dataUri: string, index = 0): File | null {
  const match = dataUri.match(/^data:(image\/[a-z0-9.+-]+)(;base64)?,([\s\S]*)$/i)
  if (!match) return null
  const mime = match[1].toLowerCase()
  const isBase64 = Boolean(match[2])
  const payload = match[3] ?? ""

  try {
    let bytes: Uint8Array<ArrayBuffer>
    if (isBase64) {
      const bin = atob(payload.replace(/\s+/g, ""))
      const buf = new ArrayBuffer(bin.length)
      bytes = new Uint8Array(buf)
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i)
      }
    } else {
      const decoded = decodeURIComponent(payload)
      const encoded = new TextEncoder().encode(decoded)
      const buf = new ArrayBuffer(encoded.byteLength)
      bytes = new Uint8Array(buf)
      bytes.set(encoded)
    }
    const ext = extensionForImageMime(mime)
    const suffix = index > 0 ? `-${index + 1}` : ""
    return new File([bytes], `clipboard-image${suffix}.${ext}`, { type: mime })
  } catch {
    return null
  }
}

function getFallbackUrlForHtmlImage(src: string): string | null {
  const trimmed = src.trim()
  return /^https?:\/\//i.test(trimmed) ? trimmed : null
}

export async function uploadClipboardHtmlImage(
  img: ClipboardHtmlImage,
  index: number,
  options: {
    uploadFile?: (file: File, uploadOpts?: MediaUploadOptions) => Promise<string | null>
    importUrl?: (url: string, importOpts?: { signal?: AbortSignal }) => Promise<string | null>
    fetchImpl?: typeof fetch
    ownOrigin?: string
    signal?: AbortSignal
    onByteProgress?: (percent: number) => void
    onMediaUploaded?: (asset: UploadedMediaAsset) => void
  } = {},
): Promise<{ url: string | null; fallbackSrc: string | null }> {
  const uploadFile =
    options.uploadFile ??
    (async (file, uploadOpts) => {
      const res = await uploadNoteMediaFile(file, {
        fetchImpl: options.fetchImpl,
        signal: uploadOpts?.signal ?? options.signal,
        onByteProgress: uploadOpts?.onByteProgress ?? options.onByteProgress,
      })
      if (res.asset) options.onMediaUploaded?.(res.asset)
      return res.url
    })
  const importUrl =
    options.importUrl ??
    (async (url, importOpts) => {
      const res = await importRemoteMediaUrl(url, {
        fetchImpl: options.fetchImpl,
        signal: importOpts?.signal ?? options.signal,
      })
      if (res.asset) options.onMediaUploaded?.(res.asset)
      return res.url
    })
  const fetchImpl = options.fetchImpl ?? fetch
  const ownOrigin =
    options.ownOrigin ?? (typeof window !== "undefined" ? window.location.origin : undefined)

  const src = img.src.trim()
  if (!src) return { url: null, fallbackSrc: null }
  if (options.signal?.aborted) {
    return { url: null, fallbackSrc: getFallbackUrlForHtmlImage(src) }
  }

  if (src.startsWith("data:")) {
    const file = dataUriToImageFile(src, index)
    if (!file) return { url: null, fallbackSrc: null }
    const url = await uploadFile(file, {
      signal: options.signal,
      onByteProgress: options.onByteProgress,
    })
    return { url, fallbackSrc: null }
  }

  if (src.startsWith("blob:")) {
    try {
      const res = await fetchImpl(src, { signal: options.signal })
      if (!res.ok) return { url: null, fallbackSrc: null }
      const blob = await res.blob()
      const mime = blob.type.startsWith("image/") ? blob.type : "image/png"
      const ext = extensionForImageMime(mime)
      const file = new File([blob], `clipboard-image-${index + 1}.${ext}`, { type: mime })
      const url = await uploadFile(file, {
        signal: options.signal,
        onByteProgress: options.onByteProgress,
      })
      return { url, fallbackSrc: null }
    } catch {
      return { url: null, fallbackSrc: null }
    }
  }

  if (ownOrigin && src.startsWith(`${ownOrigin}/`)) {
    return { url: src, fallbackSrc: src }
  }

  if (/^https?:\/\//i.test(src)) {
    const importedUrl = await importUrl(src, { signal: options.signal })
    return { url: importedUrl, fallbackSrc: src }
  }

  return { url: null, fallbackSrc: null }
}

export function replaceHtmlImagePlaceholder(
  markdown: string,
  placeholder: string,
  replacementUrl: string | null,
): string {
  if (replacementUrl) {
    return markdown.replaceAll(placeholder, replacementUrl)
  }
  const escaped = placeholder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return markdown
    .replace(new RegExp(`!\\[[^\\]]*\\]\\(${escaped}\\)`, "g"), "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

type UploadTask =
  | { kind: "html"; index: number; img: ClipboardHtmlImage; label: string }
  | { kind: "direct"; index: number; file: File; label: string }

export async function resolveClipboardPayloadToMarkdown(
  payload: ClipboardReadResult,
  options: {
    uploadFile?: (file: File, uploadOpts?: MediaUploadOptions) => Promise<string | null>
    importUrl?: (url: string, importOpts?: { signal?: AbortSignal }) => Promise<string | null>
    fetchImpl?: typeof fetch
    ownOrigin?: string
    concurrency?: number
    signal?: AbortSignal
    onProgress?: (progress: ClipboardUploadProgress) => void
    onHtmlImageResolved?: (placeholder: string, replacementUrl: string | null) => void
    onDirectImageResolved?: (index: number, url: string | null) => void
    onMediaUploaded?: (asset: UploadedMediaAsset) => void
  } = {},
): Promise<{
  markdown: string
  uploadedCount: number
  failedCount: number
  cancelled: boolean
}> {
  const uploadFile =
    options.uploadFile ??
    (async (file, uploadOpts) => {
      const res = await uploadNoteMediaFile(file, {
        fetchImpl: options.fetchImpl,
        signal: uploadOpts?.signal ?? options.signal,
        onByteProgress: uploadOpts?.onByteProgress,
      })
      if (res.asset) options.onMediaUploaded?.(res.asset)
      return res.url
    })

  const tasks: UploadTask[] = [
    ...payload.htmlImages.map((img, index) => ({
      kind: "html" as const,
      index,
      img,
      label: img.alt || `image-${index + 1}`,
    })),
    ...payload.images.map((file, index) => ({
      kind: "direct" as const,
      index,
      file,
      label: file.name || `image-${index + 1}`,
    })),
  ]

  let markdown = payload.text
  const total = tasks.length
  if (total === 0) {
    return { markdown, uploadedCount: 0, failedCount: 0, cancelled: false }
  }

  let completed = 0
  let uploadedCount = 0
  let failedCount = 0
  let nextIndex = 0
  const handledTasks = new Set<number>()
  const directResults: Array<string | null> = Array.from(
    { length: payload.images.length },
    () => null,
  )

  const emitProgress = (currentLabel?: string, overridePercent?: number) => {
    options.onProgress?.({
      completed,
      total,
      uploaded: uploadedCount,
      failed: failedCount,
      percent: overridePercent ?? Math.round((completed / total) * 100),
      currentLabel,
      cancelled: options.signal?.aborted ?? false,
    })
  }

  emitProgress(tasks[0]?.label, 0)

  const workerCount = Math.max(
    1,
    Math.min(options.concurrency ?? DEFAULT_UPLOAD_CONCURRENCY, total),
  )
  const runWorker = async () => {
    while (true) {
      if (options.signal?.aborted) break
      const taskIdx = nextIndex
      if (taskIdx >= total) break
      nextIndex += 1
      handledTasks.add(taskIdx)

      const task = tasks[taskIdx]
      const singleByteProgress =
        total === 1 ? (pct: number) => emitProgress(task.label, pct) : undefined

      if (task.kind === "html") {
        const { url, fallbackSrc } = await uploadClipboardHtmlImage(task.img, task.index, {
          ...options,
          onByteProgress: singleByteProgress,
        })
        if (options.signal?.aborted) {
          const fallback = url ?? fallbackSrc
          if (url && (!options.ownOrigin || !url.startsWith(`${options.ownOrigin}/`))) {
            uploadedCount += 1
          }
          markdown = replaceHtmlImagePlaceholder(markdown, task.img.placeholder, fallback)
          options.onHtmlImageResolved?.(task.img.placeholder, fallback)
          break
        }
        const replacement = url ?? fallbackSrc
        if (url) {
          if (!options.ownOrigin || !url.startsWith(`${options.ownOrigin}/`)) {
            uploadedCount += 1
          }
        } else {
          failedCount += 1
        }
        completed += 1
        markdown = replaceHtmlImagePlaceholder(markdown, task.img.placeholder, replacement)
        options.onHtmlImageResolved?.(task.img.placeholder, replacement)
        emitProgress(task.label)
      } else {
        const url = await uploadFile(task.file, {
          signal: options.signal,
          onByteProgress: singleByteProgress,
        })
        if (options.signal?.aborted) {
          directResults[task.index] = url
          options.onDirectImageResolved?.(task.index, url)
          break
        }
        directResults[task.index] = url
        if (url) {
          uploadedCount += 1
        } else {
          failedCount += 1
        }
        completed += 1
        options.onDirectImageResolved?.(task.index, url)
        emitProgress(task.label)
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))

  const cancelled = options.signal?.aborted ?? false
  if (cancelled) {
    // Clean up any tasks that were never started so no raw __ANH_CLIP_IMG__ placeholders remain.
    for (let taskIdx = 0; taskIdx < total; taskIdx++) {
      if (handledTasks.has(taskIdx)) continue
      const task = tasks[taskIdx]
      if (task.kind === "html") {
        const fallback = getFallbackUrlForHtmlImage(task.img.src)
        markdown = replaceHtmlImagePlaceholder(markdown, task.img.placeholder, fallback)
        options.onHtmlImageResolved?.(task.img.placeholder, fallback)
      } else {
        options.onDirectImageResolved?.(task.index, null)
      }
    }
    emitProgress(undefined)
  }

  const directImageMarkdowns = payload.images
    .map((file, index) => {
      const url = directResults[index]
      return url ? `![${file.name || "clipboard-image"}](${url})` : null
    })
    .filter((md): md is string => Boolean(md))

  return {
    markdown: combineClipboardParts([markdown, ...directImageMarkdowns]),
    uploadedCount,
    failedCount,
    cancelled,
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
