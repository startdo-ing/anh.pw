<script lang="ts">
  import type { Messages } from "../lib/i18n"

  type FilterType = "all" | "post" | "article" | "image" | "link" | "code" | "video" | "quote"

  interface Props {
    activeType: FilterType
    onTypeChange: (type: FilterType) => void
    messages: Messages
  }

  const { activeType, onTypeChange, messages }: Props = $props()

  const filters: { type: FilterType; label: string; icon: string }[] = [
    { type: "all", label: messages["filter.all"], icon: "🌐" },
    { type: "image", label: messages["filter.images"], icon: "📸" },
    { type: "article", label: messages["filter.articles"], icon: "📰" },
    { type: "link", label: messages["filter.links"], icon: "🔗" },
    { type: "quote", label: messages["filter.quotes"], icon: "🗨️" },
    { type: "code", label: messages["filter.code"], icon: "💻" },
    { type: "video", label: messages["filter.videos"], icon: "🎥" },
  ]
</script>

<div class="filter-bar" role="tablist" aria-label={messages["filter.contentTypeAria"]}>
  {#each filters as f}
    <button
      type="button"
      role="tab"
      class="filter-tab"
      data-active={activeType === f.type ? "true" : undefined}
      aria-selected={activeType === f.type}
      onclick={() => onTypeChange(f.type)}
    >
      <span class="filter-tab__icon" aria-hidden="true">{f.icon}</span>
      <span class="filter-tab__label">{f.label}</span>
    </button>
  {/each}
</div>

<style>
  .filter-bar {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }
  .filter-bar::-webkit-scrollbar { display: none; }

  .filter-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border-radius: 20px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.82rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    opacity: 1;
    transform: none;
    transition:
      color 0.15s ease,
      background-color 0.15s ease,
      border-color 0.15s ease;
  }

  .filter-tab:hover {
    color: var(--color-primary);
    border-color: color-mix(in srgb, var(--color-tertiary) 40%, transparent);
    opacity: 1;
    transform: none;
  }

  .filter-tab:active {
    transform: none;
  }

  .filter-tab[data-active="true"] {
    background: color-mix(in srgb, var(--color-tertiary) 24%, var(--color-surface));
    border-color: color-mix(in srgb, var(--color-tertiary) 55%, transparent);
    color: var(--color-tertiary);
    font-weight: 700;
  }

  .filter-tab__icon {
    font-size: 0.9em;
    line-height: 1;
  }
</style>
