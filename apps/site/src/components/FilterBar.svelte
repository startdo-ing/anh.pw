<script lang="ts">
  type FilterType = "all" | "post" | "article" | "image" | "link" | "code" | "video" | "quote"

  interface Props {
    activeType: FilterType
    onTypeChange: (type: FilterType) => void
  }

  const { activeType, onTypeChange }: Props = $props()

  const filters: { type: FilterType; label: string; icon: string }[] = [
    { type: "all", label: "All", icon: "🌐" },
    { type: "image", label: "Images", icon: "📸" },
    { type: "article", label: "Articles", icon: "📰" },
    { type: "link", label: "Links", icon: "🔗" },
    { type: "quote", label: "Quotes", icon: "🗨️" },
    { type: "code", label: "Code", icon: "💻" },
    { type: "video", label: "Videos", icon: "🎥" },
  ]
</script>

<div class="filter-bar" role="tablist" aria-label="Content type filter">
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
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    transform: none;
  }

  .filter-tab:hover {
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    color: var(--color-primary);
    transform: none;
    opacity: 1;
  }

  .filter-tab[data-active="true"] {
    background: var(--color-primary);
    color: var(--color-neutral);
    border-color: var(--color-primary);
  }

  .filter-tab__icon {
    font-size: 0.9em;
  }
</style>
