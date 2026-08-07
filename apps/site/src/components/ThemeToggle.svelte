<script lang="ts">
  import { onMount } from "svelte"
  import type { Messages } from "../lib/i18n"

  interface Props {
    messages: Messages
  }

  const { messages }: Props = $props()

  let theme = $state<"light" | "dark">("light")

  onMount(() => {
    const saved = localStorage.getItem("theme")
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches
    theme =
      saved === "light" || saved === "dark"
        ? saved
        : prefersDark
          ? "dark"
          : "light"
    document.documentElement.setAttribute("data-theme", theme)
  })

  function toggle() {
    theme = theme === "light" ? "dark" : "light"
    document.documentElement.setAttribute("data-theme", theme)
    localStorage.setItem("theme", theme)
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
