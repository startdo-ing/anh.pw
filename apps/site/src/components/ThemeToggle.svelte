<script lang="ts">
  import { onMount } from "svelte"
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
  data-variant="ghost"
  data-theme-toggle
  data-theme-preference={theme}
  onclick={toggle}
  aria-label={nextActionLabel}
  title={nextActionLabel}
  style="font-size:1rem; padding:6px 8px;"
>
  {#if theme === "light"}
    ☀️
  {:else if theme === "dark"}
    🌙
  {:else}
    🖥️
  {/if}
</button>
