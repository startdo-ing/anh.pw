<script lang="ts">
  import {
    Drawer,
    DrawerBackdrop,
    DrawerClose,
    DrawerContent,
    DrawerTitle,
    DrawerTrigger,
  } from "@ui-sdk/svelte/drawer"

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

  function shouldShowSection(index: number): string | null {
    const item = navItems[index]
    if (!item?.section) return null
    for (let i = index - 1; i >= 0; i--) {
      if (navItems[i]?.section) {
        return navItems[i]?.section === item.section ? null : item.section
      }
    }
    return item.section
  }
</script>

<div class="dash-mobile-nav">
  <Drawer bind:open={menuOpen} side="left">
    <DrawerTrigger
      class="dash-mobile-nav__menu"
      data-variant="ghost"
      aria-label={menuOpen ? "Close dashboard menu" : "Open dashboard menu"}
    >
      ☰
    </DrawerTrigger>

    <DrawerBackdrop class="dash-nav-backdrop" />

    <DrawerContent id="dash-nav-panel" class="dash-nav-panel">
      <div class="dash-nav-panel__header">
        <DrawerTitle class="dash-nav-panel__title">Dashboard</DrawerTitle>
        <DrawerClose class="dash-nav-panel__close" aria-label="Close dashboard menu">✕</DrawerClose>
      </div>

      <nav class="dash-nav-panel__nav" aria-label="Dashboard">
        {#each navItems as item, index (item.href)}
          {const sectionHeading = shouldShowSection(index)}
          {#if sectionHeading}
            <div class="dash-nav-panel__section">{sectionHeading}</div>
          {/if}
          <a
            href={item.href}
            class="dash-nav-panel__link"
            target={item.external ? "_blank" : undefined}
            rel={item.external ? "noopener noreferrer" : undefined}
            data-active={item.isActive ? "true" : undefined}
            onclick={() => (menuOpen = false)}
          >
            {item.label}
          </a>
        {/each}
      </nav>

      <div class="dash-nav-panel__footer">
        {#if email}
          <span class="dash-nav-panel__email">{email}</span>
        {/if}
        <form method="post" action="/auth/logout">
          <button type="submit" class="btn" data-variant="secondary" data-size="sm">
            Sign out
          </button>
        </form>
      </div>
    </DrawerContent>
  </Drawer>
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

  .dash-mobile-nav :global(.dash-mobile-nav__menu) {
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

  :global(.dash-nav-backdrop) {
    z-index: 49;
    background: color-mix(in srgb, var(--color-primary) 20%, transparent);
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
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--spacing-sm);
    padding-bottom: max(var(--spacing-md), env(safe-area-inset-bottom, 0px));
    background: var(--color-surface);
    border-right: 1px solid var(--color-border);
    transition: transform 280ms var(--ease-drawer), opacity 220ms var(--ease-out);
  }

  :global(.dash-nav-panel[data-starting-style]),
  :global(.dash-nav-panel[data-ending-style]) {
    transform: translateX(-100%);
  }

  .dash-nav-panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-xs) 12px var(--spacing-sm);
    border-bottom: 1px solid var(--color-border);
    margin-bottom: var(--spacing-xs);
  }

  :global(.dash-nav-panel__title) {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
  }

  :global(.dash-nav-panel__close) {
    height: auto;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    padding: 4px 8px;
    border-radius: var(--radius-sm);
  }

  .dash-nav-panel__nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .dash-nav-panel__section {
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--color-secondary);
    padding: var(--spacing-md) 12px 4px;
    font-weight: 600;
  }

  .dash-nav-panel__link {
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

  @media (hover: hover) and (pointer: fine) {
    .dash-nav-panel__link:hover {
      color: var(--color-primary);
      background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
      text-decoration: none;
    }
  }

  .dash-nav-panel__link[data-active="true"] {
    color: var(--color-tertiary);
    font-weight: 500;
    background: color-mix(in srgb, var(--color-tertiary) 10%, transparent);
  }

  .dash-nav-panel__footer {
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

  .dash-nav-panel__email {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dash-nav-panel__footer form {
    display: inline-flex;
    margin: 0;
    flex-shrink: 0;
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
