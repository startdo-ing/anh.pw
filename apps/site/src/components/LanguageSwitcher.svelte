<script lang="ts">
  import { onMount } from "svelte"
  import {
    LOCALES,
    localeFlag,
    localeLabel,
    withLangParam,
    type Locale,
    type Messages,
  } from "../lib/i18n"

  interface Props {
    locale: Locale
    path: string
    search: string
    messages: Messages
  }

  const { locale, path, search, messages }: Props = $props()

  let open = $state(false)
  let livePath = $state<string | null>(null)
  let liveSearch = $state<string | null>(null)
  let rootEl = $state<HTMLDivElement | null>(null)
  let menuEl = $state<HTMLUListElement | null>(null)
  let hoveredIndex = $state<number | null>(null)
  let menuIndicator = $state({ top: 0, height: 0, visible: false })

  const activeIndex = $derived(LOCALES.indexOf(locale))
  const effectivePath = $derived(livePath ?? path)
  const effectiveSearch = $derived(liveSearch ?? search)

  function syncLiveSearch() {
    if (typeof window !== "undefined") {
      livePath = window.location.pathname
      liveSearch = window.location.search
    }
  }

  function syncMenuIndicator(index: number) {
    if (!menuEl || index < 0) {
      menuIndicator = { top: 0, height: 0, visible: false }
      return
    }

    const itemEl = menuEl.querySelectorAll<HTMLElement>(".lang-switcher__item")[index]
    if (!itemEl) return

    menuIndicator = {
      top: itemEl.offsetTop,
      height: itemEl.offsetHeight,
      visible: true,
    }
  }

  function onMenuHover(index: number) {
    hoveredIndex = index
  }

  function onMenuLeave() {
    hoveredIndex = null
  }

  function hrefFor(target: Locale) {
    return withLangParam(effectivePath, effectiveSearch, target)
  }

  function toggle() {
    syncLiveSearch()
    open = !open
  }

  function close() {
    open = false
    hoveredIndex = null
  }

  onMount(() => {
    syncLiveSearch()
    const onPopState = () => syncLiveSearch()
    window.addEventListener("popstate", onPopState)
    window.addEventListener("anh:locationchange", onPopState)
    return () => {
      window.removeEventListener("popstate", onPopState)
      window.removeEventListener("anh:locationchange", onPopState)
    }
  })

  $effect(() => {
    if (!open) return

    const index = hoveredIndex ?? activeIndex
    syncMenuIndicator(index)

    if (!menuEl) return

    const onResize = () => syncMenuIndicator(hoveredIndex ?? activeIndex)
    const resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(menuEl)

    return () => {
      resizeObserver.disconnect()
    }
  })

  $effect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent) => {
      if (!rootEl?.contains(event.target as Node)) close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close()
    }

    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  })
</script>

<div class="lang-switcher" bind:this={rootEl}>
  <button
    type="button"
    class="lang-switcher__trigger"
    data-variant="ghost"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={`${messages["lang.switcher"]}: ${localeLabel(locale)}`}
    onclick={toggle}
  >
    <span class="lang-switcher__flag" aria-hidden="true">{localeFlag(locale)}</span>
    <span class="lang-switcher__current">{localeLabel(locale)}</span>
    <span class="lang-switcher__chevron" aria-hidden="true">▾</span>
  </button>

  {#if open}
    <ul
      class="lang-switcher__menu"
      role="listbox"
      aria-label={messages["lang.switcher"]}
      bind:this={menuEl}
      onmouseleave={onMenuLeave}
    >
      <span
        class="lang-switcher__indicator"
        class:lang-switcher__indicator--hidden={!menuIndicator.visible}
        style:height="{menuIndicator.height}px"
        style:transform="translateY({menuIndicator.top}px)"
        aria-hidden="true"
      ></span>
      {#each LOCALES as code, index (code)}
        <li class="lang-switcher__item" role="option" aria-selected={code === locale}>
          <a
            class="lang-switcher__option"
            data-active={code === locale ? "true" : undefined}
            href={hrefFor(code)}
            onmouseenter={() => onMenuHover(index)}
            onclick={close}
          >
            <span class="lang-switcher__flag" aria-hidden="true">{localeFlag(code)}</span>
            {localeLabel(code)}
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .lang-switcher {
    position: relative;
  }

  .lang-switcher__trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .lang-switcher__flag {
    font-size: 1rem;
    line-height: 1;
  }

  .lang-switcher__chevron {
    font-size: 0.65rem;
    opacity: 0.7;
  }

  .lang-switcher__menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 60;
    min-width: 88px;
    margin: 0;
    padding: 4px;
    list-style: none;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-modal);
    overflow: hidden;
  }

  .lang-switcher__indicator {
    position: absolute;
    top: 0;
    left: 4px;
    right: 4px;
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
    border-radius: calc(var(--radius-md) - 2px);
    pointer-events: none;
    transition:
      transform 0.25s cubic-bezier(0.22, 1, 0.36, 1),
      height 0.25s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.15s ease;
  }

  .lang-switcher__indicator--hidden {
    opacity: 0;
  }

  .lang-switcher__item {
    position: relative;
    z-index: 1;
  }

  .lang-switcher__option {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: calc(var(--radius-md) - 2px);
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-decoration: none;
    transition: color 0.15s ease;
  }

  .lang-switcher__option:hover,
  .lang-switcher__option[data-active="true"] {
    color: var(--color-primary);
    text-decoration: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .lang-switcher__indicator {
      transition: none;
    }
  }
</style>
