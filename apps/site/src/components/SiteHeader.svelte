<script lang="ts">
  import { onMount } from "svelte"
  import Avatar from "./Avatar.svelte"
  import type { Messages } from "../lib/i18n"
  import { adminLoginUrl } from "../lib/auth/returnTo"

  type NavIconKind =
    | "feed"
    | "links"
    | "quotes"
    | "tags"
    | "about"
    | "features"
    | "affiliate"
    | "legal"
    | "notes"
    | "dash"
    | "login"

  interface NavLink {
    href: string
    label: string
    description: string
    icon: NavIconKind
    indexLabel?: string
    featured?: boolean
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
      icon: "feed",
      indexLabel: "01",
      featured: true,
      isActive: isNavLinkActive("/", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/links",
      label: messages["nav.links"],
      description: messages["nav.links.desc"],
      icon: "links",
      indexLabel: "02",
      isActive: isNavLinkActive("/links", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/quotes",
      label: messages["nav.quotes"],
      description: messages["nav.quotes.desc"],
      icon: "quotes",
      indexLabel: "03",
      isActive: isNavLinkActive("/quotes", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/tags",
      label: messages["nav.tags"],
      description: messages["nav.tags.desc"],
      icon: "tags",
      indexLabel: "04",
      isActive: isNavLinkActive("/tags", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/about",
      label: messages["nav.about"],
      description: messages["nav.about.desc"],
      icon: "about",
      indexLabel: "05",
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
          icon: "notes",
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
          icon: "dash",
          isActive: isNavLinkActive("/dash", effectiveLocation.pathname, effectiveLocation.search),
        }
      : null,
  )

  const panelFooterLinks = $derived<NavLink[]>([
    {
      href: "/features",
      label: messages["nav.features"],
      description: messages["nav.features.desc"],
      icon: "features",
      isActive: isNavLinkActive("/features", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/affiliate",
      label: messages["nav.affiliate"],
      description: messages["nav.affiliate.desc"],
      icon: "affiliate",
      isActive: isNavLinkActive("/affiliate", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/legal",
      label: messages["nav.legal"],
      description: messages["nav.legal.desc"],
      icon: "legal",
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
  let navDesktopEl: HTMLDivElement | undefined = $state()
  let hoveredNavIndex = $state<number | null>(null)
  let navIndicator = $state({ left: 0, width: 0, visible: false })

  const activeNavIndex = $derived(links.findIndex((link) => link.isActive))

  function supportsNativePopover(): boolean {
    return typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover")
  }

  function syncNavIndicator(index: number) {
    if (!navDesktopEl || index < 0) {
      navIndicator = { left: 0, width: 0, visible: false }
      return
    }

    const linkEl = navDesktopEl.querySelectorAll<HTMLElement>(".site-nav__link")[index]
    if (!linkEl) return

    navIndicator = {
      left: linkEl.offsetLeft,
      width: linkEl.offsetWidth,
      visible: true,
    }
  }

  function onNavHover(index: number) {
    hoveredNavIndex = index
  }

  function onNavLeave() {
    hoveredNavIndex = null
  }

  function onNavClick(href: string, index: number) {
    pendingNavHref = href
    hoveredNavIndex = null
    syncNavIndicator(index)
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

  $effect(() => {
    const index = hoveredNavIndex ?? activeNavIndex
    syncNavIndicator(index)

    if (!navDesktopEl) return

    const onResize = () => syncNavIndicator(hoveredNavIndex ?? activeNavIndex)
    const resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(navDesktopEl)
    window.addEventListener("resize", onResize)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("resize", onResize)
    }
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

{#snippet navIcon(kind: NavIconKind, size = 18)}
  {#if kind === "feed"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="7" height="9" rx="2" />
      <rect x="14" y="3" width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3" y="16" width="7" height="5" rx="2" />
    </svg>
  {:else if kind === "links"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  {:else if kind === "quotes"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path
        d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"
      />
      <path
        d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"
      />
    </svg>
  {:else if kind === "tags"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r=".75" fill="currentColor" />
    </svg>
  {:else if kind === "about"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  {:else if kind === "features"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  {:else if kind === "affiliate"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M19 5 5 19" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </svg>
  {:else if kind === "legal"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  {:else if kind === "notes"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
      <path d="M15 3v6h6" />
      <path d="M8 13h8" />
      <path d="M8 17h5" />
    </svg>
  {:else if kind === "dash"}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M4 21v-7" />
      <path d="M4 10V3" />
      <path d="M12 21v-9" />
      <path d="M12 8V3" />
      <path d="M20 21v-5" />
      <path d="M20 12V3" />
      <path d="M1 14h6" />
      <path d="M9 8h6" />
      <path d="M17 16h6" />
    </svg>
  {:else}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
      <polyline points="10 17 15 12 10 7" />
      <line x1="15" x2="3" y1="12" y2="12" />
    </svg>
  {/if}
{/snippet}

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
      <Avatar src={avatarSrc} alt={avatarAlt} size={28} />
      <span class="brand__menu-badge" data-open={menuOpen ? "true" : undefined} aria-hidden="true">
        <span class="brand__menu-bar"></span>
        <span class="brand__menu-bar"></span>
      </span>
    </button>
    <a href="/" class="brand__avatar" aria-label={avatarAlt}>
      <Avatar src={avatarSrc} alt={avatarAlt} size={28} />
    </a>
    <a href="/" class="brand__name">Brian Cao</a>
  </div>

  <nav class="site-nav" aria-label={messages["nav.main"]} onmouseleave={onNavLeave}>
    <div class="site-nav__desktop" bind:this={navDesktopEl}>
      <span
        class="site-nav__indicator"
        class:site-nav__indicator--hidden={!navIndicator.visible}
        style:width="{navIndicator.width}px"
        style:transform="translateX({navIndicator.left}px)"
        aria-hidden="true"
      ></span>
      {#each links as link, index (link.href)}
        <a
          href={link.href}
          class="site-nav__link"
          data-active={link.isActive ? "true" : undefined}
          aria-current={link.isActive ? "page" : undefined}
          onmouseenter={() => onNavHover(index)}
          onclick={() => onNavClick(link.href, index)}>{link.label}</a
        >
      {/each}
    </div>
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
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <span class="site-nav-panel__search-text">{messages["search.placeholder"]}</span>
          <kbd class="site-nav-panel__kbd">⌘K</kbd>
        </button>

        <a
          href={`/daily/${todayIsoDate}`}
          class="site-nav-panel__today site-nav-panel__link"
          onclick={closeMenu}
        >
          <span class="site-nav-panel__today-dot" aria-hidden="true"></span>
          <span class="site-nav-panel__today-text">
            <span class="site-nav-panel__today-label">{messages["nav.todayArchive"]}</span>
            <span class="site-nav-panel__today-date">{todayShortLabel}</span>
          </span>
        </a>
      </div>

      <section class="site-nav-panel__section" aria-labelledby="mobile-nav-explore-heading">
        <div class="site-nav-panel__section-head">
          <span id="mobile-nav-explore-heading" class="site-nav-panel__eyebrow">
            {messages["nav.sectionExplore"]}
          </span>
          <span class="site-nav-panel__count">{String(links.length).padStart(2, "0")}</span>
        </div>

        <nav class="site-nav-panel__nav" aria-label={messages["nav.main"]}>
          <div class="site-nav-panel__bento">
            {#each links as link, index (link.href)}
              <a
                href={link.href}
                class="site-nav-panel__link"
                class:site-nav-panel__link--featured={link.featured}
                class:site-nav-panel__link--tile={!link.featured}
                data-active={link.isActive ? "true" : undefined}
                aria-current={link.isActive ? "page" : undefined}
                onclick={() => {
                  onNavClick(link.href, index)
                  closeMenu()
                }}
              >
                {#if link.featured}
                  <span class="site-nav-panel__icon site-nav-panel__icon--lg" aria-hidden="true">
                    {@render navIcon(link.icon, 20)}
                  </span>
                  <span class="site-nav-panel__rows">
                    <span class="site-nav-panel__title-row">
                      <span class="site-nav-panel__title">{link.label}</span>
                      {#if link.isActive}
                        <span class="site-nav-panel__active-dot" aria-hidden="true"></span>
                      {:else if link.indexLabel}
                        <span class="site-nav-panel__index">{link.indexLabel}</span>
                      {/if}
                    </span>
                    <span class="site-nav-panel__desc">{link.description}</span>
                  </span>
                  <span class="site-nav-panel__arrow" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M5 12h14" />
                      <path d="m12 5 7 7-7 7" />
                    </svg>
                  </span>
                {:else}
                  <span class="site-nav-panel__title-row">
                    <span class="site-nav-panel__icon" aria-hidden="true">
                      {@render navIcon(link.icon, 16)}
                    </span>
                    <span class="site-nav-panel__title">{link.label}</span>
                    {#if link.isActive}
                      <span class="site-nav-panel__active-dot" aria-hidden="true"></span>
                    {:else if link.indexLabel}
                      <span class="site-nav-panel__index">{link.indexLabel}</span>
                    {/if}
                  </span>
                  <span class="site-nav-panel__desc">{link.description}</span>
                {/if}
              </a>
            {/each}
          </div>
        </nav>
      </section>

      <section class="site-nav-panel__section" aria-labelledby="mobile-nav-desk-heading">
        <div class="site-nav-panel__section-head">
          <span id="mobile-nav-desk-heading" class="site-nav-panel__eyebrow">
            {messages["nav.sectionDesk"]}
          </span>
          <span class="site-nav-panel__count">
            {String(panelFooterLinks.length).padStart(2, "0")}
          </span>
        </div>

        <div class="site-nav-panel__footer-grid">
          {#each panelFooterLinks as link, index (link.href)}
            <a
              href={link.href}
              class="site-nav-panel__link site-nav-panel__link--utility"
              data-active={link.isActive ? "true" : undefined}
              aria-current={link.isActive ? "page" : undefined}
              onclick={closeMenu}
            >
              <span class="site-nav-panel__title-row">
                <span class="site-nav-panel__icon site-nav-panel__icon--sm" aria-hidden="true">
                  {@render navIcon(link.icon, 14)}
                </span>
                <span class="site-nav-panel__title">{link.label}</span>
                {#if link.isActive}
                  <span class="site-nav-panel__active-dot" aria-hidden="true"></span>
                {/if}
              </span>
              <span class="site-nav-panel__desc">{link.description}</span>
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
    min-width: 0;
    flex: 1;
    position: relative;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
    font-weight: 700;
    font-size: 1rem;
    color: var(--color-primary);
    padding: 0 var(--spacing-md);
    margin-left: calc(-1 * var(--spacing-md));
  }

  .brand__name {
    line-height: 1;
    white-space: nowrap;
    letter-spacing: -0.02em;
    color: inherit;
    text-decoration: none;
    cursor: pointer;
  }

  .brand__menu {
    position: relative;
    display: none;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border-radius: 50%;
    line-height: 0;
  }

  .brand__menu[aria-expanded="true"] {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .brand__menu-badge {
    position: absolute;
    right: 2px;
    bottom: 2px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--color-primary);
    border: 1.5px solid var(--color-surface);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2.5px;
    pointer-events: none;
    transition:
      background-color 0.2s ease,
      transform 0.2s ease;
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
    transition:
      outline-color 0.15s ease,
      opacity 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .brand__avatar:hover {
      outline-color: var(--color-tertiary);
      opacity: 0.88;
    }
  }

  .brand__avatar:focus-visible {
    outline-color: var(--color-tertiary);
  }

  .site-nav {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    flex: none;
    min-width: 0;
  }

  @media (min-width: 641px) {
    .site-nav {
      position: absolute;
      left: 50%;
      top: 0;
      bottom: 0;
      height: 100%;
      transform: translateX(-50%);
    }

    .site-nav__desktop {
      height: 100%;
    }

    .site-nav-panel {
      display: none !important;
    }
  }

  .site-nav__desktop {
    position: relative;
    display: flex;
    align-items: stretch;
  }

  .site-nav__indicator {
    position: absolute;
    bottom: 0;
    left: 0;
    height: 2px;
    background: var(--color-tertiary);
    pointer-events: none;
    transition:
      transform 220ms var(--ease-out),
      width 220ms var(--ease-out),
      opacity 150ms ease;
  }

  .site-nav__indicator--hidden {
    opacity: 0;
  }

  .site-nav__link {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    padding: 0 var(--spacing-md);
    color: var(--color-secondary);
    font-size: var(--font-size-label);
    letter-spacing: var(--letter-spacing-label);
    text-transform: uppercase;
    font-weight: 500;
    text-decoration: none;
    transition: color 0.15s ease, font-weight 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .site-nav__link:hover {
      color: var(--color-primary);
    }
  }

  .site-nav__link[data-active="true"] {
    color: var(--color-primary);
    font-weight: 700;
  }

  @media (max-width: 640px) {
    .site-header-start {
      flex: 0 1 auto;
    }

    .brand__menu {
      display: flex;
    }

    .brand__avatar {
      display: none;
    }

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
      display 220ms,
      overlay 220ms,
      opacity 220ms var(--ease-out),
      translate 220ms var(--ease-out);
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
    gap: 18px;
    min-height: 100%;
    padding: 14px max(var(--spacing-md), env(safe-area-inset-left, 0px))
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
    gap: 8px;
    min-width: 0;
    width: 100%;
    padding: 10px 12px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-card);
    color: var(--color-secondary);
    font-size: 0.85rem;
    font-weight: 400;
    text-align: left;
    justify-content: flex-start;
    transform: none;
    opacity: 1;
  }

  .site-nav-panel__search:hover {
    transform: none;
    opacity: 1;
  }

  .site-nav-panel__search:active,
  .site-nav-panel__search.is-pressed {
    transform: none;
    border-color: var(--color-border-pressed);
  }

  .site-nav-panel__search-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .site-nav-panel__kbd {
    flex-shrink: 0;
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.68rem;
    line-height: 1.2;
  }

  .site-nav-panel__today {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-card);
    color: var(--color-primary);
    text-decoration: none;
    flex-shrink: 0;
  }

  .site-nav-panel__today-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--color-tertiary);
    flex-shrink: 0;
  }

  .site-nav-panel__today-text {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
  }

  .site-nav-panel__today-label {
    font-size: 0.68rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .site-nav-panel__today-date {
    font-size: 0.82rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--color-primary);
  }

  .site-nav-panel__section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .site-nav-panel__section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 2px;
  }

  .site-nav-panel__eyebrow {
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .site-nav-panel__count {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.68rem;
    color: var(--color-secondary);
    opacity: 0.78;
  }

  .site-nav-panel__nav {
    display: block;
  }

  .site-nav-panel__bento {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .site-nav-panel__footer-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .site-nav-panel__link {
    display: flex;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-card);
    color: var(--color-primary);
    text-decoration: none;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      box-shadow 150ms ease;
  }

  .site-nav-panel__link--featured {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    gap: 12px;
    padding: 14px;
  }

  .site-nav-panel__link--tile {
    flex-direction: column;
    justify-content: space-between;
    gap: 9px;
    padding: 13px;
    min-width: 0;
  }

  .site-nav-panel__link--utility {
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    padding: 11px 12px;
    min-width: 0;
    background: color-mix(in srgb, var(--color-surface) 78%, var(--color-neutral));
    box-shadow: none;
  }

  .site-nav-panel__link--utility:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }

  .site-nav-panel__rows {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }

  .site-nav-panel__title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .site-nav-panel__title {
    font-size: 0.92rem;
    font-weight: 650;
    letter-spacing: -0.015em;
    line-height: 1.2;
    color: var(--color-primary);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .site-nav-panel__link--utility .site-nav-panel__title {
    font-size: 0.85rem;
  }

  .site-nav-panel__desc {
    font-size: 0.76rem;
    line-height: 1.38;
    color: var(--color-secondary);
    min-width: 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .site-nav-panel__link--utility .site-nav-panel__desc {
    font-size: 0.72rem;
  }

  .site-nav-panel__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-md);
    background: var(--color-neutral);
    border: 1px solid color-mix(in srgb, var(--color-secondary) 14%, transparent);
    color: var(--color-secondary);
    flex-shrink: 0;
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      border-color 0.15s ease;
  }

  .site-nav-panel__icon--lg {
    width: 40px;
    height: 40px;
    border-radius: var(--radius-md);
  }

  .site-nav-panel__icon--sm {
    width: 24px;
    height: 24px;
    border-radius: var(--radius-sm);
    background: var(--color-surface);
  }

  .site-nav-panel__index {
    margin-left: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.66rem;
    color: var(--color-secondary);
    opacity: 0.62;
    flex-shrink: 0;
  }

  .site-nav-panel__active-dot {
    margin-left: auto;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--color-tertiary);
    flex-shrink: 0;
  }

  .site-nav-panel__link--featured .site-nav-panel__active-dot,
  .site-nav-panel__link--featured .site-nav-panel__index {
    margin-left: 2px;
  }

  .site-nav-panel__arrow {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--color-secondary);
    opacity: 0.72;
    flex-shrink: 0;
    transition:
      transform 0.15s ease,
      color 0.15s ease,
      opacity 0.15s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .site-nav-panel__link:hover,
    .site-nav-panel__search:hover {
      border-color: color-mix(in srgb, var(--color-secondary) 36%, transparent);
      box-shadow: var(--shadow-card-hover);
    }

    .site-nav-panel__link--featured:hover .site-nav-panel__arrow {
      transform: translateX(2px);
      color: var(--color-primary);
      opacity: 1;
    }
  }

  .site-nav-panel__link:active,
  .site-nav-panel__link.is-pressed {
    border-color: var(--color-border-pressed);
  }

  .site-nav-panel__link[data-active="true"],
  .site-nav-panel__link[aria-current="page"] {
    border-color: color-mix(in srgb, var(--color-tertiary) 48%, transparent);
    background: color-mix(in srgb, var(--color-tertiary) 7%, var(--color-surface));
    box-shadow: inset 3px 0 0 var(--color-tertiary), var(--shadow-card);
  }

  .site-nav-panel__link[data-active="true"] .site-nav-panel__title,
  .site-nav-panel__link[aria-current="page"] .site-nav-panel__title {
    font-weight: 700;
    color: var(--color-primary);
  }

  .site-nav-panel__link[data-active="true"] .site-nav-panel__icon,
  .site-nav-panel__link[aria-current="page"] .site-nav-panel__icon {
    background: color-mix(in srgb, var(--color-tertiary) 15%, transparent);
    border-color: color-mix(in srgb, var(--color-tertiary) 32%, transparent);
    color: var(--color-tertiary);
  }

  .site-nav-panel__link[data-active="true"] .site-nav-panel__arrow,
  .site-nav-panel__link[aria-current="page"] .site-nav-panel__arrow {
    color: var(--color-tertiary);
    opacity: 1;
  }

  .site-nav-panel__link:focus-visible,
  .site-nav-panel__search:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .site-nav-panel__colophon {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin-top: auto;
    padding-top: 6px;
    font-size: 0.72rem;
    color: var(--color-secondary);
    opacity: 0.78;
    text-align: center;
  }

  .site-nav-panel__colophon-mark {
    font-weight: 700;
    color: var(--color-primary);
    letter-spacing: -0.01em;
  }

  @media (max-width: 340px) {
    .site-nav-panel__bento,
    .site-nav-panel__footer-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (forced-colors: active) {
    .site-nav-panel__link[aria-current="page"] {
      outline: 2px solid Highlight;
      outline-offset: -2px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .site-nav__indicator,
    .brand__menu-badge,
    .brand__menu-bar,
    .site-nav-panel__link,
    .site-nav-panel__arrow {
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
