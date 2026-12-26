<script lang="ts">
  import { onMount, tick } from "svelte"
  import BentoFeedCard, { type BentoFeedItemData } from "./BentoFeedCard.svelte"
  import ColophonModal from "./ColophonModal.svelte"
  import FilmCinemaModal from "./FilmCinemaModal.svelte"
  import FilterBar from "./FilterBar.svelte"
  import Heatmap from "./Heatmap.svelte"
  import QuickReaderDrawer, {
    type DrawerNoteDetail,
    type DrawerPostDetail,
  } from "./QuickReaderDrawer.svelte"
  import SiteIcon, { type IconName } from "./SiteIcon.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"
  import BackToTop from "./home/BackToTop.svelte"
  import FeaturedStrip from "./home/FeaturedStrip.svelte"
  import FilmCard from "./home/FilmCard.svelte"
  import HomeIntro from "./home/HomeIntro.svelte"
  import HomePlayground from "./home/HomePlayground.svelte"
  import { buildAiFilmCollection, type AiFilmItem } from "../lib/collections/aiFilms"
  import type { PublicActivity } from "../lib/home/activityBuckets"
  import {
    buildHomeUrl,
    isHomeFilterType,
    isIsoDateParam,
    shouldFetchFeedOnMount,
    type HomeColumnMode,
    type HomeFilterType,
    type HomeWorkspaceView,
  } from "../lib/home/homeRoute"
  import { localeToDateLocale, type Locale, type Messages } from "../lib/i18n"
  import type { ContentType } from "../lib/models/content"
  import { sortMemos } from "../lib/notes/listing"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  type WorkspaceView = HomeWorkspaceView
  type FilterType = HomeFilterType
  type ColumnMode = HomeColumnMode

  interface TagData {
    id?: string
    name: string
    slug: string
    count: number
  }

  interface Props {
    initialItems: BentoFeedItemData[]
    initialNextCursor: string | null
    initialTags: TagData[]
    initialTypeCounts: { total: number; byType: Record<ContentType, number> }
    initialPublicNotes: DrawerNoteDetail[]
    initialPublicNotesTotal: number
    initialView?: WorkspaceView
    initialType?: FilterType
    initialTag?: string
    initialDate?: string
    initialQuery?: string
    initialCols?: ColumnMode
    activity: PublicActivity
    releaseLabel: string
    locale: Locale
    messages: Messages
  }

  const {
    initialItems = [],
    initialNextCursor = null,
    initialTags = [],
    initialTypeCounts,
    initialPublicNotes = [],
    initialPublicNotesTotal = 0,
    initialView = "stream",
    initialType = "all",
    initialTag = undefined,
    initialDate = undefined,
    initialQuery = "",
    initialCols = "auto",
    activity,
    releaseLabel,
    locale,
    messages,
  }: Props = $props()

  const SPOTLIGHT_PREF_KEY = "anh_home_spotlight"
  const COLS_PREF_KEY = "anh_home_cols"
  const COLUMN_MODES: readonly ColumnMode[] = ["1", "2", "3", "auto"]
  const COLUMN_ICONS: Record<ColumnMode, IconName> = {
    "1": "cols-1",
    "2": "cols-2",
    "3": "cols-3",
    auto: "cols-auto",
  }

  // Route state: SSR props are the baseline, client changes are overrides (so props stay reactive).
  let viewOverride = $state<WorkspaceView | undefined>(undefined)
  let colsOverride = $state<ColumnMode | undefined>(undefined)
  let typeOverride = $state<FilterType | undefined>(undefined)
  let tagOverride = $state<string | null | undefined>(undefined)
  let dateOverride = $state<string | null | undefined>(undefined)
  let searchOverride = $state<string | undefined>(undefined)
  const activeView = $derived(viewOverride ?? initialView)
  const columnMode = $derived(colsOverride ?? initialCols)
  const activeType = $derived(typeOverride ?? initialType)
  const activeTag = $derived(tagOverride === undefined ? initialTag : (tagOverride ?? undefined))
  const activeDate = $derived(dateOverride === undefined ? initialDate : (dateOverride ?? undefined))
  const searchQuery = $derived(searchOverride ?? initialQuery)

  // Panels and preferences
  let tagsOpen = $state(false)
  let activityOpen = $state(false)
  let spotlightOpen = $state(true)
  let colophonOpen = $state(false)
  let colophonMounted = $state(false)
  let tagSearch = $state("")

  // Feed
  let fetchedItems = $state.raw<BentoFeedItemData[] | null>(null)
  let fetchedNextCursor = $state<string | null | undefined>(undefined)
  const items = $derived(fetchedItems ?? initialItems)
  const nextCursor = $derived(fetchedNextCursor !== undefined ? fetchedNextCursor : initialNextCursor)
  let loading = $state(false)
  let loadingMore = $state(false)
  let loadMoreError = $state(false)
  let feedError = $state<string | null>(null)
  let feedRequestSeq = 0
  let searchTimer: ReturnType<typeof setTimeout> | undefined

  // AI films
  let selectedFilmPlatform = $state<string>("all")
  let activeFilm = $state<AiFilmItem | null>(null)

  // Public notes
  let fetchedPublicNotes = $state.raw<DrawerNoteDetail[] | null>(null)
  let fetchedPublicNotesTotal = $state<number | null>(null)
  let notesLoadedOverride = $state(false)
  const publicNotes = $derived(fetchedPublicNotes ?? initialPublicNotes)
  const publicNotesTotal = $derived(fetchedPublicNotesTotal ?? initialPublicNotesTotal)
  const notesLoaded = $derived(notesLoadedOverride || initialPublicNotes.length > 0)

  // Quick-reader drawer (posts and public notes)
  let drawerOpen = $state(false)
  let drawerMode = $state<"post" | "note" | null>(null)
  let drawerLoading = $state(false)
  let drawerError = $state<string | null>(null)
  let drawerPost = $state<DrawerPostDetail | null>(null)
  let drawerNote = $state<DrawerNoteDetail | null>(null)

  let quoteIndex = $state(0)

  // Layout measurement
  let anchorEl = $state<HTMLDivElement | null>(null)
  let activityPanelEl = $state<HTMLElement | null>(null)
  let sentinelEl = $state<HTMLDivElement | null>(null)
  let feedWidth = $state(1200)

  const columnCount = $derived.by(() => {
    if (columnMode === "1" || feedWidth < 640) return 1
    if (columnMode === "2") return 2
    if (feedWidth < 1000) return 2
    return 3
  })
  const cardLayout = $derived<"list" | "grid">(columnCount === 1 ? "list" : "grid")

  const FALLBACK_QUOTES = [
    {
      text: "Simplicity is about subtracting the obvious and adding the meaningful.",
      author: "John Maeda",
      slug: "",
    },
    {
      text: "Make something small, make it honest, and make it easy for a friend to share.",
      author: "Brian's Notebook",
      slug: "",
    },
    {
      text: "A personal website shouldn't feel like a corporate resume — it's a living desk.",
      author: "Indie Web Notes",
      slug: "",
    },
  ]

  const aiFilms = $derived.by(() => buildAiFilmCollection(items))

  const filmPlatforms = $derived.by(() => {
    const platforms = Array.from(new Set(aiFilms.map((f) => f.platform)))
    return ["all", ...platforms]
  })

  const filteredFilms = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase()
    return aiFilms.filter((film) => {
      if (selectedFilmPlatform !== "all" && film.platform !== selectedFilmPlatform) return false
      if (!q) return true
      return (
        film.title.toLowerCase().includes(q) ||
        (film.creator?.toLowerCase().includes(q) ?? false) ||
        film.platform.toLowerCase().includes(q) ||
        film.sourceDomain.toLowerCase().includes(q) ||
        film.logline.toLowerCase().includes(q) ||
        film.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  })

  const noteDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  })

  const filteredNotes = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase()
    const tagSlug = activeTag?.toLowerCase()
    return sortMemos(
      publicNotes.filter((n) => {
        if (activeDate) {
          const noteDate = noteDateFormatter.format(new Date(n.createdAt))
          if (noteDate !== activeDate) return false
        }
        if (tagSlug) {
          const matchesTag = n.tags.some((t) => t.toLowerCase().replace(/\s+/g, "-") === tagSlug)
          if (!matchesTag) return false
        }
        if (!q) return true
        return (
          n.title.toLowerCase().includes(q) ||
          n.rawContent.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)) ||
          (n.space?.toLowerCase().includes(q) ?? false)
        )
      }),
    )
  })

  function noteToBentoItem(note: DrawerNoteDetail): BentoFeedItemData {
    return {
      id: note.id,
      type: "note",
      slug: note.id,
      title: note.title,
      summary: note.excerpt,
      externalUrl: null,
      publishedAt: note.createdAt,
      tagNames: note.tags,
      excerpt: note.excerpt,
      rawContent: note.rawContent,
      isPinned: note.isPinned,
      space: note.space,
      noteUrl: note.fullUrl,
    }
  }

  const unifiedStreamItems = $derived.by<BentoFeedItemData[]>(() => {
    if (activeType === "note") {
      return filteredNotes.map(noteToBentoItem)
    }
    if (activeType !== "all") {
      return items
    }
    const noteItems = filteredNotes.map(noteToBentoItem)
    return [...items, ...noteItems].sort((a, b) => {
      if (a.type === "note" && a.isPinned && !(b.type === "note" && b.isPinned)) return -1
      if (b.type === "note" && b.isPinned && !(a.type === "note" && a.isPinned)) return 1
      const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : 0
      const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : 0
      return tb - ta
    })
  })

  const mergedTags = $derived.by<TagData[]>(() => {
    const map = new Map<string, TagData>()
    for (const t of initialTags) {
      map.set(t.slug, { ...t })
    }
    for (const note of publicNotes) {
      for (const name of note.tags) {
        const slug = name.toLowerCase().replace(/\s+/g, "-")
        const existing = map.get(slug)
        if (existing) {
          existing.count += 1
        } else {
          map.set(slug, { name, slug, count: 1 })
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  })

  const filteredTags = $derived.by(() => {
    const q = tagSearch.trim().toLowerCase()
    if (!q) return mergedTags
    return mergedTags.filter(
      (t) => t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q),
    )
  })

  const activeTagLabel = $derived(
    activeTag ? (mergedTags.find((t) => t.slug === activeTag)?.name ?? activeTag) : "",
  )

  /** What a visitor can actually read: public posts plus public notes. */
  const totalPublic = $derived(initialTypeCounts.total + publicNotesTotal)
  const typeCounts = $derived<Record<FilterType, number>>({
    all: totalPublic,
    ...initialTypeCounts.byType,
    note: publicNotesTotal,
  })

  const hasFilters = $derived(Boolean(activeTag || activeDate || searchQuery.trim()))
  /** The unfiltered front page: the only place the intro and the featured strip appear. */
  const isFrontPage = $derived(activeView === "stream" && activeType === "all" && !hasFilters)

  const dateLocale = $derived(localeToDateLocale(locale))
  const activeDateLabel = $derived(
    activeDate
      ? new Date(`${activeDate}T00:00:00`).toLocaleDateString(dateLocale, {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : "",
  )

  const TYPE_ICONS: Record<FilterType, IconName> = {
    all: "stream",
    post: "post",
    article: "article",
    image: "image",
    link: "link",
    code: "code",
    video: "video",
    quote: "quote",
    note: "note",
  }

  const pageHead = $derived.by<{ title: string; description: string; icon: IconName }>(() => {
    if (activeView === "films") {
      return {
        title: messages["home.viewFilms"],
        description: messages["home.filmsSubtitle"],
        icon: "film",
      }
    }
    if (activeView === "notes") {
      return {
        title: messages["home.viewNotes"],
        description: messages["home.notesSubtitle"],
        icon: "note",
      }
    }
    if (activeView === "playground") {
      return {
        title: messages["home.playgroundTitle"],
        description: messages["home.playgroundSubtitle"],
        icon: "flask",
      }
    }
    const titles: Record<FilterType, string> = {
      all: messages["nav.feed"],
      post: messages["type.post"],
      article: messages["filter.articles"],
      image: messages["filter.images"],
      link: messages["filter.links"],
      code: messages["filter.code"],
      video: messages["filter.videos"],
      quote: messages["filter.quotes"],
      note: messages["home.viewNotes"],
    }
    const descriptions: Record<FilterType, string> = {
      all: messages["nav.feed.desc"],
      post: messages["home.typeDesc.post"],
      article: messages["home.typeDesc.article"],
      image: messages["home.typeDesc.image"],
      link: messages["nav.links.desc"],
      code: messages["home.typeDesc.code"],
      video: messages["home.typeDesc.video"],
      quote: messages["nav.quotes.desc"],
      note: messages["home.notesSubtitle"],
    }
    return {
      title: titles[activeType],
      description: descriptions[activeType],
      icon: TYPE_ICONS[activeType],
    }
  })

  interface StreamEntry {
    id: string
    item: BentoFeedItemData
  }

  const streamEntries = $derived<StreamEntry[]>(
    unifiedStreamItems.map((item) => ({ id: `${item.type}-${item.id}`, item })),
  )

  const quotePool = $derived.by(() => {
    const dbQuotes = items
      .filter((i) => i.type === "quote")
      .map((i) => ({
        text: i.excerpt || i.summary || i.title,
        author: i.title,
        slug: i.slug,
      }))
    return dbQuotes.length > 0 ? dbQuotes : FALLBACK_QUOTES
  })

  const activeQuote = $derived(quotePool[quoteIndex % quotePool.length] ?? FALLBACK_QUOTES[0]!)
  const featuredFilm = $derived(aiFilms[0] ?? null)

  // Prev/next inside the drawer and the cinema modal
  const currentStreamIndex = $derived.by(() => {
    if (activeView === "notes") {
      return drawerMode === "note" && drawerNote
        ? filteredNotes.findIndex((n) => n.id === drawerNote?.id)
        : -1
    }
    if (drawerMode === "post" && drawerPost) {
      return unifiedStreamItems.findIndex((i) => i.type !== "note" && i.slug === drawerPost?.slug)
    }
    if (drawerMode === "note" && drawerNote) {
      return unifiedStreamItems.findIndex((i) => i.type === "note" && i.id === drawerNote?.id)
    }
    return -1
  })

  const drawerListLength = $derived(
    activeView === "notes" ? filteredNotes.length : unifiedStreamItems.length,
  )
  const drawerHasPrev = $derived(currentStreamIndex > 0)
  const drawerHasNext = $derived(
    currentStreamIndex >= 0 && currentStreamIndex < drawerListLength - 1,
  )

  const currentFilmIndex = $derived(
    activeFilm ? filteredFilms.findIndex((f) => f.slug === activeFilm?.slug) : -1,
  )

  const LOAD_MORE_ROOT_MARGIN_PX = 600
  let scrollLoadRaf: number | null = null

  const canLoadMore = $derived(
    activeView === "stream" && activeType !== "note" && Boolean(nextCursor),
  )

  function isSentinelNearViewport(): boolean {
    if (!canLoadMore || !sentinelEl) return false
    if (loading || loadingMore || loadMoreError) return false
    return sentinelEl.getBoundingClientRect().top <= window.innerHeight + LOAD_MORE_ROOT_MARGIN_PX
  }

  function scheduleLoadMoreCheck() {
    if (scrollLoadRaf !== null || typeof requestAnimationFrame === "undefined") return
    scrollLoadRaf = requestAnimationFrame(() => {
      scrollLoadRaf = null
      if (isSentinelNearViewport()) {
        void loadMore()
      }
    })
  }

  // Infinite scroll against the page itself (the home is a normal scrolling document).
  $effect(() => {
    if (!canLoadMore || !sentinelEl) return
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting && !loadingMore && !loadMoreError && nextCursor) {
            void loadMore()
          }
        },
        { rootMargin: `${LOAD_MORE_ROOT_MARGIN_PX}px` },
      )
      observer.observe(sentinelEl)
      scheduleLoadMoreCheck()
      return () => observer.disconnect()
    }
    scheduleLoadMoreCheck()
  })

  function syncUrl() {
    if (typeof window === "undefined") return
    const currentParams = new URLSearchParams(window.location.search)
    const next = buildHomeUrl({
      activeView,
      activeType,
      activeTag,
      activeDate,
      columnMode,
      searchQuery,
      drawerOpen,
      drawerMode,
      drawerPostSlug: drawerPost?.slug,
      drawerNoteId: drawerNote?.id,
      activeFilmSlug: activeFilm?.slug,
      lang: currentParams.get("lang"),
    })
    window.history.replaceState(null, "", next)
    window.dispatchEvent(new Event("anh:locationchange"))
  }

  function headerHeight(): number {
    const header = document.querySelector<HTMLElement>(".site-header")
    return header ? header.getBoundingClientRect().height : 56
  }

  /**
   * Changing a filter swaps the content above and below the tabs (the intro leaves, a new list
   * arrives). Keep the tabs where the reader's pointer is; if they were pinned to the top, start
   * the new list from its first item instead of somewhere in the middle.
   */
  async function changeInPlace(change: () => void) {
    const anchor = anchorEl
    const before = anchor?.getBoundingClientRect().top
    change()
    if (!anchor || before === undefined) return
    await tick()
    const limit = headerHeight()
    const after = anchor.getBoundingClientRect().top
    const delta = before < limit ? after - limit : after - before
    if (Math.abs(delta) > 1) {
      window.scrollBy({ top: delta, behavior: "instant" as ScrollBehavior })
    }
  }

  function feedParams(): URLSearchParams {
    const params = new URLSearchParams()
    params.set("lang", locale)
    if (activeType !== "all") params.set("type", activeType)
    if (activeTag) params.set("tag", activeTag)
    if (activeDate) params.set("date", activeDate)
    if (searchQuery.trim().length >= 2) params.set("q", searchQuery.trim())
    return params
  }

  async function loadFeed(reset = true) {
    const seq = ++feedRequestSeq
    if (reset) {
      loading = true
      fetchedNextCursor = null
    }
    feedError = null
    loadMoreError = false

    try {
      const res = await fetch(`/api/feed.json?${feedParams()}`)
      if (!res.ok) throw new Error("Feed load failed")
      const data = (await res.json()) as { items: BentoFeedItemData[]; nextCursor: string | null }
      if (seq !== feedRequestSeq) return
      fetchedItems = data.items
      fetchedNextCursor = data.nextCursor
    } catch {
      if (seq !== feedRequestSeq) return
      feedError = messages["feed.loadError"]
    } finally {
      if (seq === feedRequestSeq) {
        loading = false
        await tick()
        scheduleLoadMoreCheck()
      }
    }
  }

  async function loadMore(options: { manual?: boolean } = {}) {
    if (loadingMore || !nextCursor) return
    if (!options.manual && loadMoreError) return
    const seq = feedRequestSeq
    loadingMore = true
    loadMoreError = false

    const params = feedParams()
    params.set("cursor", nextCursor)

    try {
      const res = await fetch(`/api/feed.json?${params}`)
      if (!res.ok) throw new Error("Feed load more failed")
      const data = (await res.json()) as { items: BentoFeedItemData[]; nextCursor: string | null }
      if (seq !== feedRequestSeq) return
      const seen = new Set(items.map((item) => item.id))
      const rawItems = Array.isArray(data.items) ? data.items : []
      const incoming = rawItems.filter((item) => !seen.has(item.id))
      fetchedItems = [...items, ...incoming]
      fetchedNextCursor = rawItems.length === 0 || incoming.length === 0 ? null : data.nextCursor
    } catch {
      if (seq !== feedRequestSeq) return
      loadMoreError = true
    } finally {
      if (seq === feedRequestSeq) {
        loadingMore = false
        if (!loadMoreError && nextCursor) {
          await tick()
          if (isSentinelNearViewport()) {
            void loadMore()
          }
        }
      }
    }
  }

  async function ensurePublicNotesLoaded() {
    if (notesLoaded) return
    try {
      const res = await fetch("/api/public-notes.json")
      if (!res.ok) return
      const data = (await res.json()) as { notes: DrawerNoteDetail[]; total: number }
      fetchedPublicNotes = data.notes
      fetchedPublicNotesTotal = data.total
      notesLoadedOverride = true
    } catch {
      // The notes tab simply stays empty; the rest of the page still works.
    }
  }

  async function openPostDrawerBySlug(slug: string) {
    drawerMode = "post"
    drawerOpen = true
    drawerLoading = true
    drawerError = null
    drawerNote = null

    try {
      const res = await fetch(`/api/post/${encodeURIComponent(slug)}.json?lang=${locale}`)
      if (!res.ok) throw new Error("Not found")
      drawerPost = (await res.json()) as DrawerPostDetail
      syncUrl()
    } catch {
      drawerError = messages["home.itemNotFound"]
      drawerPost = null
    } finally {
      drawerLoading = false
    }
  }

  function openUnifiedItem(item: BentoFeedItemData) {
    if (item.type === "note") {
      const matched = publicNotes.find((n) => n.id === item.id)
      if (matched) {
        openNoteDrawer(matched)
        return
      }
    }
    void openPostDrawerBySlug(item.slug)
  }

  function openNoteDrawer(note: DrawerNoteDetail) {
    drawerMode = "note"
    drawerNote = note
    drawerPost = null
    drawerError = null
    drawerLoading = false
    drawerOpen = true
    syncUrl()
  }

  function closeDrawer() {
    drawerOpen = false
    drawerMode = null
    drawerPost = null
    drawerNote = null
    syncUrl()
  }

  function openFilmModal(film: AiFilmItem) {
    activeFilm = film
    syncUrl()
  }

  function closeFilmModal() {
    activeFilm = null
    syncUrl()
  }

  function switchView(view: WorkspaceView) {
    void changeInPlace(() => {
      viewOverride = view
    })
    if (view === "notes") {
      void ensurePublicNotesLoaded()
    }
    syncUrl()
  }

  function onTypeChange(type: FilterType) {
    void changeInPlace(() => {
      viewOverride = "stream"
      typeOverride = type
    })
    syncUrl()
    if (type === "note") {
      feedRequestSeq++
      loading = false
      void ensurePublicNotesLoaded()
      return
    }
    void loadFeed(true)
  }

  function reloadForFilters() {
    syncUrl()
    if (activeType !== "note") {
      void loadFeed(true)
    }
  }

  function onTagClick(slug: string) {
    void changeInPlace(() => {
      viewOverride = "stream"
      tagOverride = activeTag === slug ? null : slug
    })
    reloadForFilters()
  }

  function onHeatmapDateSelect(date: string) {
    void changeInPlace(() => {
      viewOverride = "stream"
      dateOverride = activeDate === date ? null : date
      typeOverride = "all"
      tagOverride = null
    })
    syncUrl()
    void loadFeed(true)
  }

  function clearFilter(which: "tag" | "date" | "query" | "all") {
    if (searchTimer) clearTimeout(searchTimer)
    void changeInPlace(() => {
      if (which === "tag" || which === "all") tagOverride = null
      if (which === "date" || which === "all") dateOverride = null
      if (which === "query" || which === "all") searchOverride = ""
    })
    reloadForFilters()
  }

  /** Typing filters notes and films at once; the server feed follows after a short pause. */
  function onSearchInput(value: string) {
    void changeInPlace(() => {
      searchOverride = value
    })
    syncUrl()
    if (searchTimer) clearTimeout(searchTimer)
    if (activeView !== "stream" || activeType === "note") return
    searchTimer = setTimeout(() => {
      void loadFeed(true)
    }, 280)
  }

  function setColumns(cols: ColumnMode) {
    colsOverride = cols
    try {
      localStorage.setItem(COLS_PREF_KEY, cols)
    } catch {
      // Private mode: the choice still applies to this visit.
    }
    syncUrl()
  }

  function setSpotlight(open: boolean) {
    spotlightOpen = open
    try {
      localStorage.setItem(SPOTLIGHT_PREF_KEY, open ? "1" : "0")
    } catch {
      // Private mode: the choice still applies to this visit.
    }
  }

  async function showActivity() {
    activityOpen = true
    await tick()
    activityPanelEl?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    })
  }

  async function openColophon() {
    colophonMounted = true
    await tick()
    colophonOpen = true
  }

  function openCommandPanel() {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("anh:open-command-panel"))
    }
  }

  function shuffleQuote() {
    if (quotePool.length <= 1) return
    quoteIndex = (quoteIndex + 1) % quotePool.length
  }

  function rollRandomGem() {
    const pool: Array<
      { kind: "item"; item: BentoFeedItemData } | { kind: "film"; film: AiFilmItem }
    > = [
      ...items.map((item) => ({ kind: "item" as const, item })),
      ...publicNotes.map((n) => ({ kind: "item" as const, item: noteToBentoItem(n) })),
      ...aiFilms.map((film) => ({ kind: "film" as const, film })),
    ]
    if (pool.length === 0) return
    const pick = pool[Math.floor(Math.random() * pool.length)]
    if (!pick) return
    if (pick.kind === "item") {
      openUnifiedItem(pick.item)
    } else {
      openFilmModal(pick.film)
    }
  }

  async function shareCurrentView() {
    syncUrl()
    const ok = await copyToClipboard(window.location.href)
    if (ok) toast.success(messages["toast.copiedPageLink"])
  }

  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    })
  }

  function handleDrawerPrev() {
    if (currentStreamIndex <= 0) return
    if (activeView === "notes") {
      const prev = filteredNotes[currentStreamIndex - 1]
      if (prev) openNoteDrawer(prev)
      return
    }
    const prev = unifiedStreamItems[currentStreamIndex - 1]
    if (prev) openUnifiedItem(prev)
  }

  function handleDrawerNext() {
    if (currentStreamIndex < 0) return
    if (activeView === "notes") {
      const next = filteredNotes[currentStreamIndex + 1]
      if (next) openNoteDrawer(next)
      return
    }
    const next = unifiedStreamItems[currentStreamIndex + 1]
    if (next) openUnifiedItem(next)
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const target = e.target as HTMLElement | null
    const isEditing =
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    if (isEditing) return

    if (e.key === "[") {
      e.preventDefault()
      tagsOpen = !tagsOpen
    } else if (e.key === "1") {
      setColumns("1")
    } else if (e.key === "2") {
      setColumns("2")
    } else if (e.key === "3") {
      setColumns("3")
    } else if (e.key.toLowerCase() === "a") {
      setColumns("auto")
    } else if (e.key.toLowerCase() === "r" && !drawerOpen && !activeFilm && !colophonOpen) {
      e.preventDefault()
      rollRandomGem()
    } else if (e.key === "/") {
      e.preventDefault()
      openCommandPanel()
    }
  }

  const todayIsoDate = new Date().toISOString().slice(0, 10)

  onMount(() => {
    const params = new URLSearchParams(window.location.search)

    // Preferences live in localStorage; an explicit ?cols= in the address wins.
    const colsParam = params.get("cols") as ColumnMode | null
    if (colsParam && COLUMN_MODES.includes(colsParam)) {
      colsOverride = colsParam
    } else if (initialCols === "auto") {
      try {
        const saved = localStorage.getItem(COLS_PREF_KEY) as ColumnMode | null
        if (saved && COLUMN_MODES.includes(saved)) {
          colsOverride = saved
        }
      } catch {
        // ignore
      }
    }
    try {
      if (localStorage.getItem(SPOTLIGHT_PREF_KEY) === "0") spotlightOpen = false
    } catch {
      // ignore
    }

    const viewParam = params.get("view") as WorkspaceView | null
    if (viewParam && ["stream", "films", "notes", "playground"].includes(viewParam)) {
      viewOverride = viewParam
    }

    const typeParam = params.get("type")
    if (isHomeFilterType(typeParam) && initialType === "all") {
      typeOverride = typeParam
    }

    const tagParam = params.get("tag")?.trim()
    if (tagParam) tagOverride = tagParam

    const dateParam = params.get("date")?.trim()
    if (isIsoDateParam(dateParam)) dateOverride = dateParam

    const qParam = params.get("q")
    if (qParam !== null) searchOverride = qParam

    // Normalize legacy /?type=xxx URLs to /xxx segments without a reload
    if (
      window.location.pathname === "/" &&
      typeParam !== null &&
      activeView === "stream" &&
      !params.has("item") &&
      !params.has("note") &&
      !params.has("film")
    ) {
      syncUrl()
    }

    // Reload the feed only if the address differs from what the server rendered
    if (
      shouldFetchFeedOnMount(
        { type: initialType, tag: initialTag, date: initialDate, query: initialQuery },
        { type: activeType, tag: activeTag, date: activeDate, query: searchQuery },
      )
    ) {
      void loadFeed(true)
    }

    // Deep-link overlays (?item=, ?film=, ?note=)
    const itemParam = params.get("item")
    const filmParam = params.get("film")
    const noteParam = params.get("note")

    if (itemParam) {
      void openPostDrawerBySlug(itemParam)
    } else if (filmParam) {
      const matchedFilm = aiFilms.find((f) => f.slug === filmParam)
      if (matchedFilm) {
        activeFilm = matchedFilm
      }
    } else if (noteParam) {
      const found = publicNotes.find((n) => n.id === noteParam)
      if (found) {
        openNoteDrawer(found)
      } else {
        void ensurePublicNotesLoaded().then(() => {
          const loaded = publicNotes.find((n) => n.id === noteParam)
          if (loaded) openNoteDrawer(loaded)
        })
      }
    }

    return () => {
      if (searchTimer) clearTimeout(searchTimer)
      if (scrollLoadRaf !== null && typeof cancelAnimationFrame !== "undefined") {
        cancelAnimationFrame(scrollLoadRaf)
        scrollLoadRaf = null
      }
    }
  })
</script>

<svelte:window onkeydown={handleWindowKeydown} onscroll={scheduleLoadMoreCheck} />

{#snippet skeletonCards(count: number)}
  <div class="skeleton-grid" data-cols={columnCount} aria-hidden="true">
    {#each Array.from({ length: count }) as _, i (i)}
      <div class="skeleton-card">
        <div class="skeleton" style="width: 34%; height: 12px;"></div>
        <div class="skeleton" style="width: 82%; height: 18px;"></div>
        <div class="skeleton" style="width: 100%; height: 12px;"></div>
        <div class="skeleton" style="width: 64%; height: 12px;"></div>
      </div>
    {/each}
  </div>
{/snippet}

<div class="home">
  {#if isFrontPage}
    <HomeIntro
      {totalPublic}
      {activity}
      {onTypeChange}
      onViewChange={switchView}
      onRandom={rollRandomGem}
      onShowActivity={showActivity}
      {locale}
      {messages}
    />

    {#if spotlightOpen}
      <FeaturedStrip
        film={featuredFilm}
        filmsCount={aiFilms.length}
        quote={activeQuote}
        canShuffle={quotePool.length > 1}
        onWatchFilm={openFilmModal}
        onOpenFilms={() => switchView("films")}
        onShuffleQuote={shuffleQuote}
        onRandom={rollRandomGem}
        onOpenPlayground={() => switchView("playground")}
        onHide={() => setSpotlight(false)}
        {messages}
      />
    {/if}
  {:else}
    <header class="page-head">
      <div class="page-head__text">
        <h1 class="page-head__title">
          <span class="page-head__icon" aria-hidden="true">
            <SiteIcon name={pageHead.icon} size={20} />
          </span>
          {pageHead.title}
        </h1>
        <p class="page-head__desc">{pageHead.description}</p>
      </div>
      <button type="button" class="site-btn site-btn--sm" onclick={shareCurrentView}>
        <SiteIcon name="share" size={15} />
        {messages["home.shareView"]}
      </button>
    </header>
  {/if}

  <!-- Zero-height marker: where the stream starts, used to keep the tabs steady across filter changes. -->
  <div bind:this={anchorEl} class="stream-anchor" aria-hidden="true"></div>

  <div class="stream-nav">
    <FilterBar
      {activeView}
      {activeType}
      counts={typeCounts}
      filmsCount={aiFilms.length}
      {onTypeChange}
      onViewChange={switchView}
      {messages}
    />
  </div>

  {#if activeView !== "playground"}
    <div class="stream-tools">
      <label class="stream-search">
        <SiteIcon name="search" size={17} />
        <span class="sr-only">{messages["home.searchPlaceholder"]}</span>
        <input
          type="search"
          enterkeyhint="search"
          autocomplete="off"
          spellcheck="false"
          placeholder={messages["home.searchPlaceholder"]}
          value={searchQuery}
          oninput={(e) => onSearchInput(e.currentTarget.value)}
        />
      </label>

      <div class="stream-tools__actions">
        {#if activeView === "films"}
          <div class="segmented" role="group" aria-label={messages["home.viewFilms"]}>
            {#each filmPlatforms as platform (platform)}
              <button
                type="button"
                class="segmented__btn"
                aria-pressed={selectedFilmPlatform === platform}
                onclick={() => (selectedFilmPlatform = platform)}
              >
                {platform === "all" ? messages["home.allModels"] : platform}
              </button>
            {/each}
          </div>
        {:else}
          <button
            type="button"
            class="site-btn site-btn--sm"
            aria-expanded={tagsOpen}
            aria-controls="home-tags-panel"
            onclick={() => (tagsOpen = !tagsOpen)}
          >
            <SiteIcon name="tag" size={15} />
            {messages["nav.tags"]}
            <span class="tool-count">{mergedTags.length}</span>
          </button>
          <button
            type="button"
            class="site-btn site-btn--sm"
            aria-expanded={activityOpen}
            aria-controls="home-activity-panel"
            onclick={() => (activityOpen = !activityOpen)}
          >
            <SiteIcon name="calendar" size={15} />
            {messages["home.calendar"]}
          </button>
        {/if}

        <div class="segmented segmented--icons" role="group" aria-label={messages["home.colsLabel"]}>
          {#each COLUMN_MODES as mode (mode)}
            {@const label = `${messages["home.colsLabel"]}: ${mode === "auto" ? messages["home.colsAuto"] : mode}`}
            <button
              type="button"
              class="segmented__btn"
              aria-pressed={columnMode === mode}
              aria-label={label}
              title={`${label} (${mode === "auto" ? "A" : mode})`}
              onclick={() => setColumns(mode)}
            >
              <SiteIcon name={COLUMN_ICONS[mode]} size={17} />
            </button>
          {/each}
        </div>
      </div>
    </div>
  {/if}

  {#if tagsOpen && activeView !== "films" && activeView !== "playground"}
    <section id="home-tags-panel" class="panel" aria-label={messages["nav.tags"]}>
      <div class="panel__head">
        <h2 class="panel__title">{messages["nav.tags"]}</h2>
        {#if mergedTags.length > 8}
          <input
            type="search"
            class="panel__search"
            placeholder={messages["home.filterTags"]}
            aria-label={messages["home.filterTags"]}
            bind:value={tagSearch}
          />
        {/if}
        <a class="panel__link" href="/tags">
          {messages["home.allTags"]}
          <SiteIcon name="arrow-right" size={14} />
        </a>
        <button
          type="button"
          class="site-icon-btn"
          aria-label={messages["home.closeDrawer"]}
          title={messages["home.closeDrawer"]}
          onclick={() => (tagsOpen = false)}
        >
          <SiteIcon name="close" size={17} />
        </button>
      </div>
      {#if mergedTags.length === 0}
        <p class="panel__empty">{messages["home.noTagsYet"]}</p>
      {:else if filteredTags.length === 0}
        <p class="panel__empty">{messages["home.noMatchingTags"]}</p>
      {:else}
        <ul class="tag-cloud">
          {#each filteredTags as tag (tag.slug)}
            <li>
              <button
                type="button"
                class="tag-chip"
                aria-pressed={activeTag === tag.slug}
                onclick={() => onTagClick(tag.slug)}
              >
                <span>#{tag.name}</span>
                <span class="tag-chip__count">{tag.count}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if activityOpen && activeView !== "films" && activeView !== "playground"}
    <section
      id="home-activity-panel"
      class="panel"
      aria-label={messages["heatmap.activity"]}
      bind:this={activityPanelEl}
    >
      <div class="panel__head">
        <h2 class="panel__title">{messages["heatmap.activity"]}</h2>
        <span class="panel__hint">{messages["home.calendarHint"]}</span>
        <a class="panel__link" href={`/daily/${todayIsoDate}`}>
          {messages["nav.todayArchive"]}
          <SiteIcon name="arrow-right" size={14} />
        </a>
        <button
          type="button"
          class="site-icon-btn"
          aria-label={messages["home.closeDrawer"]}
          title={messages["home.closeDrawer"]}
          onclick={() => (activityOpen = false)}
        >
          <SiteIcon name="close" size={17} />
        </button>
      </div>
      <Heatmap embedded={true} onDateSelect={onHeatmapDateSelect} {locale} {messages} />
    </section>
  {/if}

  {#if hasFilters && activeView !== "playground"}
    <div class="active-filters" aria-live="polite">
      <span class="active-filters__label">{messages["feed.filteringBy"]}</span>
      {#if activeTag}
        <button type="button" class="filter-pill" onclick={() => clearFilter("tag")}>
          <span class="filter-pill__text">#{activeTagLabel}</span>
          <SiteIcon name="close" size={14} />
          <span class="sr-only">{messages["feed.clear"]}</span>
        </button>
      {/if}
      {#if activeDate}
        <button type="button" class="filter-pill" onclick={() => clearFilter("date")}>
          <SiteIcon name="calendar" size={14} />
          <span class="filter-pill__text">{activeDateLabel}</span>
          <SiteIcon name="close" size={14} />
          <span class="sr-only">{messages["feed.clear"]}</span>
        </button>
      {/if}
      {#if searchQuery.trim()}
        <button type="button" class="filter-pill" onclick={() => clearFilter("query")}>
          <span class="filter-pill__text">“{searchQuery.trim()}”</span>
          <SiteIcon name="close" size={14} />
          <span class="sr-only">{messages["feed.clear"]}</span>
        </button>
      {/if}
      <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={() => clearFilter("all")}>
        {messages["home.clearAll"]}
      </button>
    </div>
  {/if}

  {#if isFrontPage && !spotlightOpen}
    <div class="spotlight-restore">
      <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={() => setSpotlight(true)}>
        <SiteIcon name="eye" size={15} />
        {messages["home.spotlightShow"]}
      </button>
    </div>
  {/if}

  <div class="stream" bind:clientWidth={feedWidth} data-layout={cardLayout}>
    {#if activeView === "stream"}
      {#if loading}
        <p class="sr-only" role="status">{messages["home.loadingItem"]}</p>
        {@render skeletonCards(6)}
      {:else if feedError}
        <div class="state" role="alert">
          <span class="state__icon"><SiteIcon name="refresh" size={22} /></span>
          <h2 class="state__title">{feedError}</h2>
          <div class="state__actions">
            <button type="button" class="site-btn site-btn--solid" onclick={() => void loadFeed(true)}>
              {messages["feed.retry"]}
            </button>
          </div>
        </div>
      {:else if streamEntries.length === 0}
        <div class="state">
          <span class="state__icon"><SiteIcon name="inbox" size={22} /></span>
          {#if hasFilters}
            <h2 class="state__title">{messages["home.emptyFilteredTitle"]}</h2>
            <p class="state__body">{messages["home.emptyFilteredBody"]}</p>
            <div class="state__actions">
              <button type="button" class="site-btn site-btn--solid" onclick={() => clearFilter("all")}>
                {messages["home.clearAll"]}
              </button>
              {#if activeType !== "all"}
                <button type="button" class="site-btn" onclick={() => onTypeChange("all")}>
                  {messages["home.browseAll"]}
                </button>
              {/if}
            </div>
          {:else if activeType !== "all"}
            <h2 class="state__title">{messages["home.emptyTypeTitle"]}</h2>
            <p class="state__body">
              {activeType === "note" ? messages["home.notesEmpty"] : messages["home.emptyTypeBody"]}
            </p>
            <div class="state__actions">
              <button type="button" class="site-btn site-btn--solid" onclick={() => onTypeChange("all")}>
                {messages["home.browseAll"]}
              </button>
            </div>
          {:else}
            <h2 class="state__title">{messages["home.emptyAllTitle"]}</h2>
            <p class="state__body">{messages["home.emptyAllBody"]}</p>
            <div class="state__actions">
              <a class="site-btn site-btn--solid" href="/about">{messages["nav.about"]}</a>
              <a class="site-btn" href="/rss.xml">
                <SiteIcon name="rss" size={16} />
                RSS
              </a>
            </div>
          {/if}
        </div>
      {:else}
        <VirtualWindow
          items={streamEntries}
          getKey={(entry) => entry.id}
          layout="masonry"
          {columnCount}
          estimateSize={220}
          gap={16}
          class="home-masonry"
          columnClass="home-masonry__col"
        >
          {#snippet item(entry)}
            <BentoFeedCard
              item={entry.item}
              layout={cardLayout}
              onOpenItem={openUnifiedItem}
              {onTagClick}
              {activeTag}
              {locale}
              {messages}
            />
          {/snippet}
        </VirtualWindow>

        {#if canLoadMore}
          <div class="sentinel" bind:this={sentinelEl}></div>
          {#if loadingMore}
            <p class="sr-only" role="status">{messages["home.loadingItem"]}</p>
            <div class="load-more">{@render skeletonCards(columnCount)}</div>
          {:else if loadMoreError}
            <div class="feed-end" role="alert">
              <p class="feed-end__text">{messages["feed.loadError"]}</p>
              <button
                type="button"
                class="site-btn site-btn--solid site-btn--sm"
                onclick={() => void loadMore({ manual: true })}
              >
                <SiteIcon name="refresh" size={15} />
                {messages["feed.retry"]}
              </button>
            </div>
          {/if}
        {:else}
          <div class="feed-end">
            <p class="feed-end__text">
              {messages["home.endOfFeed"].replace("{count}", String(streamEntries.length))}
            </p>
            <div class="feed-end__actions">
              {#if streamEntries.length > 6}
                <button type="button" class="site-btn site-btn--sm" onclick={scrollToTop}>
                  <SiteIcon name="arrow-up" size={15} />
                  {messages["home.backToTop"]}
                </button>
              {/if}
              <button type="button" class="site-btn site-btn--surprise site-btn--sm" onclick={rollRandomGem}>
                <SiteIcon name="dice" size={15} />
                <span>{messages["home.surpriseMe"]}</span>
                <kbd class="site-btn__kbd" aria-hidden="true">R</kbd>
              </button>
              <a class="site-btn site-btn--quiet site-btn--sm" href="/rss.xml" title={messages["home.feedHint"]}>
                <SiteIcon name="rss" size={15} />
                RSS
              </a>
            </div>
          </div>
        {/if}
      {/if}
    {:else if activeView === "films"}
      {#if filteredFilms.length === 0}
        <div class="state">
          <span class="state__icon"><SiteIcon name="film" size={22} /></span>
          <h2 class="state__title">{messages["home.emptyFilteredTitle"]}</h2>
          <p class="state__body">{messages["home.emptyFilteredBody"]}</p>
          <div class="state__actions">
            <button
              type="button"
              class="site-btn site-btn--solid"
              onclick={() => {
                selectedFilmPlatform = "all"
                clearFilter("all")
              }}
            >
              {messages["home.clearAll"]}
            </button>
          </div>
        </div>
      {:else}
        <VirtualWindow
          items={filteredFilms}
          getKey={(film) => film.id}
          layout="masonry"
          {columnCount}
          estimateSize={320}
          gap={16}
          class="home-masonry"
          columnClass="home-masonry__col"
        >
          {#snippet item(film)}
            <FilmCard {film} onWatch={openFilmModal} {messages} />
          {/snippet}
        </VirtualWindow>
      {/if}
    {:else if activeView === "notes"}
      {#if filteredNotes.length === 0}
        <div class="state">
          <span class="state__icon"><SiteIcon name="note" size={22} /></span>
          <h2 class="state__title">
            {hasFilters ? messages["home.emptyFilteredTitle"] : messages["home.emptyTypeTitle"]}
          </h2>
          <p class="state__body">
            {hasFilters ? messages["home.emptyFilteredBody"] : messages["home.notesEmpty"]}
          </p>
          <div class="state__actions">
            {#if hasFilters}
              <button type="button" class="site-btn site-btn--solid" onclick={() => clearFilter("all")}>
                {messages["home.clearAll"]}
              </button>
            {/if}
            <button type="button" class="site-btn" onclick={() => onTypeChange("all")}>
              {messages["home.browseAll"]}
            </button>
          </div>
        </div>
      {:else}
        <VirtualWindow
          items={filteredNotes}
          getKey={(note) => note.id}
          layout="masonry"
          {columnCount}
          estimateSize={220}
          gap={16}
          class="home-masonry"
          columnClass="home-masonry__col"
        >
          {#snippet item(note)}
            <BentoFeedCard
              item={noteToBentoItem(note)}
              layout={cardLayout}
              onOpenItem={openUnifiedItem}
              {onTagClick}
              {activeTag}
              {locale}
              {messages}
            />
          {/snippet}
        </VirtualWindow>
      {/if}
    {:else}
      <HomePlayground
        quote={activeQuote}
        canShuffle={quotePool.length > 1}
        onShuffleQuote={shuffleQuote}
        onRandom={rollRandomGem}
        onOpenFilms={() => switchView("films")}
        {messages}
      />
    {/if}
  </div>

  <div class="home-foot">
    <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={shareCurrentView}>
      <SiteIcon name="share" size={15} />
      {messages["home.shareView"]}
    </button>
    <button type="button" class="site-btn site-btn--quiet site-btn--sm" onclick={openColophon}>
      <SiteIcon name="keyboard" size={15} />
      {messages["home.colophon"]}
    </button>
  </div>
</div>

<BackToTop label={messages["home.backToTop"]} />

<QuickReaderDrawer
  open={drawerOpen}
  mode={drawerMode}
  loading={drawerLoading}
  error={drawerError}
  postDetail={drawerPost}
  noteDetail={drawerNote}
  hasPrev={drawerHasPrev}
  hasNext={drawerHasNext}
  onPrev={handleDrawerPrev}
  onNext={handleDrawerNext}
  onClose={closeDrawer}
  {onTagClick}
  {locale}
  {messages}
/>

<FilmCinemaModal
  film={activeFilm}
  hasPrev={currentFilmIndex > 0}
  hasNext={currentFilmIndex >= 0 && currentFilmIndex < filteredFilms.length - 1}
  onPrev={() => {
    if (currentFilmIndex > 0) openFilmModal(filteredFilms[currentFilmIndex - 1]!)
  }}
  onNext={() => {
    if (currentFilmIndex >= 0 && currentFilmIndex < filteredFilms.length - 1) {
      openFilmModal(filteredFilms[currentFilmIndex + 1]!)
    }
  }}
  onClose={closeFilmModal}
  {messages}
/>

<!-- Mounted on first use: the modal carries its own <h1>, which must not sit in the page outline. -->
{#if colophonMounted}
<ColophonModal
  open={colophonOpen}
  {releaseLabel}
  totalPosts={initialTypeCounts.total}
  totalFilms={aiFilms.length}
  totalNotes={publicNotesTotal}
  onClose={() => (colophonOpen = false)}
  {messages}
/>
{/if}

<style>
  .home {
    width: 100%;
    max-width: calc(var(--page-width) + 2 * var(--page-gutter));
    margin: 0 auto;
    padding: 0 var(--page-gutter) 40px;
  }

  /* ── Heading for a filtered or special view (the front page uses the intro instead) ── */
  .page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px 32px;
    padding: clamp(28px, 5vw, 52px) 0 clamp(20px, 3vw, 28px);
  }

  .page-head__text {
    min-width: 0;
    max-width: 44rem;
  }

  .page-head__title {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0;
    font-family: var(--font-family-serif);
    font-size: clamp(1.85rem, 1.35rem + 1.8vw, 2.5rem);
    font-weight: 500;
    line-height: 1.1;
    letter-spacing: -0.025em;
  }

  .page-head__icon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 38px;
    height: 38px;
    border-radius: 9px;
    background: var(--color-surface);
    color: var(--color-tertiary);
    box-shadow: var(--ring-card), var(--shadow-card);
  }

  .page-head__desc {
    margin: 10px 0 0;
    color: var(--color-secondary);
    font-size: 1.02rem;
    line-height: 1.55;
    text-wrap: pretty;
  }

  .stream-anchor {
    height: 0;
  }

  /* ── Tabs stay reachable while the stream scrolls ── */
  .stream-nav {
    position: sticky;
    top: var(--site-header-height);
    z-index: 20;
    padding: 10px 0;
    border-top: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
    background: color-mix(in srgb, var(--color-neutral) 90%, transparent);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    /* Paint the band edge to edge without leaving the page column. */
    box-shadow: 0 0 0 100vmax color-mix(in srgb, var(--color-neutral) 90%, transparent);
    clip-path: inset(0 -100vmax);
  }

  .stream-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    padding: 14px 0 18px;
  }

  .stream-search {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1 1 260px;
    min-width: 0;
    max-width: 420px;
    margin: 0;
    color: var(--color-secondary);
    font-size: inherit;
    letter-spacing: 0;
    text-transform: none;
  }

  .stream-search :global(svg) {
    position: absolute;
    left: 12px;
    pointer-events: none;
  }

  .stream-search input {
    width: 100%;
    height: 38px;
    padding: 0 12px 0 36px;
    border: 0;
    border-radius: 7px;
    background: var(--color-surface);
    box-shadow: var(--ring-card), var(--shadow-card);
    color: var(--color-primary);
    font-size: 0.9rem;
  }

  .stream-search input::placeholder {
    color: var(--color-secondary);
    opacity: 0.85;
  }

  .stream-search input:focus-visible {
    box-shadow:
      0 0 0 1px var(--color-tertiary),
      0 0 0 3px color-mix(in oklab, var(--color-tertiary) 18%, transparent);
  }

  .stream-tools__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }

  .tool-count {
    color: var(--color-secondary);
    font-family: var(--font-family-mono);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
  }

  /* Segmented control: crisp editorial corners. */
  .segmented {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border-radius: 8px;
    background: var(--color-surface-active);
  }

  .segmented__btn {
    display: inline-grid;
    place-items: center;
    min-width: 32px;
    min-height: 30px;
    padding: 0 11px;
    border-radius: 5px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.83rem;
    font-weight: 500;
    opacity: 1;
  }

  .segmented--icons .segmented__btn {
    padding: 0;
  }

  .segmented__btn[aria-pressed="true"] {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-card);
  }

  @media (hover: hover) and (pointer: fine) {
    .segmented__btn:not([aria-pressed="true"]):hover {
      color: var(--color-primary);
    }
  }

  /* ── Panels (tags, calendar): open under the tools, pushed content instead of floating ── */
  .panel {
    margin-bottom: 16px;
    padding: 14px 18px 18px;
    border-radius: 10px;
    background: var(--color-surface);
    box-shadow: var(--ring-card), var(--shadow-card);
    animation: panel-in 180ms var(--ease-out) backwards;
  }

  @keyframes panel-in {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  .panel__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    min-height: 40px;
    margin-bottom: 10px;
  }

  .panel__title {
    margin: 0;
    font-size: 0.96rem;
    font-weight: 620;
    letter-spacing: -0.01em;
  }

  .panel__hint {
    color: var(--color-secondary);
    font-size: 0.85rem;
  }

  .panel__search {
    flex: 1 1 180px;
    max-width: 260px;
    height: 34px;
    padding: 0 11px;
    border: 0;
    border-radius: 7px;
    background: var(--color-neutral);
    font-size: 0.86rem;
  }

  .panel__link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    padding: 8px 0;
    color: var(--color-secondary);
    font-size: 0.85rem;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
  }

  @media (hover: hover) and (pointer: fine) {
    .panel__link:hover {
      color: var(--color-tertiary);
    }
  }

  .panel__head .site-icon-btn {
    margin-right: -8px;
  }

  .panel__empty {
    margin: 4px 0 0;
    color: var(--color-secondary);
    font-size: 0.92rem;
  }

  .tag-cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    max-height: 264px;
    margin: 0;
    padding: 2px;
    overflow-y: auto;
    list-style: none;
  }

  .tag-chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 32px;
    padding: 0 10px;
    border-radius: 6px;
    background: var(--color-neutral);
    color: var(--color-primary);
    box-shadow: var(--ring-card);
    font-size: 0.84rem;
    font-weight: 450;
    opacity: 1;
    transform: none;
  }

  .tag-chip:active {
    transform: none;
  }

  .tag-chip__count {
    color: var(--color-secondary);
    font-family: var(--font-family-mono);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
  }

  @media (hover: hover) and (pointer: fine) {
    .tag-chip:hover {
      background: var(--color-surface-active);
    }
  }

  .tag-chip[aria-pressed="true"] {
    background: var(--color-primary);
    color: var(--color-on-primary);
    box-shadow: none;
    font-weight: 600;
  }

  .tag-chip[aria-pressed="true"] .tag-chip__count {
    color: var(--color-on-primary);
    opacity: 0.72;
  }

  /* ── Active filters ── */
  .active-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 16px;
  }

  .active-filters__label {
    color: var(--color-secondary);
    font-size: 0.86rem;
  }

  .filter-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    min-height: 32px;
    padding: 0 8px 0 10px;
    border-radius: 6px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--color-tertiary) 24%, transparent);
    font-size: 0.84rem;
    font-weight: 550;
    opacity: 1;
  }

  .filter-pill__text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .spotlight-restore {
    display: flex;
    justify-content: flex-end;
    margin: -8px 0 8px;
  }

  /* ── Stream ── */
  .stream {
    min-height: 40vh;
  }

  .stream[data-layout="list"] :global(.home-masonry),
  .stream[data-layout="list"] .skeleton-grid,
  .stream[data-layout="list"] .feed-end,
  .stream[data-layout="list"] .load-more {
    max-width: 760px;
    margin-left: auto;
    margin-right: auto;
  }

  /* Before hydration the server cannot know the width: on phones stack the columns
     instead of flashing three squeezed ones. */
  @media (max-width: 639px) {
    .stream :global(.home-masonry) {
      flex-direction: column;
    }

    .stream :global(.home-masonry__col) {
      flex: none;
      width: 100%;
    }
  }

  .skeleton-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }

  .skeleton-grid[data-cols="2"] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .skeleton-grid[data-cols="1"] {
    grid-template-columns: minmax(0, 1fr);
  }

  .skeleton-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px;
    border-radius: 10px;
    background: var(--color-surface);
    box-shadow: var(--ring-card);
  }

  .load-more {
    margin-top: 16px;
  }

  .sentinel {
    height: 1px;
  }

  /* ── Empty, error and end states: say what happened and what to do next ── */
  .state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 30rem;
    margin: 0 auto;
    padding: clamp(40px, 8vw, 80px) 0;
    text-align: center;
  }

  .state__icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    margin-bottom: 8px;
    border-radius: 10px;
    background: var(--color-surface);
    color: var(--color-secondary);
    box-shadow: var(--ring-card), var(--shadow-card);
  }

  .state__title {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 620;
    letter-spacing: -0.015em;
    text-wrap: balance;
  }

  .state__body {
    margin: 0;
    color: var(--color-secondary);
    line-height: 1.55;
    text-wrap: pretty;
  }

  .state__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 14px;
  }

  .feed-end {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    padding: 44px 0 12px;
    text-align: center;
  }

  .feed-end__text {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.94rem;
  }

  .feed-end__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .home-foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    margin-top: 28px;
  }

  @media (max-width: 639px) {
    .stream-nav {
      padding-top: 8px;
      padding-bottom: 8px;
    }

    .stream-search {
      flex-basis: 100%;
      max-width: none;
    }

    .stream-tools__actions {
      margin-left: 0;
    }

    /* One column on a phone whatever the preference, so the switch would do nothing. */
    .segmented--icons {
      display: none;
    }

    .panel {
      padding: 12px 14px 16px;
    }

    .panel__hint {
      display: none;
    }
  }

  @media (pointer: coarse) {
    .segmented__btn,
    .tag-chip,
    .filter-pill {
      min-height: 40px;
    }

    .segmented__btn {
      min-width: 40px;
    }

    .panel__search {
      height: 40px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .panel {
      animation: none;
    }
  }
</style>
