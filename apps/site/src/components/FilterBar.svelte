<script lang="ts">
  import { onMount, tick } from "svelte"
  import type { Messages } from "../lib/i18n"
  import {
    getPathForFilterType,
    type HomeFilterType,
    type HomeWorkspaceView,
  } from "../lib/home/homeRoute"

  interface Props {
    activeView: HomeWorkspaceView
    activeType: HomeFilterType
    /** Public item count per type; `all` is the grand total. */
    counts: Record<HomeFilterType, number>
    filmsCount: number
    onTypeChange: (type: HomeFilterType) => void
    onViewChange: (view: HomeWorkspaceView) => void
    messages: Messages
  }

  const { activeView, activeType, counts, filmsCount, onTypeChange, onViewChange, messages }: Props =
    $props()

  interface TypeTab {
    type: HomeFilterType
    label: string
  }

  const typeTabs = $derived.by<TypeTab[]>(() => {
    const all: TypeTab[] = [
      { type: "all", label: messages["filter.all"] },
      { type: "article", label: messages["filter.articles"] },
      { type: "post", label: messages["type.post"] },
      { type: "link", label: messages["filter.links"] },
      { type: "quote", label: messages["filter.quotes"] },
      { type: "image", label: messages["filter.images"] },
      { type: "code", label: messages["filter.code"] },
      { type: "video", label: messages["filter.videos"] },
      { type: "note", label: messages["filter.notes"] },
    ]
    // An empty kind is noise for a visitor: show it only while it is the one being viewed.
    return all.filter(
      (tab) =>
        tab.type === "all" ||
        (counts[tab.type] ?? 0) > 0 ||
        (activeView === "stream" && activeType === tab.type),
    )
  })

  let scrollerEl = $state<HTMLElement | null>(null)
  let fadeStart = $state(false)
  let fadeEnd = $state(false)

  function updateFades() {
    const el = scrollerEl
    if (!el) return
    fadeStart = el.scrollLeft > 4
    fadeEnd = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
  }

  function revealActive() {
    const el = scrollerEl
    const active = el?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!el || !active) return
    const left = active.offsetLeft - 24
    const right = active.offsetLeft + active.offsetWidth + 24
    if (left < el.scrollLeft) el.scrollLeft = Math.max(0, left)
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth
    updateFades()
  }

  onMount(() => {
    revealActive()
    const el = scrollerEl
    if (!el || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(updateFades)
    ro.observe(el)
    return () => ro.disconnect()
  })

  $effect(() => {
    // Keep the current tab in view when the selection changes from elsewhere (a tag, a deep link).
    void activeType
    void activeView
    void tick().then(revealActive)
  })

  /** Plain clicks filter in place; modified clicks and middle clicks open the real URL. */
  function intercept(e: MouseEvent, run: () => void) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    run()
  }
</script>

<nav
  class="tabs-bar"
  aria-label={messages["filter.contentTypeAria"]}
  data-fade-start={fadeStart ? "true" : undefined}
  data-fade-end={fadeEnd ? "true" : undefined}
>
  <div class="tabs-bar__scroll" bind:this={scrollerEl} onscroll={updateFades}>
    <ul class="tabs-bar__list">
      {#each typeTabs as tab (tab.type)}
        {@const current = activeView === "stream" && activeType === tab.type}
        <li>
          <a
            class="tab"
            href={getPathForFilterType(tab.type)}
            data-type={tab.type !== "all" ? tab.type : undefined}
            aria-current={current ? "page" : undefined}
            onclick={(e) => intercept(e, () => onTypeChange(tab.type))}
          >
            {#if tab.type !== "all"}
              <span class="tab__dot" aria-hidden="true"></span>
            {/if}
            <span>{tab.label}</span>
            <span class="tab__count">{counts[tab.type] ?? 0}</span>
          </a>
        </li>
      {/each}

      <li class="tabs-bar__divider" aria-hidden="true"></li>

      <li>
        <a
          class="tab"
          href="/?view=films"
          aria-current={activeView === "films" ? "page" : undefined}
          onclick={(e) => intercept(e, () => onViewChange("films"))}
        >
          <span>{messages["home.viewFilms"]}</span>
          <span class="tab__count">{filmsCount}</span>
        </a>
      </li>
      <li>
        <a
          class="tab"
          href="/?view=playground"
          aria-current={activeView === "playground" ? "page" : undefined}
          onclick={(e) => intercept(e, () => onViewChange("playground"))}
        >
          <span>{messages["home.viewPlayground"]}</span>
        </a>
      </li>
    </ul>
  </div>
</nav>

<style>
  .tabs-bar {
    position: relative;
    min-width: 0;
  }

  .tabs-bar__scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    /* Room for focus rings, which overflow-x would otherwise clip. */
    margin: -4px;
    padding: 4px;
  }

  .tabs-bar__scroll::-webkit-scrollbar {
    display: none;
  }

  /* Soft edges tell the reader the row scrolls; they only show when there is more to see. */
  .tabs-bar::before,
  .tabs-bar::after {
    content: "";
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 1;
    width: 36px;
    pointer-events: none;
    opacity: 0;
    transition: opacity 160ms ease;
  }

  .tabs-bar::before {
    left: -4px;
    background: linear-gradient(to right, var(--tabs-bg, var(--color-neutral)), transparent);
  }

  .tabs-bar::after {
    right: -4px;
    background: linear-gradient(to left, var(--tabs-bg, var(--color-neutral)), transparent);
  }

  .tabs-bar[data-fade-start="true"]::before,
  .tabs-bar[data-fade-end="true"]::after {
    opacity: 1;
  }

  .tabs-bar__list {
    display: flex;
    align-items: center;
    gap: 4px;
    width: max-content;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tabs-bar__divider {
    flex-shrink: 0;
    width: 1px;
    height: 18px;
    margin: 0 6px;
    background: var(--color-border-strong);
  }

  .tab {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 36px;
    padding: 0 12px;
    border-radius: 7px;
    color: var(--color-secondary);
    font-size: 0.89rem;
    font-weight: 500;
    line-height: 1;
    text-decoration: none;
    white-space: nowrap;
    touch-action: manipulation;
    transition:
      background-color 150ms ease,
      color 150ms ease,
      box-shadow 150ms ease;
  }

  .tab__dot {
    width: 6px;
    height: 6px;
    border-radius: 2px;
    background: var(--type-color, var(--color-tertiary));
    opacity: 0.72;
    flex-shrink: 0;
    transition: opacity 150ms ease;
  }

  .tab__count {
    color: var(--color-secondary);
    font-family: var(--font-family-mono);
    font-size: 0.72rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
    transition: color 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .tab:hover {
      background: var(--color-surface-active);
      color: var(--color-primary);
    }

    .tab:hover .tab__dot {
      opacity: 1;
    }
  }

  .tab:active {
    background: var(--color-surface-active);
  }

  /* The current tab is a crisp deep ink fill with subtle sheen. */
  .tab[aria-current="page"] {
    background: var(--color-primary);
    color: var(--color-on-primary);
    font-weight: 600;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.14),
      0 2px 6px -2px color-mix(in srgb, var(--color-primary) 35%, transparent);
  }

  .tab[aria-current="page"] .tab__dot {
    opacity: 1;
  }

  .tab[aria-current="page"] .tab__count {
    color: var(--color-on-primary);
    opacity: 0.72;
  }

  @media (prefers-reduced-motion: reduce) {
    .tab,
    .tab__count,
    .tabs-bar::before,
    .tabs-bar::after {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .tab[aria-current="page"] {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }
</style>
