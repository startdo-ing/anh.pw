<script lang="ts">
  import { onMount } from "svelte"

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
</script>

<button
  type="button"
  data-variant="ghost"
  onclick={toggle}
  aria-label="Toggle {theme === 'light' ? 'dark' : 'light'} mode"
  title="Toggle theme"
  style="font-size:1rem; padding:6px 8px;"
>
  {#if theme === "light"}
    🌙
  {:else}
    ☀️
  {/if}
</button>
