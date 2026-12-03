<script lang="ts">
  import { onMount, tick } from "svelte"
  import type { Messages } from "../lib/i18n"

  type FilterType =
    | "all"
    | "post"
    | "article"
    | "image"
    | "link"
    | "code"
    | "video"
    | "quote"
    | "note"

  interface Props {
    activeType: FilterType
    onTypeChange: (type: FilterType) => void
    includeNotes?: boolean
    messages: Messages
  }

  const { activeType, onTypeChange, includeNotes = false, messages }: Props = $props()

  const filters = $derived.by(() => {
    const base: { type: FilterType; label: string; icon: string }[] = [
      { type: "all", label: messages["filter.all"], icon: "🌐" },
      { type: "image", label: messages["filter.images"], icon: "📸" },
      { type: "article", label: messages["filter.articles"], icon: "📰" },
      { type: "link", label: messages["filter.links"], icon: "🔗" },
      { type: "quote", label: messages["filter.quotes"], icon: "🗨️" },
      { type: "code", label: messages["filter.code"], icon: "💻" },
      { type: "video", label: messages["filter.videos"], icon: "🎥" },
    ]
    if (includeNotes) {
      base.push({ type: "note", label: messages["filter.notes"], icon: "📝" })
    }
    return base
  })

  let wrapEl = $state<HTMLDivElement | null>(null)
  let measureEl = $state<HTMLDivElement | null>(null)
  let moreMeasureEl = $state<HTMLButtonElement | null>(null)
  let availableWidth = $state(900)
  let itemWidths = $state<number[]>([])
  let moreWidth = $state(52)
  let menuOpen = $state(false)

  function measureItems() {
    if (!measureEl) return
    const btns = Array.from(measureEl.querySelectorAll<HTMLElement>("[data-measure-item]"))
    itemWidths = btns.map((el) => Math.ceil(el.getBoundingClientRect().width))
    if (moreMeasureEl) {
      moreWidth = Math.ceil(moreMeasureEl.getBoundingClientRect().width)
    }
  }

  onMount(() => {
    void tick().then(measureItems)
    const el = wrapEl
    if (!el) return
    availableWidth = el.clientWidth
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 0) availableWidth = w
    })
    ro.observe(el)
    return () => ro.disconnect()
  })

  $effect(() => {
    // Re-measure when labels or includeNotes change
    filters.length
    void tick().then(measureItems)
  })

  const splitResult = $derived.by(() => {
    if (itemWidths.length !== filters.length) {
      return { visible: filters, overflow: [] as typeof filters }
    }
    const gap = 2
    const padding = 6
    const maxW = Math.max(0, availableWidth - padding)
    const totalW = itemWidths.reduce((acc, w, idx) => acc + w + (idx > 0 ? gap : 0), 0)

    if (totalW <= maxW) {
      return { visible: filters, overflow: [] as typeof filters }
    }

    const budget = Math.max(0, maxW - moreWidth - gap)
    let used = 0
    let cutIndex = 0
    for (let i = 0; i < filters.length; i++) {
      const w = itemWidths[i] ?? 0
      const nextUsed = used + w + (i > 0 ? gap : 0)
      if (nextUsed <= budget || i === 0) {
        used = nextUsed
        cutIndex = i + 1
      } else {
        break
      }
    }

    return {
      visible: filters.slice(0, cutIndex),
      overflow: filters.slice(cutIndex),
    }
  })

  const overflowHasActive = $derived(
    splitResult.overflow.some((f) => f.type === activeType),
  )

  const activeOverflowItem = $derived(
    splitResult.overflow.find((f) => f.type === activeType) ?? null,
  )

  function handleWindowClick(e: MouseEvent) {
    if (!menuOpen || !wrapEl) return
    if (!wrapEl.contains(e.target as Node)) {
      menuOpen = false
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && menuOpen) {
      menuOpen = false
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<div class="seg-wrap" bind:this={wrapEl}>
  <!-- Hidden measurement row so we never clip a tab mid-word -->
  <div class="seg-measure" aria-hidden="true" bind:this={measureEl}>
    {#each filters as f (f.type)}
      <span class="seg-btn" data-measure-item="true">
        <span class="seg-btn__icon">{f.icon}</span>
        <span>{f.label}</span>
      </span>
    {/each}
    <button type="button" class="seg-btn seg-more-btn" bind:this={moreMeasureEl}>
      <span>•••</span>
      <span class="seg-caret">▾</span>
    </button>
  </div>

  <!-- Visible Segmented Control -->
  <div class="seg-control" role="tablist" aria-label={messages["filter.contentTypeAria"]}>
    {#each splitResult.visible as f (f.type)}
      <button
        type="button"
        role="tab"
        class="seg-btn"
        data-active={activeType === f.type ? "true" : undefined}
        aria-selected={activeType === f.type}
        onclick={() => {
          menuOpen = false
          onTypeChange(f.type)
        }}
      >
        <span class="seg-btn__icon" aria-hidden="true">{f.icon}</span>
        <span>{f.label}</span>
      </button>
    {/each}

    {#if splitResult.overflow.length > 0}
      <div class="seg-more-wrap">
        <button
          type="button"
          class="seg-btn seg-more-btn"
          data-active={overflowHasActive ? "true" : undefined}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onclick={() => (menuOpen = !menuOpen)}
          title={splitResult.overflow.map((f) => f.label).join(", ")}
        >
          {#if activeOverflowItem}
            <span class="seg-btn__icon" aria-hidden="true">{activeOverflowItem.icon}</span>
            <span>{activeOverflowItem.label}</span>
          {:else}
            <span>+{splitResult.overflow.length}</span>
          {/if}
          <span class="seg-caret" aria-hidden="true">▾</span>
        </button>

        {#if menuOpen}
          <div class="seg-menu" role="menu">
            {#each splitResult.overflow as f (f.type)}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={activeType === f.type}
                class="seg-menu__item"
                data-active={activeType === f.type ? "true" : undefined}
                onclick={() => {
                  menuOpen = false
                  onTypeChange(f.type)
                }}
              >
                <span aria-hidden="true">{f.icon}</span>
                <span>{f.label}</span>
                {#if activeType === f.type}
                  <span class="seg-menu__check" aria-hidden="true">✓</span>
                {/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .seg-wrap {
    position: relative;
    width: 100%;
    min-width: 0;
    display: flex;
    align-items: center;
  }

  .seg-measure {
    position: fixed;
    left: -9999px;
    top: 0;
    visibility: hidden;
    pointer-events: none;
    height: 0;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    white-space: nowrap;
  }

  .seg-control {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    max-width: 100%;
  }

  .seg-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: var(--radius-sm);
    border: none;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    opacity: 1;
    transform: none;
    transition:
      color 0.15s ease,
      background-color 0.15s ease,
      box-shadow 0.15s ease;
  }

  /* Seamless hit area: eliminate 2px gap and 2px track padding */
  .seg-control .seg-btn::before {
    content: "";
    position: absolute;
    inset: -2px -1px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .seg-control > .seg-btn:first-child::before {
    left: -2px;
  }
  .seg-control > .seg-btn:last-child::before,
  .seg-control > .seg-more-wrap:last-child > .seg-more-btn::before {
    right: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .seg-btn:hover {
      color: var(--color-primary);
      transform: none;
      opacity: 1;
    }
  }

  .seg-btn[data-active="true"] {
    background: var(--color-surface);
    color: var(--color-tertiary);
    font-weight: 700;
    box-shadow: var(--shadow-card);
  }

  .seg-btn__icon {
    font-size: 0.88em;
    line-height: 1;
  }

  .seg-more-wrap {
    position: relative;
    flex-shrink: 0;
  }

  .seg-more-btn {
    padding: 5px 8px;
    gap: 3px;
  }

  .seg-caret {
    font-size: 0.68rem;
    opacity: 0.75;
  }

  .seg-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 60;
    min-width: 165px;
    max-width: calc(100vw - 24px);
    padding: 5px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    gap: 2px;
    transform-origin: top right;
    opacity: 1;
    transform: scale(1);
    transition:
      opacity 160ms var(--ease-out),
      transform 160ms var(--ease-out);

    @starting-style {
      opacity: 0;
      transform: scale(0.95);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .seg-menu {
      transition: opacity 140ms ease;
      @starting-style {
        opacity: 0;
        transform: none;
      }
    }
  }

  .seg-menu__item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px 10px;
    min-height: 38px;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-primary);
    font-size: 0.82rem;
    font-weight: 500;
    text-align: left;
  }

  @media (pointer: coarse) {
    .seg-menu__item {
      min-height: 44px;
      padding: 10px 12px;
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .seg-menu__item:hover {
      background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
      color: var(--color-primary);
      transform: none;
      opacity: 1;
    }
  }

  .seg-menu__item[data-active="true"] {
    background: color-mix(in srgb, var(--color-tertiary) 12%, var(--color-surface));
    color: var(--color-tertiary);
    font-weight: 700;
  }

  .seg-menu__check {
    margin-left: auto;
    font-size: 0.78rem;
  }
</style>
