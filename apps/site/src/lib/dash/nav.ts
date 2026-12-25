/** The console's navigation, shared by the desktop sidebar and the mobile drawer. */
import type { DashIconName } from "./icons"

export interface DashNavItem {
  href: string
  label: string
  icon: DashIconName
  /** Path prefix that marks the item active. Defaults to `href`. */
  prefix?: string
  /** Match the path exactly instead of by prefix. */
  exact?: boolean
  /** Shows the pending-comment counter. */
  badge?: "pendingComments"
}

export interface DashNavGroup {
  /** Empty for the ungrouped first block. */
  label: string
  items: DashNavItem[]
}

export const DASH_NAV: DashNavGroup[] = [
  {
    label: "",
    items: [{ href: "/dash", label: "Overview", icon: "overview", exact: true }],
  },
  {
    label: "Content",
    items: [
      { href: "/dash/posts", label: "Posts", icon: "posts" },
      { href: "/notes", label: "Notes", icon: "notes" },
      { href: "/dash/media", label: "Media", icon: "media" },
      { href: "/dash/tags", label: "Tags", icon: "tags" },
      { href: "/dash/comments", label: "Comments", icon: "comments", badge: "pendingComments" },
    ],
  },
  {
    label: "Site",
    items: [
      { href: "/dash/pages", label: "Pages", icon: "pages" },
      { href: "/dash/shelf", label: "Shelf", icon: "shelf" },
      { href: "/dash/reserved-paths", label: "Reserved paths", icon: "reserved" },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/dash/prompts", label: "AI and prompts", icon: "ai" },
      { href: "/dash/tokens", label: "API tokens", icon: "tokens" },
      { href: "/dash/settings", label: "Settings", icon: "settings" },
    ],
  },
]

export function isDashNavActive(item: DashNavItem, path: string): boolean {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path
  if (item.exact) return clean === item.href
  const prefix = item.prefix ?? item.href
  return clean === prefix || clean.startsWith(`${prefix}/`)
}

/** The group and item the path belongs to, for the topbar breadcrumb. */
export function findDashNavLocation(
  path: string,
): { group: DashNavGroup; item: DashNavItem } | null {
  for (const group of DASH_NAV) {
    for (const item of group.items) {
      if (isDashNavActive(item, path)) return { group, item }
    }
  }
  return null
}

/** One entry in a `DashMenu` popover (the "New" menu, the account menu). */
export interface DashMenuItem {
  label: string
  icon?: DashIconName
  /** Navigate here. */
  href?: string
  /** Open `href` in a new tab. */
  external?: boolean
  /** Submit a POST to this action instead of navigating (e.g. sign out). */
  post?: string
  /** Small right-aligned note, e.g. a shortcut or a count. */
  hint?: string
  /** Draw a divider above this item. */
  separated?: boolean
}
