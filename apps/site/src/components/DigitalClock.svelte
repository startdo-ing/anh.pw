<script lang="ts">
  interface Props {
    value: string
  }

  const { value }: Props = $props()

  const SEGMENTS: Record<string, string> = {
    "0": "abcdef",
    "1": "bc",
    "2": "abged",
    "3": "abgcd",
    "4": "fgbc",
    "5": "afgcd",
    "6": "afgedc",
    "7": "abc",
    "8": "abcdefg",
    "9": "abcdfg",
  }

  const glyphs = $derived(value.split(""))
</script>

<div class="digital-clock" aria-hidden="true">
  {#each glyphs as glyph, index (`${index}-${glyph}`)}
    {#if glyph === ":"}
      <span class="digital-clock__colon">
        <i></i>
        <i></i>
      </span>
    {:else}
      <span class="digital-clock__digit" data-on={SEGMENTS[glyph] ?? ""}>
        <b data-seg="a"></b>
        <b data-seg="b"></b>
        <b data-seg="c"></b>
        <b data-seg="d"></b>
        <b data-seg="e"></b>
        <b data-seg="f"></b>
        <b data-seg="g"></b>
      </span>
    {/if}
  {/each}
</div>

<style>
  .digital-clock {
    display: flex;
    align-items: center;
    gap: clamp(0.18rem, 0.6vw, 0.38rem);
    color: var(--clock-ink, var(--color-primary, #1c1917));
  }

  .digital-clock__digit {
    position: relative;
    width: clamp(1.35rem, 3.4vw, 2.35rem);
    height: clamp(2.3rem, 6.2vw, 4.1rem);
  }

  .digital-clock__digit b {
    position: absolute;
    background: currentColor;
    opacity: 0.07;
    border-radius: 1px;
  }

  .digital-clock__digit[data-on*="a"] b[data-seg="a"],
  .digital-clock__digit[data-on*="b"] b[data-seg="b"],
  .digital-clock__digit[data-on*="c"] b[data-seg="c"],
  .digital-clock__digit[data-on*="d"] b[data-seg="d"],
  .digital-clock__digit[data-on*="e"] b[data-seg="e"],
  .digital-clock__digit[data-on*="f"] b[data-seg="f"],
  .digital-clock__digit[data-on*="g"] b[data-seg="g"] {
    opacity: 1;
  }

  .digital-clock__digit b[data-seg="a"],
  .digital-clock__digit b[data-seg="d"],
  .digital-clock__digit b[data-seg="g"] {
    left: 16%;
    width: 68%;
    height: 9%;
  }

  .digital-clock__digit b[data-seg="a"] {
    top: 0;
  }

  .digital-clock__digit b[data-seg="g"] {
    top: 45.5%;
  }

  .digital-clock__digit b[data-seg="d"] {
    bottom: 0;
  }

  .digital-clock__digit b[data-seg="b"],
  .digital-clock__digit b[data-seg="c"],
  .digital-clock__digit b[data-seg="e"],
  .digital-clock__digit b[data-seg="f"] {
    width: 11%;
    height: 38%;
  }

  .digital-clock__digit b[data-seg="f"],
  .digital-clock__digit b[data-seg="b"] {
    top: 8%;
  }

  .digital-clock__digit b[data-seg="e"],
  .digital-clock__digit b[data-seg="c"] {
    bottom: 8%;
  }

  .digital-clock__digit b[data-seg="f"],
  .digital-clock__digit b[data-seg="e"] {
    left: 0;
  }

  .digital-clock__digit b[data-seg="b"],
  .digital-clock__digit b[data-seg="c"] {
    right: 0;
  }

  .digital-clock__colon {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.55rem;
    width: 0.42rem;
    height: clamp(2.3rem, 6.2vw, 4.1rem);
  }

  .digital-clock__colon i {
    width: 0.38rem;
    height: 0.38rem;
    border-radius: 1px;
    background: currentColor;
  }
</style>
