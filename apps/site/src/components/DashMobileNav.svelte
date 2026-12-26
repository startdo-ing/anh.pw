<script lang="ts">
  import {
    Drawer,
    DrawerBackdrop,
    DrawerClose,
    DrawerContent,
    DrawerTitle,
    DrawerTrigger,
  } from "@ui-sdk/svelte/drawer"
  import { DASH_NAV, isDashNavActive } from "../lib/dash/nav"
  import { LOCALES, type Locale, withLangParam } from "../lib/i18n"
  import DashIcon from "./dash/DashIcon.svelte"

  interface Props {
    path: string
    title: string
    email?: string
    pendingComments?: number
    /** Current interface language and query string, for the language choice. */
    locale?: Locale
    search?: string
    /** Label of the language choice, already translated. */
    languageLabel?: string
  }

  const {
    path,
    title,
    email = "",
    pendingComments = 0,
    locale,
    search = "",
    languageLabel = "Language",
  }: Props = $props()

  /** Each language in its own name, so it can be found by someone who cannot read the current one. */
  const LOCALE_NAMES: Record<Locale, string> = { vi: "Tiếng Việt", en: "English", zh: "中文" }

  let menuOpen = $state(false)
</script>

<div class="dash-mobile-nav">
  <Drawer bind:open={menuOpen} side="left">
    <DrawerTrigger
      class="dash-mobile-nav__menu"
      data-variant="ghost"
      aria-label={menuOpen ? "Close console menu" : "Open console menu"}
    >
      <DashIcon name="menu" size={20} />
    </DrawerTrigger>

    <DrawerBackdrop class="dash-nav-backdrop" />

    <DrawerContent id="dash-nav-panel" class="dash-nav-panel">
      <div class="dash-nav-panel__header">
        <DrawerTitle class="dash-nav-panel__title">anh.pw console</DrawerTitle>
        <DrawerClose class="dash-nav-panel__close" aria-label="Close console menu">
          <DashIcon name="close" size={18} />
        </DrawerClose>
      </div>

      <nav class="dash-nav-panel__nav" aria-label="Console sections">
        {#each DASH_NAV as group (group.label)}
          {#if group.label}
            <div class="dash-nav__group">{group.label}</div>
          {/if}
          {#each group.items as item (item.href)}
            <a
              href={item.href}
              class="dash-nav__item"
              aria-current={isDashNavActive(item, path) ? "page" : undefined}
              onclick={() => (menuOpen = false)}
            >
              <DashIcon name={item.icon} size={18} />
              <span class="dash-nav__label">{item.label}</span>
              {#if item.badge === "pendingComments" && pendingComments > 0}
                <span class="dash-nav__count">
                  {pendingComments > 99 ? "99+" : pendingComments}
                  <span class="dash-sr-only"> waiting for review</span>
                </span>
              {/if}
            </a>
          {/each}
        {/each}
      </nav>

      <div class="dash-nav-panel__footer">
        {#if locale}
          <div class="dash-nav-panel__lang">
            <span class="dash-nav-panel__lang-label" id="dash-nav-lang">
              <DashIcon name="globe" size={15} />
              {languageLabel}
            </span>
            <div class="dash-seg" role="group" aria-labelledby="dash-nav-lang">
              {#each LOCALES as code (code)}
                <a
                  href={withLangParam(path, search, code)}
                  lang={code}
                  aria-current={code === locale ? "true" : undefined}
                  onclick={(event) => {
                    // The address may have changed since the page was rendered (filters, selection).
                    event.currentTarget.href = withLangParam(
                      window.location.pathname,
                      window.location.search,
                      code,
                    )
                  }}
                >
                  {LOCALE_NAMES[code]}
                </a>
              {/each}
            </div>
          </div>
        {/if}
        {#if email}
          <p class="dash-nav-panel__account">
            <span>Signed in as</span>
            <strong>{email}</strong>
          </p>
        {/if}
        <div class="dash-nav-panel__footer-actions">
          <a
            href="/"
            class="dash-btn"
            data-variant="secondary"
            target="_blank"
            rel="noopener noreferrer"
          >
            <DashIcon name="globe" size={16} />
            View site
          </a>
          <form method="post" action="/auth/logout">
            <button type="submit" class="dash-btn" data-variant="secondary">
              <DashIcon name="logout" size={16} />
              Sign out
            </button>
          </form>
        </div>
      </div>
    </DrawerContent>
  </Drawer>
  <div class="dash-mobile-nav__title">{title}</div>
</div>

<style>
  .dash-mobile-nav {
    display: none;
    align-items: center;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .dash-mobile-nav :global(.dash-mobile-nav__menu) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    flex-shrink: 0;
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-primary);
  }

  .dash-mobile-nav__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.9375rem;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  @media (max-width: 768px) {
    .dash-mobile-nav {
      display: flex;
    }
  }

  :global(.dash-nav-backdrop) {
    z-index: 49;
    background: var(--ui-overlay);
    transition: opacity 220ms var(--ease-out);
  }

  :global(.dash-nav-backdrop[data-starting-style]),
  :global(.dash-nav-backdrop[data-ending-style]) {
    opacity: 0;
  }

  :global(.dash-nav-panel) {
    z-index: 50;
    display: flex;
    flex-direction: column;
    gap: 0;
    width: min(300px, 86vw);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: var(--color-surface-subtle);
    border-right: 1px solid var(--color-border);
    font-size: 0.875rem;
    transition:
      transform 280ms var(--ease-drawer),
      opacity 220ms var(--ease-out);
  }

  :global(.dash-nav-panel[data-starting-style]),
  :global(.dash-nav-panel[data-ending-style]) {
    transform: translateX(-100%);
  }

  .dash-nav-panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 56px;
    padding: 0 6px 0 18px;
    border-bottom: 1px solid var(--color-border);
  }

  :global(.dash-nav-panel__title) {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  :global(.dash-nav-panel__close) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-secondary);
  }

  .dash-nav-panel__nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    padding: 10px 8px 16px;
  }

  .dash-nav-panel__nav :global(.dash-nav__item) {
    min-height: 44px;
    padding: 0 12px;
    gap: 12px;
  }

  /* Stays in view while the sections scroll under it on short screens. */
  .dash-nav-panel__footer {
    position: sticky;
    bottom: 0;
    margin-top: auto;
    padding: 12px 16px 14px;
    border-top: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  .dash-nav-panel__lang {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 12px;
  }

  .dash-nav-panel__lang-label {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--color-secondary);
    font-size: 0.75rem;
  }

  .dash-nav-panel__lang :global(.dash-seg a) {
    flex: 1;
    justify-content: center;
    height: 40px;
    padding: 0 6px;
  }

  .dash-nav-panel__account {
    display: flex;
    flex-direction: column;
    margin: 0 0 10px;
    min-width: 0;
    line-height: 1.35;
  }

  .dash-nav-panel__account span {
    color: var(--color-secondary);
    font-size: 0.75rem;
  }

  .dash-nav-panel__account strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .dash-nav-panel__footer-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .dash-nav-panel__footer-actions form {
    display: flex;
    margin: 0;
  }

  .dash-nav-panel__footer-actions :global(.dash-btn) {
    width: 100%;
    height: 44px;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.dash-nav-backdrop),
    :global(.dash-nav-panel) {
      transition: opacity 120ms ease;
    }
    :global(.dash-nav-panel[data-starting-style]),
    :global(.dash-nav-panel[data-ending-style]) {
      opacity: 0;
      transform: none;
    }
  }
</style>
