<script lang="ts">
  import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/svelte/menu"
  import { onDestroy, onMount } from "svelte"
  import ImageGallery from "./ImageGallery.svelte"
  import ImageLightbox, { type LightboxImage } from "./ImageLightbox.svelte"
  import LinkContextMenu from "./LinkContextMenu.svelte"
  import LinkHoverCard from "./LinkHoverCard.svelte"
  import { resolveClickedLightboxImages } from "../lib/ui/imageViewer"
  import { isPrimaryUnmodifiedClick, type LinkContextTarget } from "../lib/notes/linkMenu"
  import {
    buildLinkContextTarget,
    createLinkHoverController,
    isMobileLinkInteractionMode,
    type LinkHoverTarget,
  } from "../lib/notes/linkPreview"
  import { localeFlag, localeLabel, localeToDateLocale, type Locale, type Messages } from "../lib/i18n"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"
  import { toast } from "../lib/toast"

  export interface DrawerPostDetail {
    id: string
    type: "post" | "article" | "image" | "link" | "code" | "video" | "quote"
    slug: string
    title: string
    summary: string | null
    externalUrl: string | null
    publishedAt: string | null
    tagNames: string[]
    locked?: boolean
    readingMinutes?: number
    primaryLocale?: string
    activeLocale?: string
    availableLocales?: string[]
    translations?: Record<
      string,
      {
        title: string
        summary: string | null
        summaryHtml?: string
        bodyHtml: string
        rawBody: string
      }
    >
    coverImage?: {
      url: string
      thumbnailUrl: string | null
      width?: number | null
      height?: number | null
      alt?: string
    } | null
    galleryImages?: LightboxImage[]
    videoEmbed?: { kind: "youtube" | "vimeo" | "link"; embedUrl?: string; watchUrl: string } | null
    commentCount?: number
    fullUrl: string
  }

  export interface DrawerNoteDetail {
    id: string
    title: string
    excerpt: string
    rawContent: string
    bodyHtml: string
    isPinned: boolean
    space: string | null
    tags: string[]
    links: Array<{ url: string; title?: string; description?: string }>
    createdAt: string
    fullUrl: string
  }

  interface Props {
    open: boolean
    mode: "post" | "note" | null
    loading: boolean
    error: string | null
    postDetail: DrawerPostDetail | null
    noteDetail: DrawerNoteDetail | null
    hasPrev: boolean
    hasNext: boolean
    onPrev: () => void
    onNext: () => void
    onClose: () => void
    onTagClick: (slug: string) => void
    locale: Locale
    messages: Messages
  }

  const {
    open,
    mode,
    loading,
    error,
    postDetail,
    noteDetail,
    hasPrev,
    hasNext,
    onPrev,
    onNext,
    onClose,
    onTagClick,
    locale,
    messages,
  }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)
  let userLocaleChoice = $state<{ slug: string; locale: string } | null>(null)
  let shareMenuOpen = $state(false)
  let copiedNoteText = $state(false)
  let copyNoteTimer: ReturnType<typeof setTimeout> | undefined
  let proseLightboxImages = $state.raw<LightboxImage[]>([])
  let proseLightboxOpenIndex = $state<number | null>(null)
  let activeLinkMenu = $state<LinkContextTarget | null>(null)
  let linkHoverTarget = $state<LinkHoverTarget | null>(null)

  const linkHoverController = createLinkHoverController({
    isDisabled: () => !open || Boolean(activeLinkMenu) || proseLightboxOpenIndex !== null,
    onChange: (target) => {
      linkHoverTarget = target
    },
  })

  onDestroy(() => {
    if (copyNoteTimer) clearTimeout(copyNoteTimer)
  })

  function handleProseClick(e: MouseEvent) {
    if (!isPrimaryUnmodifiedClick(e)) return
    const resolved = resolveClickedLightboxImages(e.target, ".drawer-prose")
    if (resolved) {
      e.preventDefault()
      e.stopPropagation()
      proseLightboxImages = resolved.images
      proseLightboxOpenIndex = resolved.index
      return
    }

    const target = e.target as HTMLElement | null
    const linkEl = target?.closest<HTMLAnchorElement>("a[href]")
    if (
      linkEl &&
      isMobileLinkInteractionMode() &&
      (mode === "note" || linkEl.dataset.linkDetails === "true")
    ) {
      e.preventDefault()
      e.stopPropagation()
      linkHoverController.dismiss()
      activeLinkMenu = buildLinkContextTarget(e, linkEl)
    }
  }

  const selectedPostLocale = $derived(
    postDetail && userLocaleChoice?.slug === postDetail.slug
      ? userLocaleChoice.locale
      : postDetail?.activeLocale || postDetail?.primaryLocale || locale,
  )

  $effect(() => {
    const el = dialogEl
    if (!el) return
    if (open && !el.open) {
      el.showModal()
    } else if (!open && el.open) {
      void closeDialogSmoothly(el)
    }
  })

  onMount(() => {
    if (!dialogEl) return
    return wireDialogDismiss(dialogEl, () => {
      shareMenuOpen = false
      proseLightboxOpenIndex = null
      activeLinkMenu = null
      linkHoverController.dismiss()
      onClose()
    })
  })

  const activeTranslation = $derived.by(() => {
    if (!postDetail?.translations) return null
    return (
      postDetail.translations[selectedPostLocale] ??
      postDetail.translations[postDetail.primaryLocale || "vi"] ??
      null
    )
  })

  const displayTitle = $derived.by(() => {
    if (mode === "note") return noteDetail?.title ?? ""
    return activeTranslation?.title || postDetail?.title || ""
  })

  const displaySummary = $derived.by(() => {
    if (mode === "note") return null
    return activeTranslation?.summary ?? postDetail?.summary ?? null
  })

  const displaySummaryHtml = $derived.by(() => {
    if (mode === "note") return ""
    return activeTranslation?.summaryHtml ?? ""
  })

  const quoteAuthor = $derived(
    postDetail?.type === "quote" && displayTitle && displayTitle !== "Quote" ? displayTitle : "",
  )

  const displayBodyHtml = $derived.by(() => {
    if (mode === "note") return noteDetail?.bodyHtml ?? ""
    return activeTranslation?.bodyHtml ?? ""
  })

  const formattedDate = $derived.by(() => {
    const raw = mode === "note" ? noteDetail?.createdAt : postDetail?.publishedAt
    if (!raw) return ""
    return new Date(raw).toLocaleDateString(localeToDateLocale(locale), {
      year: "numeric",
      month: "long",
      day: "numeric",
    })
  })

  const postLangSuffix = $derived(
    postDetail && selectedPostLocale !== (postDetail.primaryLocale || "vi")
      ? `?lang=${encodeURIComponent(selectedPostLocale)}`
      : "",
  )

  const resolvedPostFullUrl = $derived(
    postDetail ? `${postDetail.fullUrl}${postLangSuffix}` : "",
  )

  function getDrawerShareUrl(): string {
    if (typeof window === "undefined") return ""
    if (mode === "note" && noteDetail) {
      return `${window.location.origin}/?view=notes&note=${encodeURIComponent(noteDetail.id)}`
    }
    if (postDetail) {
      return `${window.location.origin}/?item=${encodeURIComponent(postDetail.slug)}&lang=${encodeURIComponent(selectedPostLocale)}`
    }
    return window.location.href
  }

  function getCanonicalShareUrl(): string {
    if (typeof window === "undefined") return ""
    if (mode === "note" && noteDetail) {
      return `${window.location.origin}${noteDetail.fullUrl}`
    }
    if (postDetail) {
      return `${window.location.origin}${resolvedPostFullUrl}`
    }
    return window.location.href
  }

  function getSharedViewUrl(): string {
    if (typeof window === "undefined") return ""
    if (mode === "note" && noteDetail) {
      return `${window.location.origin}/notes/${encodeURIComponent(noteDetail.id)}`
    }
    if (postDetail) {
      return postDetail.type === "quote"
        ? `${window.location.origin}/quotes/${encodeURIComponent(postDetail.slug)}${postLangSuffix}`
        : `${window.location.origin}/share/${encodeURIComponent(postDetail.slug)}${postLangSuffix}`
    }
    return window.location.href
  }

  async function copySharedViewUrl() {
    const ok = await copyToClipboard(getSharedViewUrl())
    if (ok) {
      const msg =
        mode === "note"
          ? messages["toast.copiedNoteLink"]
          : postDetail?.type === "quote"
            ? messages["toast.copiedQuoteLink"]
            : messages["toast.copiedSharedView"]
      toast.success(msg)
    }
    shareMenuOpen = false
  }

  async function copyQuickUrl() {
    const ok = await copyToClipboard(getDrawerShareUrl())
    if (ok) toast.success(messages["toast.copiedQuickLink"])
    shareMenuOpen = false
  }

  async function copyCanonicalUrl() {
    const ok = await copyToClipboard(getCanonicalShareUrl())
    if (ok) toast.success(messages["toast.copiedFullPageLink"])
    shareMenuOpen = false
  }

  async function copyRawText() {
    const text =
      mode === "note"
        ? noteDetail?.rawContent || ""
        : postDetail?.type === "quote"
          ? quoteAuthor
            ? `“${activeTranslation?.rawBody || displaySummary || quoteAuthor}” — ${quoteAuthor}`
            : `“${activeTranslation?.rawBody || displaySummary || ""}”`
          : `${displayTitle}\n${getCanonicalShareUrl()}`
    const ok = await copyToClipboard(text)
    if (ok) {
      if (mode === "note") {
        copiedNoteText = true
        if (copyNoteTimer) clearTimeout(copyNoteTimer)
        copyNoteTimer = setTimeout(() => {
          copiedNoteText = false
        }, 1800)
      }
      const msg =
        mode === "note"
          ? messages["toast.copiedNoteText"]
          : postDetail?.type === "quote"
            ? messages["toast.copiedQuoteText"]
            : messages["toast.copiedTitleAndLink"]
      toast.success(msg)
    }
    shareMenuOpen = false
  }

  async function triggerNativeShare() {
    const url = getCanonicalShareUrl()
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: displayTitle, url })
        shareMenuOpen = false
        return
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return
      }
    }
    await copyQuickUrl()
  }

  function requestClose() {
    activeLinkMenu = null
    linkHoverController.dismiss()
    void closeDialogSmoothly(dialogEl)
  }
</script>

<!-- Native modal drawer: no role="dialog" or aria-modal per native dialog guidance -->
<dialog
  bind:this={dialogEl}
  class="reader-drawer"
  closedby="any"
  aria-labelledby="reader-drawer-title"
>
  <div class="reader-drawer__panel">
    <!-- Top Header -->
    <div class="reader-drawer__header">
      <div class="reader-drawer__header-left">
        {#if mode === "post" && postDetail}
          <span class="badge" data-type={postDetail.type}>
            {messages[`type.${postDetail.type}` as keyof Messages] || postDetail.type}
          </span>
        {:else if mode === "note"}
          <span class="badge">📝 {messages["home.viewNotes"]}</span>
        {/if}
        {#if formattedDate}
          <time class="meta">{formattedDate}</time>
        {/if}
      </div>

      <div class="reader-drawer__header-actions">
        {#if mode === "note" && noteDetail}
          <button
            type="button"
            class="drawer-icon-btn"
            data-copied={copiedNoteText ? "true" : undefined}
            onclick={copyRawText}
            aria-label={copiedNoteText ? messages["copy.copied"] : messages["home.copyNote"]}
            title={copiedNoteText ? messages["copy.copied"] : messages["home.copyNote"]}
          >
            {#if copiedNoteText}
              <span aria-hidden="true">✓</span>
            {:else}
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            {/if}
            <span class="hide-sm">
              {copiedNoteText ? messages["copy.copied"] : messages["home.copyNote"]}
            </span>
          </button>
        {/if}

        <!-- Share Popover Trigger -->
        <div class="share-menu-wrap">
          <Menu bind:open={shareMenuOpen}>
            <MenuTrigger
              class="drawer-icon-btn"
              aria-label={messages["home.shareLink"]}
              title={messages["home.shareLink"]}
            >
              <span aria-hidden="true">🔗</span>
              <span class="hide-sm">{messages["home.shareLink"]}</span>
            </MenuTrigger>

            <MenuContent
              class="share-popover"
              side="bottom"
              align="end"
              sideOffset={6}
              aria-label={messages["home.shareLink"]}
            >
              <MenuItem
                value="shared-view"
                class="share-popover__item"
                onSelect={() => void copySharedViewUrl()}
              >
                ✨ {messages["home.copySharedView"]}
              </MenuItem>
              {#if mode === "post" && postDetail && postDetail.type !== "quote"}
                <MenuItem
                  value="canonical"
                  class="share-popover__item"
                  onSelect={() => void copyCanonicalUrl()}
                >
                  🌐 {messages["home.copyCanonicalLink"]}
                </MenuItem>
              {/if}
              <MenuItem
                value="quick"
                class="share-popover__item"
                onSelect={() => void copyQuickUrl()}
              >
                ⚡ {messages["home.copyQuickLink"]}
              </MenuItem>
              {#if postDetail?.externalUrl}
                <MenuItem
                  value="external"
                  class="share-popover__item"
                  onSelect={async () => {
                    if (postDetail?.externalUrl && (await copyToClipboard(postDetail.externalUrl))) {
                      toast.success(messages["toast.copiedExternalLink"])
                    }
                  }}
                >
                  ↗ {messages["home.copyExternal"]}
                </MenuItem>
              {/if}
              {#if postDetail?.type !== "quote"}
                <MenuItem
                  value="raw-text"
                  class="share-popover__item"
                  onSelect={() => void copyRawText()}
                >
                  📋 {mode === "note" ? messages["home.copyNote"] : messages["copy.label"]}
                </MenuItem>
              {/if}
              {#if typeof navigator !== "undefined" && typeof navigator.share === "function"}
                <MenuItem
                  value="native-share"
                  class="share-popover__item"
                  onSelect={() => void triggerNativeShare()}
                >
                  📤 {messages["post.share"]}
                </MenuItem>
              {/if}
            </MenuContent>
          </Menu>
        </div>

        {#if (mode === "post" && postDetail) || (mode === "note" && noteDetail)}
          <a
            href={mode === "note" ? noteDetail?.fullUrl : resolvedPostFullUrl}
            class="drawer-icon-btn"
            title={messages["home.openFullPage"]}
            aria-label={messages["home.openFullPage"]}
          >
            <span aria-hidden="true">↗</span>
            <span class="hide-sm">{messages["home.openFullPage"]}</span>
          </a>
        {/if}

        <button
          type="button"
          class="drawer-close-btn"
          onclick={requestClose}
          aria-label={messages["home.closeDrawer"]}
          title={messages["home.closeDrawer"]}
        >
          ✕
        </button>
      </div>
    </div>

    <!-- Scrollable Body -->
    <div class="reader-drawer__body box-scroll">
      {#if loading}
        <div class="drawer-loading">
          <div class="skeleton" style="width: 45%; height: 26px; margin-bottom: 12px;"></div>
          <div class="skeleton" style="width: 90%; height: 16px; margin-bottom: 8px;"></div>
          <div class="skeleton" style="width: 80%; height: 16px; margin-bottom: 18px;"></div>
          <div class="skeleton" style="width: 100%; height: 220px;"></div>
        </div>
      {:else if error}
        <div class="banner banner--error">{error}</div>
      {:else if mode === "post" && postDetail}
        {#if postDetail.locked}
          <h1 id="reader-drawer-title" class="drawer-title">{postDetail.title}</h1>
          <div class="drawer-locked-box">
            <p>🔒 {messages["home.protectedNote"]}</p>
            <a class="btn" href={postDetail.fullUrl}>{messages["home.openFullPage"]} →</a>
          </div>
        {:else}
          {#if (postDetail.availableLocales?.length ?? 0) > 1}
            <div class="drawer-lang-row" role="tablist" aria-label={messages["post.availableIn"]}>
              {#each postDetail.availableLocales ?? [] as loc (loc)}
                <button
                  type="button"
                  role="tab"
                  class="drawer-lang-pill"
                  data-active={selectedPostLocale === loc ? "true" : undefined}
                  aria-selected={selectedPostLocale === loc}
                  onclick={() => {
                    if (postDetail) {
                      userLocaleChoice = { slug: postDetail.slug, locale: loc }
                    }
                  }}
                >
                  <span>{localeFlag(loc as Locale) || "🌐"}</span>
                  <span>{localeLabel(loc as Locale) || loc.toUpperCase()}</span>
                </button>
              {/each}
            </div>
          {/if}

          {#if postDetail.type === "quote"}
            <h1 id="reader-drawer-title" class="sr-only">
              {quoteAuthor ? `${messages["type.quote"]} — ${quoteAuthor}` : messages["type.quote"]}
            </h1>

            <div class="drawer-quote-card">
              <span class="drawer-quote-watermark" aria-hidden="true">“</span>
              {#if displayBodyHtml}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <blockquote
                  class="drawer-quote-block drawer-prose"
                  {@attach linkHoverController.attachContainer}
                  onclick={handleProseClick}
                >
                  {@html displayBodyHtml}
                </blockquote>
              {/if}
              {#if quoteAuthor}
                <p class="drawer-quote-author">— {quoteAuthor}</p>
              {/if}
            </div>

            {#if displaySummaryHtml}
              <section class="drawer-quote-notes">
                <h2 class="drawer-quote-notes__label">{messages["quote.notes"]}</h2>
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="prose drawer-prose drawer-quote-notes__body"
                  {@attach linkHoverController.attachContainer}
                  onclick={handleProseClick}
                >
                  {@html displaySummaryHtml}
                </div>
              </section>
            {/if}
          {:else}
            <h1 id="reader-drawer-title" class="drawer-title">{displayTitle}</h1>

            {#if displaySummary}
              <p class="drawer-summary">{displaySummary}</p>
            {/if}

            {#if postDetail.externalUrl && postDetail.type === "link"}
              <div class="drawer-ext-card">
                <a
                  href={postDetail.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="drawer-ext-card__url"
                >
                  🔗 {postDetail.externalUrl} ↗
                </a>
                <button
                  type="button"
                  data-variant="secondary"
                  data-size="sm"
                  onclick={async () => {
                    if (postDetail?.externalUrl && (await copyToClipboard(postDetail.externalUrl))) {
                      toast.success(messages["toast.copiedExternalLink"])
                    }
                  }}
                >
                  {messages["copy.label"]}
                </button>
              </div>
            {/if}

            {#if postDetail.videoEmbed && (postDetail.videoEmbed.kind === "youtube" || postDetail.videoEmbed.kind === "vimeo") && postDetail.videoEmbed.embedUrl}
              <div class="drawer-video">
                <iframe
                  src={postDetail.videoEmbed.embedUrl}
                  title={displayTitle}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowfullscreen
                  loading="lazy"
                ></iframe>
              </div>
            {/if}

            {#if postDetail.coverImage && postDetail.type !== "image"}
              <figure class="drawer-cover">
                <img src={postDetail.coverImage.url} alt={postDetail.coverImage.alt || displayTitle} />
              </figure>
            {/if}

            {#if postDetail.type === "image" && (postDetail.galleryImages?.length ?? 0) > 0}
              <div class="drawer-gallery">
                <ImageGallery images={postDetail.galleryImages ?? []} variant="detail" />
              </div>
            {/if}

            {#if displayBodyHtml}
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="prose drawer-prose"
                {@attach linkHoverController.attachContainer}
                onclick={handleProseClick}
              >
                {@html displayBodyHtml}
              </div>
            {/if}
          {/if}

          {#if postDetail.tagNames.length > 0}
            <div class="tag-list drawer-tags">
              {#each postDetail.tagNames as tagName (tagName)}
                <button
                  type="button"
                  class="tag"
                  onclick={() => {
                    onTagClick(tagName.toLowerCase().replace(/\s+/g, "-"))
                    requestClose()
                  }}
                >
                  #{tagName}
                </button>
              {/each}
            </div>
          {/if}
        {/if}
      {:else if mode === "note" && noteDetail}
        <h1 id="reader-drawer-title" class="drawer-title">
          {#if noteDetail.isPinned}<span aria-hidden="true">📌 </span>{/if}
          {noteDetail.title}
        </h1>

        {#if noteDetail.space}
          <p class="meta" style="margin: 0 0 12px;">📁 {noteDetail.space}</p>
        {/if}

        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="prose drawer-prose note-content-body"
          {@attach linkHoverController.attachContainer}
          onclick={handleProseClick}
        >
          {@html displayBodyHtml}
        </div>

        {#if noteDetail.tags.length > 0}
          <div class="tag-list drawer-tags">
            {#each noteDetail.tags as tagName (tagName)}
              <span class="tag">#{tagName}</span>
            {/each}
          </div>
        {/if}
      {/if}
    </div>

    <!-- Drawer Footer Navigation -->
    <div class="reader-drawer__footer">
      <div class="reader-drawer__nav-btns">
        <button
          type="button"
          data-variant="secondary"
          data-size="sm"
          disabled={!hasPrev}
          onclick={onPrev}
        >
          ← {messages["home.prevItem"]}
        </button>
        <button
          type="button"
          data-variant="secondary"
          data-size="sm"
          disabled={!hasNext}
          onclick={onNext}
        >
          {messages["home.nextItem"]} →
        </button>
      </div>

      {#if mode === "post" && postDetail}
        <a href={`${resolvedPostFullUrl}#comments`} class="drawer-comments-link">
          💬 {messages["home.commentsCount"].replace("{count}", String(postDetail.commentCount ?? 0))}
        </a>
      {/if}
    </div>
  </div>

  <LinkHoverCard
    target={linkHoverTarget}
    onPointerEnter={() => linkHoverController.handleCardEnter()}
    onPointerLeave={() => linkHoverController.handleCardLeave()}
    onDismiss={() => linkHoverController.dismiss()}
  />
</dialog>

<LinkContextMenu target={activeLinkMenu} onClose={() => (activeLinkMenu = null)} />

<ImageLightbox images={proseLightboxImages} bind:openIndex={proseLightboxOpenIndex} />

<style>
  .reader-drawer {
    margin: 0 0 0 auto;
    padding: 0;
    border: none;
    border-left: 1px solid var(--color-border);
    width: min(640px, 100vw);
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-modal);
    overflow: hidden;

    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 280ms;
    transition-timing-function: var(--ease-drawer);
    transition-behavior: allow-discrete;
  }

  @media (prefers-reduced-motion: no-preference) {
    .reader-drawer {
      transform: translateX(100%);
    }
  }

  :is(.reader-drawer[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: translateX(0);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: translateX(100%);
      }
    }
  }

  .reader-drawer::backdrop {
    background-color: rgba(25, 25, 24, 0);
    backdrop-filter: blur(0px);
    transition-property: background-color, backdrop-filter, display, overlay;
    transition-duration: 240ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  :is(.reader-drawer[open]):where(:not([data-closing]))::backdrop {
    background-color: rgba(25, 25, 24, 0.42);
    backdrop-filter: blur(3px);

    @starting-style {
      background-color: rgba(25, 25, 24, 0);
      backdrop-filter: blur(0px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .reader-drawer,
    .reader-drawer::backdrop {
      transition-duration: 120ms;
      transform: none;
    }
  }

  .reader-drawer__panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .reader-drawer__header {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 18px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .reader-drawer__header-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .reader-drawer__header-left .meta {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .reader-drawer__header-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .share-menu-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .reader-drawer__header-actions :global(.drawer-icon-btn) {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    flex-shrink: 0;
    height: 32px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-primary);
    font-size: 0.78rem;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    text-decoration: none;
    cursor: pointer;
    transform: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .reader-drawer__header-actions :global(.drawer-icon-btn:hover) {
      border-color: var(--color-tertiary);
      color: var(--color-tertiary);
      background: var(--color-neutral);
      transform: none;
      opacity: 1;
    }
  }

  .reader-drawer__header-actions :global(.drawer-icon-btn[aria-expanded="true"]),
  .reader-drawer__header-actions :global(.drawer-icon-btn[data-popup-open]) {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    background: var(--color-neutral);
  }

  .reader-drawer__header-actions :global(.drawer-icon-btn[data-copied="true"]) {
    border-color: #10b981;
    background: rgba(16, 185, 129, 0.12);
    color: #059669;
  }

  :global(html[data-theme="dark"]) .reader-drawer__header-actions :global(.drawer-icon-btn[data-copied="true"]),
  :global(html.dark) .reader-drawer__header-actions :global(.drawer-icon-btn[data-copied="true"]) {
    border-color: rgba(52, 211, 153, 0.5);
    background: rgba(16, 185, 129, 0.2);
    color: #6ee7b7;
  }

  .drawer-close-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1;
    cursor: pointer;
  }

  @media (hover: hover) and (pointer: fine) {
    .drawer-close-btn:hover {
      color: var(--color-primary);
      background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
      transform: none;
    }
  }

  :global(.share-popover) {
    min-width: 210px;
    padding: 6px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    gap: 2px;
    transform-origin: var(--transform-origin);
    transition:
      opacity 160ms var(--ease-out),
      transform 160ms var(--ease-out);
  }

  :global(.share-popover[data-starting-style]),
  :global(.share-popover[data-ending-style]) {
    opacity: 0;
    transform: scale(0.95);
  }

  :global(.share-popover__item) {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: auto;
    justify-content: flex-start;
    text-align: left;
    padding: 8px 10px;
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-primary);
    font-size: 0.82rem;
    font-weight: 500;
    transition: background-color 140ms ease, color 140ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    :global(.share-popover__item:hover) {
      background: color-mix(in srgb, var(--color-tertiary) 10%, transparent);
      color: var(--color-tertiary);
      transform: none;
      opacity: 1;
    }
  }

  :global(.share-popover__item[data-highlighted]) {
    background: color-mix(in srgb, var(--color-tertiary) 10%, transparent);
    color: var(--color-tertiary);
    transform: none;
    opacity: 1;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.share-popover) {
      transition: opacity 120ms ease;
    }
    :global(.share-popover[data-starting-style]),
    :global(.share-popover[data-ending-style]) {
      transform: none;
    }
  }

  .reader-drawer__body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 22px 24px 32px;
  }

  .drawer-lang-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    max-width: 100%;
    gap: 4px;
    padding: 3px;
    margin-bottom: 14px;
    border-radius: 999px;
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  .drawer-lang-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 999px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.76rem;
    font-weight: 500;
  }

  .drawer-lang-pill[data-active="true"] {
    background: var(--color-surface);
    color: var(--color-tertiary);
    font-weight: 700;
    box-shadow: var(--shadow-card);
  }

  .drawer-title {
    font-size: 1.55rem;
    line-height: 1.25;
    margin: 0 0 10px;
    letter-spacing: -0.02em;
  }

  .drawer-summary {
    margin: 0 0 18px;
    color: var(--color-secondary);
    font-size: 1rem;
    line-height: 1.55;
  }

  .drawer-ext-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding: 10px 14px;
    margin-bottom: 18px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
  }

  .drawer-ext-card__url {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.85rem;
    font-weight: 500;
  }

  .drawer-video {
    margin: 0 0 18px;
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: #000;
    aspect-ratio: 16 / 9;
  }

  .drawer-video iframe {
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
  }

  .drawer-cover {
    margin: 0 0 18px;
    border-radius: var(--radius-lg);
    overflow: hidden;
    border: 1px solid var(--color-border);
  }

  .drawer-cover img {
    display: block;
    width: 100%;
    max-height: 320px;
    object-fit: cover;
  }

  .drawer-gallery {
    margin-bottom: 18px;
  }

  .drawer-prose {
    margin-top: 8px;
  }

  .drawer-prose :global(img) {
    cursor: zoom-in;
  }

  .drawer-prose :global(a img) {
    cursor: pointer;
  }

  .drawer-tags {
    margin-top: 22px;
    padding-top: 14px;
    border-top: 1px solid var(--color-border);
  }

  .drawer-locked-box {
    padding: 24px;
    border-radius: var(--radius-lg);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    text-align: center;
  }

  .reader-drawer__footer {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 18px;
    border-top: 1px solid var(--color-border);
    background: var(--color-neutral);
  }

  .reader-drawer__nav-btns {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .drawer-comments-link {
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--color-secondary);
  }

  .drawer-comments-link:hover {
    color: var(--color-tertiary);
  }

  .drawer-quote-card {
    position: relative;
    padding: 28px 24px 22px;
    border-radius: var(--radius-lg);
    background: #f5efe3;
    border: 1px solid #e2d7c5;
    margin-bottom: 18px;
    overflow: hidden;
  }

  :global([data-theme="dark"]) .drawer-quote-card {
    background: #24201b;
    border-color: #3a3229;
  }

  .drawer-quote-watermark {
    position: absolute;
    top: 4px;
    left: 14px;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 4.5rem;
    line-height: 1;
    color: color-mix(in srgb, var(--color-tertiary) 18%, transparent);
    pointer-events: none;
    user-select: none;
  }

  .drawer-quote-block {
    position: relative;
    z-index: 1;
    margin: 0;
    padding: 0;
    border: none;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 1.3rem;
    line-height: 1.55;
    font-style: italic;
    color: var(--color-primary);
  }

  .drawer-quote-block :global(p) {
    margin: 0 0 0.7em;
  }

  .drawer-quote-block :global(p:last-child) {
    margin-bottom: 0;
  }

  .drawer-quote-author {
    position: relative;
    z-index: 1;
    margin: 16px 0 0;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .drawer-quote-notes {
    margin: 0 0 18px;
    padding: 14px 16px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: color-mix(in srgb, var(--color-surface) 75%, transparent);
  }

  .drawer-quote-notes__label {
    margin: 0 0 8px;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .drawer-quote-notes__body {
    font-size: 0.92rem;
    line-height: 1.6;
  }

  .drawer-quote-notes__body :global(p:first-child) {
    margin-top: 0;
  }

  .drawer-quote-notes__body :global(p:last-child) {
    margin-bottom: 0;
  }

  @media (max-width: 640px) {
    .hide-sm {
      display: none;
    }

    .reader-drawer__header-actions :global(.drawer-icon-btn) {
      width: 32px;
      height: 32px;
      padding: 0;
      gap: 0;
    }

    .reader-drawer {
      width: 100vw;
      border-left: none;
    }

    .reader-drawer__header {
      padding: max(10px, env(safe-area-inset-top, 0px)) 12px 10px;
      gap: 8px;
    }

    .reader-drawer__body {
      padding: 16px 16px 28px;
    }

    .reader-drawer__footer {
      padding: 10px 14px max(10px, env(safe-area-inset-bottom, 0px));
    }
  }
</style>
