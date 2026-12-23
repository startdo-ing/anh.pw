<script lang="ts">
  interface Props {
    hour: number
    minute: number
    second: number
  }

  const { hour, minute, second }: Props = $props()

  const hourAngle = $derived(((hour % 12) + minute / 60) * 30)
  const minuteAngle = $derived((minute + second / 60) * 6)
  const secondAngle = $derived(second * 6)

  const ticks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
</script>

<svg class="analog-clock" viewBox="0 0 120 120" aria-hidden="true">
  <circle class="analog-clock__face" cx="60" cy="60" r="54" />
  <circle class="analog-clock__rim" cx="60" cy="60" r="54" />
  {#each ticks as tick (tick)}
    <line
      class={["analog-clock__tick", { major: tick % 3 === 0 }]}
      x1="60"
      y1={tick % 3 === 0 ? 12 : 14}
      x2="60"
      y2={tick % 3 === 0 ? 20 : 18}
      transform="rotate({tick * 30} 60 60)"
    />
  {/each}
  <line
    class="analog-clock__hand analog-clock__hand--hour"
    x1="60"
    y1="60"
    x2="60"
    y2="34"
    transform="rotate({hourAngle} 60 60)"
  />
  <line
    class="analog-clock__hand analog-clock__hand--minute"
    x1="60"
    y1="62"
    x2="60"
    y2="24"
    transform="rotate({minuteAngle} 60 60)"
  />
  <line
    class="analog-clock__hand analog-clock__hand--second"
    x1="60"
    y1="66"
    x2="60"
    y2="20"
    transform="rotate({secondAngle} 60 60)"
  />
  <circle class="analog-clock__hub" cx="60" cy="60" r="3.2" />
</svg>

<style>
  .analog-clock {
    display: block;
    width: clamp(132px, 28vh, 220px);
    height: clamp(132px, 28vh, 220px);
  }

  .analog-clock__face {
    fill: #241f1b;
  }

  .analog-clock__rim {
    fill: none;
    stroke: color-mix(in srgb, #f3d7b0 55%, transparent);
    stroke-width: 1.6;
  }

  .analog-clock__tick {
    stroke: color-mix(in srgb, #f3d7b0 45%, transparent);
    stroke-width: 1.2;
    stroke-linecap: round;
  }

  .analog-clock__tick.major {
    stroke: #f3d7b0;
    stroke-width: 2;
  }

  .analog-clock__hand {
    stroke-linecap: round;
  }

  .analog-clock__hand--hour {
    stroke: #f5f2eb;
    stroke-width: 3.4;
  }

  .analog-clock__hand--minute {
    stroke: #f3d7b0;
    stroke-width: 2.2;
  }

  .analog-clock__hand--second {
    stroke: #c84b31;
    stroke-width: 1.3;
  }

  .analog-clock__hub {
    fill: #c84b31;
  }

  @media (max-width: 820px) {
    .analog-clock {
      width: 108px;
      height: 108px;
    }
  }
</style>
