<script lang="ts">
  import SiteIcon from "../SiteIcon.svelte"

  interface Props {
    label: string
  }

  const { label }: Props = $props()

  let visible = $state(false)
  let frame = 0

  function measure() {
    frame = 0
    visible = window.scrollY > window.innerHeight * 1.5
  }

  function onScroll() {
    if (frame) return
    frame = requestAnimationFrame(measure)
  }

  function toTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })
    // Keyboard users land back at the start of the page, not on a button that is about to hide.
    document.getElementById("main-content")?.focus({ preventScroll: true })
  }
</script>

<svelte:window onscroll={onScroll} />

<button
  type="button"
  class="to-top"
  data-visible={visible ? "true" : undefined}
  tabindex={visible ? 0 : -1}
  aria-hidden={visible ? undefined : "true"}
  aria-label={label}
  title={label}
  onclick={toTop}
>
  <SiteIcon name="arrow-up" size={18} />
</button>

<style>
  .to-top {
    position: fixed;
    right: max(20px, env(safe-area-inset-right, 0px));
    bottom: max(20px, env(safe-area-inset-bottom, 0px));
    z-index: 40;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border-radius: 50%;
    background: var(--color-primary);
    color: var(--color-on-primary);
    box-shadow: var(--shadow-card-hover);
    opacity: 0;
    visibility: hidden;
    transform: translateY(8px);
    transition:
      opacity 180ms var(--ease-out),
      transform 180ms var(--ease-out),
      visibility 0s linear 180ms;
  }

  .to-top[data-visible="true"] {
    opacity: 1;
    visibility: visible;
    transform: translateY(0);
    transition:
      opacity 180ms var(--ease-out),
      transform 180ms var(--ease-out),
      visibility 0s;
  }

  .to-top[data-visible="true"]:active {
    transform: scale(0.94);
  }

  @media (prefers-reduced-motion: reduce) {
    .to-top,
    .to-top[data-visible="true"] {
      transform: none;
      transition:
        opacity 120ms ease,
        visibility 0s;
    }
  }
</style>
