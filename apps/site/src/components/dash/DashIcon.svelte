<script lang="ts">
  import { DASH_ICONS, type DashIconName } from "../../lib/dash/icons"

  interface Props {
    name: DashIconName
    size?: number
    /** Stroke width on the 24px grid. Keep between 1.5 and 1.75. */
    stroke?: number
    class?: string
    /** Accessible name. Omit for decorative icons (the default). */
    label?: string
  }

  const { name, size = 16, stroke = 1.6, class: className = "", label }: Props = $props()
</script>

<svg
  class={`dash-icon ${className}`.trim()}
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : "true"}
  focusable="false"
>
  {@html DASH_ICONS[name]}
</svg>

<style>
  .dash-icon {
    display: inline-block;
    flex-shrink: 0;
    vertical-align: -0.16em;
  }
</style>
