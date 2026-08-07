<script lang="ts">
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
  let rootEl = $state<HTMLDivElement | null>(null)

  function hrefFor(target: Locale) {
    return withLangParam(path, search, target)
  }

  function toggle() {
    open = !open
  }

  function close() {
    open = false
  }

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
    aria-label={messages["lang.switcher"]}
    onclick={toggle}
  >
    <span class="lang-switcher__flag" aria-hidden="true">{localeFlag(locale)}</span>
    <span class="lang-switcher__current" aria-hidden="true">{localeLabel(locale)}</span>
    <span class="lang-switcher__chevron" aria-hidden="true">▾</span>
  </button>

  {#if open}
    <ul class="lang-switcher__menu" role="listbox" aria-label={messages["lang.switcher"]}>
      {#each LOCALES as code (code)}
        <li role="option" aria-selected={code === locale}>
          <a
            class="lang-switcher__option"
            data-active={code === locale ? "true" : undefined}
            href={hrefFor(code)}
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
    transition:
      color 0.15s ease,
      background-color 0.15s ease;
  }

  .lang-switcher__option:hover {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    text-decoration: none;
  }

  .lang-switcher__option[data-active="true"] {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
  }
</style>
