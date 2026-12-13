<script lang="ts">
  interface Props {
    full: boolean
    onclick: () => void
  }

  let { full, onclick }: Props = $props()
</script>

<button
  type="button"
  class="dialog-size-btn"
  title={full ? "Exit full page (restore size)" : "Full page"}
  aria-label={full ? "Exit full page" : "Full page"}
  aria-pressed={full}
  {onclick}
>
  {#if full}
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"></path>
    </svg>
  {:else}
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>
    </svg>
  {/if}
</button>

<style>
  .dialog-size-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-sizing: border-box;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 7px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
    color: var(--color-primary, #0f172a);
    cursor: pointer;
  }

  .dialog-size-btn svg {
    flex-shrink: 0;
    display: block;
  }

  .dialog-size-btn:hover {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 20%, transparent);
  }
</style>
