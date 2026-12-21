<script lang="ts">
  import { onMount } from "svelte"
  import FeedItem from "./FeedItem.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"
  import FilterBar from "./FilterBar.svelte"
  import Heatmap from "./Heatmap.svelte"
  import TagCloud from "./TagCloud.svelte"
  import type { Locale, Messages } from "../lib/i18n"

  type FilterType = "all" | "post" | "article" | "image" | "link" | "code" | "video" | "quote"

  interface FeedItemData {
    id: string
    type: Exclude<FilterType, "all">
    slug: string
    title: string
    summary: string | null
    externalUrl: string | null
    publishedAt: string
    tagNames: string[]
    previewImages?: {
      url: string
      thumbnailUrl: string | null
      width?: number | null
      height?: number | null
      alt?: string
    }[]
    excerpt?: string | null
  }

  interface TagData {
    name: string
    slug: string
    count: number
  }

  interface Props {
    initialTags?: TagData[]
    locale: Locale
    messages: Messages
  }

  const { initialTags = [], locale, messages }: Props = $props()

  let items = $state.raw<FeedItemData[]>([])
  let nextCursor = $state<string | null>(null)
  let loading = $state(false)
  let loadingMore = $state(false)
  let activeType = $state<FilterType>("all")
  let activeTag = $state<string | undefined>(undefined)
  let error = $state<string | null>(null)
  let sentinelEl = $state<Element | null>(null)
  let dateJumpTarget = $state<string | null>(null)

  // Intersection observer for infinite scroll
  $effect(() => {
    if (!sentinelEl) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore && nextCursor) {
          loadMore()
        }
      },
      { rootMargin: "200px" },
    )
    observer.observe(sentinelEl)
    return () => observer.disconnect()
  })

  async function loadFeed(reset = true) {
    if (loading) return
    if (reset) {
      loading = true
      items = []
      nextCursor = null
    }
    error = null

    const params = new URLSearchParams()
    if (activeType !== "all") params.set("type", activeType)
    if (activeTag) params.set("tag", activeTag)
    if (dateJumpTarget) {
      // Load items from the target date (add 1 day to get inclusive)
      const d = new Date(dateJumpTarget)
      d.setDate(d.getDate() + 1)
      params.set("cursor", d.toISOString())
      dateJumpTarget = null
    }

    try {
      const res = await fetch(`/api/feed.json?${params}`)
      if (!res.ok) throw new Error("Feed load failed")
      const data = (await res.json()) as { items: FeedItemData[]; nextCursor: string | null }
      items = data.items
      nextCursor = data.nextCursor
    } catch {
      error = messages["feed.loadError"]
    } finally {
      loading = false
    }
  }

  async function loadMore() {
    if (loadingMore || !nextCursor) return
    loadingMore = true

    const params = new URLSearchParams()
    if (activeType !== "all") params.set("type", activeType)
    if (activeTag) params.set("tag", activeTag)
    params.set("cursor", nextCursor)

    try {
      const res = await fetch(`/api/feed.json?${params}`)
      const data = (await res.json()) as { items: FeedItemData[]; nextCursor: string | null }
      items = [...items, ...data.items]
      nextCursor = data.items.length === 0 ? null : data.nextCursor
    } catch {
      // silently fail on load-more
    } finally {
      loadingMore = false
    }
  }

  function onTypeChange(type: FilterType | "note") {
    if (type === "note") return
    activeType = type
    syncUrl()
    loadFeed(true)
  }

  function onTagClick(slug: string) {
    activeTag = activeTag === slug ? undefined : slug
    syncUrl()
    loadFeed(true)
  }

  function onHeatmapDateSelect(date: string) {
    dateJumpTarget = date
    activeType = "all"
    activeTag = undefined
    syncUrl()
    loadFeed(true)
  }

  /** Reflect the current filter in the URL so it can be shared/bookmarked */
  function syncUrl() {
    const params = new URLSearchParams(window.location.search)
    if (activeType !== "all") params.set("type", activeType)
    else params.delete("type")
    if (activeTag) params.set("tag", activeTag)
    else params.delete("tag")
    const query = params.toString()
    const next = query ? `?${query}` : window.location.pathname
    window.history.replaceState(null, "", next)
  }

  onMount(() => {
    const params = new URLSearchParams(window.location.search)
    const typeParam = params.get("type") as FilterType | null
    const validTypes: FilterType[] = ["post", "article", "image", "link", "code", "video", "quote"]
    if (typeParam && validTypes.includes(typeParam)) activeType = typeParam
    activeTag = params.get("tag") ?? undefined

    void loadFeed(true)
  })
</script>

<div class="feed-root">
  <!-- Heatmap section -->
  <div class="feed-section heatmap-section">
    <div class="section-inner">
      <Heatmap onDateSelect={onHeatmapDateSelect} {locale} {messages} />
    </div>
  </div>

  <!-- Filter bar -->
  <div class="feed-section filter-section">
    <div class="section-inner">
      <FilterBar activeType={activeType} onTypeChange={onTypeChange} {messages} />
    </div>
  </div>

  <!-- Tag Cloud -->
  {#if initialTags.length > 0}
    <div class="feed-section">
      <div class="section-inner">
        <TagCloud
          tags={initialTags}
          activeTag={activeTag}
          onTagClick={onTagClick}
          {messages}
        />
      </div>
    </div>
  {/if}

  <!-- Active tag indicator -->
  {#if activeTag}
    <div class="section-inner active-filter-row">
      <span class="meta">{messages["feed.filteringBy"]}</span>
      <span class="tag" data-active="true">#{activeTag}</span>
      <button
        type="button"
        data-variant="ghost"
        data-size="sm"
        onclick={() => { activeTag = undefined; syncUrl(); loadFeed(true) }}
      >
        ✕ {messages["feed.clear"]}
      </button>
    </div>
  {/if}

  <!-- Feed list -->
  <div class="feed-list">
    {#if loading}
      {#each Array.from({ length: 5 }) as _, i (i)}
        <div class="skeleton-card">
          <div class="skeleton" style="width:80px; height:18px; margin-bottom:10px;"></div>
          <div class="skeleton" style="width:70%; height:22px; margin-bottom:8px;"></div>
          <div class="skeleton" style="width:90%; height:14px;"></div>
        </div>
      {/each}
    {:else if error}
      <div class="banner banner--error">{error}</div>
    {:else if items.length === 0}
      <div class="empty-state">
        <p>
          {messages["feed.empty"]}{activeType !== "all" || activeTag ? messages["feed.emptyTryClear"] : ""}
        </p>
      </div>
    {:else}
      <VirtualWindow
        {items}
        getKey={(item) => item.id}
        layout="list"
        estimateSize={160}
        gap={12}
      >
        {#snippet item(feedItem)}
          <FeedItem item={feedItem} onTagClick={onTagClick} {locale} {messages} />
        {/snippet}
      </VirtualWindow>

      <!-- Infinite scroll sentinel -->
      {#if nextCursor}
        <div class="sentinel" bind:this={sentinelEl}></div>
        {#if loadingMore}
          <div class="load-more-indicator">
            <div class="skeleton" style="width:100%; height:100px; border-radius:var(--radius-lg);"></div>
          </div>
        {/if}
      {:else if items.length > 0}
        <div class="end-marker meta">{messages["feed.endMarker"]}</div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .feed-root {
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .feed-section {
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-border);
  }

  .heatmap-section {
    background: var(--color-neutral);
  }

  .section-inner {
    width: 100%;
    max-width: min(var(--content-width), 100%);
    margin: 0 auto;
    padding: 0 var(--spacing-md);
    min-width: 0;
    box-sizing: border-box;
  }

  .filter-section {
    position: sticky;
    top: 56px;
    z-index: 40;
    background: color-mix(in srgb, var(--color-surface) 90%, transparent);
    backdrop-filter: blur(10px);
  }

  .filter-section .section-inner {
    padding: 10px var(--spacing-md);
  }

  .active-filter-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: var(--spacing-sm) var(--spacing-md);
  }

  .feed-list {
    max-width: var(--content-width);
    margin: 0 auto;
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .skeleton-card {
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    padding: 20px 24px;
    border: 1px solid var(--color-border);
  }

  .empty-state {
    text-align: center;
    padding: var(--spacing-xl);
    color: var(--color-secondary);
  }

  .sentinel {
    height: 1px;
  }

  .load-more-indicator {
    padding: 4px 0;
  }

  .end-marker {
    text-align: center;
    padding: var(--spacing-lg);
  }
</style>
