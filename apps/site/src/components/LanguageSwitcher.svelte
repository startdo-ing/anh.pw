<script lang="ts">
  import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/svelte/menu"
  import { onMount } from "svelte"
  import SiteIcon from "./SiteIcon.svelte"
  import {
    LOCALES,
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

  /** Each language in its own name, so it can be found by someone who cannot read the current one. */
  const LOCALE_NAMES: Record<Locale, string> = { vi: "Tiếng Việt", en: "English", zh: "中文" }

  let open = $state(false)
  let livePath = $state<string | null>(null)
  let liveSearch = $state<string | null>(null)

  const effectivePath = $derived(livePath ?? path)
  const effectiveSearch = $derived(liveSearch ?? search)

  function syncLiveSearch() {
    if (typeof window !== "undefined") {
      livePath = window.location.pathname
      liveSearch = window.location.search
    }
  }

  function hrefFor(target: Locale) {
    return withLangParam(effectivePath, effectiveSearch, target)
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
</script>

<div class="lang-switcher">
  <Menu
    bind:open
    onOpenChange={(next) => {
      if (next) syncLiveSearch()
    }}
  >
    <MenuTrigger
      class="lang-switcher__trigger"
      data-variant="ghost"
      aria-label={`${messages["lang.switcher"]}: ${localeLabel(locale)}`}
    >
      <SiteIcon name="globe" size={17} />
      <span class="lang-switcher__current">{localeLabel(locale)}</span>
    </MenuTrigger>

    <MenuContent
      class="lang-switcher__menu"
      side="bottom"
      align="end"
      sideOffset={6}
      aria-label={messages["lang.switcher"]}
    >
      {#each LOCALES as code (code)}
        <MenuItem
          value={code}
          label={localeLabel(code)}
          class="lang-switcher__option"
          data-active={code === locale ? "true" : undefined}
        >
          {#snippet render({ props })}
            <a
              {...props}
              href={hrefFor(code)}
              aria-current={code === locale ? "page" : undefined}
            >
              <span>{LOCALE_NAMES[code]}</span>
              {#if code === locale}
                <SiteIcon name="check" size={15} />
              {/if}
            </a>
          {/snippet}
        </MenuItem>
      {/each}
    </MenuContent>
  </Menu>
</div>

<style>
  .lang-switcher {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .lang-switcher :global(.lang-switcher__trigger) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: auto;
    min-height: 36px;
    padding: 0 10px;
    border-radius: 999px;
    color: var(--color-secondary);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  @media (hover: hover) and (pointer: fine) {
    .lang-switcher :global(.lang-switcher__trigger:hover) {
      opacity: 1;
      color: var(--color-primary);
      background: var(--color-surface-hover);
    }
  }

  .lang-switcher :global(.lang-switcher__trigger[aria-expanded="true"]) {
    color: var(--color-primary);
    background: var(--color-surface-active);
  }

  @media (pointer: coarse) {
    .lang-switcher :global(.lang-switcher__trigger) {
      min-height: 40px;
    }
  }

  :global(.lang-switcher__menu) {
    min-width: 168px;
    padding: 4px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    gap: 2px;
    transform-origin: var(--transform-origin);
    transition:
      opacity 160ms var(--ease-out),
      transform 160ms var(--ease-out);
  }

  :global(.lang-switcher__menu[data-starting-style]),
  :global(.lang-switcher__menu[data-ending-style]) {
    opacity: 0;
    transform: scale(0.96);
  }

  :global(.lang-switcher__option) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 40px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    color: var(--color-secondary);
    font-size: 0.9rem;
    font-weight: 500;
    text-decoration: none;
  }

  @media (hover: hover) and (pointer: fine) {
    :global(.lang-switcher__option:hover) {
      color: var(--color-primary);
      background: var(--color-surface-hover);
      text-decoration: none;
    }
  }

  :global(.lang-switcher__option[data-highlighted]) {
    color: var(--color-primary);
    background: var(--color-surface-hover);
    text-decoration: none;
  }

  :global(.lang-switcher__option[data-active="true"]) {
    color: var(--color-primary);
    font-weight: 650;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.lang-switcher__menu) {
      transition: opacity 120ms ease;
    }
    :global(.lang-switcher__menu[data-starting-style]),
    :global(.lang-switcher__menu[data-ending-style]) {
      transform: none;
    }
  }
</style>
