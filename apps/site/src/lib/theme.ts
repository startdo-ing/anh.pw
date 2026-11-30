export type Theme = "light" | "dark"

export interface ThemeTransitionOrigin {
  x: number
  y: number
}

export const THEME_CHANGE_EVENT = "themechange"

const THEME_TRANSITION_ATTR = "data-theme-transition"
const THEME_TRANSITION_DURATION_MS = 420
const THEME_TRANSITION_EASING = "cubic-bezier(0.22, 1, 0.36, 1)"

let activeTransition: ViewTransition | null = null

function readStoredTheme(): Theme | null {
  try {
    const saved = localStorage.getItem("theme")
    return saved === "light" || saved === "dark" ? saved : null
  } catch {
    return null
  }
}

function saveStoredTheme(theme: Theme): void {
  try {
    localStorage.setItem("theme", theme)
  } catch {
    // Ignore storage errors when site data is restricted.
  }
}

export function readTheme(): Theme {
  if (typeof document === "undefined") return "light"

  const attr = document.documentElement.getAttribute("data-theme")
  if (attr === "light" || attr === "dark") return attr

  const saved = readStoredTheme()
  if (saved) return saved

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme)
  saveStoredTheme(theme)

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]')
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute("content", theme)
  }

  const themeColor = theme === "dark" ? "#242320" : "#ffffff"
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", themeColor)
  })
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }))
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

export function toggleTheme(origin?: ThemeTransitionOrigin | HTMLElement | null): Theme {
  const next: Theme = readTheme() === "light" ? "dark" : "light"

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
