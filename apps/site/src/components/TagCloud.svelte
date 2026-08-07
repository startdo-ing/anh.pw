<script lang="ts">
  import type { Messages } from "../lib/i18n"

  interface TagWithCount {
    name: string
    slug: string
    count: number
  }

  interface Props {
    tags: TagWithCount[]
    activeTag?: string
    onTagClick: (slug: string) => void
    messages: Messages
  }

  const { tags, activeTag, onTagClick, messages }: Props = $props()
</script>

{#if tags.length > 0}
  <div class="tag-cloud" aria-label={messages["tag.cloudAria"]}>
    {#each tags as tag (tag.slug)}
      <button
        type="button"
        class="tag"
        data-active={activeTag === tag.slug ? "true" : undefined}
        onclick={() => onTagClick(tag.slug)}
        title="{tag.count} {tag.count === 1 ? messages['heatmap.post'] : messages['heatmap.posts']}"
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
    gap: 4px;
    align-items: center;
    padding: 12px 0;
  }
</style>
