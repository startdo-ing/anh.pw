<script lang="ts">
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

  const TYPE_LABELS: Record<FeedItem["type"], string> = {
    post: "Post",
    article: "Bài viết",
    image: "Ảnh",
    link: "Liên kết",
    code: "Code",
    video: "Video",
    quote: "Trích dẫn",
  }

  interface Props {
    item: FeedItem
    onTagClick?: (slug: string) => void
  }

  const { item, onTagClick }: Props = $props()

  const href = $derived(
    item.type === "link" && item.externalUrl
      ? item.externalUrl
      : `/${item.slug}`,
  )

  const isExternal = $derived(item.type === "link" && !!item.externalUrl)

  const formattedDate = $derived(
    new Date(item.publishedAt).toLocaleDateString("vi-VN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
  )
</script>

<article class="feed-item hit-area-card" data-type={item.type}>
  <div class="feed-item__meta">
    <span class="type-badge" data-type={item.type}>
      {TYPE_ICONS[item.type]} {TYPE_LABELS[item.type]}
    </span>
    <time class="meta" datetime={item.publishedAt}>{formattedDate}</time>
  </div>

  <h2 class="feed-item__title">
    <a
      class="hit-area-stretch"
      href={href}
      target={isExternal ? "_blank" : undefined}
      rel={isExternal ? "noopener noreferrer" : undefined}
    >
      {item.title}
      {#if isExternal}<span class="external-icon" aria-hidden="true">↗</span>{/if}
    </a>
  </h2>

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
    padding: 20px 24px;
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-card);
    transition: box-shadow 0.15s ease, transform 0.15s ease;
    animation: fade-in 0.3s ease both;
    cursor: pointer;
  }

  .feed-item:hover {
    box-shadow: var(--shadow-card-hover);
    transform: translateY(-1px);
  }

  .feed-item__meta {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
  }

  .type-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.7rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 2px 8px;
    border-radius: 20px;
    background: color-mix(in srgb, var(--type-color, var(--color-secondary)) 10%, transparent);
    color: var(--type-color, var(--color-secondary));
  }

  .feed-item__title {
    font-size: 1.1rem;
    font-weight: 600;
    margin: 0 0 8px;
    line-height: 1.3;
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
    margin: 0;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
