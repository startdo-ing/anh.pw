<script lang="ts">
  import { onDestroy } from "svelte"
  import ImageGallery from "./ImageGallery.svelte"
  import type { LightboxImage } from "./ImageLightbox.svelte"
  import { localeToDateLocale, type Locale, type Messages } from "../lib/i18n"
  import { copyToClipboard } from "../lib/ui/overlay"
  import { toast } from "../lib/toast"

  export type FeedItemType =
    | "post"
    | "article"
    | "image"
    | "link"
    | "code"
    | "video"
    | "quote"
    | "note"

  export interface BentoFeedItemData {
    id: string
    type: FeedItemType
    slug: string
    title: string
    summary: string | null
    externalUrl: string | null
    publishedAt: string | null
    tagNames: string[]
    previewImages?: {
      url: string
      thumbnailUrl: string | null
      width?: number | null
      height?: number | null
      alt?: string
    }[]
    excerpt?: string | null
    readingMinutes?: number
    videoThumbnail?: string | null
    isPinned?: boolean
    space?: string | null
    noteUrl?: string
    rawContent?: string | null
  }

  interface Props {
    item: BentoFeedItemData
    columnMode: "1" | "2" | "3" | "auto"
    onOpenItem: (item: BentoFeedItemData) => void
    onTagClick: (slug: string) => void
    locale: Locale
    messages: Messages
  }

  const { item, columnMode, onOpenItem, onTagClick, locale, messages }: Props = $props()

  let copiedLink = $state(false)
  let copiedExt = $state(false)
  let copiedContent = $state(false)
  let failedCoverSrc = $state<string | null>(null)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  let extTimer: ReturnType<typeof setTimeout> | undefined
  let contentTimer: ReturnType<typeof setTimeout> | undefined

  const href = $derived(
    item.type === "note" && item.noteUrl
      ? item.noteUrl
      : item.type === "quote"
        ? `/quotes/${item.slug}`
        : `/posts/${item.slug}`,
  )
  const isCompactGrid = $derived(columnMode !== "1")

  const formattedDate = $derived.by(() => {
    if (!item.publishedAt) return ""
    return new Date(item.publishedAt).toLocaleDateString(localeToDateLocale(locale), {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  })

  const quoteText = $derived(item.excerpt || item.summary)
  const bodyText = $derived(item.excerpt || item.summary)
  const coverImage = $derived(item.previewImages?.[0] ?? null)
  const coverSrc = $derived(coverImage ? coverImage.thumbnailUrl || coverImage.url : null)
  const hasVisibleCover = $derived(Boolean(coverSrc) && failedCoverSrc !== coverSrc)
  const videoThumbUrl = $derived(
    coverImage?.thumbnailUrl || coverImage?.url || item.videoThumbnail || null,
  )

  const externalHost = $derived.by(() => {
    if (!item.externalUrl) return null
    try {
      return new URL(item.externalUrl).hostname.replace(/^www\./, "")
    } catch {
      return item.externalUrl
    }
  })

  const galleryImages = $derived(
    (item.previewImages ?? []).map(
      (img): LightboxImage => ({
        src: img.url,
        msrc: img.thumbnailUrl || img.url,
        width: img.width,
        height: img.height,
        alt: img.alt,
      }),
    ),
  )

  const hasGallery = $derived(item.type === "image" && galleryImages.length > 0)

  function handleCardClick(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    onOpenItem(item)
  }

  async function handleCopyShareLink(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const url =
      item.type === "note"
        ? `${window.location.origin}/notes/${encodeURIComponent(item.id)}`
        : item.type === "quote"
          ? `${window.location.origin}/quotes/${encodeURIComponent(item.slug)}`
          : `${window.location.origin}/share/${encodeURIComponent(item.slug)}`
    const ok = await copyToClipboard(url)
    if (ok) {
      copiedLink = true
      const toastMsg =
        item.type === "note"
          ? messages["toast.copiedNoteLink"]
          : item.type === "quote"
            ? messages["toast.copiedQuoteLink"]
            : messages["toast.copiedPostLink"]
      toast.success(toastMsg)
      if (copyTimer) clearTimeout(copyTimer)
      copyTimer = setTimeout(() => {
        copiedLink = false
      }, 1800)
    }
  }

  async function handleCopyExternal(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!item.externalUrl) return
    const ok = await copyToClipboard(item.externalUrl)
    if (ok) {
      copiedExt = true
      toast.success(messages["toast.copiedExternalLink"])
      if (extTimer) clearTimeout(extTimer)
      extTimer = setTimeout(() => {
        copiedExt = false
      }, 1800)
    }
  }

  async function handleCopyNoteContent(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!item.rawContent) return
    const ok = await copyToClipboard(item.rawContent)
    if (ok) {
      copiedContent = true
      toast.success(messages["toast.copiedNoteText"])
      if (contentTimer) clearTimeout(contentTimer)
      contentTimer = setTimeout(() => {
        copiedContent = false
      }, 1800)
    }
  }

  onDestroy(() => {
    if (copyTimer) clearTimeout(copyTimer)
    if (extTimer) clearTimeout(extTimer)
    if (contentTimer) clearTimeout(contentTimer)
  })
</script>

{#snippet dateWithCopy(darkSurface = false)}
  <div class="cell-date-group" data-surface={darkSurface ? "dark" : undefined}>
    {#if item.type === "note" && item.rawContent}
      <button
        type="button"
        class="cell-icon-btn hit-area"
        data-copied={copiedContent ? "true" : undefined}
        onclick={handleCopyNoteContent}
        title={copiedContent ? messages["copy.copied"] : messages["home.copyNote"]}
        aria-label={copiedContent ? messages["copy.copied"] : messages["home.copyNote"]}
      >
        {#if copiedContent}
          <span>✓</span>
        {:else}
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        {/if}
      </button>
    {/if}
    <button
      type="button"
      class="cell-icon-btn hit-area"
      data-copied={copiedLink ? "true" : undefined}
      onclick={handleCopyShareLink}
      title={messages["home.shareLink"]}
      aria-label={messages["home.shareLink"]}
    >
      {#if copiedLink}
        <span>✓</span>
      {:else}
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      {/if}
    </button>
    {#if formattedDate}
      <time class="cell-date" datetime={item.publishedAt ?? undefined}>{formattedDate}</time>
    {/if}
  </div>
{/snippet}

{#snippet inlineTags(darkSurface = false)}
  {#if item.tagNames.length > 0}
    <div class="cell-tags" data-surface={darkSurface ? "dark" : undefined}>
      {#each item.tagNames.slice(0, isCompactGrid ? 4 : 6) as tagName (tagName)}
        <button
          type="button"
          class={darkSurface ? "cell-tag-dark hit-area" : "tag hit-area"}
          onclick={(e) => {
            e.stopPropagation()
            onTagClick(tagName.toLowerCase().replace(/\s+/g, "-"))
          }}
        >
          #{tagName}
        </button>
      {/each}
    </div>
  {/if}
{/snippet}

{#if item.type === "video"}
  <!-- FULL-CELL CINEMA VIDEO CARD -->
  <article
    class="bento-card bento-card--video hit-area-card"
    class:bento-card--single={!isCompactGrid}
    data-type="video"
  >
    {#if videoThumbUrl}
      <img class="video-cell__bg" src={videoThumbUrl} alt={item.title} loading="lazy" decoding="async" />
    {/if}
    <div class="video-cell__scrim" aria-hidden="true"></div>

    <div class="video-cell__top">
      <span class="video-cell__kicker">🎥</span>
      {@render dateWithCopy(true)}
    </div>

    <div class="video-cell__center" aria-hidden="true">
      <span class="video-cell__play">▶</span>
    </div>

    <div class="video-cell__bottom">
      <h2 class="video-cell__title">
        <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
          <span>{item.title}</span>
        </a>
      </h2>
      {#if bodyText || item.summary}
        <p class="video-cell__summary">{bodyText || item.summary}</p>
      {/if}
      {@render inlineTags(true)}
    </div>
  </article>
{:else if item.type === "quote"}
  <!-- FULL-CELL QUOTE POSTER (distinguished by warm parchment surface, no type badge) -->
  <article
    class="bento-card bento-card--quote hit-area-card"
    class:bento-card--single={!isCompactGrid}
    data-type="quote"
  >
    <span class="quote-cell__watermark" aria-hidden="true">“</span>

    <div class="quote-cell__top">
      {@render dateWithCopy(false)}
    </div>

    <div class="quote-cell__center">
      {#if quoteText}
        <blockquote class="quote-cell__text">
          <p>{quoteText}</p>
        </blockquote>
      {/if}
      <h2 class="quote-cell__attr">
        <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
          <span class="card-hover-underline">— {item.title}</span>
        </a>
      </h2>
    </div>

    {@render inlineTags(false)}
  </article>
{:else if item.type === "code"}
  <!-- FULL-CELL DARK CODE / TERMINAL SPECIMEN -->
  <article
    class="bento-card bento-card--code hit-area-card"
    class:bento-card--single={!isCompactGrid}
    data-type="code"
  >
    <div class="code-cell__chrome">
      <div class="code-cell__dots" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      {@render dateWithCopy(true)}
    </div>

    <div class="code-cell__body">
      <h2 class="code-cell__title">
        <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
          <span class="card-hover-underline">{item.title}</span>
        </a>
      </h2>
      {#if bodyText || item.summary}
        <pre class="code-cell__snippet"><code>{bodyText || item.summary}</code></pre>
      {/if}
      {@render inlineTags(true)}
    </div>
  </article>
{:else}
  <!-- LINK / NOTE / ARTICLE / POST / IMAGE CARDS -->
  <article
    class="bento-card hit-area-card"
    class:bento-card--single={!isCompactGrid}
    class:bento-card--bleed={(item.type === "image" && hasGallery) || (isCompactGrid && hasVisibleCover)}
    data-type={item.type}
  >
    {#if item.type === "image" && hasGallery}
      <div class="bento-card__bleed-media bento-card__bleed-media--gallery">
        <ImageGallery images={galleryImages} variant="feed" />
      </div>
    {:else if isCompactGrid && hasVisibleCover && coverSrc}
      <a
        class="bento-card__bleed-media"
        href={href}
        onclick={handleCardClick}
        tabindex="-1"
        aria-hidden="true"
      >
        <img
          src={coverSrc}
          alt=""
          loading="lazy"
          decoding="async"
          onerror={() => {
            failedCoverSrc = coverSrc
          }}
        />
      </a>
    {/if}

    <div class="bento-card__inner">
      <div
        class="bento-card__body"
        class:bento-card__body--row={!isCompactGrid && hasVisibleCover && item.type !== "image"}
      >
        {#if !isCompactGrid && hasVisibleCover && coverSrc && item.type !== "image"}
          <a
            class="bento-card__side-thumb"
            href={href}
            onclick={handleCardClick}
            tabindex="-1"
            aria-hidden="true"
          >
            <img
              src={coverSrc}
              alt=""
              loading="lazy"
              decoding="async"
              onerror={() => {
                failedCoverSrc = coverSrc
              }}
            />
          </a>
        {/if}

        <div class="bento-card__content">
          {#if item.type === "link"}
            <!-- LINK: Domain pill + Copy/Date cleanly aligned on one header row -->
            <div class="cell-header-row">
              {#if item.externalUrl}
                <div class="bento-card__ext-row">
                  <a
                    class="bento-card__ext-link hit-area"
                    href={item.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span class="bento-card__ext-dot" aria-hidden="true"></span>
                    <span class="bento-card__ext-domain">{externalHost}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                  <button
                    type="button"
                    class="cell-icon-btn hit-area"
                    onclick={handleCopyExternal}
                    aria-label={messages["home.copyExternal"]}
                    title={messages["home.copyExternal"]}
                  >
                    {copiedExt ? "✓" : "⧉"}
                  </button>
                </div>
              {:else}
                <span></span>
              {/if}
              {@render dateWithCopy(false)}
            </div>

            <h2 class="bento-card__title">
              <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
                <span class="card-hover-underline">{item.title}</span>
              </a>
            </h2>
          {:else if item.type === "note"}
            <!-- NOTE: Distinguished by warm amber-ivory index card background (no Note badge) -->
            {#if item.isPinned || item.space}
              <div class="cell-header-row">
                <div class="cell-whisper-left">
                  {#if item.isPinned}
                    <span class="cell-pin-pill">📌 {messages["home.pinned"]}</span>
                  {/if}
                  {#if item.space}
                    <span class="meta">📁 {item.space}</span>
                  {/if}
                </div>
                {@render dateWithCopy(false)}
              </div>
              <h2 class="bento-card__title">
                <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
                  <span class="card-hover-underline">{item.title}</span>
                </a>
              </h2>
            {:else}
              <div class="cell-title-row">
                <h2 class="bento-card__title">
                  <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
                    <span class="card-hover-underline">{item.title}</span>
                  </a>
                </h2>
                {@render dateWithCopy(false)}
              </div>
            {/if}
          {:else if item.type === "article"}
            <!-- ARTICLE: Editorial top row with reading time + [copy] date -->
            <div class="cell-header-row">
              <span class="cell-read-pill">
                {messages["home.minRead"].replace("{min}", String(item.readingMinutes ?? 1))}
              </span>
              {@render dateWithCopy(false)}
            </div>
            <h2 class="bento-card__title">
              <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
                <span class="card-hover-underline">{item.title}</span>
              </a>
            </h2>
          {:else}
            <!-- POST / IMAGE: Title directly aligned with [copy] date -->
            <div class="cell-title-row">
              <h2 class="bento-card__title">
                <a class="hit-area-stretch" href={href} onclick={handleCardClick}>
                  <span class="card-hover-underline">{item.title}</span>
                </a>
              </h2>
              {@render dateWithCopy(false)}
            </div>
          {/if}

          {#if bodyText || item.summary}
            <p class="bento-card__excerpt">{bodyText || item.summary}</p>
          {/if}

          {@render inlineTags(false)}
        </div>
      </div>
    </div>
  </article>
{/if}

<style>
  .bento-card {
    position: relative;
    display: flex;
    flex-direction: column;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 13px 15px;
    box-shadow: var(--shadow-card);
    transition:
      box-shadow 180ms ease,
      border-color 180ms ease;
    cursor: pointer;
    min-width: 0;
    width: 100%;
    overflow: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .bento-card:hover {
      border-color: color-mix(in srgb, var(--color-tertiary) 45%, var(--color-border));
      box-shadow: var(--shadow-card-hover);
    }

    .bento-card:hover .bento-card__bleed-media img {
      transform: scale(1.03);
    }

    .bento-card:hover .video-cell__bg {
      transform: scale(1.04);
    }

    .bento-card--video:hover .video-cell__play {
      background: var(--color-tertiary);
      border-color: var(--color-tertiary);
      transform: scale(1.08);
    }
  }

  /* ── Type-Specific Surfaces (Distinguished by Background & Border) ── */

  /* ARTICLE: Clean editorial ivory with sage top rule */
  .bento-card[data-type="article"] {
    background: var(--color-surface);
    border-top: 3px solid #4a7c59;
  }

  /* POST: Soft warm cream paper */
  .bento-card[data-type="post"] {
    background: #fcfaf4;
    border-color: color-mix(in srgb, #706a60 22%, transparent);
  }
  :global(html[data-theme="dark"]) .bento-card[data-type="post"] {
    background: #26241f;
  }

  /* NOTE: Sunny amber-ivory index card (no "Note" badge needed!) */
  .bento-card[data-type="note"] {
    background: #fdf6e4;
    border-color: color-mix(in srgb, #c48224 28%, transparent);
    border-top: 3px solid #c48224;
  }
  :global(html[data-theme="dark"]) .bento-card[data-type="note"] {
    background: #2a2316;
    border-color: color-mix(in srgb, #c48224 34%, transparent);
    border-top: 3px solid #d4963a;
  }

  /* LINK: Terracotta bookmark dispatch */
  .bento-card[data-type="link"] {
    background: #fbf3f1;
    border-color: color-mix(in srgb, var(--color-tertiary) 24%, transparent);
    border-left: 3px solid var(--color-tertiary);
  }
  :global(html[data-theme="dark"]) .bento-card[data-type="link"] {
    background: #29201e;
  }

  /* IMAGE: Gallery mat surface */
  .bento-card[data-type="image"] {
    background: #f2f3f6;
  }
  :global(html[data-theme="dark"]) .bento-card[data-type="image"] {
    background: #1f2126;
  }

  /* Bleed layout when top cover/gallery touches edges */
  .bento-card--bleed {
    padding: 0;
  }

  .bento-card--bleed .bento-card__inner {
    padding: 12px 15px 14px;
  }

  .bento-card__inner {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .bento-card__bleed-media {
    position: relative;
    z-index: 2;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: color-mix(in srgb, var(--color-secondary) 10%, var(--color-neutral));
  }

  .bento-card__bleed-media--gallery {
    aspect-ratio: auto;
    overflow: visible;
    padding: 8px 8px 0;
    background: transparent;
  }

  .bento-card__bleed-media img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 240ms var(--ease-out);
  }

  /* ── Header / Date / Copy Link Alignment ── */
  .cell-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .cell-title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }

  .cell-title-row .bento-card__title {
    flex: 1 1 auto;
    min-width: 0;
  }

  .cell-date-group {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    margin-left: auto;
  }

  .cell-date {
    font-size: 0.72rem;
    color: var(--color-secondary);
    white-space: nowrap;
  }

  .cell-date-group[data-surface="dark"] .cell-date {
    color: rgba(255, 255, 255, 0.78);
  }

  .cell-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.74rem;
    cursor: pointer;
    opacity: 0.72;
    transition:
      opacity 0.15s ease,
      color 0.15s ease,
      background-color 0.15s ease,
      border-color 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .bento-card:hover .cell-icon-btn {
      opacity: 1;
    }

    .cell-icon-btn:hover {
      color: var(--color-tertiary);
      background: color-mix(in srgb, var(--color-tertiary) 10%, var(--color-surface));
      border-color: color-mix(in srgb, var(--color-tertiary) 28%, transparent);
      transform: none;
    }
  }

  .cell-icon-btn:focus-visible,
  .cell-icon-btn[data-copied="true"] {
    opacity: 1;
  }

  .cell-icon-btn[data-copied="true"] {
    color: #2e7d32;
  }

  .cell-date-group[data-surface="dark"] .cell-icon-btn {
    color: rgba(255, 255, 255, 0.85);
    background: rgba(25, 25, 24, 0.45);
    border-color: rgba(255, 255, 255, 0.16);
  }

  .cell-date-group[data-surface="dark"] .cell-icon-btn:hover {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    color: #fff;
  }

  .cell-whisper-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .cell-pin-pill {
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 600;
    background: color-mix(in srgb, var(--color-tertiary) 14%, transparent);
    color: var(--color-tertiary);
    white-space: nowrap;
  }

  .cell-read-pill {
    font-size: 0.7rem;
    font-weight: 600;
    color: #4a7c59;
    white-space: nowrap;
  }

  :global(html[data-theme="dark"]) .cell-read-pill {
    color: #84b995;
  }

  /* ── Compact Inline Tags (zero wasted footer height) ── */
  .cell-tags {
    position: relative;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
  }

  .cell-tag-dark {
    padding: 2px 7px;
    border-radius: var(--radius-sm);
    background: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.88);
    font-size: 0.7rem;
    font-weight: 500;
  }

  .cell-tag-dark:hover {
    background: var(--color-tertiary);
    color: #fff;
    transform: none;
    opacity: 1;
  }

  /* ── FULL-CELL VIDEO / CINEMA CARD ── */
  .bento-card--video {
    padding: 13px 15px;
    min-height: 240px;
    background: #191816;
    color: #ffffff;
    border-color: rgba(255, 255, 255, 0.12);
    justify-content: space-between;
  }

  .bento-card--video.bento-card--single {
    min-height: 310px;
  }

  .video-cell__bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 240ms var(--ease-out);
  }

  .video-cell__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      rgba(15, 14, 13, 0.92) 0%,
      rgba(15, 14, 13, 0.44) 52%,
      rgba(15, 14, 13, 0.36) 100%
    );
    pointer-events: none;
  }

  .video-cell__top {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .video-cell__kicker {
    font-size: 0.85rem;
    filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.4));
  }

  .video-cell__center {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 10px 0;
    pointer-events: none;
  }

  .video-cell__play {
    width: 46px;
    height: 46px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding-left: 3px;
    background: rgba(25, 25, 24, 0.76);
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #fff;
    font-size: 0.95rem;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
    transition:
      transform 180ms var(--ease-out),
      background-color 180ms ease,
      border-color 180ms ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .bento-card__bleed-media img,
    .video-cell__bg,
    .video-cell__play {
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    .bento-card:hover .bento-card__bleed-media img,
    .bento-card:hover .video-cell__bg,
    .bento-card--video:hover .video-cell__play {
      transform: none;
    }
  }

  .video-cell__bottom {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .video-cell__title {
    margin: 0;
    font-size: 1.04rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .video-cell__title a {
    color: #ffffff;
    text-decoration: none;
  }

  .video-cell__summary {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.45;
    color: rgba(255, 255, 255, 0.82);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  /* ── FULL-CELL QUOTE POSTER (distinguished by background, no badge) ── */
  .bento-card--quote {
    background: #efe8da;
    border-color: #dcd0bc;
    min-height: 170px;
    padding: 13px 16px 14px;
    gap: 8px;
    justify-content: space-between;
  }

  :global(html[data-theme="dark"]) .bento-card--quote {
    background: #2a241d;
    border-color: #41372b;
  }

  .quote-cell__watermark {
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

  .quote-cell__top {
    position: relative;
    z-index: 2;
    display: flex;
    justify-content: flex-end;
  }

  .quote-cell__center {
    position: relative;
    z-index: 1;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    padding: 2px 2px 0;
  }

  .quote-cell__text {
    margin: 0;
    padding: 0;
  }

  .quote-cell__text p {
    margin: 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 1.1rem;
    font-style: italic;
    line-height: 1.52;
    color: var(--color-primary);
    display: -webkit-box;
    -webkit-line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .bento-card--single .quote-cell__text p {
    font-size: 1.24rem;
  }

  .quote-cell__attr {
    margin: 0;
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .quote-cell__attr a {
    color: inherit;
    text-decoration: none;
  }

  .bento-card--quote:hover .quote-cell__attr a {
    color: var(--color-tertiary);
  }

  /* ── FULL-CELL DARK CODE SPECIMEN ── */
  .bento-card--code {
    background: #1d1c1a;
    border-color: #34312d;
    color: #ebe9e4;
    padding: 0;
  }

  :global(html[data-theme="dark"]) .bento-card--code {
    background: #141312;
    border-color: #2f2c28;
  }

  .code-cell__chrome {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 13px;
    background: rgba(255, 255, 255, 0.04);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .code-cell__dots {
    display: inline-flex;
    gap: 5px;
  }

  .code-cell__dots span {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.22);
  }

  .code-cell__body {
    padding: 11px 13px 13px;
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .code-cell__title {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.94rem;
    font-weight: 650;
    line-height: 1.35;
  }

  .code-cell__title a {
    color: #f4f2ed;
    text-decoration: none;
  }

  .bento-card--code:hover .code-cell__title a {
    color: #e48e7f;
  }

  .code-cell__snippet {
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: rgba(0, 0, 0, 0.28);
    border-left: 2px solid var(--color-tertiary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.78rem;
    line-height: 1.5;
    color: rgba(235, 233, 228, 0.82);
    white-space: pre-wrap;
    word-break: break-word;
    display: -webkit-box;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  /* ── Standard Content Layout ── */
  .bento-card__body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .bento-card__body--row {
    flex-direction: row;
    align-items: flex-start;
    gap: 16px;
  }

  .bento-card__side-thumb {
    position: relative;
    z-index: 2;
    flex: 0 0 132px;
    aspect-ratio: 4 / 3;
    border-radius: var(--radius-md);
    overflow: hidden;
    background: color-mix(in srgb, var(--color-secondary) 10%, var(--color-neutral));
  }

  .bento-card__side-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .bento-card__content {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .bento-card__title {
    margin: 0;
    font-size: 1.02rem;
    font-weight: 650;
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  .bento-card--single .bento-card__title {
    font-size: 1.12rem;
  }

  .bento-card__title a {
    color: var(--color-primary);
    text-decoration: none;
  }

  .bento-card:hover .bento-card__title a {
    color: var(--color-tertiary);
  }

  .bento-card__ext-row {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
  }

  .bento-card__ext-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 9px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-tertiary) 10%, var(--color-surface));
    border: 1px solid color-mix(in srgb, var(--color-tertiary) 24%, transparent);
    color: var(--color-tertiary);
    font-size: 0.73rem;
    font-weight: 600;
    text-decoration: none;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
  }

  .bento-card__ext-link:hover {
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .bento-card__ext-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
    opacity: 0.75;
  }

  .bento-card__ext-domain {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bento-card__excerpt {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.87rem;
    line-height: 1.5;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  @media (max-width: 640px) {
    .bento-card__body--row {
      flex-direction: column;
    }

    .bento-card__side-thumb {
      width: 100%;
      flex: none;
      aspect-ratio: 16 / 9;
    }
  }
</style>
