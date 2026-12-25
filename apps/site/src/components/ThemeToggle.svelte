<script lang="ts">
  import { onMount } from "svelte"
  import SiteIcon from "./SiteIcon.svelte"
  import type { Messages } from "../lib/i18n"
  import {
    applyTheme,
    bindSystemThemeListener,
    nextTheme,
    readTheme,
    THEME_CHANGE_EVENT,
    toggleTheme,
    type Theme,
  } from "../lib/theme"

  interface Props {
    messages: Messages
  }

  const { messages }: Props = $props()

  let theme = $state<Theme>("light")

  onMount(() => {
    theme = readTheme()
    applyTheme(theme)
    bindSystemThemeListener()

    const onThemeChange = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail
      if (next === "light" || next === "dark" || next === "system") theme = next
    }

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange)
  })

  function toggle(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    toggleTheme(event.currentTarget)
  }

  const nextThemePreference = $derived(nextTheme(theme))
  const nextActionLabel = $derived(
    nextThemePreference === "dark"
      ? messages["search.themeToDark"]
      : nextThemePreference === "light"
        ? messages["search.themeToLight"]
        : messages["search.themeToSystem"],
  )
</script>

<button
  type="button"
  class="theme-toggle"
  data-variant="ghost"
  data-theme-toggle
  data-theme-preference={theme}
  onclick={toggle}
  aria-label={nextActionLabel}
  title={nextActionLabel}
>
  <SiteIcon name={theme === "light" ? "sun" : theme === "dark" ? "moon" : "monitor"} size={18} />
</button>

<style>
  .theme-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 36px;
    min-height: 36px;
    padding: 0;
    border-radius: 50%;
    color: var(--color-secondary);
  }

  @media (hover: hover) and (pointer: fine) {
    .theme-toggle:hover {
      opacity: 1;
      color: var(--color-primary);
      background: var(--color-surface-hover);
    }
  }

  @media (pointer: coarse) {
    .theme-toggle {
      min-width: 40px;
      min-height: 40px;
    }
  }
</style>
