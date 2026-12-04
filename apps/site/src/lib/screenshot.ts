import { execFile } from "node:child_process"
import { accessSync, constants, existsSync, readdirSync, readFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { saveUpload } from "./media/storage"
import { previewUrl } from "./media/thumbnails"
import { addMediaTag } from "./models/mediaTags"
import { assertSafeUrl, type UnfurlImageAsset } from "./unfurl"

const execFileAsync = promisify(execFile)

const DEFAULT_TIMEOUT_MS = 14_000
const MIN_SCREENSHOT_BYTES = 1_024

function isExecutableFile(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** Locate a local Chromium or Chrome executable without requiring node_modules. */
export function findChromiumExecutable(): string | null {
  const envPath = process.env.CHROMIUM_PATH?.trim()
  if (envPath && existsSync(envPath) && isExecutableFile(envPath)) {
    return envPath
  }

  const systemCandidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/snap/bin/chromium",
  ]
  for (const candidate of systemCandidates) {
    if (existsSync(candidate) && isExecutableFile(candidate)) {
      return candidate
    }
  }

  const msPlaywrightDir = path.join(os.homedir(), ".cache", "ms-playwright")
  if (existsSync(msPlaywrightDir)) {
    try {
      const entries = readdirSync(msPlaywrightDir).sort().reverse()
      for (const entry of entries) {
        if (entry.startsWith("chromium_headless_shell-")) {
          const shellBin = path.join(
            msPlaywrightDir,
            entry,
            "chrome-headless-shell-linux64",
            "chrome-headless-shell",
          )
          if (existsSync(shellBin) && isExecutableFile(shellBin)) {
            return shellBin
          }
        }
        if (entry.startsWith("chromium-")) {
          const candidates = [
            path.join(msPlaywrightDir, entry, "chrome-linux64", "chrome"),
            path.join(msPlaywrightDir, entry, "chrome-linux", "chrome"),
          ]
          for (const bin of candidates) {
            if (existsSync(bin) && isExecutableFile(bin)) {
              return bin
            }
          }
        }
      }
    } catch {
      // Ignore cache scan failures
    }
  }

  return null
}

function buildScreenshotFilename(url: URL): string {
  const host = url.hostname.replace(/^www\./, "").replace(/[^a-zA-Z0-9.-]/g, "-")
  return `${host || "webpage"}-screenshot.png`
}

async function fetchExternalScreenshot(
  apiTemplate: string,
  targetUrl: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Buffer | null> {
  const endpoint = apiTemplate.includes("{url}")
    ? apiTemplate.replace("{url}", encodeURIComponent(targetUrl))
    : `${apiTemplate}${apiTemplate.includes("?") ? "&" : "?"}url=${encodeURIComponent(targetUrl)}`

  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal
  try {
    const res = await fetch(endpoint, {
      signal: combinedSignal,
      headers: { Accept: "image/*,*/*;q=0.8" },
    })
    if (!res.ok) return null
    const contentType = (res.headers.get("content-type") || "").toLowerCase()
    if (contentType && !contentType.startsWith("image/")) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.byteLength >= MIN_SCREENSHOT_BYTES ? buf : null
  } catch {
    return null
  }
}

async function captureWithLocalChromium(
  chromiumBin: string,
  targetUrl: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Buffer | null> {
  if (signal?.aborted) return null
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "anh-pw-shot-"))
  const outPath = path.join(tempDir, "screenshot.png")
  try {
    const isHeadlessShell = path.basename(chromiumBin).includes("headless-shell")
    const args = [
      isHeadlessShell ? "--headless" : "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--mute-audio",
      "--window-size=1280,800",
      "--virtual-time-budget=4000",
      `--screenshot=${outPath}`,
      targetUrl,
    ]

    await execFileAsync(chromiumBin, args, {
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      signal,
    })

    if (!existsSync(outPath)) return null
    const buf = readFileSync(outPath)
    return buf.byteLength >= MIN_SCREENSHOT_BYTES ? buf : null
  } catch {
    return null
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Capture a desktop viewport screenshot of a public HTTP(S) page and persist it
 * into the media library. Gracefully returns null if no browser/service is available.
 */
export async function capturePageScreenshot(
  rawUrl: string,
  options?: { tagNames?: readonly string[]; timeoutMs?: number; signal?: AbortSignal },
): Promise<UnfurlImageAsset | null> {
  if (options?.signal?.aborted) return null
  let safeUrl: URL
  try {
    safeUrl = await assertSafeUrl(rawUrl.trim())
  } catch {
    return null
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
  let pngBuffer: Buffer | null = null

  const externalApi = process.env.SCREENSHOT_API_URL?.trim()
  if (externalApi) {
    pngBuffer = await fetchExternalScreenshot(
      externalApi,
      safeUrl.toString(),
      timeoutMs,
      options?.signal,
    )
  }

  if (!pngBuffer && !options?.signal?.aborted) {
    const chromiumBin = findChromiumExecutable()
    if (chromiumBin) {
      pngBuffer = await captureWithLocalChromium(
        chromiumBin,
        safeUrl.toString(),
        timeoutMs,
        options?.signal,
      )
    }
  }

  if (!pngBuffer) return null

  const filename = buildScreenshotFilename(safeUrl)
  const file = new File([new Uint8Array(pngBuffer)], filename, { type: "image/png" })
  const asset = await saveUpload(file).catch(() => null)
  if (!asset) return null

  if (options?.tagNames?.length) {
    for (const tagName of options.tagNames) {
      if (tagName.trim()) {
        await addMediaTag(asset.id, tagName.trim()).catch(() => {})
      }
    }
  }

  return {
    id: asset.id,
    url: asset.cdnUrl,
    thumbnailUrl: asset.thumbnailUrl,
    previewUrl: previewUrl(asset),
    filename: asset.filename,
    mime: asset.mime,
    width: asset.width,
    height: asset.height,
    size: asset.size,
  }
}
