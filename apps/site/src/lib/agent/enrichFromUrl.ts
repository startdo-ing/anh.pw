import { getContentTypeMeta } from "../contentTypes"
import type { ContentType } from "../models/content"
import { unfurlUrl } from "../unfurl"

function hostnameTitle(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return ""
  }
}

export type UnfurlEnrichInput = {
  type: ContentType
  externalUrl: string | null | undefined
  title?: string | null
  summary?: string | null
  coverMediaAssetId?: string | null
}

export type UnfurlEnrichResult = {
  title: string
  summary: string | undefined
  coverMediaAssetId: string | null
  /** True when the remote page was fetched successfully. */
  fetched: boolean
  /** Soft issues (e.g. page fetched but no og:image). */
  warnings: string[]
}

/**
 * For link/video content with an external URL: fetch the page and fill empty
 * title / summary / cover from Open Graph / meta tags.
 *
 * Explicit non-empty values are never overwritten. Body is never touched.
 */
export async function enrichContentFromExternalUrl(
  input: UnfurlEnrichInput,
): Promise<UnfurlEnrichResult> {
  const meta = getContentTypeMeta(input.type)
  const externalUrl = input.externalUrl?.trim() || ""
  let title = input.title?.trim() || ""
  let summary = input.summary?.trim() || undefined
  let coverMediaAssetId = input.coverMediaAssetId ?? null
  const warnings: string[] = []

  if (!meta.usesExternalUrl || !externalUrl) {
    if (!title && externalUrl) title = hostnameTitle(externalUrl)
    return { title, summary, coverMediaAssetId, fetched: false, warnings }
  }

  let fetched = false
  try {
    const result = await unfurlUrl(externalUrl)
    fetched = true

    if (!title && result.title?.trim()) {
      title = result.title.trim()
    }
    if (!summary && result.description?.trim()) {
      summary = result.description.trim()
    }
    if (!coverMediaAssetId && result.imageAsset?.id) {
      coverMediaAssetId = result.imageAsset.id
    } else if (!coverMediaAssetId && !result.imageAsset) {
      warnings.push("No cover image found on the page.")
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load URL metadata."
    warnings.push(message)
  }

  if (!title) {
    title = hostnameTitle(externalUrl)
  }

  return { title, summary, coverMediaAssetId, fetched, warnings }
}
