export type Theme = "light" | "dark" | "system"

export type ResolvedTheme = "light" | "dark"

export interface ThemeTransitionOrigin {
  x: number
  y: number
}

export const THEME_CHANGE_EVENT = "themechange"

const THEME_STORAGE_KEY = "theme"
const THEME_MODE_ATTR = "data-theme-mode"
const THEME_TRANSITION_ATTR = "data-theme-transition"
const THEME_TRANSITION_DURATION_MS = 420
const THEME_TRANSITION_EASING = "cubic-bezier(0.22, 1, 0.36, 1)"

let activeTransition: ViewTransition | null = null
let systemListenerBound = false

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system"
}

function readStoredTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(saved) ? saved : null
  } catch {
    return null
  }
}

function saveStoredTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore storage errors when site data is restricted.
  }
}

function systemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light"
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

/** Resolve the user's preference to the theme currently shown on the page. */
export function resolveTheme(theme: Theme): ResolvedTheme {
  return theme === "system" ? systemTheme() : theme
}

/** Next preference in the light → dark → system → light cycle. */
export function nextTheme(theme: Theme): Theme {
  if (theme === "light") return "dark"
  if (theme === "dark") return "system"
  return "light"
}

/** Read the stored theme preference (not the resolved light/dark value). */
export function readTheme(): Theme {
  if (typeof document === "undefined") return "system"

  const mode = document.documentElement.getAttribute(THEME_MODE_ATTR)
  if (isTheme(mode)) return mode

  const stored = readStoredTheme()
  if (stored) return stored

  // Backward compatibility when only the resolved `data-theme` attribute exists.
  const resolved = document.documentElement.getAttribute("data-theme")
  return resolved === "light" || resolved === "dark" ? resolved : "system"
}

function updateThemeMeta(resolved: ResolvedTheme): void {
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]')
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute("content", resolved)
  }

  const themeColor = resolved === "dark" ? "#211f1c" : "#ffffff"
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", themeColor)
  })
}

/** Apply a theme preference, persist it, and notify listeners. */
export function applyTheme(theme: Theme): ResolvedTheme {
  if (typeof document === "undefined") return resolveTheme(theme)

  const resolved = resolveTheme(theme)
  document.documentElement.setAttribute("data-theme", resolved)
  document.documentElement.setAttribute(THEME_MODE_ATTR, theme)
  saveStoredTheme(theme)
  updateThemeMeta(resolved)

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }))
  }
  return resolved
}

/**
 * Keep `data-theme` in sync with the OS preference while the user chose
 * "system", and mirror preference changes made in other tabs.
 */
export function bindSystemThemeListener(): void {
  if (typeof window === "undefined" || systemListenerBound) return
  systemListenerBound = true

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (readTheme() === "system") {
      applyTheme("system")
    }
  })

  window.addEventListener("storage", (event) => {
    if (event.key !== THEME_STORAGE_KEY) return
    applyTheme(readStoredTheme() ?? "system")
  })
}

function resolveOrigin(origin?: ThemeTransitionOrigin | HTMLElement | null): ThemeTransitionOrigin {
  if (origin && "getBoundingClientRect" in origin) {
    const rect = origin.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      }
    }
  } else if (origin && "x" in origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)) {
    return origin
  }

  return {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  }
}

export function setTheme(next: Theme, origin?: ThemeTransitionOrigin | HTMLElement | null): Theme {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return next
  }

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  if (prefersReducedMotion || typeof document.startViewTransition !== "function") {
    applyTheme(next)
    return next
  }

  const { x, y } = resolveOrigin(origin)
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  )

  const root = document.documentElement
  root.setAttribute(THEME_TRANSITION_ATTR, "true")

  const transition = document.startViewTransition(async () => {
    applyTheme(next)
    // Wait one microtask so Svelte flushes icon/aria updates into the new snapshot.
    await Promise.resolve()
  })
  activeTransition = transition

  transition.ready
    .then(() => {
      if (activeTransition !== transition) return
      root.animate(
        {
          clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`],
        },
        {
          duration: THEME_TRANSITION_DURATION_MS,
          easing: THEME_TRANSITION_EASING,
          fill: "both",
          pseudoElement: "::view-transition-new(root)",
        },
      )
    })
    .catch(() => {
      // Ignore AbortError when a rapid toggle supersedes this transition.
    })

  transition.finished
    .catch(() => {
      // Ignore rejections when a rapid toggle skips this transition.
    })
    .finally(() => {
      if (activeTransition === transition) {
        root.removeAttribute(THEME_TRANSITION_ATTR)
        activeTransition = null
      }
    })

  return next
}

export function toggleTheme(origin?: ThemeTransitionOrigin | HTMLElement | null): Theme {
  return setTheme(nextTheme(readTheme()), origin)
}
