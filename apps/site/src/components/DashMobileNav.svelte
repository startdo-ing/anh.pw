<script lang="ts">
  interface NavItem {
    href: string
    label: string
    section?: string
    external?: boolean
    isActive: boolean
  }

  interface Props {
    path: string
    title: string
    email?: string
  }

  const { path, title, email = "" }: Props = $props()

  const navItems = $derived<NavItem[]>([
    { href: "/dash", label: "Overview", isActive: path === "/dash" },
    { href: "/notes", label: "Notes (Memos)", section: "Content", isActive: path.startsWith("/notes") },
    { href: "/dash/posts", label: "Posts", isActive: path.startsWith("/dash/posts") },
    { href: "/dash/media", label: "Media", isActive: path.startsWith("/dash/media") },
    { href: "/dash/tags", label: "Tags", isActive: path.startsWith("/dash/tags") },
    {
      href: "/dash/reserved-paths",
      label: "Reserved Paths",
      isActive: path.startsWith("/dash/reserved-paths"),
    },
    {
      href: "/dash/comments",
      label: "Comments",
      section: "Community",
      isActive: path.startsWith("/dash/comments"),
    },
    {
      href: "/dash/pages",
      label: "Pages",
      section: "Site",
      isActive: path.startsWith("/dash/pages"),
    },
    {
      href: "/dash/prompts",
      label: "AI & Prompts",
      section: "Site",
      isActive: path.startsWith("/dash/prompts"),
    },
    {
      href: "/dash/tokens",
      label: "API Tokens",
      section: "Site",
      isActive: path.startsWith("/dash/tokens"),
    },
    {
      href: "/dash/settings",
      label: "Settings",
      section: "Site",
      isActive: path.startsWith("/dash/settings"),
    },
    { href: "/", label: "View Site", section: "Site", external: true, isActive: false },
  ])

  let menuOpen = $state(false)

  function toggleMenu() {
    menuOpen = !menuOpen
  }

  function closeMenu() {
    menuOpen = false
  }

  $effect(() => {
    document.body.classList.toggle("dash-nav-open", menuOpen)

    if (!menuOpen) return

    const backdrop = document.createElement("div")
    backdrop.className = "dash-nav-backdrop"
    const onBackdropClick = () => closeMenu()
    backdrop.addEventListener("click", onBackdropClick)

    const panel = document.createElement("div")
    panel.id = "dash-nav-panel"
    panel.className = "dash-nav-panel"
    panel.setAttribute("role", "dialog")
    panel.setAttribute("aria-modal", "true")
    panel.setAttribute("aria-label", "Dashboard menu")

    const nav = document.createElement("nav")
    nav.className = "dash-nav-panel__nav"
    nav.setAttribute("aria-label", "Dashboard")

    let lastSection = ""
    for (const item of navItems) {
      if (item.section && item.section !== lastSection) {
        lastSection = item.section
        const section = document.createElement("div")
        section.className = "dash-nav-panel__section"
        section.textContent = item.section
        nav.appendChild(section)
      }

      const a = document.createElement("a")
      a.href = item.href
      a.className = "dash-nav-panel__link"
      a.textContent = item.label
      if (item.external) {
        a.target = "_blank"
        a.rel = "noopener noreferrer"
      }
      if (item.isActive) a.setAttribute("data-active", "true")
      a.addEventListener("click", () => closeMenu())
      nav.appendChild(a)
    }

    panel.appendChild(nav)

    const footer = document.createElement("div")
    footer.className = "dash-nav-panel__footer"
    if (email) {
      const emailEl = document.createElement("span")
      emailEl.className = "dash-nav-panel__email"
      emailEl.textContent = email
      footer.appendChild(emailEl)
    }
    const form = document.createElement("form")
    form.method = "post"
    form.action = "/auth/logout"
    const button = document.createElement("button")
    button.type = "submit"
    button.className = "btn"
    button.setAttribute("data-variant", "secondary")
    button.setAttribute("data-size", "sm")
    button.textContent = "Sign out"
    form.appendChild(button)
    footer.appendChild(form)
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
      document.body.classList.remove("dash-nav-open")
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", onKeyDown)
    }
  })
</script>

<div class="dash-mobile-nav">
  <button
    type="button"
    class="dash-mobile-nav__menu"
    data-variant="ghost"
    aria-expanded={menuOpen}
    aria-controls="dash-nav-panel"
    aria-label={menuOpen ? "Close dashboard menu" : "Open dashboard menu"}
    onclick={toggleMenu}
  >
    ☰
  </button>
  <div class="dash-mobile-nav__title">{title.replace(" — anh.pw", "")}</div>
</div>

<style>
  .dash-mobile-nav {
    display: none;
    align-items: center;
    gap: var(--spacing-sm);
    min-width: 0;
    flex: 1;
  }

  .dash-mobile-nav__menu {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    font-size: 1.1rem;
    line-height: 1;
    flex-shrink: 0;
  }

  .dash-mobile-nav__title {
    font-weight: 600;
    font-size: 0.95rem;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 768px) {
    .dash-mobile-nav {
      display: flex;
    }
  }

  :global(body.dash-nav-open .dash-topbar) {
    z-index: 51;
    position: relative;
  }

  :global(.dash-nav-backdrop) {
    position: fixed;
    inset: 0;
    z-index: 49;
    background: color-mix(in srgb, var(--color-primary) 20%, transparent);
    animation: dash-nav-fade-in 0.2s ease both;
  }

  :global(.dash-nav-panel) {
    position: fixed;
    top: 52px;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--spacing-sm);
    padding-bottom: max(var(--spacing-md), env(safe-area-inset-bottom, 0px));
    background: var(--color-surface);
    border-top: 1px solid var(--color-border);
    animation: dash-nav-slide-in 0.22s ease both;
  }

  :global(.dash-nav-panel__nav) {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  :global(.dash-nav-panel__section) {
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--color-secondary);
    padding: var(--spacing-md) 12px 4px;
    font-weight: 600;
  }

  :global(.dash-nav-panel__link) {
    display: flex;
    align-items: center;
    padding: 12px;
    border-radius: var(--radius-md);
    color: var(--color-secondary);
    font-size: 0.875rem;
    text-decoration: none;
    transition:
      color 0.15s ease,
      background-color 0.15s ease;
  }

  :global(.dash-nav-panel__link:hover) {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
    text-decoration: none;
  }

  :global(.dash-nav-panel__link[data-active="true"]) {
    color: var(--color-tertiary);
    font-weight: 500;
    background: color-mix(in srgb, var(--color-tertiary) 10%, transparent);
  }

  :global(.dash-nav-panel__footer) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
    margin-top: auto;
    padding: var(--spacing-sm) 12px;
    border-top: 1px solid var(--color-border);
    font-size: 0.875rem;
    color: var(--color-secondary);
  }

  :global(.dash-nav-panel__email) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(.dash-nav-panel__footer form) {
    display: inline-flex;
    margin: 0;
    flex-shrink: 0;
  }

  @keyframes dash-nav-fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes dash-nav-slide-in {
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
