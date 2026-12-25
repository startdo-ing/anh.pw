<script lang="ts">
  import {
    Menu,
    MenuContent,
    MenuItem,
    MenuSeparator,
    MenuTrigger,
  } from "@ui-sdk/svelte/menu"
  import { onMount } from "svelte"
  import {
    LOCALES,
    localeFlag,
    localeLabel,
    withLangParam,
    type Locale,
    type Messages,
  } from "../lib/i18n"
  import {
    applyTheme,
    bindSystemThemeListener,
    readTheme,
    setTheme,
    THEME_CHANGE_EVENT,
    type Theme,
  } from "../lib/theme"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import {
    formatCountdown,
    getDeepSeekPriceSnapshot,
  } from "../lib/deepseek/pricingSchedule"
  import Avatar from "./Avatar.svelte"
  import RateDialCanvas from "./RateDialCanvas.svelte"

  interface Props {
    locale: Locale
    path: string
    search?: string
    messages: Messages
    isAdmin?: boolean
    showNotesLink?: boolean
    onOpenQuick?: () => void
  }

  const {
    locale,
    path,
    search = "",
    messages,
    isAdmin = false,
    showNotesLink = false,
    onOpenQuick,
  }: Props = $props()

  const THEME_OPTIONS: ReadonlyArray<{ value: Theme; icon: string; label: string }> = [
    { value: "light", icon: "☀️", label: "Light" },
    { value: "dark", icon: "🌙", label: "Dark" },
    { value: "system", icon: "🖥️", label: "Auto" },
  ]

  let menuOpen = $state(false)
  let copied = $state(false)
  let theme = $state<Theme>("light")
  let livePath = $state<string | null>(null)
  let liveSearch = $state<string | null>(null)
  let resetTimer: ReturnType<typeof setTimeout> | null = null
  let nowMs = $state(Date.now())
  const rateSnapshot = $derived(getDeepSeekPriceSnapshot(new Date(nowMs)))
  const rateRemaining = $derived(formatCountdown(rateSnapshot.msUntilChange))
  const rateStatus = $derived(
    rateSnapshot.kind === "peak" ? messages["quick.peak"] : messages["quick.offpeak"],
  )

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
    theme = readTheme()
    applyTheme(theme)
    bindSystemThemeListener()

    const onThemeChange = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail
      if (next === "light" || next === "dark" || next === "system") theme = next
    }
    const onLocationChange = () => syncLiveSearch()

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange)
    window.addEventListener("popstate", onLocationChange)
    window.addEventListener("anh:locationchange", onLocationChange)
    const rateTimer = window.setInterval(() => {
      nowMs = Date.now()
    }, 15_000)

    return () => {
      if (resetTimer) clearTimeout(resetTimer)
      window.clearInterval(rateTimer)
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange)
      window.removeEventListener("popstate", onLocationChange)
      window.removeEventListener("anh:locationchange", onLocationChange)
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
  <Menu
    bind:open={menuOpen}
    onOpenChange={(next) => {
      if (next) syncLiveSearch()
    }}
  >
    <MenuTrigger
      class="notes-app-menu__trigger"
      data-open={menuOpen ? "true" : undefined}
      aria-label="App menu"
      title="Brian Cao · anh.pw"
    >
      <Avatar src="/images/brian-avatar.jpg" alt="Brian Cao" size={24} />
      {#if onOpenQuick}
        <span class="notes-app-menu__rate-pip" data-rate={rateSnapshot.kind} aria-hidden="true"></span>
      {/if}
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

      {#if onOpenQuick}
        <MenuItem
          value="quick-dashboard"
          label={messages["quick.openAria"]
            .replace("{status}", rateStatus)
            .replace("{remaining}", rateRemaining)}
          class="notes-app-menu__rate"
          onSelect={() => onOpenQuick()}
        >
          <RateDialCanvas
            vietnam={rateSnapshot.vietnam}
            windows={rateSnapshot.todayPeakWindowsVietnam}
            kind={rateSnapshot.kind}
            size={46}
          />
          <span class="notes-app-menu__rate-copy">
            <span class="notes-app-menu__rate-kicker">{messages["quick.deepseek"]}</span>
            <strong data-rate={rateSnapshot.kind}>{rateStatus}</strong>
            <span>
              {rateSnapshot.kind === "peak"
                ? messages["quick.endsIn"].replace("{remaining}", rateRemaining)
                : messages["quick.startsIn"].replace("{remaining}", rateRemaining)}
            </span>
          </span>
        </MenuItem>
      {/if}

      <div class="notes-app-menu__prefs">
        <div class="notes-app-menu__pref-row" role="group" aria-label={messages["lang.switcher"]}>
          {#each LOCALES as code (code)}
            <a
              class="notes-app-menu__pref-btn"
              data-active={code === locale ? "true" : undefined}
              href={hrefFor(code)}
              aria-current={code === locale ? "page" : undefined}
            >
              <span aria-hidden="true">{localeFlag(code)}</span>
              <span>{localeLabel(code)}</span>
            </a>
          {/each}
        </div>

        <div class="notes-app-menu__pref-row" role="group" aria-label="Theme">
          {#each THEME_OPTIONS as opt (opt.value)}
            <button
              type="button"
              class="notes-app-menu__pref-btn"
              data-active={theme === opt.value ? "true" : undefined}
              aria-pressed={theme === opt.value}
              title={opt.label}
              onclick={(e) => setTheme(opt.value, e.currentTarget)}
            >
              <span aria-hidden="true">{opt.icon}</span>
              <span>{opt.label}</span>
            </button>
          {/each}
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

      {#if isAdmin}
        <MenuItem value="notes-settings" label={messages["notesMenu.settings"]} class="notes-app-menu__item">
          {#snippet render({ props })}
            <a {...props} href="/notes/settings">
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
                <path d="M20 7h-9" />
                <path d="M14 17H5" />
                <circle cx="17" cy="17" r="3" />
                <circle cx="7" cy="7" r="3" />
              </svg>
              <span class="notes-app-menu__label">{messages["notesMenu.settings"]}</span>
            </a>
          {/snippet}
        </MenuItem>
      {/if}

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

  .notes-app-utilities :global(.notes-app-menu__trigger) {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    height: 34px;
    padding: 0 0.35rem 0 0.25rem;
    border-radius: 6px;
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

  .notes-app-menu__rate-pip {
    display: none;
  }

  :global(.notes-app-menu__rate) {
    display: none;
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
    border-radius: 8px;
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

  .notes-app-menu__prefs {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 4px 2px;
  }

  .notes-app-menu__pref-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 3px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
  }

  .notes-app-menu__pref-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.28rem;
    height: 30px;
    padding: 0 0.35rem;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 600;
    font-family: inherit;
    text-decoration: none;
    cursor: pointer;
    white-space: nowrap;
    transition:
      background-color 140ms ease,
      color 140ms ease,
      box-shadow 140ms ease;
  }

  .notes-app-menu__pref-btn:hover {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
  }

  .notes-app-menu__pref-btn[data-active="true"] {
    background: var(--color-surface);
    color: var(--color-tertiary);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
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
    border-radius: 6px;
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

    .notes-app-menu__chevron {
      display: none;
    }

    .notes-app-utilities :global(.notes-app-menu__trigger) {
      position: relative;
      padding: 0;
      width: 34px;
      justify-content: center;
    }

    .notes-app-menu__rate-pip {
      display: block;
      position: absolute;
      right: 1px;
      bottom: 1px;
      width: 8px;
      height: 8px;
      border-radius: 999px;
      border: 1.5px solid var(--color-surface);
      background: var(--color-accent-teal, #0f766e);
    }

    .notes-app-menu__rate-pip[data-rate="peak"] {
      background: var(--color-tertiary, #c84b31);
    }

    :global(.notes-app-menu__rate) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 0.7rem;
      box-sizing: border-box;
      width: calc(100% + 12px);
      margin: 0.35rem -6px 0.7rem;
      padding: 0.62rem 0.85rem;
      border: 0;
      border-radius: 0;
      background:
        linear-gradient(90deg, color-mix(in srgb, var(--color-tertiary) 16%, var(--color-surface)), color-mix(in srgb, var(--color-accent-teal) 10%, var(--color-surface-subtle)));
      color: var(--color-primary);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    .notes-app-menu__rate-copy {
      display: flex;
      flex-direction: column;
      gap: 0.08rem;
      min-width: 0;
    }

    .notes-app-menu__rate-kicker {
      font-size: 0.66rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--color-secondary);
    }

    .notes-app-menu__rate-copy strong {
      font-size: 0.95rem;
      line-height: 1.15;
    }

    .notes-app-menu__rate-copy strong[data-rate="peak"] {
      color: var(--color-tertiary, #c84b31);
    }

    .notes-app-menu__rate-copy strong[data-rate="offpeak"] {
      color: var(--color-accent-teal, #0f766e);
    }

    .notes-app-menu__rate-copy span:last-child {
      color: var(--color-secondary);
      font-size: 0.74rem;
      font-variant-numeric: tabular-nums;
    }
  }
</style>
