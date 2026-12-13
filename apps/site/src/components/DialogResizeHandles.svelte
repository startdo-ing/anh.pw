<script lang="ts">
  interface Props {
    full: boolean
    onResizeStart: (e: PointerEvent, axis: "x" | "y" | "xy") => void
    onResetSize: () => void
  }

  let { full, onResizeStart, onResetSize }: Props = $props()
</script>

{#if !full}
  <div
    class="dialog-resize-handle"
    data-axis="x"
    role="separator"
    aria-orientation="vertical"
    aria-label="Resize dialog width"
    onpointerdown={(e) => onResizeStart(e, "x")}
    ondblclick={onResetSize}
  ></div>
  <div
    class="dialog-resize-handle"
    data-axis="y"
    role="separator"
    aria-orientation="horizontal"
    aria-label="Resize dialog height"
    onpointerdown={(e) => onResizeStart(e, "y")}
    ondblclick={onResetSize}
  ></div>
  <div
    class="dialog-resize-handle"
    data-axis="xy"
    role="separator"
    aria-label="Resize dialog"
    onpointerdown={(e) => onResizeStart(e, "xy")}
    ondblclick={onResetSize}
  ></div>
{/if}

<style>
  .dialog-resize-handle {
    position: absolute;
    z-index: 5;
    touch-action: none;
  }

  .dialog-resize-handle[data-axis="x"] {
    top: 0;
    right: 0;
    bottom: 14px;
    width: 6px;
    cursor: ew-resize;
  }

  .dialog-resize-handle[data-axis="y"] {
    left: 0;
    right: 14px;
    bottom: 0;
    height: 6px;
    cursor: ns-resize;
  }

  .dialog-resize-handle[data-axis="xy"] {
    right: 0;
    bottom: 0;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    background: linear-gradient(
      135deg,
      transparent 50%,
      rgba(127, 127, 127, 0.55) 50% 58%,
      transparent 58% 72%,
      rgba(127, 127, 127, 0.55) 72% 80%,
      transparent 80%
    );
  }

  .dialog-resize-handle:hover:not([data-axis="xy"]) {
    background: color-mix(in srgb, #0284c7 35%, transparent);
  }
</style>
