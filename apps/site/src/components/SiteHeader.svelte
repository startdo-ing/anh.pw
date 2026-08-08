<script lang="ts">
  import Avatar from "./Avatar.svelte"
  import type { Messages } from "../lib/i18n"
  import { readerLoginUrl } from "../lib/auth/returnTo"

  interface NavLink {
    href: string
    label: string
    isActive: boolean
  }

  interface Props {
    path: string
    messages: Messages
  }

  const { path, messages }: Props = $props()

  const avatarSrc = "/images/brian-avatar.jpg"
  const avatarAlt = "Brian Cao"

  const links = $derived<NavLink[]>([
    { href: "/", label: messages["nav.feed"], isActive: path === "/" },
    { href: "/links", label: messages["nav.links"], isActive: path.startsWith("/links") },
    { href: "/quotes", label: messages["nav.quotes"], isActive: path.startsWith("/quotes") },
    { href: "/tags", label: messages["nav.tags"], isActive: path.startsWith("/tags") },
    { href: "/about", label: messages["nav.about"], isActive: path.startsWith("/about") },
  ])

  const loginHref = $derived(readerLoginUrl(path))

  let menuOpen = $state(false)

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

    for (const link of links) {
      const a = document.createElement("a")
      a.href = link.href
      a.className = "site-nav-panel__link hover-underline"
      a.textContent = link.label
      if (link.isActive) a.setAttribute("data-active", "true")
      a.addEventListener("click", () => closeMenu())
      nav.appendChild(a)
    }

    const footer = document.createElement("div")
    footer.className = "site-nav-panel__footer"

    const loginLink = document.createElement("a")
    loginLink.href = loginHref
    loginLink.className = "site-nav-panel__link site-nav-panel__link--footer hover-underline"
    loginLink.textContent = messages["nav.login"]
    loginLink.addEventListener("click", () => closeMenu())
    footer.appendChild(loginLink)

    panel.appendChild(nav)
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
    <a href={loginHref} class="brand__avatar" aria-label={messages["nav.login"]}>
      <Avatar src={avatarSrc} alt={avatarAlt} size={28} />
    </a>
    <a href="/" class="brand__name hover-underline">Brian Cao</a>
  </div>

  <nav class="site-nav" aria-label={messages["nav.main"]}>
    <div class="site-nav__desktop">
      {#each links as link}
        <a
          href={link.href}
          class="hover-underline"
          data-active={link.isActive ? "true" : undefined}>{link.label}</a
        >
      {/each}
    </div>
  </nav>
</div>

<style>
  .site-header-start {
    display: flex;
    align-items: center;
    min-width: 0;
    flex: 1;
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
    text-decoration: none;
    color: inherit;
    letter-spacing: -0.02em;
  }

  .brand__name:hover {
    color: var(--color-tertiary);
  }

  .brand__menu {
    display: none;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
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

  .site-nav__desktop {
    display: flex;
    align-items: stretch;
  }

  .site-nav__desktop a {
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

  .site-nav__desktop a:hover {
    color: var(--color-primary);
  }

  .site-nav__desktop a[data-active="true"] {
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

  @media (min-width: 641px) {
    .site-header-start {
      display: contents;
    }

    .brand {
      grid-column: 1;
      justify-self: start;
    }

    .site-nav {
      grid-column: 2;
      justify-self: center;
    }
  }

  :global(body.site-nav-open .site-header) {
    background: var(--color-surface);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  :global(.site-nav-backdrop) {
    position: fixed;
    inset: 0;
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
    padding: var(--spacing-sm);
    background: var(--color-surface);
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
