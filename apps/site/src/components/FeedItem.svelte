<script lang="ts">
  import { localeToDateLocale, type Locale } from "../lib/i18n"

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
  }

  const { item, onTagClick, locale }: Props = $props()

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
    <h2 class="feed-item__title">
      <a
        class="hit-area-stretch"
        href={href}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
      >
        <span class="type-icon" aria-hidden="true">{TYPE_ICONS[item.type]}</span>
        {item.title}
        {#if isExternal}<span class="external-icon" aria-hidden="true">↗</span>{/if}
      </a>
    </h2>
    <time class="feed-item__date meta" datetime={item.publishedAt}>{formattedDate}</time>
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
    display: flex;
    align-items: flex-start;
    gap: 16px;
  }

  .feed-item__date {
    flex-shrink: 0;
    white-space: nowrap;
    padding-top: 0.2em;
  }

  .type-icon {
    font-size: 0.85rem;
    margin-right: 0.35em;
  }

  .feed-item__title {
    flex: 1;
    min-width: 0;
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
    margin: 8px 0 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
