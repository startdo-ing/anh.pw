<script lang="ts">
  import { onMount } from "svelte"
  import Avatar from "./Avatar.svelte"
  import SiteIcon, { type IconName } from "./SiteIcon.svelte"
  import type { Messages } from "../lib/i18n"
  import { adminLoginUrl } from "../lib/auth/returnTo"

  interface NavLink {
    href: string
    label: string
    description: string
    icon: IconName
    isActive: boolean
  }

  interface Props {
    path: string
    search?: string
    messages: Messages
    isAdmin?: boolean
  }

  const { path, search = "", messages, isAdmin = false }: Props = $props()

  function parseHref(href: string): { pathname: string; search: string } {
    const q = href.indexOf("?")
    if (q === -1) return { pathname: href, search: "" }
    return { pathname: href.slice(0, q) || "/", search: href.slice(q) }
  }

  function getTypeParam(searchStr: string): string {
    const raw = searchStr.startsWith("?") ? searchStr.slice(1) : searchStr
    return (new URLSearchParams(raw).get("type") ?? "").trim().toLowerCase()
  }

  function isNavLinkActive(href: string, currentPath: string, currentSearch: string): boolean {
    const { pathname: hrefPath, search: hrefSearch } = parseHref(href)
    const hrefType = getTypeParam(hrefSearch)
    const currentType = getTypeParam(currentSearch)

    if (hrefPath === "/") {
      if (currentPath !== "/") return false
      if (!hrefType) return !currentType || currentType === "all"
      return currentType === hrefType
    }

    if (hrefPath === "/links" && currentPath === "/" && currentType === "link") {
      return true
    }

    if (hrefPath === "/quotes" && currentPath === "/" && currentType === "quote") {
      return true
    }

    return currentPath.startsWith(hrefPath)
  }

  const avatarSrc = "/images/brian-avatar.jpg"
  const avatarAlt = "Brian Cao"
  const todayIsoDate = new Date().toISOString().slice(0, 10)
  const todayShortLabel = `${todayIsoDate.slice(8, 10)}/${todayIsoDate.slice(5, 7)}`

  let pendingNavHref = $state<string | null>(null)
  let liveLocation = $state<{ pathname: string; search: string } | null>(null)
  const effectiveLocation = $derived.by(() => {
    if (pendingNavHref !== null) return parseHref(pendingNavHref)
    if (liveLocation !== null) return liveLocation
    return { pathname: path, search }
  })

  function syncLiveLocation() {
    if (typeof window === "undefined") return
    pendingNavHref = null
    liveLocation = {
      pathname: window.location.pathname,
      search: window.location.search,
    }
  }

  onMount(() => {
    window.addEventListener("anh:locationchange", syncLiveLocation)
    window.addEventListener("popstate", syncLiveLocation)
    return () => {
      window.removeEventListener("anh:locationchange", syncLiveLocation)
      window.removeEventListener("popstate", syncLiveLocation)
    }
  })

  const links = $derived<NavLink[]>([
    {
      href: "/",
      label: messages["nav.feed"],
      description: messages["nav.feed.desc"],
      icon: "stream",
      isActive: isNavLinkActive("/", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/links",
      label: messages["nav.links"],
      description: messages["nav.links.desc"],
      icon: "link",
      isActive: isNavLinkActive("/links", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/quotes",
      label: messages["nav.quotes"],
      description: messages["nav.quotes.desc"],
      icon: "quote",
      isActive: isNavLinkActive("/quotes", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/tags",
      label: messages["nav.tags"],
      description: messages["nav.tags.desc"],
      icon: "tag",
      isActive: isNavLinkActive("/tags", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/about",
      label: messages["nav.about"],
      description: messages["nav.about.desc"],
      icon: "compass",
      isActive: isNavLinkActive("/about", effectiveLocation.pathname, effectiveLocation.search),
    },
  ])

  const isOnNotesPage = $derived(
    effectiveLocation.pathname === "/notes" || effectiveLocation.pathname === "/notes/",
  )

  const notesLink = $derived<NavLink | null>(
    isAdmin && !isOnNotesPage
      ? {
          href: "/notes",
          label: messages["nav.notes"],
          description: messages["nav.notes.desc"],
          icon: "note",
          isActive: isNavLinkActive("/notes", effectiveLocation.pathname, effectiveLocation.search),
        }
      : null,
  )

  const dashLink = $derived<NavLink | null>(
    isAdmin
      ? {
          href: "/dash",
          label: messages["nav.dash"],
          description: messages["nav.dash.desc"],
          icon: "sliders",
          isActive: isNavLinkActive("/dash", effectiveLocation.pathname, effectiveLocation.search),
        }
      : null,
  )

  const panelFooterLinks = $derived<NavLink[]>([
    {
      href: "/features",
      label: messages["nav.features"],
      description: messages["nav.features.desc"],
      icon: "layers",
      isActive: isNavLinkActive("/features", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/affiliate",
      label: messages["nav.affiliate"],
      description: messages["nav.affiliate.desc"],
      icon: "percent",
      isActive: isNavLinkActive("/affiliate", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/legal",
      label: messages["nav.legal"],
      description: messages["nav.legal.desc"],
      icon: "shield",
      isActive: isNavLinkActive("/legal", effectiveLocation.pathname, effectiveLocation.search),
    },
    ...(notesLink ? [notesLink] : []),
    dashLink ?? {
      href: adminLoginUrl(),
      label: messages["nav.login"],
      description: messages["nav.login.desc"],
      icon: "login",
      isActive: isNavLinkActive("/auth/login", effectiveLocation.pathname, effectiveLocation.search),
    },
  ])

  let menuOpen = $state(false)
  let menuPanelEl: HTMLDivElement | undefined = $state()
  let menuButtonEl: HTMLButtonElement | undefined = $state()
  function supportsNativePopover(): boolean {
    return typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover")
  }

  function onNavClick(href: string) {
    pendingNavHref = href
  }

  let previousLocationKey: string | null = null
  $effect(() => {
    const locationKey = `${path}\0${search}`

    if (pendingNavHref !== null && isNavLinkActive(pendingNavHref, path, search)) {
      pendingNavHref = null
    } else if (
      previousLocationKey !== null &&
      previousLocationKey !== locationKey &&
      pendingNavHref !== null &&
      !isNavLinkActive(pendingNavHref, path, search)
    ) {
      pendingNavHref = null
    }

    previousLocationKey = locationKey
  })

  function closeMenu() {
    if (supportsNativePopover() && menuPanelEl?.matches(":popover-open")) {
      menuPanelEl.hidePopover()
    }
    menuOpen = false
  }

  function handleMenuButtonClick() {
    if (supportsNativePopover()) return
    menuOpen = !menuOpen
  }

  function handlePanelToggle(event: ToggleEvent) {
    menuOpen = event.newState === "open"
  }

  function handleWindowResize() {
    if (menuOpen && window.innerWidth > 640) {
      closeMenu()
    }
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && menuOpen && !supportsNativePopover()) {
      closeMenu()
      menuButtonEl?.focus()
    }
  }

  function openSearchPanel() {
    closeMenu()
    window.dispatchEvent(new CustomEvent("anh:open-command-panel"))
  }

  $effect(() => {
    document.body.classList.toggle("site-nav-open", menuOpen)
    return () => {
      document.body.classList.remove("site-nav-open")
    }
  })
</script>
<svelte:window onresize={handleWindowResize} onkeydown={handleWindowKeydown} />

<div class="site-header-start">
  <div class="brand">
    <button
      bind:this={menuButtonEl}
      type="button"
      class="brand__menu"
      data-variant="ghost"
      popovertarget="site-nav-panel"
      popovertargetaction="toggle"
      aria-expanded={menuOpen}
      aria-controls="site-nav-panel"
      aria-label={menuOpen ? messages["nav.closeMenu"] : messages["nav.openMenu"]}
      onclick={handleMenuButtonClick}
    >
      <Avatar src={avatarSrc} alt="" size={30} />
      <span class="brand__menu-badge" data-open={menuOpen ? "true" : undefined} aria-hidden="true">
        <span class="brand__menu-bar"></span>
        <span class="brand__menu-bar"></span>
      </span>
    </button>
    <a href="/" class="brand__avatar" aria-label={avatarAlt}>
      <Avatar src={avatarSrc} alt="" size={30} />
    </a>
    <a href="/" class="brand__name">Brian Cao</a>
  </div>

  <nav class="site-nav" aria-label={messages["nav.main"]}>
    {#each links as link (link.href)}
      <a
        href={link.href}
        class="site-nav__link"
        data-active={link.isActive ? "true" : undefined}
        aria-current={link.isActive ? "page" : undefined}
        onclick={() => onNavClick(link.href)}>{link.label}</a
      >
    {/each}
  </nav>

  <div
    bind:this={menuPanelEl}
    id="site-nav-panel"
    class="site-nav-panel"
    data-open={menuOpen ? "true" : undefined}
    popover="auto"
    aria-label={messages["nav.mainMenu"]}
    ontoggle={handlePanelToggle}
  >
    <div class="site-nav-panel__inner">
      <div class="site-nav-panel__top">
        <button
          type="button"
          class="site-nav-panel__search"
          data-variant="ghost"
          onclick={openSearchPanel}
        >
          <SiteIcon name="search" size={17} />
          <span class="site-nav-panel__search-text">{messages["search.placeholder"]}</span>
        </button>

        <a
          href={`/daily/${todayIsoDate}`}
          class="site-nav-panel__today site-nav-panel__link"
          onclick={closeMenu}
        >
          <SiteIcon name="calendar" size={17} />
          <span class="site-nav-panel__today-text">
            <span class="site-nav-panel__today-label">{messages["nav.todayArchive"]}</span>
            <span class="site-nav-panel__today-date">{todayShortLabel}</span>
          </span>
        </a>
      </div>

      <section class="site-nav-panel__section" aria-labelledby="mobile-nav-explore-heading">
        <h2 id="mobile-nav-explore-heading" class="site-nav-panel__heading">
          {messages["nav.sectionExplore"]}
        </h2>

        <nav class="site-nav-panel__list" aria-label={messages["nav.main"]}>
          {#each links as link (link.href)}
            <a
              href={link.href}
              class="site-nav-panel__link site-nav-panel__row"
              data-active={link.isActive ? "true" : undefined}
              aria-current={link.isActive ? "page" : undefined}
              onclick={() => {
                onNavClick(link.href)
                closeMenu()
              }}
            >
              <span class="site-nav-panel__icon" aria-hidden="true">
                <SiteIcon name={link.icon} size={18} />
              </span>
              <span class="site-nav-panel__rows">
                <span class="site-nav-panel__title">{link.label}</span>
                <span class="site-nav-panel__desc">{link.description}</span>
              </span>
              <span class="site-nav-panel__arrow" aria-hidden="true">
                <SiteIcon name={link.isActive ? "check" : "chevron-right"} size={16} />
              </span>
            </a>
          {/each}
        </nav>
      </section>

      <section class="site-nav-panel__section" aria-labelledby="mobile-nav-desk-heading">
        <h2 id="mobile-nav-desk-heading" class="site-nav-panel__heading">
          {messages["nav.sectionDesk"]}
        </h2>

        <div class="site-nav-panel__grid">
          {#each panelFooterLinks as link (link.href)}
            <a
              href={link.href}
              class="site-nav-panel__link site-nav-panel__chip"
              data-active={link.isActive ? "true" : undefined}
              aria-current={link.isActive ? "page" : undefined}
              onclick={closeMenu}
            >
              <SiteIcon name={link.icon} size={16} />
              <span class="site-nav-panel__title">{link.label}</span>
            </a>
          {/each}
        </div>
      </section>

      <footer class="site-nav-panel__colophon">
        <span class="site-nav-panel__colophon-mark">anh.pw</span>
        <span aria-hidden="true">·</span>
        <span>{messages["footer.tagline"]}</span>
      </footer>
    </div>
  </div>
</div>

<style>
  .site-header-start {
    display: flex;
    align-items: center;
    align-self: stretch;
    gap: 20px;
    min-width: 0;
    flex: 1;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
    color: var(--color-primary);
  }

  .brand__name {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    font-size: 0.97rem;
    font-weight: 650;
    line-height: 1;
    white-space: nowrap;
    letter-spacing: -0.02em;
    color: inherit;
    text-decoration: none;
  }

  .brand__menu {
    position: relative;
    display: none;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    margin-left: -5px;
    padding: 0;
    border-radius: 50%;
    line-height: 0;
  }

  .brand__menu[aria-expanded="true"] {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .brand__menu-badge {
    position: absolute;
    right: 1px;
    bottom: 1px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--color-primary);
    border: 1.5px solid var(--color-surface);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2.5px;
    pointer-events: none;
    transition: background-color 0.2s ease;
  }

  .brand__menu-badge[data-open="true"] {
    background: var(--color-tertiary);
  }

  .brand__menu-bar {
    display: block;
    width: 7px;
    height: 1.5px;
    border-radius: 1px;
    background: var(--color-on-primary);
    transition: transform 180ms var(--ease-out);
  }

  .brand__menu-badge[data-open="true"] .brand__menu-bar:first-child {
    transform: translateY(2px) rotate(45deg);
  }

  .brand__menu-badge[data-open="true"] .brand__menu-bar:last-child {
    transform: translateY(-2px) rotate(-45deg);
  }

  .brand__avatar {
    display: flex;
    align-items: center;
    line-height: 0;
    border-radius: 50%;
    text-decoration: none;
    outline: 2px solid transparent;
    outline-offset: 2px;
    transition: outline-color 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .brand__avatar:hover {
      outline-color: var(--color-border-strong);
    }
  }

  .brand__avatar:focus-visible {
    outline-color: var(--color-tertiary);
  }

  /* Primary nav: sentence case, the current page is a filled pill (no underline bar). */
  .site-nav {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
  }

  .site-nav__link {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    height: 34px;
    padding: 0 11px;
    border-radius: 999px;
    color: var(--color-secondary);
    font-size: 0.89rem;
    font-weight: 500;
    line-height: 1;
    letter-spacing: -0.005em;
    text-decoration: none;
    white-space: nowrap;
  }

  @media (hover: hover) and (pointer: fine) {
    .site-nav__link:hover {
      color: var(--color-primary);
      background: var(--color-surface-hover);
    }
  }

  .site-nav__link[data-active="true"] {
    color: var(--color-primary);
    font-weight: 600;
    background: var(--color-surface-active);
  }

  @media (min-width: 641px) {
    .site-nav-panel {
      display: none !important;
    }
  }

  @media (min-width: 641px) and (max-width: 820px) {
    .site-header-start {
      gap: 10px;
    }

    .brand__name {
      display: none;
    }

    .site-nav__link {
      padding: 0 9px;
    }
  }

  @media (max-width: 640px) {
    .site-header-start {
      flex: 0 1 auto;
    }

    .brand__menu {
      display: flex;
    }

    .brand__avatar,
    .site-nav {
      display: none;
    }
  }

  :global(body.site-nav-open .site-header) {
    z-index: 51;
    background: var(--color-surface);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  /* ── Phone menu ── */
  .site-nav-panel {
    position: fixed;
    inset: calc(56px + env(safe-area-inset-top, 0px)) 0 0 0;
    width: auto;
    height: auto;
    max-width: none;
    max-height: none;
    margin: 0;
    border: 0;
    border-top: 1px solid var(--color-border);
    padding: 0;
    background: var(--color-neutral);
    color: var(--color-primary);
    overflow-y: auto;
    overscroll-behavior: contain;
    opacity: 0;
    translate: 0 -8px;
    transition:
      display 200ms,
      overlay 200ms,
      opacity 200ms var(--ease-out),
      translate 200ms var(--ease-out);
    transition-behavior: allow-discrete;
  }

  .site-nav-panel::backdrop {
    background: transparent;
  }

  @supports not selector(:popover-open) {
    .site-nav-panel:not([data-open="true"]) {
      display: none;
    }
  }

  .site-nav-panel:is(:popover-open, [data-open="true"]) {
    display: flex;
    flex-direction: column;
    opacity: 1;
    translate: 0 0;
  }

  @starting-style {
    .site-nav-panel:is(:popover-open, [data-open="true"]) {
      opacity: 0;
      translate: 0 -8px;
    }
  }

  .site-nav-panel__inner {
    display: flex;
    flex-direction: column;
    gap: 22px;
    min-height: 100%;
    padding: 16px max(var(--spacing-md), env(safe-area-inset-left, 0px))
      max(20px, env(safe-area-inset-bottom, 0px))
      max(var(--spacing-md), env(safe-area-inset-right, 0px));
  }

  .site-nav-panel__top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    align-items: stretch;
  }

  .site-nav-panel__search {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    min-width: 0;
    width: 100%;
    min-height: 46px;
    padding: 0 14px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-size: 0.92rem;
    font-weight: 400;
    text-align: left;
    opacity: 1;
  }

  .site-nav-panel__search:active,
  .site-nav-panel__search:global(.is-pressed) {
    transform: none;
    background: var(--color-surface-hover);
  }

  .site-nav-panel__search-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .site-nav-panel__link {
    display: flex;
    align-items: center;
    color: var(--color-primary);
    text-decoration: none;
  }

  .site-nav-panel__today {
    gap: 10px;
    min-height: 46px;
    padding: 0 14px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-secondary);
    flex-shrink: 0;
  }

  .site-nav-panel__today-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    line-height: 1.1;
  }

  .site-nav-panel__today-label {
    font-size: 0.7rem;
    color: var(--color-secondary);
  }

  .site-nav-panel__today-date {
    font-size: 0.86rem;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    color: var(--color-primary);
  }

  .site-nav-panel__section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .site-nav-panel__heading {
    margin: 0;
    padding: 0 4px;
    font-size: 0.8rem;
    font-weight: 500;
    letter-spacing: 0;
    color: var(--color-secondary);
  }

  /* One surface, rows separated by hairlines: reads as a native list. */
  .site-nav-panel__list {
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-xl);
    background: var(--color-surface);
    overflow: hidden;
  }

  .site-nav-panel__row {
    gap: 12px;
    min-height: 60px;
    padding: 10px 14px;
  }

  .site-nav-panel__row + .site-nav-panel__row {
    box-shadow: inset 0 1px 0 var(--color-border);
  }

  .site-nav-panel__rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .site-nav-panel__title {
    font-size: 0.96rem;
    font-weight: 550;
    letter-spacing: -0.01em;
    line-height: 1.25;
    color: var(--color-primary);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .site-nav-panel__desc {
    font-size: 0.8rem;
    line-height: 1.35;
    color: var(--color-secondary);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .site-nav-panel__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--color-neutral);
    color: var(--color-secondary);
    flex-shrink: 0;
  }

  .site-nav-panel__arrow {
    display: inline-flex;
    color: var(--color-secondary);
    opacity: 0.7;
    flex-shrink: 0;
  }

  .site-nav-panel__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .site-nav-panel__chip {
    gap: 10px;
    min-height: 46px;
    padding: 0 14px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-secondary);
    min-width: 0;
  }

  .site-nav-panel__chip .site-nav-panel__title {
    font-size: 0.9rem;
    font-weight: 500;
  }

  .site-nav-panel__link:active,
  .site-nav-panel__link:global(.is-pressed) {
    background: var(--color-surface-hover);
  }

  /* Current page: a fill and heavier type, never an edge bar. */
  .site-nav-panel__link[aria-current="page"] {
    background: var(--color-surface-hover);
  }

  .site-nav-panel__link[aria-current="page"] .site-nav-panel__title {
    font-weight: 700;
  }

  .site-nav-panel__link[aria-current="page"] .site-nav-panel__icon {
    background: var(--color-primary);
    color: var(--color-on-primary);
  }

  .site-nav-panel__link[aria-current="page"] .site-nav-panel__arrow {
    color: var(--color-primary);
    opacity: 1;
  }

  .site-nav-panel__link:focus-visible,
  .site-nav-panel__search:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  .site-nav-panel__colophon {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin-top: auto;
    padding-top: 6px;
    font-size: 0.78rem;
    color: var(--color-secondary);
    text-align: center;
  }

  .site-nav-panel__colophon-mark {
    font-weight: 650;
    color: var(--color-primary);
    letter-spacing: -0.01em;
  }

  @media (max-width: 340px) {
    .site-nav-panel__grid {
      grid-template-columns: 1fr;
    }
  }

  @media (forced-colors: active) {
    .site-nav__link[aria-current="page"],
    .site-nav-panel__link[aria-current="page"] {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .brand__menu-badge,
    .brand__menu-bar {
      transition: none;
    }

    .site-nav-panel {
      translate: none;
      transition-duration: 120ms;
    }

    @starting-style {
      .site-nav-panel:is(:popover-open, [data-open="true"]) {
        translate: none;
      }
    }
  }
</style>
