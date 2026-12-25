<!-- Stroke icons for the Inbox and capture UI. 24×24 grid, currentColor. -->
<script lang="ts" module>
  export type InboxIconName =
    | "share"
    | "clipper"
    | "email"
    | "telegram"
    | "voice"
    | "photo"
    | "api"
    | "manual"
    | "search"
    | "check"
    | "trash"
    | "edit"
    | "sparkle"
    | "link"
    | "calendar"
    | "clock"
    | "user"
    | "tag"
    | "folder"
    | "task"
    | "stop"
    | "close"
    | "undo"
    | "open"
    | "inbox"
    | "plus"
</script>

<script lang="ts">
  interface Props {
    name: InboxIconName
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
>
  {#if name === "share"}
    <path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
  {:else if name === "clipper"}
    <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z" />
  {:else if name === "email"}
    <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" />
  {:else if name === "telegram"}
    <path d="M21 4 3 11l6 2.2L11.5 20 15 15l4 3z" /><path d="m9 13.2 6-4.7" />
  {:else if name === "voice"}
    <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0" /><path d="M12 17.5V21" />
  {:else if name === "photo"}
    <path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.4" />
  {:else if name === "api"}
    <path d="m8 8-4 4 4 4" /><path d="m16 8 4 4-4 4" /><path d="m13.5 5-3 14" />
  {:else if name === "manual"}
    <path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" />
  {:else if name === "search"}
    <circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" />
  {:else if name === "check"}
    <path d="M20 6 9 17l-5-5" />
  {:else if name === "trash"}
    <path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6.5 7 7.4 20h9.2L17.500 7" /><path d="M10 11v5M14 11v5" />
  {:else if name === "edit"}
    <path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 20h7" />
  {:else if name === "sparkle"}
    <path d="M12 3.5 13.8 9l5.7 1.9-5.700 1.9L12 18.500l-1.800-5.700L4.500 10.900 10.200 9z" /><path d="M19 16.500v4M17 18.500h4" />
  {:else if name === "link"}
    <path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1" /><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" />
  {:else if name === "calendar"}
    <rect x="3.500" y="5" width="17" height="15" rx="2" /><path d="M3.500 10h17M8 3v4M16 3v4" />
  {:else if name === "clock"}
    <circle cx="12" cy="12" r="8.500" /><path d="M12 7.500V12l3 2" />
  {:else if name === "user"}
    <circle cx="12" cy="8.500" r="3.700" /><path d="M5 20a7 7 0 0 1 14 0" />
  {:else if name === "tag"}
    <path d="M4 4h7l9 9-7 7-9-9z" /><circle cx="8.500" cy="8.500" r="1.300" />
  {:else if name === "folder"}
    <path d="M3.500 7a1 1 0 0 1 1-1h4.500l2 2.200h8.500a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />
  {:else if name === "task"}
    <rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8.500 12.200 2.500 2.500 4.500-5" />
  {:else if name === "stop"}
    <rect x="6.500" y="6.500" width="11" height="11" rx="2" />
  {:else if name === "close"}
    <path d="M6 6l12 12M18 6 6 18" />
  {:else if name === "undo"}
    <path d="M9 7 4.500 11.500 9 16" /><path d="M5 11.500h9a5 5 0 0 1 0 10h-2" />
  {:else if name === "open"}
    <path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  {:else if name === "inbox"}
    <path d="M3.500 13.500 6 5h12l2.500 8.500V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" /><path d="M3.500 13.500H8l1.200 2.500h5.600l1.200-2.500h4.500" />
  {:else if name === "plus"}
    <path d="M12 5v14M5 12h14" />
  {/if}
</svg>
