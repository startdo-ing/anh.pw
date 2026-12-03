<script lang="ts">
  import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/svelte/menu"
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
      <span class="lang-switcher__flag" aria-hidden="true">{localeFlag(locale)}</span>
      <span class="lang-switcher__current">{localeLabel(locale)}</span>
      <span class="lang-switcher__chevron" aria-hidden="true">▾</span>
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
              <span class="lang-switcher__flag" aria-hidden="true">{localeFlag(code)}</span>
              {localeLabel(code)}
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
    gap: 6px;
    height: auto;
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

  :global(.lang-switcher__menu) {
    min-width: 96px;
    padding: 4px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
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
    transform: scale(0.95);
  }

  :global(.lang-switcher__option) {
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
    transition: color 150ms ease, background-color 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    :global(.lang-switcher__option:hover) {
      color: var(--color-primary);
      background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
      text-decoration: none;
    }
  }

  :global(.lang-switcher__option[data-highlighted]),
  :global(.lang-switcher__option[data-active="true"]) {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
    text-decoration: none;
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
