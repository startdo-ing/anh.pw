export type Theme = "light" | "dark"

export const THEME_CHANGE_EVENT = "themechange"

export function readTheme(): Theme {
  if (typeof document === "undefined") return "light"

  const attr = document.documentElement.getAttribute("data-theme")
  if (attr === "light" || attr === "dark") return attr

  const saved = localStorage.getItem("theme")
  if (saved === "light" || saved === "dark") return saved

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme)
  localStorage.setItem("theme", theme)
  const themeColor = theme === "dark" ? "#242320" : "#ffffff"
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", themeColor)
  })
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }))
}

export function toggleTheme(): Theme {
  const next: Theme = readTheme() === "light" ? "dark" : "light"
  applyTheme(next)
  return next
}
