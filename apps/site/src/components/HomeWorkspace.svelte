<script lang="ts">
  import { onMount, tick } from "svelte"
  import BentoFeedCard, { type BentoFeedItemData, type FeedItemType } from "./BentoFeedCard.svelte"
  import ColophonModal from "./ColophonModal.svelte"
  import FilmCinemaModal from "./FilmCinemaModal.svelte"
  import FilterBar from "./FilterBar.svelte"
  import Heatmap from "./Heatmap.svelte"
  import QuickReaderDrawer, {
    type DrawerNoteDetail,
    type DrawerPostDetail,
  } from "./QuickReaderDrawer.svelte"
  import { buildAiFilmCollection, type AiFilmItem } from "../lib/collections/aiFilms"
  import { adminLoginUrl } from "../lib/auth/returnTo"
  import type { Locale, Messages } from "../lib/i18n"
  import {
    buildHomeUrl,
    isHomeFilterType,
    isIsoDateParam,
    shouldFetchFeedOnMount,
    type HomeColumnMode,
    type HomeFilterType,
    type HomeWorkspaceView,
  } from "../lib/home/homeRoute"
  import type { ContentType } from "../lib/models/content"
  import { sortMemos } from "../lib/notes/listing"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"
  import { toast } from "../lib/toast"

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
    releaseLabel: string
    isAdmin: boolean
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
    releaseLabel,
    isAdmin,
    locale,
    messages,
  }: Props = $props()

  // Core workspace state (derived fallback to initial SSR props so props remain reactive)
  let viewOverride = $state<WorkspaceView | undefined>(undefined)
  let colsOverride = $state<ColumnMode | undefined>(undefined)
  const activeView = $derived(viewOverride ?? initialView)
  const columnMode = $derived(colsOverride ?? initialCols)
  let sidebarOpen = $state(true)
  let mobileSidebarOpen = $state(false)
  let activityOpen = $state(false) // Collapsed by default on desktop
  let activityDrawerOpen = $state(false) // Mobile bottom sheet for calendar
  let spotlightOpen = $state(true)
  let colophonOpen = $state(false)

  // Mobile dialog / drawer refs
  let mobileDrawerEl = $state<HTMLDialogElement | null>(null)
  let mobileDrawerScrollerEl = $state<HTMLDivElement | null>(null)
  let mobileDrawerSheetEl = $state<HTMLElement | null>(null)
  let activityDialogEl = $state<HTMLDialogElement | null>(null)

  // Stream / feed state (derived fallback to initial SSR props so props remain reactive)
  let fetchedItems = $state.raw<BentoFeedItemData[] | null>(null)
  let fetchedNextCursor = $state<string | null | undefined>(undefined)
  let typeOverride = $state<FilterType | undefined>(undefined)
  let tagOverride = $state<string | null | undefined>(undefined)
  let dateOverride = $state<string | null | undefined>(undefined)
  let searchOverride = $state<string | undefined>(undefined)
  const items = $derived(fetchedItems ?? initialItems)
  const nextCursor = $derived(fetchedNextCursor !== undefined ? fetchedNextCursor : initialNextCursor)
  let loading = $state(false)
  let loadingMore = $state(false)
  let loadMoreError = $state(false)
  let feedRequestSeq = 0
  const activeType = $derived(typeOverride ?? initialType)
  const activeTag = $derived(tagOverride === undefined ? initialTag : (tagOverride ?? undefined))
  const activeDate = $derived(dateOverride === undefined ? initialDate : (dateOverride ?? undefined))
  const searchQuery = $derived(searchOverride ?? initialQuery)
  let tagSearch = $state("")
  let feedError = $state<string | null>(null)

  // AI Films state
  let selectedFilmPlatform = $state<string>("all")
  let activeFilm = $state<AiFilmItem | null>(null)

  // Public Notes state
  let fetchedPublicNotes = $state.raw<DrawerNoteDetail[] | null>(null)
  let fetchedPublicNotesTotal = $state<number | null>(null)
  let notesLoadedOverride = $state(false)
  const publicNotes = $derived(fetchedPublicNotes ?? initialPublicNotes)
  const publicNotesTotal = $derived(fetchedPublicNotesTotal ?? initialPublicNotesTotal)
  const notesLoaded = $derived(notesLoadedOverride || initialPublicNotes.length > 0)

  // Activity count (updates when heatmap loads, falling back to total published items + public notes)
  let fetchedHeatmapTotal = $state<number | null>(null)
  const heatmapTotal = $derived(
    fetchedHeatmapTotal && fetchedHeatmapTotal > 0
      ? fetchedHeatmapTotal
      : initialTypeCounts.total + publicNotesTotal,
  )

  // Drawer state (for posts & public notes)
  let drawerOpen = $state(false)
  let drawerMode = $state<"post" | "note" | null>(null)
  let drawerLoading = $state(false)
  let drawerError = $state<string | null>(null)
  let drawerPost = $state<DrawerPostDetail | null>(null)
  let drawerNote = $state<DrawerNoteDetail | null>(null)

  // Playground state
  let quoteTheme = $state<"paper" | "ink" | "coral">("paper")
  let quoteIndex = $state(0)

  // Scroll containers, width tracking & observers
  let contentScrollEl = $state<HTMLDivElement | null>(null)
  let contentWidth = $state(1024)
  let sentinelEl = $state<HTMLDivElement | null>(null)

  const columnCount = $derived.by(() => {
    if (columnMode === "1") return 1
    if (columnMode === "2") return contentWidth < 600 ? 1 : 2
    if (columnMode === "3") {
      if (contentWidth < 600) return 1
      if (contentWidth < 900) return 2
      return 3
    }
    // "auto" fluid left-to-right masonry based on content box width
    if (contentWidth < 600) return 1
    if (contentWidth < 920) return 2
    if (contentWidth < 1300) return 3
    return 4
  })

  function distributeLeftToRight<T>(list: T[], count: number): T[][] {
    const safeCount = Math.max(1, count)
    const cols: T[][] = Array.from({ length: safeCount }, () => [])
    list.forEach((item, index) => {
      cols[index % safeCount]!.push(item)
    })
    return cols
  }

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
          const matchesTag = n.tags.some(
            (t) => t.toLowerCase().replace(/\s+/g, "-") === tagSlug,
          )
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

  type StreamMasonryEntry =
    | { kind: "spot-film"; id: "spot-film" }
    | { kind: "spot-quote"; id: "spot-quote" }
    | { kind: "spot-play"; id: "spot-play" }
    | { kind: "feed"; id: string; item: BentoFeedItemData }

  const showSpotlight = $derived(
    spotlightOpen && activeType === "all" && !activeTag && !activeDate && !searchQuery.trim(),
  )

  const streamEntries = $derived.by<StreamMasonryEntry[]>(() => {
    const feedEntries: StreamMasonryEntry[] = unifiedStreamItems.map((item) => ({
      kind: "feed",
      id: `${item.type}-${item.id}`,
      item,
    }))
    if (!showSpotlight) return feedEntries
    const spots: StreamMasonryEntry[] = []
    if (featuredFilm) spots.push({ kind: "spot-film", id: "spot-film" })
    spots.push({ kind: "spot-quote", id: "spot-quote" })
    spots.push({ kind: "spot-play", id: "spot-play" })
    return [...spots, ...feedEntries]
  })

  const streamColumns = $derived.by(() => distributeLeftToRight(streamEntries, columnCount))
  const filmColumns = $derived.by(() => distributeLeftToRight(filteredFilms, columnCount))
  const noteColumns = $derived.by(() => distributeLeftToRight(filteredNotes, columnCount))

  // Track content box width for responsive left-to-right masonry
  $effect(() => {
    const el = contentScrollEl
    if (!el) return
    contentWidth = el.clientWidth
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 0) contentWidth = w
    })
    ro.observe(el)
    return () => ro.disconnect()
  })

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

  // Prev/Next indexes for drawer & cinema modal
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

  const LOAD_MORE_ROOT_MARGIN_PX = 450
  let scrollLoadRaf: number | null = null

  function isSentinelNearViewport(): boolean {
    if (activeView !== "stream" || activeType === "note" || !sentinelEl || !contentScrollEl) {
      return false
    }
    if (loading || loadingMore || loadMoreError || !nextCursor) return false
    const rootRect = contentScrollEl.getBoundingClientRect()
    const sentinelRect = sentinelEl.getBoundingClientRect()
    if (rootRect.height <= 0) return false
    return sentinelRect.top <= rootRect.bottom + LOAD_MORE_ROOT_MARGIN_PX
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

  // Infinite scroll inside the internal scroll container
  $effect(() => {
    if (activeView !== "stream" || activeType === "note" || !sentinelEl || !contentScrollEl || !nextCursor) {
      return
    }
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting && !loadingMore && !loadMoreError && nextCursor) {
            void loadMore()
          }
        },
        { root: contentScrollEl, rootMargin: `${LOAD_MORE_ROOT_MARGIN_PX}px` },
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

  async function loadFeed(reset = true) {
    const seq = ++feedRequestSeq
    if (reset) {
      loading = true
      fetchedNextCursor = null
    }
    feedError = null
    loadMoreError = false

    const params = new URLSearchParams()
    params.set("lang", locale)
    if (activeType !== "all") params.set("type", activeType)
    if (activeTag) params.set("tag", activeTag)
    if (activeDate) params.set("date", activeDate)
    if (searchQuery.trim().length >= 2) params.set("q", searchQuery.trim())

    try {
      const res = await fetch(`/api/feed.json?${params}`)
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

    const params = new URLSearchParams()
    params.set("lang", locale)
    if (activeType !== "all") params.set("type", activeType)
    if (activeTag) params.set("tag", activeTag)
    if (activeDate) params.set("date", activeDate)
    if (searchQuery.trim().length >= 2) params.set("q", searchQuery.trim())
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
      // ignore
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

  async function openMobileSidebar() {
    const drawer = mobileDrawerEl
    const scroller = mobileDrawerScrollerEl
    if (!drawer || !scroller) {
      mobileSidebarOpen = true
      return
    }
    mobileSidebarOpen = true
    if (!drawer.open) {
      drawer.showModal()
    }
    if (!CSS.supports("scroll-initial-target", "nearest")) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" as ScrollBehavior })
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }
    scroller.scrollTo({ left: 0, behavior: "auto" })
  }

  function closeMobileSidebar() {
    const drawer = mobileDrawerEl
    const scroller = mobileDrawerScrollerEl
    if (!drawer?.open || !scroller) {
      mobileSidebarOpen = false
      return
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drawer.close()
      mobileSidebarOpen = false
      return
    }
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" })
  }

  function openActivityDrawer() {
    activityDrawerOpen = true
    if (activityDialogEl && !activityDialogEl.open) {
      activityDialogEl.showModal()
    }
  }

  function closeActivityDrawer() {
    activityDrawerOpen = false
    if (activityDialogEl?.open) {
      void closeDialogSmoothly(activityDialogEl)
    }
  }

  function switchView(view: WorkspaceView) {
    viewOverride = view
    closeMobileSidebar()
    if (view === "notes") {
      void ensurePublicNotesLoaded()
    }
    contentScrollEl?.scrollTo({ top: 0, behavior: "smooth" })
    syncUrl()
  }

  function onTypeChange(type: FilterType) {
    viewOverride = "stream"
    typeOverride = type
    syncUrl()
    if (type === "note") {
      feedRequestSeq++
      loading = false
      void ensurePublicNotesLoaded()
      return
    }
    void loadFeed(true)
  }

  function onTagClick(slug: string) {
    viewOverride = "stream"
    tagOverride = activeTag === slug ? null : slug
    closeMobileSidebar()
    syncUrl()
    if (activeType !== "note") {
      void loadFeed(true)
    }
  }

  function onHeatmapDateSelect(date: string) {
    viewOverride = "stream"
    dateOverride = activeDate === date ? null : date
    typeOverride = "all"
    tagOverride = null
    syncUrl()
    void loadFeed(true)
  }

  function setColumns(cols: ColumnMode) {
    colsOverride = cols
    try {
      localStorage.setItem("anh_home_cols", cols)
    } catch {
      // ignore storage failure
    }
    syncUrl()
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
      | { kind: "item"; item: BentoFeedItemData }
      | { kind: "film"; film: AiFilmItem }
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
      sidebarOpen = !sidebarOpen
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

  $effect(() => {
    const drawer = mobileDrawerEl
    const scroller = mobileDrawerScrollerEl
    const sheet = mobileDrawerSheetEl
    if (!drawer || !scroller || !sheet) return

    const visibleThreshold = 1 / Math.max(320, window.innerWidth)
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1)
        if (!entry) return
        if (entry.intersectionRatio < visibleThreshold && drawer.open) {
          drawer.close()
          mobileSidebarOpen = false
        } else if (entry.intersectionRatio >= 0.99) {
          mobileSidebarOpen = true
        }
      },
      { root: drawer, threshold: [visibleThreshold, 0.99] },
    )
    observer.observe(sheet)

    const supportsTimeline = CSS.supports("animation-timeline: scroll()")
    const onScroll = () => {
      if (supportsTimeline || !sheet.offsetWidth) return
      const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth))
      drawer.style.setProperty("--drawer-backdrop", String(ratio))
    }
    if (!supportsTimeline) {
      scroller.addEventListener("scroll", onScroll, { passive: true })
    }

    const onDrawerClick = (event: MouseEvent) => {
      if (!sheet.contains(event.target as Node)) {
        closeMobileSidebar()
      }
    }
    const onDrawerCancel = (event: Event) => {
      if (event.cancelable) {
        event.preventDefault()
        closeMobileSidebar()
      } else {
        mobileSidebarOpen = false
      }
    }
    drawer.addEventListener("click", onDrawerClick)
    drawer.addEventListener("cancel", onDrawerCancel)

    return () => {
      observer.disconnect()
      if (!supportsTimeline) scroller.removeEventListener("scroll", onScroll)
      drawer.removeEventListener("click", onDrawerClick)
      drawer.removeEventListener("cancel", onDrawerCancel)
    }
  })

  $effect(() => {
    const dialog = activityDialogEl
    if (!dialog) return
    return wireDialogDismiss(dialog, () => {
      activityDrawerOpen = false
    })
  })

  onMount(() => {
    const params = new URLSearchParams(window.location.search)

    // Restore saved column preference unless URL specifies one
    const colsParam = params.get("cols") as ColumnMode | null
    if (colsParam && ["1", "2", "3", "auto"].includes(colsParam)) {
      colsOverride = colsParam
    } else if (initialCols === "auto") {
      try {
        const saved = localStorage.getItem("anh_home_cols") as ColumnMode | null
        if (saved && ["1", "2", "3", "auto"].includes(saved)) {
          colsOverride = saved
        }
      } catch {
        // ignore
      }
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

    // Reload feed only if client URL filter differs from the initial SSR payload
    if (
      shouldFetchFeedOnMount(
        { type: initialType, tag: initialTag, date: initialDate, query: initialQuery },
        { type: activeType, tag: activeTag, date: activeDate, query: searchQuery },
      )
    ) {
      void loadFeed(true)
    }

    // Fetch heatmap count silently while collapsed
    fetch("/api/heatmap.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d)) {
          fetchedHeatmapTotal = d.reduce((sum, entry) => sum + (Number(entry?.count) || 0), 0)
        }
      })
      .catch(() => {})

    // Deep-link overlay handling (?item=, ?film=, ?note=)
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
      if (scrollLoadRaf !== null && typeof cancelAnimationFrame !== "undefined") {
        cancelAnimationFrame(scrollLoadRaf)
        scrollLoadRaf = null
      }
    }
  })
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet sidebarContent()}
  <!-- Box 1: Profile & Identity -->
  <section class="side-box side-profile">
    <div class="side-profile__top">
      <img
        src="/images/brian-avatar.jpg"
        alt="Brian Cao"
        class="side-profile__avatar"
        width="44"
        height="44"
      />
      <div class="side-profile__identity">
        <div class="side-profile__name-row">
          <strong class="side-profile__name">Brian Cao</strong>
          <span class="side-profile__handle">@anh.pw</span>
        </div>
        <p class="side-profile__bio">{messages["home.bioTagline"]}</p>
      </div>
    </div>

    <div class="side-profile__actions">
      <button type="button" class="side-surprise-btn" onclick={rollRandomGem}>
        <span aria-hidden="true">🎲</span>
        <span>{messages["home.surpriseMe"]}</span>
      </button>
      <a href="/about" class="side-mini-link" title={messages["nav.about"]}>
        {messages["nav.about"]}
      </a>
      <button
        type="button"
        class="side-mini-link"
        title={messages["home.shareLink"]}
        onclick={async () => {
          if (await copyToClipboard(window.location.origin)) {
            toast.success(messages["toast.copiedSiteLink"])
          }
        }}
      >
        🔗
      </button>
    </div>
  </section>

  <!-- Box 2: Spaces / Collections -->
  <nav class="side-box side-spaces" aria-label={messages["home.collections"]}>
    <h2 class="side-box__heading">{messages["home.collections"]}</h2>
    <div class="space-list">
      <button
        type="button"
        class="space-btn"
        data-active={activeView === "stream" ? "true" : undefined}
        onclick={() => switchView("stream")}
      >
        <span class="space-btn__left">
          <span aria-hidden="true">🌐</span>
          <span>{messages["home.viewStream"]}</span>
        </span>
        <span class="space-btn__count">{initialTypeCounts.total + publicNotesTotal}</span>
      </button>

      <button
        type="button"
        class="space-btn"
        data-active={activeView === "films" ? "true" : undefined}
        onclick={() => switchView("films")}
      >
        <span class="space-btn__left">
          <span aria-hidden="true">🎬</span>
          <span>{messages["home.viewFilms"]}</span>
        </span>
        <span class="space-btn__count">{aiFilms.length}</span>
      </button>

      <button
        type="button"
        class="space-btn"
        data-active={activeView === "notes" ? "true" : undefined}
        onclick={() => switchView("notes")}
      >
        <span class="space-btn__left">
          <span aria-hidden="true">📝</span>
          <span>{messages["home.viewNotes"]}</span>
        </span>
        <span class="space-btn__count">{publicNotesTotal}</span>
      </button>

      <button
        type="button"
        class="space-btn"
        data-active={activeView === "playground" ? "true" : undefined}
        onclick={() => switchView("playground")}
      >
        <span class="space-btn__left">
          <span aria-hidden="true">🧪</span>
          <span>{messages["home.viewPlayground"]}</span>
        </span>
        <span class="space-btn__count">3</span>
      </button>
    </div>
  </nav>

  <!-- Box 3: Tags Explorer (independent internal scroll!) -->
  <section class="side-box side-tags">
    <div class="side-tags__header">
      <h2 class="side-box__heading">{messages["nav.tags"]}</h2>
      {#if activeTag}
        <button
          type="button"
          class="side-tags__clear"
          onclick={() => {
            tagOverride = null
            syncUrl()
            void loadFeed(true)
          }}
        >
          ✕ {messages["feed.clear"]}
        </button>
      {/if}
    </div>

    {#if initialTags.length > 8}
      <input
        type="search"
        class="side-tags__search"
        placeholder={messages["home.filterTags"]}
        bind:value={tagSearch}
      />
    {/if}

    <div class="side-tags__scroll box-scroll">
      {#if filteredTags.length === 0}
        <p class="meta" style="margin: 4px 0;">{messages["home.noMatchingTags"]}</p>
      {:else}
        <div class="side-tags__cloud">
          {#each filteredTags as tag (tag.slug)}
            <button
              type="button"
              class="tag"
              data-active={activeTag === tag.slug ? "true" : undefined}
              onclick={() => onTagClick(tag.slug)}
            >
              <span>#{tag.name}</span>
              <span class="side-tag-count">{tag.count}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </section>
{/snippet}

<div class="workspace-shell">
  <!-- 1. Top Collapsible Activity Box (Collapsed by default!) -->
  <section class="activity-box" data-expanded={activityOpen ? "true" : "false"}>
    <div class="activity-box__bar">
      <button
        type="button"
        class="activity-box__toggle"
        aria-expanded={activityOpen}
        onclick={() => (activityOpen = !activityOpen)}
      >
        <span class="activity-box__caret" aria-hidden="true">{activityOpen ? "▾" : "▸"}</span>
        <span aria-hidden="true">📊</span>
        <strong>{messages["heatmap.activity"]}</strong>
        <span class="activity-box__pill">
          {messages["heatmap.totalPosts"].replace("{count}", String(heatmapTotal))}
        </span>
        <span class="activity-box__hint meta">
          {activityOpen ? messages["home.activityHide"] : messages["home.activityShow"]}
        </span>
      </button>

      <div class="activity-box__right">
        <a href={`/daily/${todayIsoDate}`} class="activity-box__daily-link">
          📅 {todayIsoDate}
        </a>
      </div>
    </div>

    {#if activityOpen}
      <div class="activity-box__body">
        <Heatmap
          embedded={true}
          onDateSelect={onHeatmapDateSelect}
          onLoaded={(n) => (fetchedHeatmapTotal = n)}
          {locale}
          {messages}
        />
      </div>
    {/if}
  </section>

  <!-- 2. Main Split Boxed Workspace -->
  <div class="workspace-split">
    <!-- Desktop Collapsible Sidebar -->
    <aside class="workspace-sidebar box-scroll" class:workspace-sidebar--collapsed={!sidebarOpen}>
      {@render sidebarContent()}
    </aside>

    <!-- Main Content Box -->
    <section class="content-box">
      <!-- Pinned Toolbar -->
      <div class="content-toolbar">
        <div class="content-toolbar__left">
          <button
            type="button"
            class="toolbar-icon-btn desktop-sidebar-btn"
            aria-label={messages["home.sidebarToggle"]}
            title={`${messages["home.sidebarToggle"]} ([)`}
            data-active={sidebarOpen ? "true" : undefined}
            onclick={() => (sidebarOpen = !sidebarOpen)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
          </button>

          <button
            type="button"
            class="toolbar-icon-btn mobile-sidebar-btn"
            aria-label={messages["home.sidebarToggle"]}
            aria-expanded={mobileSidebarOpen}
            aria-controls="mobile-spaces-drawer"
            onclick={openMobileSidebar}
          >
            ☰
          </button>

          {#if activeView === "stream"}
            <div class="toolbar-filters">
              <FilterBar {activeType} {onTypeChange} includeNotes={true} {messages} />
            </div>
          {:else if activeView === "films"}
            <div class="toolbar-pills seg-control--films" role="tablist">
              {#each filmPlatforms as platform (platform)}
                <button
                  type="button"
                  role="tab"
                  class="toolbar-pill"
                  data-active={selectedFilmPlatform === platform ? "true" : undefined}
                  aria-selected={selectedFilmPlatform === platform}
                  onclick={() => (selectedFilmPlatform = platform)}
                >
                  {platform === "all" ? messages["home.allModels"] : platform}
                </button>
              {/each}
            </div>
          {:else if activeView === "notes"}
            <div class="toolbar-view-badge">
              <span>📝 {messages["home.viewNotes"]}</span>
              <span class="meta">· {filteredNotes.length}</span>
            </div>
          {:else}
            <div class="toolbar-view-badge">
              <span>🧪 {messages["home.playgroundTitle"]}</span>
            </div>
          {/if}
        </div>

        <div class="content-toolbar__right">
          <button
            type="button"
            class="toolbar-icon-btn mobile-activity-btn"
            onclick={openActivityDrawer}
            title={messages["heatmap.activity"]}
            aria-label={messages["heatmap.activity"]}
            aria-haspopup="dialog"
            aria-expanded={activityDrawerOpen}
            aria-controls="mobile-activity-sheet"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </button>

          <button
            type="button"
            class="toolbar-search-btn"
            onclick={openCommandPanel}
            title={`${messages["search.label"]} (⌘K)`}
            aria-label={messages["search.label"]}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span class="toolbar-search-btn__label hide-xs">{messages["search.label"]}</span>
            <kbd class="toolbar-search-btn__kbd hide-xs">⌘K</kbd>
          </button>

          {#if activeView !== "playground"}
            <div class="cols-switcher" role="group" aria-label={messages["home.colsLabel"]}>
              {#each [
                { id: "1", label: "1" },
                { id: "2", label: "2" },
                { id: "3", label: "3" },
                { id: "auto", label: messages["home.colsAuto"] },
              ] as col (col.id)}
                <button
                  type="button"
                  class="cols-btn"
                  data-active={columnMode === col.id ? "true" : undefined}
                  onclick={() => setColumns(col.id as ColumnMode)}
                  title={`${messages["home.colsLabel"]}: ${col.label}`}
                >
                  {col.label}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <!-- Independent Internal Scroll Area -->
      <div class="content-scroll box-scroll" bind:this={contentScrollEl} onscroll={scheduleLoadMoreCheck}>
        {#if activeView === "stream"}
          <!-- Spotlight Visibility Toggle (shown on unfiltered All stream) -->
          {#if activeType === "all" && !activeTag && !searchQuery.trim()}
            <div class="spotlight-bar">
              <button
                type="button"
                class="spotlight-toggle"
                onclick={() => (spotlightOpen = !spotlightOpen)}
              >
                <span>{spotlightOpen ? "▾" : "▸"}</span>
                <span>✨ {spotlightOpen ? messages["home.spotlightHide"] : messages["home.spotlightShow"]}</span>
              </button>
            </div>
          {/if}

          <!-- Active Filter Pill Bar -->
          {#if activeTag || activeDate || searchQuery.trim()}
            <div class="active-filter-strip">
              <span class="meta">{messages["feed.filteringBy"]}</span>
              {#if activeTag}
                <span class="tag" data-active="true">#{activeTag}</span>
              {/if}
              {#if activeDate}
                <span class="tag" data-active="true">📅 {activeDate}</span>
              {/if}
              {#if searchQuery.trim()}
                <span class="tag" data-active="true">“{searchQuery.trim()}”</span>
              {/if}
              <button
                type="button"
                class="spot-mini-btn"
                onclick={() => {
                  tagOverride = null
                  dateOverride = null
                  searchOverride = ""
                  syncUrl()
                  void loadFeed(true)
                }}
              >
                ✕ {messages["feed.clear"]}
              </button>
              <button type="button" class="spot-mini-btn" onclick={shareCurrentView}>
                🔗 {messages["home.shareLink"]}
              </button>
            </div>
          {/if}

{#snippet spotlightCard(kind: "spot-film" | "spot-quote" | "spot-play")}
  {#if kind === "spot-film" && featuredFilm}
    <article class="spot-card spot-card--film hit-area-card">
      {#if featuredFilm.thumbnailUrl}
        <img
          class="spot-film-bg"
          src={featuredFilm.thumbnailUrl}
          alt=""
          onerror={(e) => {
            ;(e.currentTarget as HTMLImageElement).style.display = "none"
          }}
        />
      {/if}
      <div class="spot-film-scrim" aria-hidden="true"></div>

      <div class="spot-film-top">
        <span class="spot-film-kicker">🎬 {messages["home.featuredFilm"]}</span>
        <span class="spot-film-model">{featuredFilm.platform}</span>
      </div>

      <div class="spot-film-center" aria-hidden="true">
        <span class="spot-film-play">▶</span>
      </div>

      <div class="spot-film-bottom">
        <div class="spot-film-heading">
          <a
            href={featuredFilm.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="spot-film-title-btn hit-area-stretch"
          >
            {featuredFilm.title}
          </a>
          <span class="spot-film-meta">
            {featuredFilm.creator
              ? `${featuredFilm.creator} · `
              : ""}{featuredFilm.sourceDomain}{featuredFilm.duration
              ? ` · ${featuredFilm.duration}`
              : ""}
          </span>
        </div>
        <div class="spot-film-actions">
          <a
            href={featuredFilm.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="spot-film-btn spot-film-btn--primary hit-area"
          >
            ▶ {featuredFilm.platform} ↗
          </a>
          <button
            type="button"
            class="spot-film-btn hit-area"
            onclick={() => switchView("films")}
          >
            {messages["home.viewFilms"]} ({aiFilms.length})
          </button>
          <button
            type="button"
            class="spot-film-btn hit-area"
            title={messages["home.shareLink"]}
            aria-label={messages["home.shareLink"]}
            onclick={async (e) => {
              e.preventDefault()
              e.stopPropagation()
              if (await copyToClipboard(featuredFilm.watchUrl)) {
                toast.success(messages["toast.copiedFilmLink"])
              }
            }}
          >
            🔗
          </button>
        </div>
      </div>
    </article>
  {:else if kind === "spot-quote"}
    <article class="spot-card spot-card--quote">
      <span class="spot-quote-watermark" aria-hidden="true">“</span>
      <div class="spot-card__head">
        <span class="spot-card__label">💬 {messages["home.quoteSpark"]}</span>
        <div class="spot-card__mini-btns">
          <button type="button" class="spot-mini-btn" onclick={shuffleQuote}>
            ↻ {messages["home.shuffle"]}
          </button>
          {#if activeQuote.slug}
            <button
              type="button"
              class="spot-mini-btn"
              onclick={async () => {
                const url = `${window.location.origin}/quotes/${encodeURIComponent(activeQuote.slug)}`
                if (await copyToClipboard(url)) {
                  toast.success(messages["toast.copiedQuoteLink"])
                }
              }}
              title={messages["home.shareLink"]}
              aria-label={messages["home.shareLink"]}
            >
              🔗
            </button>
          {/if}
        </div>
      </div>
      <blockquote class="spot-quote">
        <p>“{activeQuote.text}”</p>
        <footer class="meta">— {activeQuote.author}</footer>
      </blockquote>
    </article>
  {:else if kind === "spot-play"}
    <article class="spot-card spot-card--play">
      <div class="spot-card__head">
        <span class="spot-card__label">🧪 {messages["home.playgroundSpot"]}</span>
        <span class="spot-chip">{messages["home.interactive"]}</span>
      </div>
      <p class="spot-desc">{messages["home.serendipityDesc"]}</p>
      <div class="spot-card__actions">
        <button type="button" class="spot-action spot-action--accent" onclick={rollRandomGem}>
          🎲 {messages["home.rollGem"]}
        </button>
        <button
          type="button"
          class="spot-action"
          onclick={() => switchView("playground")}
        >
          {messages["home.openPlayground"]}
        </button>
      </div>
    </article>
  {/if}
{/snippet}

          <!-- Unified Left-to-Right Masonry Grid (Spotlight + Stream share exact columns!) -->
          {#if loading}
            <div class="bento-grid" data-cols={columnMode}>
              {#each Array.from({ length: 6 }) as _, i (i)}
                <div class="skeleton-box">
                  <div class="skeleton" style="width: 72px; height: 18px; margin-bottom: 10px;"></div>
                  <div class="skeleton" style="width: 78%; height: 22px; margin-bottom: 8px;"></div>
                  <div class="skeleton" style="width: 100%; height: 48px;"></div>
                </div>
              {/each}
            </div>
          {:else if feedError}
            <div class="banner banner--error">{feedError}</div>
          {:else if streamEntries.length === 0}
            <div class="empty-box">
              <p>
                {messages["feed.empty"]}
                {activeType !== "all" || activeTag || searchQuery.trim()
                  ? messages["feed.emptyTryClear"]
                  : ""}
              </p>
            </div>
          {:else}
            {#if showSpotlight}
              <div class="mobile-spotlight-strip" aria-label={messages["home.spotlightShow"]}>
                {#if featuredFilm}
                  <div class="mobile-spotlight-slide">
                    {@render spotlightCard("spot-film")}
                  </div>
                {/if}
                <div class="mobile-spotlight-slide">
                  {@render spotlightCard("spot-quote")}
                </div>
                <div class="mobile-spotlight-slide">
                  {@render spotlightCard("spot-play")}
                </div>
              </div>
            {/if}

            <div class="masonry-grid" class:masonry-grid--single={columnCount === 1}>
              {#each streamColumns as colEntries, colIndex (colIndex)}
                <div class="masonry-col">
                  {#each colEntries as entry (entry.id)}
                    {#if entry.kind === "spot-film" || entry.kind === "spot-quote" || entry.kind === "spot-play"}
                      <div class="masonry-spot-item">
                        {@render spotlightCard(entry.kind)}
                      </div>
                    {:else if entry.kind === "feed"}
                      <BentoFeedCard
                        item={entry.item}
                        {columnMode}
                        onOpenItem={openUnifiedItem}
                        {onTagClick}
                        {locale}
                        {messages}
                      />
                    {/if}
                  {/each}
                </div>
              {/each}
            </div>

            {#if activeType !== "note" && nextCursor}
              <div class="sentinel" bind:this={sentinelEl}></div>
              {#if loadingMore}
                <div class="load-more-row">
                  <div class="skeleton" style="width: 100%; height: 84px;"></div>
                </div>
              {:else if loadMoreError}
                <div class="load-more-error-row" aria-live="polite">
                  <span class="meta">{messages["feed.loadError"]}</span>
                  <button
                    type="button"
                    class="spot-action"
                    onclick={() => void loadMore({ manual: true })}
                  >
                    ↻ {messages["feed.retry"]}
                  </button>
                </div>
              {/if}
            {:else}
              <div class="end-marker meta">{messages["feed.endMarker"]}</div>
            {/if}
          {/if}
        {:else if activeView === "films"}
          <!-- AI FILMS COLLECTION VIEW -->
          <div class="view-intro-box">
            <div>
              <h1 class="view-intro-title">🎬 {messages["home.viewFilms"]}</h1>
              <p class="meta" style="margin: 4px 0 0;">{messages["home.filmsSubtitle"]}</p>
            </div>
            <button type="button" class="spot-action" onclick={shareCurrentView}>
              🔗 {messages["home.shareView"]}
            </button>
          </div>

          <div class="masonry-grid" class:masonry-grid--single={columnCount === 1}>
            {#each filmColumns as colFilms, colIndex (colIndex)}
              <div class="masonry-col">
                {#each colFilms as film (film.id)}
                  <article class="film-card hit-area-card" class:film-card--single={columnCount === 1}>
                    {#if film.thumbnailUrl}
                      <img class="film-card__bg" src={film.thumbnailUrl} alt={film.title} loading="lazy" />
                    {/if}
                    <div class="film-card__scrim" aria-hidden="true"></div>

                    <div class="film-card__top">
                      <span class="film-card__model-pill">🎬 {film.platform}</span>
                      <div class="film-card__top-right">
                        {#if film.duration}
                          <span class="film-card__duration">{film.duration}</span>
                        {/if}
                        <span class="film-card__duration">{film.sourceDomain} ↗</span>
                        <button
                          type="button"
                          class="film-card__icon-btn hit-area"
                          title={messages["home.shareLink"]}
                          aria-label={messages["home.shareLink"]}
                          onclick={async (e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            if (await copyToClipboard(film.watchUrl)) {
                              toast.success(messages["toast.copiedFilmLink"])
                            }
                          }}
                        >
                          🔗
                        </button>
                      </div>
                    </div>

                    <div class="film-card__center" aria-hidden="true">
                      <span class="film-card__play">▶</span>
                    </div>

                    <div class="film-card__bottom">
                      {#if film.creator}
                        <span class="film-card__creator">{film.creator}</span>
                      {/if}
                      <h2 class="film-card__title">
                        <a
                          href={film.watchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="film-title-btn hit-area-stretch"
                        >
                          {film.title}
                        </a>
                      </h2>
                      <p class="film-card__logline">{film.logline}</p>
                      {#if film.tags.length > 0}
                        <div class="film-card__tags">
                          {#each film.tags.slice(0, 3) as tag (tag)}
                            <span class="film-tag">#{tag}</span>
                          {/each}
                        </div>
                      {/if}
                    </div>
                  </article>
                {/each}
              </div>
            {/each}
          </div>
        {:else if activeView === "notes"}
          <!-- PUBLIC NOTES GARDEN VIEW -->
          <div class="view-intro-box">
            <div>
              <h1 class="view-intro-title">📝 {messages["home.viewNotes"]}</h1>
              <p class="meta" style="margin: 4px 0 0;">{messages["home.notesSubtitle"]}</p>
            </div>
            <button type="button" class="spot-action" onclick={shareCurrentView}>
              🔗 {messages["home.shareView"]}
            </button>
          </div>

          {#if filteredNotes.length === 0}
            <div class="empty-box">
              <p>{messages["home.notesEmpty"]}</p>
            </div>
          {:else}
            <div class="masonry-grid" class:masonry-grid--single={columnCount === 1}>
              {#each noteColumns as colNotes, colIndex (colIndex)}
                <div class="masonry-col">
                  {#each colNotes as note (note.id)}
                    <BentoFeedCard
                      item={noteToBentoItem(note)}
                      {columnMode}
                      onOpenItem={openUnifiedItem}
                      {onTagClick}
                      {locale}
                      {messages}
                    />
                  {/each}
                </div>
              {/each}
            </div>
          {/if}
        {:else}
          <!-- PLAYGROUND / LABS VIEW -->
          <div class="view-intro-box">
            <div>
              <h1 class="view-intro-title">🧪 {messages["home.playgroundTitle"]}</h1>
              <p class="meta" style="margin: 4px 0 0;">{messages["home.playgroundSubtitle"]}</p>
            </div>
          </div>

          <div class="playground-grid">
            <!-- Box A: Shareable Quote Card Studio -->
            <div class="play-box">
              <div class="play-box__head">
                <h2>❝ {messages["home.quoteStudio"]}</h2>
                <div class="play-theme-pills">
                  <button
                    type="button"
                    class="spot-mini-btn"
                    data-active={quoteTheme === "paper" ? "true" : undefined}
                    onclick={() => (quoteTheme = "paper")}
                  >
                    {messages["home.quoteThemePaper"]}
                  </button>
                  <button
                    type="button"
                    class="spot-mini-btn"
                    data-active={quoteTheme === "ink" ? "true" : undefined}
                    onclick={() => (quoteTheme = "ink")}
                  >
                    {messages["home.quoteThemeInk"]}
                  </button>
                  <button
                    type="button"
                    class="spot-mini-btn"
                    data-active={quoteTheme === "coral" ? "true" : undefined}
                    onclick={() => (quoteTheme = "coral")}
                  >
                    {messages["home.quoteThemeCoral"]}
                  </button>
                </div>
              </div>

              <div class="quote-studio-card" data-quote-theme={quoteTheme}>
                <p class="quote-studio-card__text">“{activeQuote.text}”</p>
                <div class="quote-studio-card__footer">
                  <span>— {activeQuote.author}</span>
                  <span>anh.pw</span>
                </div>
              </div>

              <div class="play-box__actions">
                <button type="button" class="spot-action" onclick={shuffleQuote}>
                  ↻ {messages["home.shuffle"]}
                </button>
                {#if activeQuote.slug}
                  <button
                    type="button"
                    class="spot-action"
                    onclick={async () => {
                      const url = `${window.location.origin}/quotes/${encodeURIComponent(activeQuote.slug)}`
                      if (await copyToClipboard(url)) {
                        toast.success(messages["toast.copiedQuoteLink"])
                      }
                    }}
                  >
                    🔗 {messages["home.shareLink"]}
                  </button>
                {/if}
              </div>
            </div>

            <!-- Box B: Serendipity Roulette -->
            <div class="play-box">
              <div class="play-box__head">
                <h2>🎲 {messages["home.serendipityTitle"]}</h2>
              </div>
              <p class="play-desc">{messages["home.serendipityDesc"]}</p>
              <div class="play-box__actions">
                <button type="button" class="btn" onclick={rollRandomGem}>
                  🎲 {messages["home.rollGem"]}
                </button>
                <button type="button" class="spot-action" onclick={() => switchView("films")}>
                  🎬 {messages["home.viewFilms"]}
                </button>
              </div>
            </div>

            <!-- Box C: Side Projects & Interactive Links -->
            <div class="play-box play-box--wide">
              <div class="play-box__head">
                <h2>🚀 {messages["home.projectsTitle"]}</h2>
              </div>
              <div class="projects-list">
                <div class="project-row">
                  <div>
                    <strong>♟️ VietCoTuong.com</strong>
                    <p class="meta" style="margin: 2px 0 0;">
                      {messages["home.projectVietCoTuongDesc"]}
                    </p>
                  </div>
                  <div class="film-card__actions">
                    <a
                      href="https://vietcotuong.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="spot-action"
                    >
                      {messages["home.visit"]}
                    </a>
                    <button
                      type="button"
                      class="spot-mini-btn"
                      onclick={async () => {
                        if (await copyToClipboard("https://vietcotuong.com")) {
                          toast.success(messages["toast.copiedProjectLink"])
                        }
                      }}
                    >
                      🔗
                    </button>
                  </div>
                </div>

                <div class="project-row">
                  <div>
                    <strong>🏡 {messages["home.projectAnhPwTitle"]}</strong>
                    <p class="meta" style="margin: 2px 0 0;">
                      {messages["home.projectAnhPwDesc"]}
                    </p>
                  </div>
                  <div class="film-card__actions">
                    <a href="/about" class="spot-action">{messages["nav.about"]}</a>
                    <a href="/tags" class="spot-action">{messages["nav.tags"]}</a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        {/if}
      </div>
    </section>
  </div>

  <!-- 3. Interactive Compact Workspace Dock (Replaces boring footer, zero page scroll) -->
  <footer class="workspace-dock">
    <div class="workspace-dock__left">
      <span class="dock-pulse" aria-hidden="true"></span>
      <span class="dock-brand">{messages["footer.tagline"]}</span>
      <button
        type="button"
        class="dock-pill"
        onclick={() => (colophonOpen = true)}
        title={messages["home.colophon"]}
      >
        v{releaseLabel.replace(/^v/, "")} · ⌨️
      </button>
    </div>

    <nav class="workspace-dock__right" aria-label="Footer">
      <button type="button" class="dock-action" onclick={rollRandomGem}>
        🎲 <span class="hide-xs">{messages["home.surpriseMe"]}</span>
      </button>
      <button type="button" class="dock-action" onclick={shareCurrentView}>
        🔗 <span class="hide-xs">{messages["home.shareView"]}</span>
      </button>
      <a href="/affiliate" class="dock-link">{messages["nav.affiliate"]}</a>
      <a href="/legal" class="dock-link">{messages["nav.legal"]}</a>
      {#if isAdmin}
        <a href="/dash" class="dock-link">{messages["nav.dash"]}</a>
      {:else}
        <a href={adminLoginUrl()} class="dock-link">{messages["nav.login"]}</a>
      {/if}
    </nav>
  </footer>
</div>

<!-- Mobile Swipeable Spaces Drawer (top-layer dialog) -->
<dialog
  id="mobile-spaces-drawer"
  bind:this={mobileDrawerEl}
  class="mobile-nav-drawer"
  aria-label={messages["home.collections"]}
>
  <div class="mobile-nav-drawer__scroller" bind:this={mobileDrawerScrollerEl}>
    <aside class="mobile-nav-drawer__sheet box-scroll" bind:this={mobileDrawerSheetEl}>
      <div class="mobile-sidebar-head">
        <strong>{messages["home.collections"]}</strong>
        <button
          type="button"
          class="toolbar-icon-btn"
          onclick={closeMobileSidebar}
          aria-label={messages["home.closeDrawer"]}
          autofocus
        >
          ✕
        </button>
      </div>

      {@render sidebarContent()}

      <section class="side-box mobile-activity-card">
        <button
          type="button"
          class="space-btn"
          onclick={() => {
            closeMobileSidebar()
            openActivityDrawer()
          }}
        >
          <span class="space-btn__left">
            <span aria-hidden="true">📊</span>
            <span>{messages["heatmap.activity"]}</span>
          </span>
          <span class="space-btn__count">{heatmapTotal}</span>
        </button>
        <a href={`/daily/${todayIsoDate}`} class="activity-box__daily-link mobile-activity-card__daily">
          📅 {todayIsoDate}
        </a>
      </section>

      <div class="mobile-drawer-footer">
        <button
          type="button"
          class="dock-pill"
          onclick={() => {
            closeMobileSidebar()
            colophonOpen = true
          }}
        >
          v{releaseLabel.replace(/^v/, "")} · {messages["home.colophon"]}
        </button>
        <div class="mobile-drawer-footer__links">
          <a href="/affiliate" class="dock-link">{messages["nav.affiliate"]}</a>
          <a href="/legal" class="dock-link">{messages["nav.legal"]}</a>
          {#if isAdmin}
            <a href="/dash" class="dock-link">{messages["nav.dash"]}</a>
          {:else}
            <a href={adminLoginUrl()} class="dock-link">{messages["nav.login"]}</a>
          {/if}
        </div>
      </div>
    </aside>
  </div>
</dialog>

<!-- Mobile Activity Calendar Bottom Sheet -->
<dialog
  id="mobile-activity-sheet"
  bind:this={activityDialogEl}
  class="activity-sheet"
  closedby="any"
  aria-labelledby="activity-sheet-title"
>
  <div class="activity-sheet__panel">
    <div class="activity-sheet__header">
      <div class="activity-sheet__title-group">
        <span aria-hidden="true">📊</span>
        <h2 id="activity-sheet-title" class="activity-sheet__title">{messages["heatmap.activity"]}</h2>
        <span class="activity-box__pill">
          {messages["heatmap.totalPosts"].replace("{count}", String(heatmapTotal))}
        </span>
      </div>
      <div class="activity-sheet__actions">
        <a href={`/daily/${todayIsoDate}`} class="activity-box__daily-link">
          📅 {todayIsoDate}
        </a>
        <button
          type="button"
          class="toolbar-icon-btn"
          onclick={closeActivityDrawer}
          aria-label={messages["home.closeDrawer"]}
        >
          ✕
        </button>
      </div>
    </div>

    <div class="activity-sheet__body">
      {#if activityDrawerOpen}
        <Heatmap
          embedded={true}
          onDateSelect={(date) => {
            closeActivityDrawer()
            onHeatmapDateSelect(date)
          }}
          onLoaded={(n) => (fetchedHeatmapTotal = n)}
          {locale}
          {messages}
        />
      {/if}
    </div>
  </div>
</dialog>

<!-- Overlays: Quick-Reader Drawer, AI Film Cinema Modal, Colophon & Shortcuts Modal -->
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

<ColophonModal
  open={colophonOpen}
  {releaseLabel}
  totalPosts={initialTypeCounts.total}
  totalFilms={aiFilms.length}
  totalNotes={publicNotesTotal}
  onClose={() => (colophonOpen = false)}
  {messages}
/>

<style>
  /* Full-viewport boxed shell: NO page scrollbar */
  .workspace-shell {
    flex: 1 1 auto;
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px;
    overflow: hidden;
    background: var(--color-neutral);
    box-sizing: border-box;
  }

  /* 1. Top Collapsible Activity Box */
  .activity-box {
    flex-shrink: 0;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
    overflow: hidden;
  }

  .activity-box__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 12px;
    min-height: 36px;
  }

  .activity-box__toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 2px 6px;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-primary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .activity-box__toggle:hover {
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    transform: none;
    opacity: 1;
  }

  .activity-box__caret {
    color: var(--color-secondary);
    font-size: 0.78rem;
  }

  .activity-box__pill {
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 600;
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
    color: var(--color-tertiary);
  }

  .activity-box__hint {
    font-weight: 400;
  }

  .activity-box__daily-link {
    font-size: 0.74rem;
    color: var(--color-secondary);
    padding: 3px 8px;
    border-radius: var(--radius-sm);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  .activity-box__daily-link:hover {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
  }

  .activity-box__body {
    padding: 0 14px 10px;
    border-top: 1px solid var(--color-border);
  }

  /* 2. Middle Split Workspace */
  .workspace-split {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    gap: 10px;
    overflow: hidden;
    position: relative;
  }

  /* Left Sidebar Box */
  .workspace-sidebar {
    width: 276px;
    flex-shrink: 0;
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
    gap: 10px;
    transition:
      width 0.22s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.18s ease,
      margin-right 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .workspace-sidebar--collapsed {
    width: 0;
    opacity: 0;
    pointer-events: none;
    margin-right: -10px;
    overflow: hidden;
  }

  .side-box {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 12px;
    box-shadow: var(--shadow-card);
  }

  .side-box__heading {
    margin: 0 0 8px;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .side-profile {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .side-profile__top {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .side-profile__avatar {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
    border: 1px solid var(--color-border);
  }

  .side-profile__identity {
    min-width: 0;
    flex: 1;
  }

  .side-profile__name-row {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
  }

  .side-profile__name {
    font-size: 0.94rem;
    color: var(--color-primary);
  }

  .side-profile__handle {
    font-size: 0.72rem;
    color: var(--color-secondary);
  }

  .side-profile__bio {
    margin: 4px 0 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: var(--color-secondary);
  }

  .side-profile__actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .side-surprise-btn {
    flex: 1;
    justify-content: center;
    padding: 7px 10px;
    font-size: 0.8rem;
    font-weight: 600;
    border-radius: var(--radius-md);
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .side-mini-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 7px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 500;
    text-decoration: none;
  }

  .side-mini-link:hover {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  /* Spaces Switcher */
  .space-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .space-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.84rem;
    font-weight: 500;
    border: 1px solid transparent;
  }

  .space-btn:hover {
    background: color-mix(in srgb, var(--color-secondary) 7%, transparent);
    color: var(--color-primary);
    transform: none;
    opacity: 1;
  }

  .space-btn[data-active="true"] {
    background: color-mix(in srgb, var(--color-tertiary) 12%, var(--color-surface));
    border-color: color-mix(in srgb, var(--color-tertiary) 35%, transparent);
    color: var(--color-tertiary);
    font-weight: 700;
  }

  .space-btn__left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .space-btn__count {
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    color: inherit;
  }

  /* Tags Box (independent scroll inside sidebar) */
  .side-tags {
    flex: 1 1 auto;
    min-height: 150px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .side-tags__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }

  .side-tags__header .side-box__heading {
    margin: 0;
  }

  .side-tags__clear {
    padding: 2px 6px;
    font-size: 0.72rem;
    background: transparent;
    color: var(--color-tertiary);
  }

  .side-tags__search {
    padding: 6px 10px;
    font-size: 0.78rem;
    margin-bottom: 8px;
    background: var(--color-neutral);
  }

  .side-tags__scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding-right: 2px;
  }

  .side-tags__cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .side-tags__cloud .tag {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .side-tags__cloud .tag::before {
    content: "";
    position: absolute;
    inset: -2px;
    border-radius: 0;
    pointer-events: inherit;
  }

  .side-tag-count {
    font-size: 0.65rem;
    opacity: 0.72;
  }

  /* Right Main Content Box */
  .content-box {
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
    container-type: inline-size;
    container-name: content-box;
  }

  .content-toolbar {
    position: relative;
    z-index: 20;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
    min-width: 0;
  }

  .content-toolbar__left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 0;
  }

  .toolbar-filters {
    display: flex;
    align-items: center;
    flex: 1 1 0;
    min-width: 0;
    overflow: visible;
  }

  .toolbar-pills {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .toolbar-pills::-webkit-scrollbar {
    display: none;
  }

  .toolbar-pill {
    position: relative;
    padding: 5px 10px;
    border-radius: var(--radius-sm);
    border: none;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 500;
    white-space: nowrap;
  }

  /* Seamless hit area: eliminate 2px gap and 2px track padding */
  .toolbar-pill::before {
    content: "";
    position: absolute;
    inset: -2px -1px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .toolbar-pill:first-child::before {
    left: -2px;
  }
  .toolbar-pill:last-child::before {
    right: -2px;
  }

  .toolbar-pill[data-active="true"] {
    background: var(--color-surface);
    color: var(--color-tertiary);
    font-weight: 700;
    box-shadow: var(--shadow-card);
  }

  .toolbar-view-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.88rem;
    font-weight: 650;
    color: var(--color-primary);
  }

  .content-toolbar__right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .toolbar-search-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 500;
    flex-shrink: 0;
  }

  .toolbar-search-btn:hover {
    color: var(--color-tertiary);
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, transparent);
    transform: none;
    opacity: 1;
  }

  .toolbar-search-btn__kbd {
    padding: 1px 5px;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    font-family: ui-monospace, monospace;
    font-size: 0.66rem;
    color: var(--color-secondary);
  }

  .cols-switcher {
    display: inline-flex;
    align-items: center;
    padding: 2px;
    gap: 2px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    flex-shrink: 0;
  }

  .cols-btn {
    position: relative;
    padding: 4px 8px;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 600;
  }

  /* Seamless hit area: eliminate 2px gap and 2px track padding */
  .cols-btn::before {
    content: "";
    position: absolute;
    inset: -2px -1px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .cols-btn:first-child::before {
    left: -2px;
  }
  .cols-btn:last-child::before {
    right: -2px;
  }

  .cols-btn:hover {
    color: var(--color-primary);
    transform: none;
    opacity: 1;
  }

  .cols-btn[data-active="true"] {
    background: var(--color-surface);
    color: var(--color-tertiary);
    box-shadow: var(--shadow-card);
  }

  .toolbar-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 32px;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-secondary);
    font-size: 0.85rem;
  }

  .toolbar-icon-btn:hover,
  .toolbar-icon-btn[data-active="true"] {
    color: var(--color-tertiary);
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, transparent);
    transform: none;
    opacity: 1;
  }

  .mobile-sidebar-btn,
  .mobile-activity-btn {
    display: none;
  }

  /* Scrollable Inner Canvas */
  .content-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 14px 16px 28px;
    background: color-mix(in srgb, var(--color-neutral) 55%, var(--color-surface));
  }

  .spotlight-bar {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 8px;
  }

  .spotlight-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px;
    font-size: 0.72rem;
    font-weight: 600;
    background: transparent;
    color: var(--color-secondary);
  }

  .spotlight-toggle:hover {
    color: var(--color-tertiary);
    transform: none;
  }

  .spot-card {
    position: relative;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 14px 16px;
    box-shadow: var(--shadow-card);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
    min-height: 204px;
    overflow: hidden;
  }

  /* Full-Cell Featured Film Poster */
  .spot-card--film {
    background: #191816;
    border-color: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    cursor: pointer;
    transition:
      border-color 180ms ease,
      box-shadow 180ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .spot-card--film:hover {
      border-color: var(--color-tertiary);
      box-shadow: var(--shadow-card-hover);
    }

    .spot-card--film:hover .spot-film-bg {
      transform: scale(1.04);
    }

    .spot-card--film:hover .spot-film-play {
      background: var(--color-tertiary);
      border-color: var(--color-tertiary);
      transform: scale(1.08);
    }
  }

  .spot-film-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 240ms var(--ease-out);
  }

  .spot-film-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      rgba(15, 14, 13, 0.94) 0%,
      rgba(15, 14, 13, 0.45) 54%,
      rgba(15, 14, 13, 0.42) 100%
    );
    pointer-events: none;
  }

  .spot-film-top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .spot-film-kicker {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: rgba(255, 255, 255, 0.88);
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
  }

  .spot-film-model {
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 700;
    background: rgba(25, 25, 24, 0.72);
    backdrop-filter: blur(6px);
    border: 1px solid rgba(255, 255, 255, 0.18);
    color: #ffffff;
    white-space: nowrap;
  }

  .spot-film-center {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .spot-film-play {
    width: 42px;
    height: 42px;
    border-radius: 999px;
    background: rgba(25, 25, 24, 0.76);
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #ffffff;
    font-size: 0.9rem;
    display: flex;
    align-items: center;
    justify-content: center;
    padding-left: 3px;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    transition:
      transform 180ms var(--ease-out),
      background-color 180ms ease,
      border-color 180ms ease;
  }

  .spot-film-bottom {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .spot-film-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 8px;
  }

  .spot-film-title-btn {
    display: block;
    padding: 0;
    background: transparent;
    color: #ffffff;
    font-size: 1rem;
    font-weight: 700;
    text-align: left;
    text-decoration: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .spot-film-title-btn:hover {
    color: #f4b2a7;
    transform: none;
    opacity: 1;
  }

  .spot-film-meta {
    font-size: 0.74rem;
    color: rgba(255, 255, 255, 0.76);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .spot-film-actions {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .spot-film-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border-radius: var(--radius-md);
    background: rgba(255, 255, 255, 0.14);
    backdrop-filter: blur(6px);
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: #ffffff;
    font-size: 0.74rem;
    font-weight: 600;
    text-decoration: none;
  }

  .spot-film-btn:hover {
    background: rgba(255, 255, 255, 0.24);
    transform: none;
    opacity: 1;
  }

  .spot-film-btn--primary {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
  }

  .spot-film-btn--primary:hover {
    background: color-mix(in srgb, var(--color-tertiary) 88%, #000);
  }

  /* Full-Cell Quote Spark Spotlight */
  .spot-card--quote {
    background: #efe8da;
    border-color: #dcd0bc;
  }

  :global(html[data-theme="dark"]) .spot-card--quote {
    background: #2a241d;
    border-color: #41372b;
  }

  .spot-quote-watermark {
    position: absolute;
    top: -12px;
    left: 10px;
    font-family: Georgia, serif;
    font-size: 5rem;
    line-height: 1;
    color: color-mix(in srgb, #a67c3d 18%, transparent);
    pointer-events: none;
    user-select: none;
  }

  /* Interactive Studio Spotlight */
  .spot-card--play {
    background-color: #faf3f1;
    background-image: radial-gradient(
      color-mix(in srgb, var(--color-tertiary) 18%, transparent) 1px,
      transparent 1px
    );
    background-size: 14px 14px;
    border-color: color-mix(in srgb, var(--color-tertiary) 24%, transparent);
  }

  :global(html[data-theme="dark"]) .spot-card--play {
    background-color: #261f1d;
    border-color: color-mix(in srgb, var(--color-tertiary) 28%, transparent);
  }

  .spot-card__head {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: nowrap;
  }

  .spot-card__label {
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .spot-chip {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
    color: var(--color-tertiary);
    white-space: nowrap;
  }

  .spot-quote {
    position: relative;
    z-index: 1;
    margin: auto 0;
  }

  .spot-quote p {
    margin: 0 0 8px;
    font-family: Georgia, serif;
    font-style: italic;
    font-size: 1.02rem;
    line-height: 1.5;
    color: var(--color-primary);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .spot-desc {
    margin: auto 0;
    font-size: 0.86rem;
    color: var(--color-primary);
    line-height: 1.5;
  }

  .spot-card__actions,
  .spot-card__mini-btns {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  .spot-action {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-primary);
    font-size: 0.76rem;
    font-weight: 600;
    text-decoration: none;
  }

  .spot-action:hover {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  .spot-action--accent {
    background: color-mix(in srgb, var(--color-tertiary) 12%, var(--color-surface));
    border-color: color-mix(in srgb, var(--color-tertiary) 40%, transparent);
    color: var(--color-tertiary);
  }

  .spot-mini-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-secondary);
    font-size: 0.72rem;
    font-weight: 500;
    text-decoration: none;
  }

  .spot-mini-btn:hover,
  .spot-mini-btn[data-active="true"] {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  .active-filter-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
    padding: 8px 12px;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
  }

  /* True Left-to-Right Fluid Masonry Grid (matching Notes workspace) */
  .masonry-grid {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    width: 100%;
  }

  .masonry-grid--single {
    max-width: 780px;
    margin: 0 auto;
  }

  .masonry-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1 1 0;
    min-width: 0;
  }

  /* Loading Skeleton Grid */
  .bento-grid {
    display: grid;
    gap: 12px;
    align-items: stretch;
  }

  .bento-grid[data-cols="1"] {
    grid-template-columns: minmax(0, 780px);
    justify-content: center;
  }

  .bento-grid[data-cols="2"] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .bento-grid[data-cols="3"] {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .bento-grid[data-cols="auto"] {
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  }

  @container content-box (max-width: 900px) {
    .bento-grid[data-cols="3"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container content-box (max-width: 720px) {
    .content-toolbar {
      gap: 6px;
    }

    .toolbar-search-btn__label,
    .toolbar-search-btn__kbd {
      display: none;
    }

    .toolbar-search-btn {
      width: 32px;
      padding: 0;
      justify-content: center;
    }
  }

  @container content-box (max-width: 600px) {
    .bento-grid[data-cols="2"],
    .bento-grid[data-cols="3"],
    .bento-grid[data-cols="auto"] {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .skeleton-box {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 16px;
  }

  .empty-box {
    padding: 40px 20px;
    text-align: center;
    color: var(--color-secondary);
    background: var(--color-surface);
    border: 1px dashed var(--color-border);
    border-radius: var(--radius-lg);
  }

  .sentinel {
    height: 1px;
  }

  .load-more-row {
    margin-top: 12px;
  }

  .load-more-error-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 16px 12px;
  }

  .end-marker {
    text-align: center;
    padding: 20px;
  }

  /* Films & Notes View Headers + Cards */
  .view-intro-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    margin-bottom: 14px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
  }

  .view-intro-title {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 700;
  }

  /* Full-Cell AI Film Posters */
  .film-card {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 270px;
    padding: 14px 16px;
    background: #191816;
    color: #ffffff;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: var(--radius-lg);
    overflow: hidden;
    box-shadow: var(--shadow-card);
    cursor: pointer;
    transition:
      border-color 180ms ease,
      box-shadow 180ms ease;
  }

  .film-card--single {
    min-height: 360px;
  }

  @media (hover: hover) and (pointer: fine) {
    .film-card:hover {
      border-color: var(--color-tertiary);
      box-shadow: var(--shadow-card-hover);
    }

    .film-card:hover .film-card__bg {
      transform: scale(1.04);
    }

    .film-card:hover .film-card__play {
      background: var(--color-tertiary);
      border-color: var(--color-tertiary);
      transform: scale(1.08);
    }
  }

  .film-card__bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 240ms var(--ease-out);
  }

  .film-card__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      rgba(14, 13, 12, 0.94) 0%,
      rgba(14, 13, 12, 0.45) 50%,
      rgba(14, 13, 12, 0.38) 100%
    );
    pointer-events: none;
  }

  .film-card__top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .film-card__model-pill {
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 700;
    background: rgba(25, 25, 24, 0.72);
    backdrop-filter: blur(6px);
    border: 1px solid rgba(255, 255, 255, 0.18);
    color: #ffffff;
    white-space: nowrap;
  }

  .film-card__top-right {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .film-card__duration {
    padding: 3px 7px;
    border-radius: var(--radius-sm);
    background: rgba(25, 25, 24, 0.72);
    color: rgba(255, 255, 255, 0.9);
    font-size: 0.7rem;
    font-weight: 600;
  }

  .film-card__icon-btn {
    width: 28px;
    height: 28px;
    padding: 0;
    justify-content: center;
    border-radius: var(--radius-md);
    background: rgba(25, 25, 24, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.18);
    color: #ffffff;
    font-size: 0.76rem;
    backdrop-filter: blur(4px);
  }

  .film-card__icon-btn:hover {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  .film-card__center {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 10px 0;
    pointer-events: none;
  }

  .film-card__play {
    width: 50px;
    height: 50px;
    border-radius: 999px;
    background: rgba(25, 25, 24, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.24);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    padding-left: 3px;
    font-size: 1.05rem;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.38);
    transition:
      background-color 180ms ease,
      border-color 180ms ease,
      transform 180ms var(--ease-out);
  }

  .film-card__bottom {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .film-card__creator {
    font-size: 0.74rem;
    color: rgba(255, 255, 255, 0.76);
  }

  .film-card__title {
    margin: 0;
    font-size: 1.12rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .film-card__title .film-title-btn {
    color: #ffffff;
  }

  .film-card:hover .film-card__title .film-title-btn {
    color: #f4b2a7;
  }

  .film-card__logline {
    margin: 0;
    font-size: 0.83rem;
    line-height: 1.45;
    color: rgba(255, 255, 255, 0.82);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .film-card__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 2px;
  }

  .film-tag {
    padding: 2px 7px;
    border-radius: var(--radius-sm);
    background: rgba(255, 255, 255, 0.14);
    color: rgba(255, 255, 255, 0.9);
    font-size: 0.7rem;
    font-weight: 500;
  }

  .film-title-btn {
    display: block;
    padding: 0;
    background: transparent;
    color: var(--color-primary);
    text-align: left;
    text-decoration: none;
    white-space: normal;
    font-weight: 650;
    font-size: inherit;
  }

  .film-title-btn:hover {
    color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  .film-card__actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  /* Playground Grid */
  .playground-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
    gap: 12px;
  }

  .play-box {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 16px;
    box-shadow: var(--shadow-card);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .play-box--wide {
    grid-column: 1 / -1;
  }

  .play-box__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .play-box__head h2 {
    margin: 0;
    font-size: 1rem;
  }

  .play-theme-pills,
  .play-box__actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .play-desc {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1.55;
  }

  .quote-studio-card {
    padding: 20px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    transition: background-color 0.2s ease, color 0.2s ease;
  }

  .quote-studio-card[data-quote-theme="paper"] {
    background: #f7f6f3;
    color: #191918;
  }

  .quote-studio-card[data-quote-theme="ink"] {
    background: #191918;
    color: #f7f6f3;
  }

  .quote-studio-card[data-quote-theme="coral"] {
    background: #b55c4d;
    color: #ffffff;
  }

  .quote-studio-card__text {
    margin: 0 0 12px;
    font-family: Georgia, serif;
    font-style: italic;
    font-size: 1.08rem;
    line-height: 1.5;
  }

  .quote-studio-card__footer {
    display: flex;
    justify-content: space-between;
    font-size: 0.78rem;
    opacity: 0.8;
  }

  .projects-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .project-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  /* 3. Compact Workspace Dock (Footer replacement) */
  .workspace-dock {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 12px;
    min-height: 36px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card);
    font-size: 0.76rem;
  }

  .workspace-dock__left,
  .workspace-dock__right {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .dock-pulse {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--color-tertiary);
    flex-shrink: 0;
  }

  .dock-brand {
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dock-pill {
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-secondary);
    font-family: ui-monospace, monospace;
    font-size: 0.68rem;
  }

  .dock-pill:hover {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
    transform: none;
  }

  .dock-action {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: var(--radius-sm);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    color: var(--color-primary);
    font-size: 0.72rem;
    font-weight: 500;
  }

  .dock-action:hover {
    color: var(--color-tertiary);
    border-color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  .dock-link {
    color: var(--color-secondary);
    font-size: 0.75rem;
    white-space: nowrap;
  }

  .dock-link:hover {
    color: var(--color-tertiary);
  }

  /* Mobile Spotlight Horizontal Carousel & Top-Layer Drawers */
  .mobile-spotlight-strip {
    display: none;
  }

  .masonry-spot-item {
    display: contents;
  }

  /* Native swipeable mobile drawer (<dialog>) */
  .mobile-nav-drawer {
    --drawer-width: min(320px, 84dvw, calc(100dvw - 24px));
    --drawer-backdrop: 0;
    inset: 0;
    width: auto;
    height: auto;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    background: transparent;
    border: 0;
    overflow: visible;
  }

  .mobile-nav-drawer::backdrop {
    background: #191918;
    opacity: calc(var(--drawer-backdrop) * 0.48);
  }

  .mobile-nav-drawer__scroller {
    position: relative;
    display: grid;
    grid-template-columns: var(--drawer-width) 100%;
    overflow-x: scroll;
    overscroll-behavior: none;
    scrollbar-width: none;
    scroll-snap-type: x mandatory;
  }

  .mobile-nav-drawer__scroller::-webkit-scrollbar {
    display: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .mobile-nav-drawer__scroller {
      scroll-behavior: smooth;
    }
  }

  .mobile-nav-drawer__scroller::after {
    content: "";
    scroll-snap-align: end;
    scroll-initial-target: nearest;
  }

  .mobile-nav-drawer__sheet {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100svh;
    padding: max(12px, env(safe-area-inset-top, 0px)) 12px max(16px, env(safe-area-inset-bottom, 0px));
    background: var(--color-neutral);
    border-right: 1px solid var(--color-border);
    box-shadow: var(--shadow-modal);
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-snap-align: start;
    box-sizing: border-box;
  }

  @supports (animation-timeline: scroll()) {
    .mobile-nav-drawer {
      timeline-scope: --mobile-drawer-fade;
      animation: fade-mobile-drawer-backdrop linear both;
      animation-timeline: --mobile-drawer-fade;
    }

    .mobile-nav-drawer__scroller {
      scroll-timeline: --mobile-drawer-fade x;
    }

    @property --drawer-backdrop {
      syntax: "<number>";
      inherits: true;
      initial-value: 0;
    }

    @keyframes fade-mobile-drawer-backdrop {
      0% {
        --drawer-backdrop: 1;
      }
      100% {
        --drawer-backdrop: 0;
      }
    }
  }

  .mobile-sidebar-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 4px;
    flex-shrink: 0;
  }

  .mobile-activity-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .mobile-activity-card .space-btn {
    flex: 1 1 auto;
    min-width: 0;
  }

  .mobile-activity-card__daily {
    flex-shrink: 0;
    white-space: nowrap;
  }

  .mobile-drawer-footer {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 4px 4px;
    border-top: 1px solid var(--color-border);
    margin-top: auto;
  }

  .mobile-drawer-footer__links {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
  }

  /* Mobile Activity Bottom Sheet */
  .activity-sheet {
    margin: auto 0 0 0;
    padding: 0;
    border: none;
    border-top: 1px solid var(--color-border);
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    width: 100vw;
    max-width: 100vw;
    max-height: 82dvh;
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-modal);
    overflow: hidden;
    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 300ms;
    transition-timing-function: var(--ease-drawer);
    transition-behavior: allow-discrete;
  }

  @media (prefers-reduced-motion: no-preference) {
    .activity-sheet {
      transform: translateY(100%);
    }
  }

  :is(.activity-sheet[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: translateY(0);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: translateY(100%);
      }
    }
  }

  .activity-sheet::backdrop {
    background-color: rgba(25, 25, 24, 0);
    backdrop-filter: blur(0px);
    transition-property: background-color, backdrop-filter, display, overlay;
    transition-duration: 240ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  :is(.activity-sheet[open]):where(:not([data-closing]))::backdrop {
    background-color: rgba(25, 25, 24, 0.45);
    backdrop-filter: blur(3px);

    @starting-style {
      background-color: rgba(25, 25, 24, 0);
      backdrop-filter: blur(0px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .activity-sheet,
    .activity-sheet::backdrop {
      transition-duration: 120ms;
      transform: none;
    }

    .spot-film-bg,
    .film-card__bg,
    .spot-film-play,
    .film-card__play {
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    .spot-card--film:hover .spot-film-bg,
    .spot-card--film:hover .spot-film-play,
    .film-card:hover .film-card__bg,
    .film-card:hover .film-card__play {
      transform: none;
    }
  }

  .activity-sheet__panel {
    display: flex;
    flex-direction: column;
    max-height: 82dvh;
    padding-bottom: max(12px, env(safe-area-inset-bottom, 0px));
  }

  .activity-sheet__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--color-border);
  }

  .activity-sheet__title-group {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .activity-sheet__title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
  }

  .activity-sheet__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .activity-sheet__body {
    padding: 8px 14px 12px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  @media (max-width: 960px) {
    .activity-box {
      display: none;
    }

    .workspace-sidebar {
      display: none;
    }

    .desktop-sidebar-btn {
      display: none;
    }

    .mobile-sidebar-btn,
    .mobile-activity-btn {
      display: inline-flex;
    }
  }

  @media (max-width: 640px) {
    .workspace-shell {
      padding: 0;
      gap: 0;
      background: var(--color-neutral);
    }

    .content-box {
      border: none;
      border-radius: 0;
      box-shadow: none;
      background: transparent;
    }

    .content-toolbar {
      padding: 8px 12px;
    }

    .workspace-dock {
      display: none;
    }

    .cols-switcher {
      display: none;
    }

    .content-scroll {
      padding: 10px 12px max(24px, env(safe-area-inset-bottom, 0px));
      background: var(--color-neutral);
    }

    .mobile-spotlight-strip {
      display: flex;
      gap: 10px;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      margin: 0 -2px 12px;
      padding: 2px;
    }

    .mobile-spotlight-strip::-webkit-scrollbar {
      display: none;
    }

    .mobile-spotlight-slide {
      flex: 0 0 84%;
      min-width: 0;
      scroll-snap-align: start;
      display: flex;
    }

    .mobile-spotlight-slide > :global(.spot-card) {
      width: 100%;
      min-height: 168px;
      padding: 12px 14px;
    }

    .masonry-spot-item {
      display: none;
    }

    .view-intro-box {
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 14px;
    }

    .project-row {
      flex-direction: column;
      align-items: flex-start;
    }

    .activity-box__hint,
    .dock-brand,
    .hide-xs {
      display: none;
    }
  }
</style>
