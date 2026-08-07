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
</script>

{#if tags.length > 0}
  <div class="tag-cloud" aria-label="Tag cloud">
    {#each tags as tag (tag.slug)}
      <button
        type="button"
        class="tag"
        data-active={activeTag === tag.slug ? "true" : undefined}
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
    gap: 4px;
    align-items: center;
    padding: 12px 0;
  }
</style>
