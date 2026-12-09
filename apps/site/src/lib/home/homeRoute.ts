import { isContentType } from "../contentTypes"
import type { ContentType } from "../models/content"

export type HomeWorkspaceView = "stream" | "films" | "notes" | "playground"
export type HomeFilterType = "all" | ContentType | "note"
export type HomeColumnMode = "1" | "2" | "3" | "auto"

export interface HomeRouteState {
  initialView: HomeWorkspaceView
  initialType: HomeFilterType
  initialTag: string | undefined
  initialDate: string | undefined
  initialQuery: string
  initialCols: HomeColumnMode
  hasExplicitCols: boolean
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDateParam(value: string | null | undefined): value is string {
  return Boolean(value && ISO_DATE_RE.test(value.trim()))
}

export const FILTER_TYPE_PATHS: Record<Exclude<HomeFilterType, "all">, string> = {
  post: "/posts",
  article: "/articles",
  image: "/images",
  link: "/links",
  code: "/code",
  video: "/videos",
  quote: "/quotes",
  note: "/public-notes",
}

const VALID_VIEWS: readonly HomeWorkspaceView[] = ["stream", "films", "notes", "playground"]
const VALID_COLS: readonly HomeColumnMode[] = ["1", "2", "3", "auto"]

export function isHomeFilterType(value: string | null | undefined): value is HomeFilterType {
  if (!value) return false
  return value === "all" || value === "note" || isContentType(value)
}

export function getPathForFilterType(type: HomeFilterType): string {
  if (type === "all") return "/"
  return FILTER_TYPE_PATHS[type]
}

export function parseHomeRouteState(opts: {
  searchParams: URLSearchParams | string
  fixedType?: Exclude<HomeFilterType, "all">
}): HomeRouteState {
  const params =
    typeof opts.searchParams === "string"
      ? new URLSearchParams(opts.searchParams)
      : opts.searchParams

  const rawView = params.get("view")
  const initialView: HomeWorkspaceView =
    rawView && (VALID_VIEWS as readonly string[]).includes(rawView)
      ? (rawView as HomeWorkspaceView)
      : "stream"

  let initialType: HomeFilterType = opts.fixedType ?? "all"
  if (!opts.fixedType) {
    const rawType = params.get("type")
    if (isHomeFilterType(rawType)) {
      initialType = rawType
    }
  }

  const rawCols = params.get("cols")
  const hasExplicitCols = Boolean(rawCols && (VALID_COLS as readonly string[]).includes(rawCols))
  const initialCols: HomeColumnMode = hasExplicitCols ? (rawCols as HomeColumnMode) : "auto"

  const initialTag = params.get("tag")?.trim() || undefined
  const rawDate = params.get("date")?.trim()
  const initialDate = isIsoDateParam(rawDate) ? rawDate : undefined
  const initialQuery = params.get("q") ?? ""

  return {
    initialView,
    initialType,
    initialTag,
    initialDate,
    initialQuery,
    initialCols,
    hasExplicitCols,
  }
}

export function buildHomeUrl(opts: {
  activeView: HomeWorkspaceView
  activeType: HomeFilterType
  activeTag?: string
  activeDate?: string
  columnMode: HomeColumnMode
  searchQuery: string
  drawerOpen?: boolean
  drawerMode?: "post" | "note" | null
  drawerPostSlug?: string | null
  drawerNoteId?: string | null
  activeFilmSlug?: string | null
  lang?: string | null
}): string {
  const params = new URLSearchParams()
  if (opts.lang) params.set("lang", opts.lang)

  let pathname = "/"
  if (opts.activeView === "stream") {
    pathname = getPathForFilterType(opts.activeType)
  } else {
    params.set("view", opts.activeView)
  }

  if (opts.activeTag) params.set("tag", opts.activeTag)
  if (isIsoDateParam(opts.activeDate)) params.set("date", opts.activeDate.trim())
  if (opts.columnMode !== "auto") params.set("cols", opts.columnMode)
  if (opts.searchQuery.trim()) params.set("q", opts.searchQuery.trim())

  if (opts.drawerOpen && opts.drawerMode === "post" && opts.drawerPostSlug) {
    params.set("item", opts.drawerPostSlug)
  } else if (opts.drawerOpen && opts.drawerMode === "note" && opts.drawerNoteId) {
    params.set("note", opts.drawerNoteId)
  }
  if (opts.activeFilmSlug) {
    params.set("film", opts.activeFilmSlug)
  }

  const qs = params.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

export function shouldFetchFeedOnMount(
  ssr: { type: HomeFilterType; tag?: string; date?: string; query: string },
  client: { type: HomeFilterType; tag?: string; date?: string; query: string },
): boolean {
  if (client.type === "note") return false
  const ssrQuery = ssr.query.trim().length >= 2 ? ssr.query.trim() : ""
  const clientQuery = client.query.trim().length >= 2 ? client.query.trim() : ""
  return (
    ssr.type !== client.type ||
    (ssr.tag ?? "") !== (client.tag ?? "") ||
    (ssr.date ?? "") !== (client.date ?? "") ||
    ssrQuery !== clientQuery
  )
}
