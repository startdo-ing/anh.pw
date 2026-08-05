<script lang="ts">
  interface TagWithCount {
    name: string
    slug: string
    count: number
  }

  interface Props {
    tags: TagWithCount[]
    activeTag?: string
    onTagClick: (slug: string) => void
  }

  const { tags, activeTag, onTagClick }: Props = $props()

  const maxCount = $derived(Math.max(1, ...tags.map((t) => t.count)))

  function getFontSize(count: number): string {
    const ratio = count / maxCount
    const min = 0.72
    const max = 1.2
    return `${(min + ratio * (max - min)).toFixed(2)}rem`
  }
</script>

{#if tags.length > 0}
  <div class="tag-cloud" aria-label="Tag cloud">
    {#each tags as tag}
      <button
        type="button"
        class="tag-cloud__tag"
        data-active={activeTag === tag.slug ? "true" : undefined}
        style="font-size: {getFontSize(tag.count)};"
        onclick={() => onTagClick(tag.slug)}
        title="{tag.count} post{tag.count !== 1 ? 's' : ''}"
      >
        #{tag.name}
      </button>
    {/each}
  </div>
{/if}

<style>
  .tag-cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 16px 0;
  }

  .tag-cloud__tag {
    display: inline-block;
    padding: 4px 10px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    color: var(--color-secondary);
    border: 1px solid transparent;
    cursor: pointer;
    font-weight: 500;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
    transform: none;
    font-family: inherit;
    line-height: 1.4;
  }

  .tag-cloud__tag:hover {
    background: color-mix(in srgb, var(--color-tertiary) 10%, transparent);
    color: var(--color-tertiary);
    border-color: color-mix(in srgb, var(--color-tertiary) 20%, transparent);
    transform: translateY(-1px);
    opacity: 1;
  }

  .tag-cloud__tag[data-active="true"] {
    background: color-mix(in srgb, var(--color-tertiary) 15%, transparent);
    color: var(--color-tertiary);
    border-color: color-mix(in srgb, var(--color-tertiary) 30%, transparent);
    font-weight: 600;
  }
</style>
