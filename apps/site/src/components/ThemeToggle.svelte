<script lang="ts">
  import { onMount } from "svelte"
  import type { Messages } from "../lib/i18n"
  import {
    applyTheme,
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

    const onThemeChange = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail
      if (next === "light" || next === "dark") theme = next
    }

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange)
  })

  function toggle(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    toggleTheme(event.currentTarget)
  }

  const ariaLabel = $derived(
    `${messages["theme.toggle"]} — ${theme === "light" ? messages["theme.dark"] : messages["theme.light"]}`,
  )
</script>

<button
  type="button"
  data-variant="ghost"
  onclick={toggle}
  aria-label={ariaLabel}
  title={messages["theme.toggle"]}
  style="font-size:1rem; padding:6px 8px;"
>
  {#if theme === "light"}
    🌙
  {:else}
    ☀️
  {/if}
</button>
