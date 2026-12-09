<script lang="ts">
  import CopyButton from "./CopyButton.svelte"
  import ImageGallery from "./ImageGallery.svelte"
  import type { LightboxImage } from "./ImageLightbox.svelte"
  import { localeToDateLocale, type Locale, type Messages } from "../lib/i18n"

  interface FeedItem {
    id: string
    type: "post" | "article" | "image" | "link" | "code" | "video" | "quote"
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

  const TYPE_ICONS: Record<FeedItem["type"], string> = {
    post: "✏️",
    article: "📰",
    image: "📸",
    link: "🔗",
    code: "💻",
    video: "🎥",
    quote: "🗨️",
  }

  interface Props {
    item: FeedItem
    onTagClick?: (slug: string) => void
    locale: Locale
    messages: Messages
  }

  const { item, onTagClick, locale, messages }: Props = $props()

  const href = $derived(`/posts/${item.slug}`)

  const isExternal = $derived(item.type === "link" && !!item.externalUrl)

  const formattedDate = $derived(
    new Date(item.publishedAt).toLocaleDateString(localeToDateLocale(locale), {
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
  )

  const quoteText = $derived(item.excerpt || item.summary)
  const bodyText = $derived(item.excerpt || item.summary)
  const coverImage = $derived(item.previewImages?.[0] ?? null)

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
  /** Side-cover layout for articles always; for other non-image/non-quote types when a cover exists. */
  const useCoverLayout = $derived(
    item.type === "article" ||
      (Boolean(coverImage) && item.type !== "image" && item.type !== "quote"),
  )
</script>

<article class="feed-item hit-area-card" data-type={item.type}>
  {#if item.type === "quote"}
    <div class="feed-item__quote-layout">
      <div class="feed-item__quote-main">
        {#if quoteText}
          <blockquote class="feed-item__quote">
            <span class="feed-item__quote-text">{quoteText}</span>
          </blockquote>
        {/if}
        <p class="feed-item__quote-attr">
          <span class="feed-item__type-icon feed-item__type-icon--quiet" aria-hidden="true"
            >{TYPE_ICONS.quote}</span
          >
          <a class="hit-area-stretch" href={href}>
            {#if item.title && item.title !== "Quote"}
              <span>— {item.title}</span>
            {:else}
              <span class="sr-only">{quoteText || "Quote"}</span>
            {/if}
          </a>
        </p>
      </div>
      <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
    </div>
  {:else if item.type === "image" && hasGallery}
    <div class="feed-item__gallery">
      <ImageGallery images={galleryImages} variant="feed" />
    </div>
    <div class="feed-item__title-row">
      <div class="feed-item__title-group">
        <span class="feed-item__type-icon" aria-hidden="true">{TYPE_ICONS[item.type]}</span>
        <h2 class="feed-item__title">
          <a href={href}>
            <span>{item.title}</span>
          </a>
        </h2>
      </div>
      <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
    </div>
    {#if item.summary}
      <p class="feed-item__summary feed-item__caption">{item.summary}</p>
    {/if}
  {:else if useCoverLayout}
    <div class={["feed-item__article", coverImage && "feed-item__article--has-cover"]}>
      {#if coverImage}
        <a class="feed-item__cover" href={href} tabindex="-1" aria-hidden="true">
          <img
            src={coverImage.thumbnailUrl || coverImage.url}
            alt=""
            loading="lazy"
            decoding="async"
            width={coverImage.width ?? undefined}
            height={coverImage.height ?? undefined}
          />
        </a>
      {/if}
      <div class="feed-item__article-body">
        <div class="feed-item__title-row">
          <div class="feed-item__title-group">
            <span class="feed-item__type-icon" aria-hidden="true">{TYPE_ICONS[item.type]}</span>
            <h2 class="feed-item__title">
              <a class="hit-area-stretch" href={href}>
                <span>{item.title}</span>
              </a>
            </h2>
          </div>
          {#if isExternal && item.externalUrl}
            <div class="feed-item__aside">
              <div class="feed-item__url-row">
                <a
                  class="feed-item__url meta hit-area"
                  href={item.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {item.externalUrl}
                </a>
                <CopyButton
                  value={item.externalUrl}
                  copyLabel={messages["home.copyExternal"]}
                  copiedLabel={messages["toast.copiedExternalLink"]}
                />
              </div>
              <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
            </div>
          {:else}
            <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
          {/if}
        </div>
        {#if item.type === "article"}
          {#if bodyText}
            <p class="feed-item__excerpt">{bodyText}</p>
          {/if}
        {:else if item.summary}
          <p class="feed-item__summary">{item.summary}</p>
        {/if}
      </div>
    </div>
  {:else}
    <div class="feed-item__title-row">
      <div class="feed-item__title-group">
        <span class="feed-item__type-icon" aria-hidden="true">{TYPE_ICONS[item.type]}</span>
        <h2 class="feed-item__title">
          <a class="hit-area-stretch" href={href}>
            <span>{item.title}</span>
          </a>
        </h2>
      </div>
      {#if isExternal && item.externalUrl}
        <div class="feed-item__aside">
          <div class="feed-item__url-row">
            <a
              class="feed-item__url meta hit-area"
              href={item.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {item.externalUrl}
            </a>
            <CopyButton
              value={item.externalUrl}
              copyLabel={messages["home.copyExternal"]}
              copiedLabel={messages["toast.copiedExternalLink"]}
            />
          </div>
          <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
        </div>
      {:else}
        <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
      {/if}
    </div>

    {#if item.summary}
      <p class="feed-item__summary">{item.summary}</p>
    {/if}
  {/if}

  {#if item.tagNames.length > 0}
    <div class="tag-list" style="margin-top:10px;">
      {#each item.tagNames as tagName (tagName)}
        <button
          type="button"
          class="tag hit-area"
          onclick={() => onTagClick?.(tagName.toLowerCase().replace(/\s+/g, "-"))}
        >
          #{tagName}
        </button>
      {/each}
    </div>
  {/if}
</article>

<style>
  .feed-item {
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    padding: 16px 20px 18px;
    border: 1px solid color-mix(in srgb, var(--color-secondary) 30%, transparent);
    box-shadow:
      0 1px 2px color-mix(in srgb, #191918 8%, transparent),
      0 2px 8px color-mix(in srgb, #191918 4%, transparent);
    transition:
      box-shadow 150ms ease,
      border-color 150ms ease;
    cursor: pointer;
  }

  @media (hover: hover) and (pointer: fine) {
    .feed-item:hover {
      border-color: color-mix(in srgb, var(--color-secondary) 42%, transparent);
      box-shadow:
        0 2px 4px color-mix(in srgb, #191918 10%, transparent),
        0 6px 20px color-mix(in srgb, #191918 8%, transparent);
    }
  }

  .feed-item__title-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    column-gap: 0.35em;
    row-gap: 0;
  }

  .feed-item__title-group {
    display: contents;
  }

  .feed-item__type-icon {
    grid-column: 1;
    grid-row: 1;
    display: inline-flex;
    align-items: center;
    align-self: center;
    font-size: 0.85rem;
    line-height: 1;
    transform: translateY(0.07em);
  }

  .feed-item__type-icon--quiet {
    opacity: 0.55;
    transform: none;
    margin-right: 0.25em;
  }

  .feed-item__title {
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
  }

  .feed-item__date {
    grid-column: 3;
    grid-row: 1;
    white-space: nowrap;
  }

  .feed-item__url {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-decoration: none;
    color: var(--color-secondary);
    transition: color 0.15s ease;
  }

  .feed-item__url.hit-area,
  .feed-item__url-row {
    position: relative;
    z-index: 2;
  }

  .feed-item__aside {
    display: contents;
  }

  .feed-item__url-row {
    grid-column: 2;
    grid-row: 2;
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    margin-top: -3px;
  }

  @media (max-width: 640px) {
    .feed-item__title-row:has(.feed-item__aside) .feed-item__title {
      line-height: 1.2;
    }
  }

  @media (min-width: 641px) {
    .feed-item__title-row {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .feed-item__title-group {
      display: flex;
      align-items: center;
      gap: 0.35em;
      flex: 1 1 0;
      min-width: 0;
    }

    .feed-item__type-icon {
      grid-column: unset;
      grid-row: unset;
      flex-shrink: 0;
      align-self: auto;
    }

    .feed-item__title {
      grid-column: unset;
      grid-row: unset;
      flex: 1 1 auto;
      min-width: 0;
    }

    .feed-item__aside {
      display: flex;
      align-items: center;
      gap: 2px;
      flex: 0 1 auto;
      min-width: 0;
      max-width: 55%;
    }

    .feed-item__url-row {
      grid-column: unset;
      grid-row: unset;
      display: flex;
      align-items: center;
      gap: 2px;
      min-width: 0;
      flex: 1 1 auto;
      margin-top: 0;
    }

    .feed-item__url {
      flex: 1 1 auto;
      min-width: 0;
    }

    .feed-item__date {
      grid-column: unset;
      grid-row: unset;
      flex: 0 0 auto;
    }
  }

  .feed-item__url:hover {
    color: var(--color-tertiary);
  }

  .feed-item__title {
    font-size: 1.1rem;
    font-weight: 600;
    margin: 0;
    line-height: 1.35;
    letter-spacing: -0.01em;
  }

  .feed-item__title a {
    color: var(--color-primary);
    text-decoration: none;
    transition: color 0.15s ease;
  }

  .feed-item:hover .feed-item__title a {
    color: var(--color-tertiary);
    text-decoration: none;
  }

  .feed-item__summary,
  .feed-item__excerpt,
  .feed-item__caption {
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1.6;
    margin: 4px 0 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .feed-item__excerpt {
    -webkit-line-clamp: 3;
    margin-top: 6px;
  }

  .feed-item__caption {
    -webkit-line-clamp: 2;
  }

  /* ── Quote ── */
  .feed-item__quote-layout {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .feed-item__quote-main {
    min-width: 0;
    flex: 1 1 auto;
  }

  .feed-item__quote {
    margin: 0;
    padding: 2px 0 2px 14px;
    border-left: 3px solid color-mix(in srgb, var(--color-tertiary) 55%, var(--color-secondary));
    position: relative;
  }

  .feed-item__quote-attr a {
    color: inherit;
    text-decoration: none;
  }

  .feed-item__quote-text {
    display: block;
    font-family: var(--font-family-serif, Georgia, "Times New Roman", serif);
    font-size: 1.12rem;
    font-style: italic;
    line-height: 1.55;
    color: var(--color-primary);
    letter-spacing: -0.01em;
  }

  .feed-item__quote-attr {
    margin: 10px 0 0;
    font-size: 0.88rem;
    color: var(--color-secondary);
    display: flex;
    align-items: center;
    gap: 0.15em;
  }

  .feed-item[data-type="quote"]:hover .feed-item__quote-attr a {
    color: var(--color-tertiary);
  }

  /* ── Image gallery ── */
  .feed-item__gallery {
    position: relative;
    z-index: 2;
    margin: -4px 0 12px;
  }

  .feed-item[data-type="image"] {
    cursor: default;
  }

  .feed-item[data-type="image"] .feed-item__title a {
    cursor: pointer;
  }

  /* ── Article with cover ── */
  .feed-item__article {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .feed-item__article-body {
    min-width: 0;
    flex: 1 1 auto;
  }

  .feed-item__cover {
    display: block;
    flex: 0 0 auto;
    width: 100%;
    aspect-ratio: 16 / 10;
    max-height: 180px;
    border-radius: var(--radius-md, 6px);
    overflow: hidden;
    background: color-mix(in srgb, var(--color-secondary) 12%, var(--color-neutral));
    position: relative;
    z-index: 0;
  }

  .feed-item__cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.25s ease;
  }

  .feed-item:hover .feed-item__cover img {
    transform: scale(1.03);
  }

  @media (min-width: 641px) {
    .feed-item__article--has-cover {
      flex-direction: row;
      align-items: flex-start;
      gap: 16px;
    }

    .feed-item__cover {
      width: 132px;
      aspect-ratio: 4 / 3;
      max-height: none;
      flex-shrink: 0;
    }
  }
</style>
