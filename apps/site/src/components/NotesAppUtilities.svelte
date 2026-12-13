<script lang="ts">
  import {
    Menu,
    MenuContent,
    MenuItem,
    MenuSeparator,
    MenuTrigger,
  } from "@ui-sdk/svelte/menu"
  import type { Locale, Messages } from "../lib/i18n"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import Avatar from "./Avatar.svelte"
  import LanguageSwitcher from "./LanguageSwitcher.svelte"
  import ThemeToggle from "./ThemeToggle.svelte"

  interface Props {
    locale: Locale
    path: string
    search?: string
    messages: Messages
    isAdmin?: boolean
    showNotesLink?: boolean
  }

  const {
    locale,
    path,
    search = "",
    messages,
    isAdmin = false,
    showNotesLink = false,
  }: Props = $props()

  let menuOpen = $state(false)
  let copied = $state(false)
  let resetTimer: ReturnType<typeof setTimeout> | null = null

  $effect(() => {
    return () => {
      if (resetTimer) clearTimeout(resetTimer)
    }
  })

  async function handleCopyPageLink() {
    if (typeof window === "undefined") return
    const ok = await copyToClipboard(window.location.href)
    if (!ok) return
    copied = true
    toast.success(messages["toast.copiedPageLink"])
    if (resetTimer) clearTimeout(resetTimer)
    resetTimer = setTimeout(() => {
      copied = false
    }, 1800)
  }

  function handleOpenCommandPalette() {
    if (typeof window === "undefined") return
    window.dispatchEvent(new CustomEvent("anh:open-command-panel"))
  }
</script>

<div class="notes-app-utilities">
  <div class="notes-app-utilities__lang">
    <LanguageSwitcher {locale} {path} {search} {messages} />
  </div>

  <div class="notes-app-utilities__theme">
    <ThemeToggle {messages} />
  </div>

  <Menu bind:open={menuOpen}>
    <MenuTrigger
      class="notes-app-menu__trigger"
      data-open={menuOpen ? "true" : undefined}
      aria-label="App menu"
      title="Brian Cao · anh.pw"
    >
      <Avatar src="/images/brian-avatar.jpg" alt="Brian Cao" size={24} />
      <svg
        class="notes-app-menu__chevron"
        data-open={menuOpen ? "true" : undefined}
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </MenuTrigger>

    <MenuContent
      class="notes-app-menu__content"
      side="bottom"
      align="end"
      sideOffset={8}
      aria-label="Notes app menu"
    >
      <div class="notes-app-menu__identity">
        <Avatar src="/images/brian-avatar.jpg" alt="Brian Cao" size={30} />
        <div class="notes-app-menu__identity-text">
          <span class="notes-app-menu__name">Brian Cao</span>
          <span class="notes-app-menu__sub">anh.pw Notes</span>
        </div>
      </div>

      <MenuSeparator class="notes-app-menu__sep" />

      <MenuItem
        value="copy-link"
        label={messages["home.shareView"]}
        class="notes-app-menu__item"
        onSelect={() => void handleCopyPageLink()}
      >
        <svg
          class="notes-app-menu__icon"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          {#if copied}
            <path d="M20 6 9 17l-5-5" />
          {:else}
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          {/if}
        </svg>
        <span class="notes-app-menu__label">
          {copied ? messages["toast.copiedPageLink"] : messages["home.shareView"]}
        </span>
      </MenuItem>

      <MenuItem
        value="command-palette"
        label="Command Palette"
        class="notes-app-menu__item"
        onSelect={handleOpenCommandPalette}
      >
        <svg
          class="notes-app-menu__icon"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
        </svg>
        <span class="notes-app-menu__label">Command Palette</span>
        <kbd class="notes-app-menu__kbd">⌘K</kbd>
      </MenuItem>

      <MenuSeparator class="notes-app-menu__sep" />

      {#if showNotesLink && isAdmin}
        <MenuItem value="notes" label={messages["nav.notes"]} class="notes-app-menu__item">
          {#snippet render({ props })}
            <a {...props} href="/notes">
              <svg
                class="notes-app-menu__icon"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z" />
                <path d="M15 3v4a2 2 0 0 0 2 2h4" />
              </svg>
              <span class="notes-app-menu__label">{messages["nav.notes"]}</span>
            </a>
          {/snippet}
        </MenuItem>
      {/if}

      <MenuItem value="site" label="anh.pw" class="notes-app-menu__item">
        {#snippet render({ props })}
          <a {...props} href="/">
            <svg
              class="notes-app-menu__icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
              <path d="M2 12h20" />
            </svg>
            <span class="notes-app-menu__label">anh.pw</span>
            <span class="notes-app-menu__ext" aria-hidden="true">↗</span>
          </a>
        {/snippet}
      </MenuItem>

      {#if isAdmin}
        <MenuItem value="dash" label={messages["nav.dash"]} class="notes-app-menu__item">
          {#snippet render({ props })}
            <a {...props} href="/dash">
              <svg
                class="notes-app-menu__icon"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <rect width="7" height="9" x="3" y="3" rx="1" />
                <rect width="7" height="5" x="14" y="3" rx="1" />
                <rect width="7" height="9" x="14" y="12" rx="1" />
                <rect width="7" height="5" x="3" y="16" rx="1" />
              </svg>
              <span class="notes-app-menu__label">{messages["nav.dash"]}</span>
              <span class="notes-app-menu__ext" aria-hidden="true">↗</span>
            </a>
          {/snippet}
        </MenuItem>
      {/if}
    </MenuContent>
  </Menu>
</div>

<style>
  .notes-app-utilities {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .notes-app-utilities__lang,
  .notes-app-utilities__theme {
    display: inline-flex;
    align-items: center;
  }

  .notes-app-utilities__lang :global(.lang-switcher__trigger) {
    height: 34px;
    padding: 0 0.5rem;
    border-radius: 8px;
    border: 1px solid transparent;
    color: var(--color-secondary);
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .notes-app-utilities__lang :global(.lang-switcher__trigger:hover) {
      background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
      color: var(--color-primary);
    }
  }

  .notes-app-utilities__theme :global([data-theme-toggle]) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    padding: 0 !important;
    border-radius: 8px;
    border: 1px solid transparent;
    font-size: 0.95rem !important;
    line-height: 1;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      transform var(--duration-press, 120ms) var(--ease-out, ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .notes-app-utilities__theme :global([data-theme-toggle]:hover) {
      background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    }
  }

  .notes-app-utilities :global(.notes-app-menu__trigger) {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    height: 34px;
    padding: 0 0.35rem 0 0.25rem;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    cursor: pointer;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease,
      box-shadow 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .notes-app-utilities :global(.notes-app-menu__trigger:hover) {
      border-color: color-mix(in srgb, var(--color-tertiary) 45%, var(--color-border));
      color: var(--color-primary);
    }
  }

  .notes-app-utilities :global(.notes-app-menu__trigger[data-open="true"]) {
    border-color: var(--color-tertiary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-tertiary) 18%, transparent);
    color: var(--color-primary);
  }

  .notes-app-menu__chevron {
    opacity: 0.7;
    transition: transform 160ms var(--ease-out, ease-out);
  }

  .notes-app-menu__chevron[data-open="true"] {
    transform: rotate(180deg);
  }

  :global(.notes-app-menu__content) {
    min-width: 220px;
    padding: 6px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 12px;
    box-shadow: var(--shadow-modal);
    display: flex;
    flex-direction: column;
    gap: 2px;
    z-index: 120;
    transform-origin: var(--transform-origin);
    transition:
      opacity 160ms var(--ease-out, ease-out),
      transform 160ms var(--ease-out, ease-out);
  }

  :global(.notes-app-menu__content[data-starting-style]),
  :global(.notes-app-menu__content[data-ending-style]) {
    opacity: 0;
    transform: scale(0.95);
  }

  .notes-app-menu__identity {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.45rem 0.5rem 0.5rem;
  }

  .notes-app-menu__identity-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;
  }

  .notes-app-menu__name {
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--color-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .notes-app-menu__sub {
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-secondary);
  }

  :global(.notes-app-menu__sep) {
    height: 1px;
    margin: 4px 2px;
    background: color-mix(in srgb, var(--color-border) 80%, transparent);
  }

  :global(.notes-app-menu__item) {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.48rem 0.55rem;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: var(--color-primary);
    font-size: 0.82rem;
    font-weight: 500;
    font-family: inherit;
    text-decoration: none;
    cursor: pointer;
    box-sizing: border-box;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  :global(.notes-app-menu__item:hover),
  :global(.notes-app-menu__item[data-highlighted]) {
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    color: var(--color-primary);
    outline: none;
  }

  .notes-app-menu__icon {
    flex-shrink: 0;
    color: var(--color-secondary);
  }

  :global(.notes-app-menu__item:hover) .notes-app-menu__icon,
  :global(.notes-app-menu__item[data-highlighted]) .notes-app-menu__icon {
    color: var(--color-tertiary);
  }

  .notes-app-menu__label {
    flex: 1;
    min-width: 0;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .notes-app-menu__kbd {
    font-size: 0.68rem;
    font-weight: 600;
    font-family: var(--font-mono, ui-monospace, monospace);
    padding: 0.1rem 0.35rem;
    border-radius: 5px;
    background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    color: var(--color-secondary);
  }

  .notes-app-menu__ext {
    font-size: 0.72rem;
    color: var(--color-secondary);
    opacity: 0.7;
  }

  @media (max-width: 679px) {
    .notes-app-utilities {
      gap: 0.2rem;
    }

    .notes-app-utilities__lang :global(.lang-switcher__current),
    .notes-app-utilities__lang :global(.lang-switcher__chevron) {
      display: none;
    }

    .notes-app-utilities__lang :global(.lang-switcher__trigger) {
      width: 34px;
      padding: 0;
      justify-content: center;
    }

    .notes-app-menu__chevron {
      display: none;
    }

    .notes-app-utilities :global(.notes-app-menu__trigger) {
      padding: 0;
      width: 34px;
      justify-content: center;
    }
  }
</style>
