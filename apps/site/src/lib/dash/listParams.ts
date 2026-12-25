/**
 * List filters live in the URL query string (owner's rule: filters, search and selection
 * are addressable; preferences such as sidebar width stay in localStorage).
 *
 * These helpers parse a query string into a validated filter object and build links
 * back, leaving default values out so addresses stay short and shareable.
 */
import { CONTENT_TYPES } from "../contentTypes"
import type { ContentType } from "../models/content"

export const DASH_PAGE_SIZE = 25

// ── Posts ───────────────────────────────────────────────────────────────────

export const POST_STATUS_FILTERS = [
  "all",
  "public",
  "scheduled",
  "draft",
  "unlisted",
  "protected",
] as const
export type PostStatusFilter = (typeof POST_STATUS_FILTERS)[number]

export const POST_SORTS = ["updated", "oldest", "published", "title"] as const
export type PostSort = (typeof POST_SORTS)[number]

export interface PostsListParams {
  status: PostStatusFilter
  type: ContentType | "all"
  q: string
  tag: string
  sort: PostSort
  page: number
}

export const POSTS_DEFAULTS: PostsListParams = {
  status: "all",
  type: "all",
  q: "",
  tag: "",
  sort: "updated",
  page: 1,
}

// ── Comments ────────────────────────────────────────────────────────────────

export const COMMENT_STATUS_FILTERS = ["pending", "approved", "spam", "all"] as const
export type CommentStatusFilter = (typeof COMMENT_STATUS_FILTERS)[number]

export const COMMENT_SORTS = ["newest", "oldest"] as const
export type CommentSort = (typeof COMMENT_SORTS)[number]

export interface CommentsListParams {
  status: CommentStatusFilter
  q: string
  sort: CommentSort
  page: number
}

export const COMMENTS_DEFAULTS: CommentsListParams = {
  status: "pending",
  q: "",
  sort: "newest",
  page: 1,
}

// ── Tags ────────────────────────────────────────────────────────────────────

export const TAG_SORTS = ["name", "most", "least"] as const
export type TagSort = (typeof TAG_SORTS)[number]

export interface TagsListParams {
  q: string
  sort: TagSort
}

export const TAGS_DEFAULTS: TagsListParams = { q: "", sort: "name" }

// ── Parsing ─────────────────────────────────────────────────────────────────

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function cleanText(value: string | null, max = 120): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, max)
}

function parsePage(value: string | null): number {
  const page = Number.parseInt(value ?? "", 10)
  return Number.isFinite(page) && page >= 1 ? Math.min(page, 10_000) : 1
}

export function parsePostsListParams(search: URLSearchParams): PostsListParams {
  const rawStatus = search.get("status")
  // "published" is the legacy spelling of "public".
  const status = oneOf(rawStatus === "published" ? "public" : rawStatus, POST_STATUS_FILTERS, "all")
  const rawType = search.get("type")
  return {
    status,
    type:
      rawType && (CONTENT_TYPES as string[]).includes(rawType) ? (rawType as ContentType) : "all",
    q: cleanText(search.get("q")),
    tag: cleanText(search.get("tag"), 80),
    sort: oneOf(search.get("sort"), POST_SORTS, "updated"),
    page: parsePage(search.get("page")),
  }
}

export function parseCommentsListParams(search: URLSearchParams): CommentsListParams {
  return {
    status: oneOf(search.get("status"), COMMENT_STATUS_FILTERS, "pending"),
    q: cleanText(search.get("q")),
    sort: oneOf(search.get("sort"), COMMENT_SORTS, "newest"),
    page: parsePage(search.get("page")),
  }
}

export function parseTagsListParams(search: URLSearchParams): TagsListParams {
  return {
    q: cleanText(search.get("q"), 80),
    sort: oneOf(search.get("sort"), TAG_SORTS, "name"),
  }
}

// ── Link building ───────────────────────────────────────────────────────────

/**
 * Build `path?query` from `current` with `overrides` applied. Values equal to the
 * default are dropped. Changing any filter other than `page` goes back to page 1.
 */
export function buildListUrl<T extends object>(
  path: string,
  current: T,
  defaults: T,
  overrides: Partial<T> = {},
): string {
  const next: Record<string, unknown> = { ...current, ...overrides }
  const changesFilter = Object.keys(overrides).some((key) => key !== "page")
  if (changesFilter && !("page" in overrides) && "page" in next) next.page = 1

  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(next)) {
    if (value === undefined || value === null || value === "") continue
    if (value === (defaults as Record<string, unknown>)[key]) continue
    query.set(key, String(value))
  }
  const qs = query.toString()
  return qs ? `${path}?${qs}` : path
}

/** True when at least one filter differs from its default (page is not a filter). */
export function hasActiveFilters<T extends object>(current: T, defaults: T): boolean {
  return Object.entries(current).some(
    ([key, value]) =>
      key !== "page" && key !== "sort" && value !== (defaults as Record<string, unknown>)[key],
  )
}

// ── Pagination ──────────────────────────────────────────────────────────────

export interface Pagination {
  page: number
  pageSize: number
  pageCount: number
  total: number
  /** 1-based index of the first row on this page, 0 when empty. */
  from: number
  to: number
  offset: number
  hasPrev: boolean
  hasNext: boolean
  /** Page numbers to render, with "gap" where pages are skipped. */
  pages: Array<number | "gap">
}

export function paginate(
  total: number,
  requestedPage: number,
  pageSize = DASH_PAGE_SIZE,
): Pagination {
  const safeTotal = Math.max(0, Math.floor(total))
  const pageCount = Math.max(1, Math.ceil(safeTotal / pageSize))
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), pageCount)
  const offset = (page - 1) * pageSize

  const wanted = new Set<number>([1, pageCount, page - 1, page, page + 1])
  const numbers = [...wanted].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b)
  const pages: Array<number | "gap"> = []
  let previous = 0
  for (const n of numbers) {
    if (n - previous === 2) pages.push(previous + 1)
    else if (n - previous > 2) pages.push("gap")
    pages.push(n)
    previous = n
  }

  return {
    page,
    pageSize,
    pageCount,
    total: safeTotal,
    from: safeTotal === 0 ? 0 : offset + 1,
    to: Math.min(safeTotal, offset + pageSize),
    offset,
    hasPrev: page > 1,
    hasNext: page < pageCount,
    pages,
  }
}
