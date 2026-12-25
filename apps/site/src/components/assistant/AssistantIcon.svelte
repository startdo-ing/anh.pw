<!-- Inline stroke icons for the assistant view. Decorative: always aria-hidden. -->
<script lang="ts" module>
  const PATHS = {
    plus: ["M12 5v14", "M5 12h14"],
    send: ["M12 19V5", "m6 11 6-6 6 6"],
    stop: ["M7 7h10v10H7z"],
    trash: ["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 12h10l1-12", "M9 7V4h6v3"],
    pencil: ["M4 20h4L19 9l-4-4L4 16v4z", "m13.5 6.5 4 4"],
    check: ["m5 12.5 4.5 4.5L19 7.5"],
    x: ["M6 6l12 12", "M18 6 6 18"],
    undo: ["M9 14 4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
    list: ["M4 6h16", "M4 12h16", "M4 18h10"],
    note: ["M6 3h9l4 4v14H6z", "M14 3v5h5", "M9 13h7", "M9 17h5"],
    event: ["M4 6h16v14H4z", "M4 10h16", "M8 3v4", "M16 3v4"],
    person: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 20a8 8 0 0 1 16 0"],
    goal: [
      "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
      "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
      "M12 12h.01",
    ],
    journal: ["M6 4h12v16H6z", "M9 4v16", "M12 9h3", "M12 13h3"],
    spark: ["M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"],
    sliders: ["M4 7h10", "M18 7h2", "M4 17h4", "M12 17h8", "M16 5v4", "M10 15v4"],
    lock: ["M6 11h12v9H6z", "M9 11V8a3 3 0 0 1 6 0v3"],
    alert: ["M12 4 3 19h18z", "M12 10v4", "M12 17h.01"],
    arrow: ["M5 12h14", "m13 6 6 6-6 6"],
    memory: ["M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"],
  } as const

  export type AssistantIconName = keyof typeof PATHS
</script>

<script lang="ts">
  interface Props {
    name: AssistantIconName
    size?: number
  }

  const { name, size = 16 }: Props = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
  style="flex-shrink: 0"
>
  {#each PATHS[name] as d (d)}
    <path {d} />
  {/each}
</svg>
