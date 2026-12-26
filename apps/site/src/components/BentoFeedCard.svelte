<script lang="ts">
  import { onDestroy } from "svelte"
  import ImageGallery from "./ImageGallery.svelte"
  import type { LightboxImage } from "./ImageLightbox.svelte"
  import SiteIcon, { type IconName } from "./SiteIcon.svelte"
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
    /** `list`: one wide column with side thumbnails. `grid`: cards in columns, media on top. */
    layout: "list" | "grid"
    onOpenItem: (item: BentoFeedItemData) => void
    onTagClick: (slug: string) => void
    activeTag?: string
    locale: Locale
    messages: Messages
  }

  const { item, layout, onOpenItem, onTagClick, activeTag, locale, messages }: Props = $props()

  const KIND_ICON: Record<FeedItemType, IconName> = {
    post: "post",
    article: "article",
    image: "image",
    link: "link",
    code: "code",
    video: "video",
    quote: "quote",
    note: "note",
  }

  let copied = $state<"link" | "external" | "content" | null>(null)
  let failedCoverSrc = $state<string | null>(null)
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const href = $derived(
    item.type === "note" && item.noteUrl
      ? item.noteUrl
      : item.type === "quote"
        ? `/quotes/${item.slug}`
        : `/posts/${item.slug}`,
  )

  const dateLabel = $derived.by(() => {
    if (!item.publishedAt) return ""
    const date = new Date(item.publishedAt)
    if (Number.isNaN(date.getTime())) return ""
    const sameYear = date.getFullYear() === new Date().getFullYear()
    return date.toLocaleDateString(localeToDateLocale(locale), {
      year: sameYear ? undefined : "numeric",
      month: "short",
      day: "numeric",
    })
  })

  const bodyText = $derived((item.excerpt || item.summary || "").trim())
  const hasAttribution = $derived(Boolean(item.title) && item.title !== "Quote")

  const coverImage = $derived(item.previewImages?.[0] ?? null)
  const rawCoverSrc = $derived(
    item.type === "video"
      ? coverImage?.thumbnailUrl || coverImage?.url || item.videoThumbnail || null
      : coverImage
        ? coverImage.thumbnailUrl || coverImage.url
        : null,
  )
  const coverSrc = $derived(rawCoverSrc && failedCoverSrc !== rawCoverSrc ? rawCoverSrc : null)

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
  /** Covers sit on top in a grid and to the side in a list. No image, no media slot. */
  const media = $derived.by<"gallery" | "cover" | "video" | null>(() => {
    if (hasGallery) return "gallery"
    if (!coverSrc || item.type === "image") return null
    return item.type === "video" ? "video" : "cover"
    return null
  })
  const mediaOnSide = $derived(layout === "list" && (media === "cover" || media === "video"))
  const visibleTags = $derived(item.tagNames.slice(0, layout === "list" ? 6 : 4))
  const hiddenTagCount = $derived(item.tagNames.length - visibleTags.length)

  function tagSlug(name: string): string {
    return name.toLowerCase().replace(/\s+/g, "-")
  }

  function handleCardClick(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    onOpenItem(item)
  }

  function flash(kind: "link" | "external" | "content", message: string) {
    copied = kind
    toast.success(message)
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copied = null
    }, 1800)
  }

  async function copyShareLink(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    const origin = window.location.origin
    const url =
      item.type === "note"
        ? `${origin}/notes/${encodeURIComponent(item.id)}`
        : item.type === "quote"
          ? `${origin}/quotes/${encodeURIComponent(item.slug)}`
          : `${origin}/share/${encodeURIComponent(item.slug)}`
    if (!(await copyToClipboard(url))) return
    flash(
      "link",
      item.type === "note"
        ? messages["toast.copiedNoteLink"]
        : item.type === "quote"
          ? messages["toast.copiedQuoteLink"]
          : messages["toast.copiedPostLink"],
    )
  }

  async function copyExternal(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!item.externalUrl) return
    if (await copyToClipboard(item.externalUrl)) flash("external", messages["toast.copiedExternalLink"])
  }

  async function copyNoteContent(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!item.rawContent) return
    if (await copyToClipboard(item.rawContent)) flash("content", messages["toast.copiedNoteText"])
  }

  onDestroy(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })
</script>

{#snippet mediaBlock()}
  {#if media === "gallery"}
    <div class="fc__media fc__media--gallery">
      <ImageGallery images={galleryImages} variant="feed" />
    </div>
  {:else if media === "cover" || media === "video"}
    <a
      class="fc__media"
      class:fc__media--video={media === "video"}
      {href}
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
          failedCoverSrc = rawCoverSrc
        }}
      />
      {#if media === "video"}
        <span class="fc__play"><SiteIcon name="play" size={18} /></span>
      {/if}
    </a>
  {/if}
{/snippet}

<article
  class="fc hit-area-card"
  data-type={item.type}
  data-layout={layout}
  data-side={mediaOnSide ? "true" : undefined}
  data-pinned={item.isPinned ? "true" : undefined}
>
  {#if !mediaOnSide}
    {@render mediaBlock()}
  {/if}

  <div class="fc__body">
    <div class="fc__main">
      <div class="fc__meta">
        {#if item.type === "link" && item.externalUrl}
          <a
            class="fc__source"
            href={item.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={item.externalUrl}
          >
            <span class="fc__badge" aria-hidden="true">
              <SiteIcon name="link" size={12} />
            </span>
            <span class="fc__source-host">{externalHost}</span>
            <SiteIcon name="external" size={12} />
          </a>
        {:else}
          <span class="fc__kind">
            <span class="fc__badge" aria-hidden="true">
              <SiteIcon name={KIND_ICON[item.type]} size={12} />
            </span>
            <span class="fc__kind-label">
              {item.type === "note" && item.space ? item.space : messages[`type.${item.type}`]}
            </span>
          </span>
        {/if}

        {#if item.type === "article"}
          <span class="fc__sep" aria-hidden="true">·</span>
          <span class="fc__extra">
            {messages["home.minRead"].replace("{min}", String(item.readingMinutes ?? 1))}
          </span>
        {/if}
        {#if item.isPinned}
          <span class="fc__pin">
            <SiteIcon name="pin" size={12} />
            {messages["home.pinned"]}
          </span>
        {/if}

        <span class="fc__meta-end">
          {#if dateLabel}
            <time class="fc__date" datetime={item.publishedAt ?? undefined}>{dateLabel}</time>
          {/if}
          {#if item.type === "link" && item.externalUrl}
            <button
              type="button"
              class="fc__act"
              data-done={copied === "external" ? "true" : undefined}
              onclick={copyExternal}
              title={messages["home.copyExternal"]}
              aria-label={messages["home.copyExternal"]}
            >
              <SiteIcon name={copied === "external" ? "check" : "copy"} size={15} />
            </button>
          {/if}
          {#if item.type === "note" && item.rawContent}
            <button
              type="button"
              class="fc__act"
              data-done={copied === "content" ? "true" : undefined}
              onclick={copyNoteContent}
              title={messages["home.copyNote"]}
              aria-label={messages["home.copyNote"]}
            >
              <SiteIcon name={copied === "content" ? "check" : "copy"} size={15} />
            </button>
          {/if}
          <button
            type="button"
            class="fc__act"
            data-done={copied === "link" ? "true" : undefined}
            onclick={copyShareLink}
            title={messages["home.shareLink"]}
            aria-label={`${messages["home.shareLink"]}: ${item.title}`}
          >
            <SiteIcon name={copied === "link" ? "check" : "share"} size={15} />
          </button>
        </span>
      </div>

      {#if item.type === "quote"}
        {#if bodyText}
          <blockquote class="fc__quote"><p>{bodyText}</p></blockquote>
        {/if}
        <h2 class="fc__attribution">
          <a class="hit-area-stretch" {href} onclick={handleCardClick}>
            {#if hasAttribution}
              <span>{item.title}</span>
            {:else}
              <span class="sr-only">{bodyText || messages["type.quote"]}</span>
            {/if}
          </a>
        </h2>
      {:else}
        <h2 class="fc__title">
          <a class="hit-area-stretch" {href} onclick={handleCardClick}>{item.title}</a>
        </h2>
        {#if bodyText}
          {#if item.type === "code"}
            <pre class="fc__code"><code>{bodyText}</code></pre>
          {:else}
            <p class="fc__excerpt">{bodyText}</p>
          {/if}
        {/if}
      {/if}

      {#if visibleTags.length > 0}
        <ul class="fc__tags" aria-label={messages["nav.tags"]}>
          {#each visibleTags as tagName (tagName)}
            <li>
              <button
                type="button"
                class="fc__tag"
                data-active={activeTag === tagSlug(tagName) ? "true" : undefined}
                aria-pressed={activeTag === tagSlug(tagName)}
                onclick={(e) => {
                  e.stopPropagation()
                  onTagClick(tagSlug(tagName))
                }}
              >
                #{tagName}
              </button>
            </li>
          {/each}
          {#if hiddenTagCount > 0}
            <li class="fc__tag-more" aria-hidden="true">+{hiddenTagCount}</li>
          {/if}
        </ul>
      {/if}
    </div>

    {#if mediaOnSide}
      {@render mediaBlock()}
    {/if}
  </div>
</article>

<style>
  /* Cohesive editorial card family with restrained semantic identity per content kind. */
  .fc {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
    overflow: hidden;
    border-radius: 10px;
    background: var(--color-surface);
    box-shadow: var(--ring-card), var(--shadow-card);
    cursor: pointer;
    transition:
      transform 200ms var(--ease-out),
      box-shadow 200ms var(--ease-out),
      background-color 150ms ease;
  }

  /* Subtle editorial surface variety per kind */
  .fc[data-type="quote"] {
    background: linear-gradient(
      158deg,
      color-mix(in oklab, var(--color-accent-amber) 6%, var(--color-surface)) 0%,
      var(--color-surface) 78%
    );
  }

  .fc[data-type="article"] {
    box-shadow:
      inset 0 2px 0 color-mix(in oklab, var(--color-accent-emerald) 65%, transparent),
      var(--ring-card),
      var(--shadow-card);
  }

  .fc[data-pinned="true"] {
    box-shadow:
      inset 0 2px 0 color-mix(in oklab, var(--color-accent-amber) 75%, transparent),
      var(--ring-card),
      var(--shadow-card);
  }

  @media (hover: hover) and (pointer: fine) {
    .fc:hover {
      transform: translateY(-2px);
      box-shadow:
        var(--ring-card-hover),
        0 12px 26px -18px color-mix(in srgb, var(--color-primary) 34%, transparent);
    }

    .fc[data-type="article"]:hover {
      box-shadow:
        inset 0 2px 0 var(--color-accent-emerald),
        var(--ring-card-hover),
        0 12px 26px -18px color-mix(in srgb, var(--color-primary) 34%, transparent);
    }

    .fc[data-pinned="true"]:hover {
      box-shadow:
        inset 0 2px 0 var(--color-accent-amber),
        var(--ring-card-hover),
        0 12px 26px -18px color-mix(in srgb, var(--color-primary) 34%, transparent);
    }

    .fc:hover .fc__title a {
      color: var(--color-tertiary);
    }

    .fc:hover .fc__media img {
      transform: scale(1.03);
    }

    .fc:hover .fc__play {
      background: var(--color-tertiary);
      color: #fff;
    }
  }

  .fc:has(:global(.hit-area-stretch.is-pressed)) {
    transform: translateY(0);
    background: var(--color-surface-subtle);
    box-shadow: var(--ring-card-hover);
  }

  .fc:has(.hit-area-stretch:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .fc :global(.hit-area-stretch:focus-visible) {
    outline: none;
  }

  /* ── Media ── */
  .fc__media {
    position: relative;
    z-index: 2;
    display: block;
    flex-shrink: 0;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .fc__media img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 360ms var(--ease-out);
  }

  .fc__media--gallery {
    aspect-ratio: auto;
    background: transparent;
    cursor: default;
  }

  .fc__media--gallery :global(.image-gallery) {
    gap: 2px;
  }

  .fc__media--gallery :global(.image-gallery__cell) {
    border-radius: 0;
  }

  .fc__play {
    position: absolute;
    left: 14px;
    bottom: 14px;
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    padding-left: 2px;
    border-radius: 8px;
    background: color-mix(in srgb, #fff 92%, transparent);
    color: #1c1917;
    box-shadow: 0 2px 10px color-mix(in srgb, #000 22%, transparent);
    transition:
      background-color 160ms ease,
      color 160ms ease;
  }

  /* ── Body ── */
  .fc__body {
    display: flex;
    gap: 20px;
    min-width: 0;
    padding: 15px 17px 16px;
  }

  .fc__main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
  }

  .fc__meta {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 24px;
    color: var(--color-secondary);
    font-size: 0.78rem;
    line-height: 1.2;
  }

  .fc__badge {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 5px;
    flex-shrink: 0;
    background: color-mix(in oklab, var(--type-color, var(--color-tertiary)) 13%, var(--color-surface));
    color: var(--type-color, var(--color-tertiary));
  }

  .fc__kind,
  .fc__source {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: var(--color-secondary);
    font-weight: 500;
    white-space: nowrap;
  }

  .fc__source {
    position: relative;
    z-index: 2;
    text-decoration: none;
  }

  /* Taller tap target without changing the row height. */
  .fc__source::before {
    content: "";
    position: absolute;
    inset: -13px -6px;
  }

  .fc__source-host {
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--font-family-mono);
    font-size: 0.75rem;
    color: var(--color-primary);
    opacity: 0.85;
  }

  @media (hover: hover) and (pointer: fine) {
    .fc__source:hover,
    .fc__source:hover .fc__source-host {
      color: var(--color-tertiary);
      opacity: 1;
    }
  }

  .fc__sep {
    opacity: 0.6;
  }

  .fc__extra {
    white-space: nowrap;
  }

  .fc__kind-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fc__pin {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    margin-left: 2px;
    padding: 2px 6px 2px 5px;
    border-radius: 5px;
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
    font-size: 0.7rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .fc__meta-end {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
    margin-left: auto;
    padding-left: 8px;
  }

  .fc__date {
    margin-right: 4px;
    font-family: var(--font-family-mono);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    opacity: 0.82;
  }

  .fc__act {
    position: relative;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    margin: -1px 0;
    padding: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--color-secondary);
    opacity: 0.72;
  }

  .fc__act::before {
    content: "";
    position: absolute;
    inset: -6px -3px;
  }

  @media (hover: hover) and (pointer: fine) {
    .fc__act:hover {
      opacity: 1;
      background: var(--color-surface-hover);
      color: var(--color-primary);
    }
  }

  .fc__act[data-done="true"] {
    opacity: 1;
    color: var(--color-accent-emerald);
  }

  .fc__meta-end .fc__act:last-child {
    margin-right: -4px;
  }

  /* ── Type ── */
  .fc__title {
    margin: 0;
    font-size: 1.03rem;
    font-weight: 620;
    line-height: 1.35;
    letter-spacing: -0.014em;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .fc[data-type="article"] .fc__title {
    font-family: var(--font-family-serif);
    font-size: 1.28rem;
    font-weight: 500;
    line-height: 1.24;
    letter-spacing: -0.018em;
  }

  .fc__title a {
    color: var(--color-primary);
    text-decoration: none;
    transition: color 150ms ease;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
  }

  .fc__excerpt {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1.56;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }

  .fc__quote {
    margin: 2px 0 0;
    padding: 2px 0 2px 12px;
    border: 0;
    border-left: 2px solid color-mix(in oklab, var(--color-accent-amber) 55%, transparent);
  }

  .fc__quote p {
    margin: 0;
    color: var(--color-primary);
    font-family: var(--font-family-serif);
    font-style: italic;
    font-size: 1.22rem;
    line-height: 1.44;
    letter-spacing: -0.005em;
    overflow-wrap: anywhere;
    text-wrap: pretty;
    white-space: pre-line;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 9;
    line-clamp: 9;
    overflow: hidden;
  }

  .fc__quote p::before {
    content: "“";
  }

  .fc__quote p::after {
    content: "”";
  }

  .fc__attribution {
    margin: 0;
    padding-left: 14px;
    font-size: 0.84rem;
    font-weight: 500;
    line-height: 1.4;
  }

  .fc__attribution a {
    color: var(--color-secondary);
    text-decoration: none;
  }

  .fc__attribution a span:not(.sr-only)::before {
    content: "— ";
  }

  .fc__code {
    margin: 2px 0 0;
    padding: 10px 12px;
    max-height: 9.5em;
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: 7px;
    background: var(--color-neutral);
    color: var(--color-primary);
    font-family: var(--font-family-mono);
    font-size: 0.78rem;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .fc__code code {
    font: inherit;
    background: none;
    padding: 0;
  }

  /* ── Tags: subtle crisp micro-tags ── */
  .fc__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 6px;
    margin: 2px 0 0;
    padding: 0;
    list-style: none;
  }

  .fc__tag {
    position: relative;
    z-index: 2;
    padding: 2px 6px;
    border-radius: 4px;
    background: color-mix(in oklab, var(--color-secondary) 7%, transparent);
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 500;
    line-height: 1.35;
    opacity: 0.92;
    transform: none;
    transition:
      background-color 140ms ease,
      color 140ms ease;
  }

  .fc__tag::before {
    content: "";
    position: absolute;
    inset: -8px -4px;
  }

  .fc__tag:active {
    transform: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .fc__tag:hover {
      opacity: 1;
      background: var(--color-tertiary-soft);
      color: var(--color-tertiary);
    }
  }

  .fc__tag[data-active="true"] {
    opacity: 1;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-weight: 600;
  }

  .fc__tag-more {
    color: var(--color-secondary);
    font-family: var(--font-family-mono);
    font-size: 0.72rem;
    line-height: 1.4;
    opacity: 0.75;
  }

  /* ── List layout: one wide column, thumbnails on the side ── */
  .fc[data-layout="list"] .fc__body {
    padding: 19px 21px 20px;
  }

  .fc[data-layout="list"] .fc__title {
    font-size: 1.12rem;
  }

  .fc[data-layout="list"][data-type="article"] .fc__title {
    font-size: 1.42rem;
  }

  .fc[data-side="true"] .fc__media {
    align-self: flex-start;
    width: 168px;
    aspect-ratio: 4 / 3;
    border-radius: 7px;
  }

  .fc[data-side="true"] .fc__play {
    left: 10px;
    bottom: 10px;
    width: 34px;
    height: 34px;
  }

  @media (max-width: 560px) {
    .fc__body,
    .fc[data-layout="list"] .fc__body {
      padding: 14px 15px 15px;
      gap: 14px;
    }

    .fc[data-side="true"] .fc__media {
      width: 92px;
      aspect-ratio: 1;
    }

    .fc[data-layout="list"] .fc__title,
    .fc[data-layout="list"][data-type="article"] .fc__title {
      font-size: 1.08rem;
    }
  }

  @media (pointer: coarse) {
    .fc__tag {
      min-width: 28px;
      text-align: left;
    }

    .fc__meta-end {
      gap: 4px;
    }

    .fc__act {
      width: 34px;
      height: 34px;
      margin: -5px 0;
      opacity: 0.9;
    }

    .fc__act::before {
      inset: -2px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fc,
    .fc__media img,
    .fc__title a,
    .fc__play,
    .fc__tag {
      transition: none;
    }
  }
</style>
