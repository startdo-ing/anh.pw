<script lang="ts">
  import CopyButton from "./CopyButton.svelte"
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

  const href = $derived(
    item.type === "link" && item.externalUrl
      ? item.externalUrl
      : `/${item.slug}`,
  )

  const isExternal = $derived(item.type === "link" && !!item.externalUrl)

  const formattedDate = $derived(
    new Date(item.publishedAt).toLocaleDateString(localeToDateLocale(locale), {
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
  )
</script>

<article class="feed-item hit-area-card" data-type={item.type}>
  <div class="feed-item__title-row">
    <div class="feed-item__title-group">
      <span class="feed-item__type-icon" aria-hidden="true">{TYPE_ICONS[item.type]}</span>
      <h2 class="feed-item__title">
        <a
          class="hit-area-stretch"
          href={href}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
        >
          <span class="card-hover-underline">
            {item.title}
            {#if isExternal}<span class="external-icon" aria-hidden="true">↗</span>{/if}
          </span>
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
            copyLabel={messages["copy.label"]}
            copiedLabel={messages["copy.copied"]}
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
    transition: box-shadow 0.15s ease, border-color 0.15s ease;
    animation: fade-in 0.3s ease both;
    cursor: pointer;
  }

  .feed-item:hover {
    border-color: color-mix(in srgb, var(--color-secondary) 42%, transparent);
    box-shadow:
      0 2px 4px color-mix(in srgb, #191918 10%, transparent),
      0 6px 20px color-mix(in srgb, #191918 8%, transparent);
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

  .external-icon {
    font-size: 0.8em;
    color: var(--color-secondary);
    margin-left: 3px;
  }

  .feed-item__summary {
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1.6;
    margin: 4px 0 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
