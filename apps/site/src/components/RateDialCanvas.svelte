<script lang="ts">
  import type { Attachment } from "svelte/attachments"
  import { paintRateDial } from "../lib/deepseek/rateDial"
  import type {
    DeepSeekPriceWindow,
    DeepSeekRateKind,
    ZonedDateTimeParts,
  } from "../lib/deepseek/pricingSchedule"

  interface Props {
    vietnam: ZonedDateTimeParts
    windows: DeepSeekPriceWindow[]
    kind: DeepSeekRateKind
    size?: number
  }

  const { vietnam, windows, kind, size = 32 }: Props = $props()

  const paint: Attachment<HTMLCanvasElement> = (canvas) => {
    paintRateDial(canvas, { vietnam, windows, kind, size })
  }
</script>

<canvas
  class="rate-dial"
  width={size}
  height={size}
  style:width="{size}px"
  style:height="{size}px"
  aria-hidden="true"
  {@attach paint}
></canvas>

<style>
  .rate-dial {
    display: block;
    flex-shrink: 0;
  }
</style>
