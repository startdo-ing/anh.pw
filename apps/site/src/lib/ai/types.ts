import type { ContentType } from "../models/content"
import type { UnfurlImageAsset } from "../unfurl"

export type AiMediaAsset = UnfurlImageAsset & {
  alt?: string | null
  isScreenshot?: boolean
}

export interface SmartSourceSummary {
  url: string
  title: string | null
  siteName: string | null
  description: string | null
  fetched: boolean
  imageCount: number
  screenshotUsed: boolean
  warnings: string[]
}

export type SmartImproveFocus = "smart" | "expand" | "polish" | "seo_only" | "custom"

export interface ImprovedArticleResult {
  title: string
  summary: string
  body: string
  seoTitle?: string
  seoDescription?: string
  tags?: string[]
  notes?: string[]
  suggestedCover?: UnfurlImageAsset | null
  importedMedia?: AiMediaAsset[]
  sources?: SmartSourceSummary[]
  detectedIntent?: "link_showcase" | "sparse_expand" | "full_polish" | "seo_only"
  resolvedLanguage?: string
}

export interface SmartArticleInput {
  mode: "from_note" | "improve"
  postType?: ContentType
  title?: string
  summary?: string
  body?: string
  externalUrl?: string
  seoTitle?: string
  seoDescription?: string
  tags?: string[]
  /** Pass "auto" or omit to match note prose language, falling back to fallbackLanguage. */
  language?: string
  fallbackLanguage?: string
  tone?: string
  focus?: SmartImproveFocus
  instructions?: string
  fetchLinks?: boolean
  captureScreenshot?: "auto" | "always" | "never"
  hasCover?: boolean
  existingAttachments?: Array<{ url: string; filename?: string; alt?: string }>
  linkDetailsHints?: Array<{
    url: string
    title?: string | null
    description?: string | null
    image?: string | null
  }>
  signal?: AbortSignal
  onStage?: (stage: "researching" | "generating") => void
}
