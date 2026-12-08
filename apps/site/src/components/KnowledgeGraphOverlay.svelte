<script lang="ts">
  import { onMount } from "svelte"
  import { getMemoMaturityInfo, type KnowledgeEntityType } from "../lib/knowledge/refs"
  import { computeFloatingPopoverPosition, isPrimaryUnmodifiedClick } from "../lib/notes/linkMenu"

  interface Props {
    containerSelector?: string
    locale?: string
  }

  interface PreviewData {
    targetType: KnowledgeEntityType
    targetId: string
    status: "active" | "removed" | "unavailable"
    title: string
    description: string
    href: string | null
    contentType: string | null
    maturity: string | null
    updatedAt: string | null
  }

  interface DrawerBacklink {
    sourceType: KnowledgeEntityType
    sourceId: string
    title: string
    description: string
    href: string
    contentType: string | null
    maturity: string | null
    updatedAt: string
  }

  interface DetailData {
    entityType: KnowledgeEntityType
    id: string
    contentType: string | null
    slug: string | null
    title: string
    description: string
    bodyHtml: string
    href: string
    tags: string[]
    maturity: string | null
    publishedAt: string | null
    updatedAt: string
    backlinks: DrawerBacklink[]
  }

  interface HoverState {
    type: KnowledgeEntityType
    id: string
    anchorRect: DOMRect
    preview: PreviewData
  }

  interface HistoryEntry {
    type: KnowledgeEntityType
    id: string
  }

  const { containerSelector = "main, .content-page, .note-solo-viewport", locale = "en" }: Props =
    $props()

  const previewCache = new Map<string, PreviewData>()
  const detailCache = new Map<string, DetailData>()

  let hoverState = $state<HoverState | null>(null)
  let hoverOpenTimer: ReturnType<typeof setTimeout> | undefined
  let hoverCloseTimer: ReturnType<typeof setTimeout> | undefined

  let drawerOpen = $state(false)
  let drawerLoading = $state(false)
  let drawerError = $state<string | null>(null)
  let drawerDetail = $state.raw<DetailData | null>(null)
  let historyStack = $state<HistoryEntry[]>([])
  let drawerBodyEl = $state<HTMLDivElement | null>(null)
  let drawerCloseBtn = $state<HTMLButtonElement | null>(null)
  let previousFocusEl: HTMLElement | null = null
  let drawerRequestId = 0
  let drawerAbortController: AbortController | null = null

  const canGoBack = $derived(historyStack.length > 1)

  function getActiveLocale(): string {
    if (typeof window !== "undefined") {
      const urlLang = new URLSearchParams(window.location.search).get("lang")?.trim()
      if (urlLang === "vi" || urlLang === "en" || urlLang === "zh") return urlLang
    }
    return locale
  }

  const hoverCardPos = $derived.by(() => {
    if (!hoverState || typeof window === "undefined") return null
    return computeFloatingPopoverPosition(
      hoverState.anchorRect,
      { width: window.innerWidth, height: window.innerHeight },
      {
        maxWidth: 340,
        minWidth: 250,
        approxHeight: 170,
        minHeight: 110,
        gap: 8,
        align: "start",
      },
    )
  })

  // Lock background scroll and restore focus when drawer toggles
  $effect(() => {
    if (typeof document === "undefined") return
    if (!drawerOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const frame = requestAnimationFrame(() => {
      drawerCloseBtn?.focus()
    })
    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = prevOverflow
    }
  })

  function clearHoverTimers() {
    if (hoverOpenTimer) {
      clearTimeout(hoverOpenTimer)
      hoverOpenTimer = undefined
    }
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer)
      hoverCloseTimer = undefined
    }
  }

  function scheduleCloseHover() {
    if (hoverOpenTimer) {
      clearTimeout(hoverOpenTimer)
      hoverOpenTimer = undefined
    }
    if (hoverCloseTimer) clearTimeout(hoverCloseTimer)
    hoverCloseTimer = setTimeout(() => {
      hoverState = null
    }, 180)
  }

  function dismissHover() {
    clearHoverTimers()
    hoverState = null
  }

  async function fetchPreview(type: KnowledgeEntityType, id: string): Promise<PreviewData | null> {
    const activeLocale = getActiveLocale()
    const key = `${type}:${id}:${activeLocale}`
    const cached = previewCache.get(key)
    if (cached) return cached

    try {
      const res = await fetch(
        `/api/knowledge/preview.json?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}&lang=${encodeURIComponent(activeLocale)}`,
      )
      if (!res.ok) return null
      const data = (await res.json().catch(() => null)) as { ok?: boolean; preview?: PreviewData } | null
      if (data?.ok && data.preview) {
        previewCache.set(key, data.preview)
        return data.preview
      }
    } catch {
      // ignore network error; fallback DOM data remains visible
    }
    return null
  }

  function readRefFromElement(el: HTMLElement): {
    type: KnowledgeEntityType
    id: string
    initialPreview: PreviewData
  } | null {
    const rawType = el.dataset.refType
    const rawId = el.dataset.refId
    if ((rawType !== "content" && rawType !== "memo") || !rawId) return null

    const status =
      el.dataset.refStatus === "removed"
        ? "removed"
        : el.dataset.refStatus === "unavailable"
          ? "unavailable"
          : "active"

    return {
      type: rawType,
      id: rawId,
      initialPreview: {
        targetType: rawType,
        targetId: rawId,
        status,
        title: el.dataset.refTitle || el.textContent?.trim() || "Untitled",
        description: el.dataset.refDesc || "",
        href: el instanceof HTMLAnchorElement ? el.getAttribute("href") : null,
        contentType: el.dataset.refContentType || null,
        maturity: el.dataset.refMaturity || null,
        updatedAt: null,
      },
    }
  }

  function triggerHoverForElement(el: HTMLElement) {
    const parsed = readRefFromElement(el)
    if (!parsed || parsed.initialPreview.status !== "active") return

    clearHoverTimers()
    hoverOpenTimer = setTimeout(async () => {
      if (!el.isConnected || drawerOpen) return
      const rect = el.getBoundingClientRect()
      const activeLocale = getActiveLocale()
      const key = `${parsed.type}:${parsed.id}:${activeLocale}`
      const initial = previewCache.get(key) ?? parsed.initialPreview
      hoverState = {
        type: parsed.type,
        id: parsed.id,
        anchorRect: rect,
        preview: initial,
      }

      if (!previewCache.has(key)) {
        const fresh = await fetchPreview(parsed.type, parsed.id)
        if (fresh && hoverState?.type === parsed.type && hoverState?.id === parsed.id) {
          hoverState = { ...hoverState, preview: fresh }
        }
      }
    }, 180)
  }

  async function loadDrawerEntry(type: KnowledgeEntityType, id: string) {
    drawerAbortController?.abort()
    drawerAbortController = null
    const reqId = ++drawerRequestId

    drawerOpen = true
    drawerError = null
    const activeLocale = getActiveLocale()
    const key = `${type}:${id}:${activeLocale}`
    const cached = detailCache.get(key)
    if (cached) {
      drawerDetail = cached
      drawerLoading = false
      if (drawerBodyEl) drawerBodyEl.scrollTop = 0
      return
    }

    drawerLoading = true
    const controller = new AbortController()
    drawerAbortController = controller

    try {
      const res = await fetch(
        `/api/knowledge/detail.json?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}&lang=${encodeURIComponent(activeLocale)}`,
        { signal: controller.signal },
      )
      if (reqId !== drawerRequestId || !drawerOpen) return
      if (!res.ok) {
        drawerDetail = null
        drawerError =
          res.status === 404 ? "This item is private or has been removed." : "Could not load item."
        return
      }
      const data = (await res.json().catch(() => null)) as { ok?: boolean; detail?: DetailData } | null
      if (reqId !== drawerRequestId || !drawerOpen) return
      if (!data?.ok || !data.detail) {
        drawerDetail = null
        drawerError = "Could not load item."
        return
      }
      detailCache.set(key, data.detail)
      drawerDetail = data.detail
      if (drawerBodyEl) drawerBodyEl.scrollTop = 0
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (reqId !== drawerRequestId || !drawerOpen) return
      drawerDetail = null
      drawerError = "Network error while loading."
    } finally {
      if (reqId === drawerRequestId) {
        drawerLoading = false
        if (drawerAbortController === controller) {
          drawerAbortController = null
        }
      }
    }
  }

  function openInDrawer(type: KnowledgeEntityType, id: string, push = true) {
    dismissHover()
    if (!drawerOpen && typeof document !== "undefined") {
      previousFocusEl = document.activeElement as HTMLElement | null
    }
    if (push) {
      const top = historyStack[historyStack.length - 1]
      if (!top || top.type !== type || top.id !== id) {
        historyStack = [...historyStack, { type, id }]
      }
    }
    void loadDrawerEntry(type, id)
  }

  function goBackInDrawer() {
    if (historyStack.length <= 1) return
    const nextStack = historyStack.slice(0, -1)
    historyStack = nextStack
    const prev = nextStack[nextStack.length - 1]
    if (prev) {
      void loadDrawerEntry(prev.type, prev.id)
    }
  }

  function closeDrawer() {
    drawerAbortController?.abort()
    drawerAbortController = null
    drawerRequestId += 1
    drawerOpen = false
    drawerLoading = false
    drawerError = null
    historyStack = []
    if (previousFocusEl && previousFocusEl.isConnected) {
      previousFocusEl.focus()
    }
    previousFocusEl = null
  }

  function handleDrawerProseClick(e: MouseEvent) {
    if (!isPrimaryUnmodifiedClick(e)) return
    const target = e.target as HTMLElement | null
    const refEl = target?.closest<HTMLElement>('[data-knowledge-ref="true"]')
    if (!refEl) return
    const parsed = readRefFromElement(refEl)
    if (!parsed || parsed.initialPreview.status !== "active") return
    e.preventDefault()
    e.stopPropagation()
    openInDrawer(parsed.type, parsed.id, true)
  }

  function formatShortDate(iso: string | null): string {
    if (!iso) return ""
    const activeLocale = getActiveLocale()
    try {
      return new Intl.DateTimeFormat(
        activeLocale === "vi" ? "vi-VN" : activeLocale === "zh" ? "zh-CN" : "en-US",
        { dateStyle: "medium" },
      ).format(new Date(iso))
    } catch {
      return ""
    }
  }

  onMount(() => {
    const roots = Array.from(document.querySelectorAll<HTMLElement>(containerSelector))
    const targetRoots = roots.length > 0 ? roots : [document.body]

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return
      const target = e.target as HTMLElement | null
      const refEl = target?.closest<HTMLElement>('a[data-knowledge-ref="true"]')
      if (!refEl) return
      triggerHoverForElement(refEl)
    }

    const onPointerOut = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      const refEl = target?.closest<HTMLElement>('a[data-knowledge-ref="true"]')
      if (!refEl) return
      const related = e.relatedTarget as HTMLElement | null
      if (related && refEl.contains(related)) return
      scheduleCloseHover()
    }

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null
      const refEl = target?.closest<HTMLElement>('a[data-knowledge-ref="true"]')
      if (!refEl) return
      if (typeof refEl.matches === "function" && !refEl.matches(":focus-visible")) return
      triggerHoverForElement(refEl)
    }

    const onFocusOut = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null
      if (!target?.closest('a[data-knowledge-ref="true"]')) return
      scheduleCloseHover()
    }

    const onClick = (e: MouseEvent) => {
      if (!isPrimaryUnmodifiedClick(e)) return
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-knowledge-direct-nav="true"]')) return
      const refEl = target?.closest<HTMLElement>('a[data-knowledge-ref="true"]')
      if (!refEl) return
      const parsed = readRefFromElement(refEl)
      if (!parsed || parsed.initialPreview.status !== "active") return
      e.preventDefault()
      e.stopPropagation()
      openInDrawer(parsed.type, parsed.id, true)
    }

    const onCustomOpen = (e: Event) => {
      const ce = e as CustomEvent<{ type?: KnowledgeEntityType; id?: string }>
      if ((ce.detail?.type === "content" || ce.detail?.type === "memo") && ce.detail?.id) {
        openInDrawer(ce.detail.type, ce.detail.id, true)
      }
    }

    const onViewportMove = () => {
      if (hoverState) dismissHover()
    }

    for (const root of targetRoots) {
      root.addEventListener("pointerover", onPointerOver)
      root.addEventListener("pointerout", onPointerOut)
      root.addEventListener("focusin", onFocusIn)
      root.addEventListener("focusout", onFocusOut)
      root.addEventListener("click", onClick)
    }
    window.addEventListener("anh:open-knowledge-drawer", onCustomOpen)
    window.addEventListener("scroll", onViewportMove, { capture: true, passive: true })
    window.addEventListener("resize", onViewportMove, { passive: true })

    return () => {
      clearHoverTimers()
      drawerAbortController?.abort()
      for (const root of targetRoots) {
        root.removeEventListener("pointerover", onPointerOver)
        root.removeEventListener("pointerout", onPointerOut)
        root.removeEventListener("focusin", onFocusIn)
        root.removeEventListener("focusout", onFocusOut)
        root.removeEventListener("click", onClick)
      }
      window.removeEventListener("anh:open-knowledge-drawer", onCustomOpen)
      window.removeEventListener("scroll", onViewportMove, true)
      window.removeEventListener("resize", onViewportMove)
    }
  })
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape") {
      if (drawerOpen) {
        e.preventDefault()
        closeDrawer()
      } else if (hoverState) {
        dismissHover()
      }
    }
  }}
/>

{#if hoverState && hoverCardPos}
  {@const p = hoverState.preview}
  {@const maturityInfo = p.targetType === "memo" ? getMemoMaturityInfo(p.maturity) : null}
  <div
    class="kg-hover-card"
    role="region"
    aria-label="Link preview"
    style:left="{hoverCardPos.left}px"
    style:top={hoverCardPos.top !== null ? `${hoverCardPos.top}px` : undefined}
    style:bottom={hoverCardPos.bottom !== null ? `${hoverCardPos.bottom}px` : undefined}
    style:width="{hoverCardPos.width}px"
    onpointerenter={() => clearHoverTimers()}
    onpointerleave={() => scheduleCloseHover()}
  >
    <div class="kg-hover-card__meta">
      <span class="kg-hover-card__badge">
        {#if maturityInfo}
          <span aria-hidden="true">{maturityInfo.icon}</span>
          <span>Note · {maturityInfo.label}</span>
        {:else}
          <span aria-hidden="true">📰</span>
          <span>
            {p.contentType
              ? p.contentType.charAt(0).toUpperCase() + p.contentType.slice(1)
              : "Article"}
          </span>
        {/if}
      </span>
      {#if p.updatedAt}
        <span class="kg-hover-card__date">{formatShortDate(p.updatedAt)}</span>
      {/if}
    </div>

    <div class="kg-hover-card__title">{p.title}</div>

    {#if p.description}
      <p class="kg-hover-card__desc">{p.description}</p>
    {/if}

    <div class="kg-hover-card__actions">
      <button
        type="button"
        class="kg-hover-card__btn kg-hover-card__btn--primary"
        onclick={() => openInDrawer(p.targetType, p.targetId, true)}
      >
        Open in drawer
      </button>
      {#if p.href}
        <a
          href={p.href}
          class="kg-hover-card__btn kg-hover-card__btn--ghost"
          data-knowledge-direct-nav="true"
        >
          Full page ↗
        </a>
      {/if}
    </div>
  </div>
{/if}

{#if drawerOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="kg-drawer-backdrop" onclick={closeDrawer}>
    <aside
      class="kg-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={drawerDetail?.title ?? "Knowledge reader"}
      onclick={(e) => e.stopPropagation()}
    >
      <header class="kg-drawer__header">
        <div class="kg-drawer__header-left">
          {#if canGoBack}
            <button
              type="button"
              class="kg-drawer__icon-btn"
              onclick={goBackInDrawer}
              title="Back"
              aria-label="Go back in drawer history"
            >
              ←
            </button>
          {/if}

          {#if drawerDetail}
            {@const mat =
              drawerDetail.entityType === "memo" ? getMemoMaturityInfo(drawerDetail.maturity) : null}
            <span class="kg-drawer__type-pill">
              {#if mat}
                <span aria-hidden="true">{mat.icon}</span>
                <span>Note · {mat.label}</span>
              {:else}
                <span aria-hidden="true">📰</span>
                <span>{drawerDetail.contentType ?? "Article"}</span>
              {/if}
            </span>
          {/if}
        </div>

        <div class="kg-drawer__header-right">
          {#if drawerDetail?.href}
            <a href={drawerDetail.href} class="kg-drawer__open-full">Open page ↗</a>
          {/if}
          <button
            bind:this={drawerCloseBtn}
            type="button"
            class="kg-drawer__icon-btn"
            onclick={closeDrawer}
            title="Close (Esc)"
            aria-label="Close drawer"
          >
            ✕
          </button>
        </div>
      </header>

      <div class="kg-drawer__body" bind:this={drawerBodyEl}>
        {#if drawerLoading}
          <div class="kg-drawer__state" role="status">Loading…</div>
        {:else if drawerError}
          <div class="kg-drawer__state kg-drawer__state--error" role="alert">{drawerError}</div>
        {:else if drawerDetail}
          <article class="kg-drawer__article">
            <h2 class="kg-drawer__title">{drawerDetail.title}</h2>
            <div class="kg-drawer__meta">
              {#if drawerDetail.publishedAt}
                <span>{formatShortDate(drawerDetail.publishedAt)}</span>
              {/if}
              {#if drawerDetail.tags.length > 0}
                <span class="kg-drawer__tags">
                  {#each drawerDetail.tags as tag (tag)}
                    <span class="kg-drawer__tag">#{tag}</span>
                  {/each}
                </span>
              {/if}
            </div>

            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="prose kg-drawer__prose" onclick={handleDrawerProseClick}>
              {@html drawerDetail.bodyHtml}
            </div>

            {#if drawerDetail.backlinks.length > 0}
              <section class="kg-drawer__backlinks" aria-label="Referenced by">
                <h3 class="kg-drawer__backlinks-heading">
                  Referenced by ({drawerDetail.backlinks.length})
                </h3>
                <ul class="kg-drawer__backlinks-list">
                  {#each drawerDetail.backlinks as bl (`${bl.sourceType}:${bl.sourceId}`)}
                    <li>
                      <button
                        type="button"
                        class="kg-drawer__backlink-item"
                        onclick={() => openInDrawer(bl.sourceType, bl.sourceId, true)}
                      >
                        <span class="kg-drawer__backlink-title">
                          {bl.sourceType === "memo" ? getMemoMaturityInfo(bl.maturity).icon : "📰"}
                          {bl.title}
                        </span>
                        {#if bl.description}
                          <span class="kg-drawer__backlink-desc">{bl.description}</span>
                        {/if}
                      </button>
                    </li>
                  {/each}
                </ul>
              </section>
            {/if}
          </article>
        {/if}
      </div>
    </aside>
  </div>
{/if}

<style>
  .kg-hover-card {
    position: fixed;
    z-index: 1250;
    background: var(--color-surface);
    color: var(--color-primary);
    border: 1px solid var(--color-border);
    border-radius: 10px;
    padding: 12px 14px;
    box-shadow: var(--shadow-modal, 0 12px 32px rgba(25, 25, 24, 0.14));
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .kg-hover-card__meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.72rem;
    color: var(--color-secondary);
  }

  .kg-hover-card__badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
  }

  .kg-hover-card__title {
    font-size: 0.92rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .kg-hover-card__desc {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--color-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .kg-hover-card__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
  }

  .kg-hover-card__btn {
    font-size: 0.76rem;
    font-weight: 600;
    padding: 5px 10px;
    border-radius: 6px;
    cursor: pointer;
    text-decoration: none;
    border: 1px solid transparent;
    transition: opacity 120ms ease, background 120ms ease;
  }

  .kg-hover-card__btn--primary {
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .kg-hover-card__btn--primary:hover {
    opacity: 0.9;
  }

  .kg-hover-card__btn--ghost {
    background: var(--color-neutral);
    color: var(--color-primary);
    border-color: var(--color-border);
  }

  .kg-hover-card__btn--ghost:hover {
    background: var(--color-surface-hover, var(--color-neutral));
  }

  .kg-drawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1300;
    background: var(--ui-overlay, rgba(25, 25, 24, 0.42));
    display: flex;
    justify-content: flex-end;
  }

  .kg-drawer {
    width: min(640px, 100vw);
    height: 100%;
    background: var(--color-surface);
    color: var(--color-primary);
    border-left: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    box-shadow: var(--shadow-modal, -12px 0 36px rgba(25, 25, 24, 0.18));
  }

  .kg-drawer__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 18px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-neutral);
    flex-shrink: 0;
  }

  .kg-drawer__header-left,
  .kg-drawer__header-right {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .kg-drawer__type-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--color-secondary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    padding: 3px 9px;
    border-radius: 999px;
    text-transform: capitalize;
  }

  .kg-drawer__open-full {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-tertiary);
    text-decoration: none;
    padding: 4px 8px;
    border-radius: 6px;
  }

  .kg-drawer__open-full:hover {
    text-decoration: underline;
  }

  .kg-drawer__icon-btn {
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.9rem;
  }

  .kg-drawer__icon-btn:hover {
    background: var(--color-neutral);
  }

  .kg-drawer__body {
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 24px 28px 40px;
  }

  .kg-drawer__state {
    padding: 40px 16px;
    text-align: center;
    color: var(--color-secondary);
    font-size: 0.92rem;
  }

  .kg-drawer__state--error {
    color: var(--color-tertiary);
  }

  .kg-drawer__title {
    margin: 0 0 8px;
    font-size: 1.5rem;
    line-height: 1.25;
    letter-spacing: -0.02em;
  }

  .kg-drawer__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-size: 0.8rem;
    color: var(--color-secondary);
    margin-bottom: 20px;
  }

  .kg-drawer__tags {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .kg-drawer__tag {
    background: var(--color-neutral);
    padding: 2px 7px;
    border-radius: 4px;
    font-size: 0.74rem;
  }

  .kg-drawer__prose {
    font-size: 0.95rem;
    line-height: 1.65;
  }

  .kg-drawer__backlinks {
    margin-top: 32px;
    padding-top: 20px;
    border-top: 1px solid var(--color-border);
  }

  .kg-drawer__backlinks-heading {
    margin: 0 0 12px;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .kg-drawer__backlinks-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .kg-drawer__backlink-item {
    width: 100%;
    text-align: left;
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    border-radius: 8px;
    padding: 10px 12px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    white-space: normal;
    gap: 4px;
    color: var(--color-primary);
  }

  .kg-drawer__backlink-item:hover {
    border-color: var(--color-tertiary);
  }

  .kg-drawer__backlink-title {
    font-size: 0.88rem;
    font-weight: 600;
  }

  .kg-drawer__backlink-desc {
    font-size: 0.78rem;
    color: var(--color-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
