<!-- Built-in habit icons: inline stroke SVG, chosen by key. "" draws the default mark. -->
<script lang="ts">
  import type { HabitIconKey } from "../../lib/habits/habits"

  interface Props {
    icon: HabitIconKey
    size?: number
  }

  const { icon, size = 18 }: Props = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if icon === "run"}
    <circle cx="14.5" cy="4.5" r="1.8" />
    <path d="m6 21 3.5-5 3 2V22" />
    <path d="m8.5 10.5 3.5-2.5 3 3.5 3.5 1" />
    <path d="M12 8 9.5 16" />
  {:else if icon === "strength"}
    <path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11" />
  {:else if icon === "walk"}
    <path d="M4 16.5c2.5 0 3.5-2 3.5-4.5S6.5 5 9 5s3 2 3 4.5-1 3.500-1 5.500 1.500 3 3.500 3H19a2 2 0 0 0 0-4h-2.500" />
    <path d="M4 20h16" />
  {:else if icon === "water"}
    <path d="M12 3s6 6.200 6 11a6 6 0 0 1-12 0c0-4.800 6-11 6-11z" />
  {:else if icon === "sleep"}
    <path d="M20.500 14.500A8.500 8.500 0 0 1 9.500 3.500a8.500 8.500 0 1 0 11 11z" />
  {:else if icon === "mind"}
    <circle cx="12" cy="5" r="2" />
    <path d="M5 19c1.500-1 3.500-1.500 7-1.500s5.500.500 7 1.500" />
    <path d="M12 9v5M7 13.500c2-.500 3.500-2 5-4.500 1.500 2.500 3 4 5 4.500" />
  {:else if icon === "read"}
    <path d="M12 6.500C10.500 5 8 4.500 4 4.500v13c4 0 6.500.500 8 2 1.500-1.500 4-2 8-2v-13c-4 0-6.500.500-8 2z" />
    <path d="M12 6.500v13" />
  {:else if icon === "write"}
    <path d="M4 20h4L19.500 8.500a2.120 2.120 0 0 0-3-3L5 17z" />
    <path d="m14.500 7.500 3 3" />
  {:else if icon === "code"}
    <path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14" />
  {:else if icon === "music"}
    <path d="M9 18V5.500l11-2V16" />
    <circle cx="6.500" cy="18" r="2.500" />
    <circle cx="17.500" cy="16" r="2.500" />
  {:else if icon === "food"}
    <path d="M12 7c-1.500-2-5-2-6.500.500S4 14 6 17.500s4.500 3.500 6 2c1.500 1.500 4 1.500 6-2s2-7.500.500-10S13.500 5 12 7z" />
    <path d="M12 7c0-2 1-3.500 3-4" />
  {:else if icon === "heart"}
    <path d="M12 20.500s-7.500-4.500-9-9.500C2 7.500 4.500 4.500 7.500 4.500c2 0 3.500 1 4.500 2.500 1-1.500 2.500-2.500 4.500-2.500 3 0 5.500 3 4.500 6.500-1.500 5-9 9.500-9 9.500z" />
  {:else if icon === "leaf"}
    <path d="M5 19c0-9 5-14 15-14 0 10-5 15-14 14" />
    <path d="M5 19c3-5 6-7.500 10-9" />
  {:else if icon === "home"}
    <path d="m3 11 9-7.500 9 7.500" />
    <path d="M5.500 9.500V20h13V9.500" />
    <path d="M10 20v-5.500h4V20" />
  {:else if icon === "language"}
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.500 2.500 3.500 5.500 3.500 9s-1 6.500-3.500 9c-2.500-2.500-3.500-5.500-3.500-9s1-6.500 3.500-9z" />
  {:else}
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.500 2.800 2.800L16 9.800" />
  {/if}
</svg>
