<script lang="ts">
  import Avatar from "./Avatar.svelte"
  import type { Messages } from "../lib/i18n"
  import { adminLoginUrl } from "../lib/auth/returnTo"

  interface NavLink {
    href: string
    label: string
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

    return currentPath.startsWith(hrefPath)
  }

  const avatarSrc = "/images/brian-avatar.jpg"
  const avatarAlt = "Brian Cao"

  let pendingNavHref = $state<string | null>(null)
  const effectiveLocation = $derived.by(() => {
    if (pendingNavHref !== null) return parseHref(pendingNavHref)
    return { pathname: path, search }
  })

  const links = $derived<NavLink[]>([
    {
      href: "/",
      label: messages["nav.feed"],
      isActive: isNavLinkActive("/", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/?type=link",
      label: messages["nav.links"],
      isActive: isNavLinkActive("/?type=link", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/?type=quote",
      label: messages["nav.quotes"],
      isActive: isNavLinkActive("/?type=quote", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/tags",
      label: messages["nav.tags"],
      isActive: isNavLinkActive("/tags", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/about",
      label: messages["nav.about"],
      isActive: isNavLinkActive("/about", effectiveLocation.pathname, effectiveLocation.search),
    },
  ])

  const notesLink = $derived<NavLink | null>(
    isAdmin
      ? {
          href: "/notes",
          label: messages["nav.notes"],
          isActive: isNavLinkActive("/notes", effectiveLocation.pathname, effectiveLocation.search),
        }
      : null,
  )

  const dashLink = $derived<NavLink | null>(
    isAdmin
      ? {
          href: "/dash",
          label: messages["nav.dash"],
          isActive: isNavLinkActive("/dash", effectiveLocation.pathname, effectiveLocation.search),
        }
      : null,
  )

  const panelFooterLinks = $derived<NavLink[]>([
    {
      href: "/affiliate",
      label: messages["nav.affiliate"],
      isActive: isNavLinkActive("/affiliate", effectiveLocation.pathname, effectiveLocation.search),
    },
    {
      href: "/legal",
      label: messages["nav.legal"],
      isActive: isNavLinkActive("/legal", effectiveLocation.pathname, effectiveLocation.search),
    },
    ...(notesLink ? [notesLink] : []),
    dashLink ?? {
      href: adminLoginUrl(),
      label: messages["nav.login"],
      isActive: isNavLinkActive("/auth/login", effectiveLocation.pathname, effectiveLocation.search),
    },
  ])

  let menuOpen = $state(false)
  let navDesktopEl: HTMLDivElement | undefined = $state()
  let hoveredNavIndex = $state<number | null>(null)
  let navIndicator = $state({ left: 0, width: 0, visible: false })

  const activeNavIndex = $derived(links.findIndex((link) => link.isActive))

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

  function toggleMenu() {
    menuOpen = !menuOpen
  }

  function closeMenu() {
    menuOpen = false
  }

  $effect(() => {
    document.body.classList.toggle("site-nav-open", menuOpen)

    if (!menuOpen) return

    const backdrop = document.createElement("div")
    backdrop.className = "site-nav-backdrop"
    const onBackdropClick = () => closeMenu()
    backdrop.addEventListener("click", onBackdropClick)

    const panel = document.createElement("div")
    panel.id = "site-nav-panel"
    panel.className = "site-nav-panel"
    panel.setAttribute("role", "dialog")
    panel.setAttribute("aria-modal", "true")
    panel.setAttribute("aria-label", messages["nav.mainMenu"])

    const nav = document.createElement("nav")
    nav.className = "site-nav-panel__nav"
    nav.setAttribute("aria-label", messages["nav.main"])

    for (let index = 0; index < links.length; index++) {
      const link = links[index]
      const a = document.createElement("a")
      a.href = link.href
      a.className = "site-nav-panel__link"
      a.textContent = link.label
      if (link.isActive) a.setAttribute("data-active", "true")
      a.addEventListener("click", () => {
        onNavClick(link.href, index)
        closeMenu()
      })
      nav.appendChild(a)
    }

    panel.appendChild(nav)

    const footer = document.createElement("div")
    footer.className = "site-nav-panel__footer"

    for (const link of panelFooterLinks) {
      const a = document.createElement("a")
      a.href = link.href
      a.className = "site-nav-panel__link"
      a.textContent = link.label
      if (link.isActive) a.setAttribute("data-active", "true")
      a.addEventListener("click", () => {
        closeMenu()
      })
      footer.appendChild(a)
    }

    panel.appendChild(footer)

    document.body.appendChild(backdrop)
    document.body.appendChild(panel)

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu()
    }
    window.addEventListener("keydown", onKeyDown)

    return () => {
      backdrop.removeEventListener("click", onBackdropClick)
      backdrop.remove()
      panel.remove()
      document.body.classList.remove("site-nav-open")
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", onKeyDown)
    }
  })
</script>

<div class="site-header-start">
  <div class="brand">
    <button
      type="button"
      class="brand__menu"
      data-variant="ghost"
      aria-expanded={menuOpen}
      aria-controls="site-nav-panel"
      aria-label={menuOpen ? messages["nav.closeMenu"] : messages["nav.openMenu"]}
      onclick={toggleMenu}
    >
      <Avatar src={avatarSrc} alt={avatarAlt} size={28} />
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
          onmouseenter={() => onNavHover(index)}
          onclick={() => onNavClick(link.href, index)}>{link.label}</a
        >
      {/each}
    </div>
  </nav>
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

  .brand__avatar:hover {
    outline-color: var(--color-tertiary);
    opacity: 0.88;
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
      transform 0.25s cubic-bezier(0.22, 1, 0.36, 1),
      width 0.25s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.15s ease;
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

  .site-nav__link:hover {
    color: var(--color-primary);
  }

  .site-nav__link[data-active="true"] {
    color: var(--color-primary);
    font-weight: 700;
  }

  @media (prefers-reduced-motion: reduce) {
    .site-nav__indicator {
      transition: none;
    }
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

  :global(.site-nav-backdrop) {
    position: fixed;
    top: 56px;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 48;
    background: var(--color-surface);
    animation: site-nav-fade-in 0.2s ease both;
  }

  :global(.site-nav-panel) {
    position: fixed;
    top: 56px;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 49;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--spacing-sm);
    padding-bottom: max(var(--spacing-md), env(safe-area-inset-bottom, 0px));
    background: var(--color-surface);
    border-top: 1px solid var(--color-border);
    animation: site-nav-slide-in 0.22s ease both;
  }

  :global(.site-nav-panel__nav) {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
    min-height: 0;
  }

  :global(.site-nav-panel__footer) {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex-shrink: 0;
    margin-top: auto;
    padding-top: var(--spacing-sm);
    border-top: 1px solid color-mix(in srgb, var(--color-secondary) 14%, transparent);
  }

  :global(.site-nav-panel__link) {
    display: flex;
    align-items: center;
    padding: 14px var(--spacing-md);
    border-radius: var(--radius-md);
    color: var(--color-secondary);
    font-size: var(--font-size-label);
    letter-spacing: var(--letter-spacing-label);
    text-transform: uppercase;
    font-weight: 500;
    text-decoration: none;
    transition:
      color 0.15s ease,
      background-color 0.15s ease,
      font-weight 0.15s ease;
  }

  :global(.site-nav-panel__link:hover) {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
  }

  :global(.site-nav-panel__link[data-active="true"]) {
    color: var(--color-primary);
    font-weight: 700;
    background: color-mix(in srgb, var(--color-tertiary) 12%, transparent);
  }

  :global(.site-nav-panel__signed-in) {
    margin: 0;
    padding: 8px var(--spacing-md) 4px;
    color: var(--color-secondary);
    font-size: 0.8rem;
  }

  @keyframes site-nav-fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes site-nav-slide-in {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
</style>
