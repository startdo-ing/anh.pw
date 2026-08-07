<script lang="ts">
  import type { Messages } from "../lib/i18n"

  interface Block {
    id: string
    type: string
    slug: string
    title: string
    summary: string | null
    tagNames: string[]
    url: string
  }

  interface Props {
    onSelect: (block: Block) => void
    onClose: () => void
    messages: Messages
  }

  const { onSelect, onClose, messages }: Props = $props()

  let query = $state("")
  let results = $state<Block[]>([])
  let selectedIndex = $state(0)
  let inputEl = $state<HTMLInputElement | null>(null)

  let debounceTimer: ReturnType<typeof setTimeout> | undefined

  async function search(q: string) {
    if (!q.trim()) {
      results = []
      return
    }
    const response = await fetch(`/api/search.json?q=${encodeURIComponent(q)}`)
    const data = (await response.json()) as { results: Block[] }
    results = data.results
    selectedIndex = 0
  }

  function onInput(event: Event) {
    query = (event.target as HTMLInputElement).value
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => search(query), 200)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      onClose()
      return
    }
    if (event.key === "ArrowDown") {
      event.preventDefault()
      selectedIndex = Math.min(selectedIndex + 1, results.length - 1)
    }
    if (event.key === "ArrowUp") {
      event.preventDefault()
      selectedIndex = Math.max(selectedIndex - 1, 0)
    }
    if (event.key === "Enter" && results[selectedIndex]) {
      onSelect(results[selectedIndex])
    }
  }

  $effect(() => {
    inputEl?.focus()
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="spotlight-backdrop" onclick={onClose}>
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div
    class="spotlight-panel"
    role="dialog"
    aria-modal="true"
    aria-label={messages["search.label"]}
    onclick={(e) => e.stopPropagation()}
  >
    <label class="sr-only" for="spotlight-search">{messages["search.label"]}</label>
    <input
      bind:this={inputEl}
      id="spotlight-search"
      type="search"
      class="spotlight-input"
      placeholder={messages["search.placeholder"]}
      value={query}
      oninput={onInput}
      onkeydown={onKeyDown}
    />
    <ul class="spotlight-results">
      {#each results as result, i (result.id)}
        <li>
          <button
            type="button"
            class="spotlight-result"
            class:spotlight-result--active={i === selectedIndex}
            onclick={() => onSelect(result)}
          >
            <span class="spotlight-result__type">{result.type}</span>
            <strong>{result.title}</strong>
            {#if result.summary}
              <span class="spotlight-result__summary">{result.summary}</span>
            {/if}
          </button>
        </li>
      {/each}
      {#if query && results.length === 0}
        <li class="spotlight-empty">{messages["search.noResults"]}</li>
      {/if}
    </ul>
  </div>
</div>

<style>
  .spotlight-backdrop {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: color-mix(in srgb, var(--color-primary) 30%, transparent);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 15vh;
  }

  .spotlight-panel {
    width: min(560px, 90vw);
    background: var(--color-surface);
    border-radius: var(--rounded-lg);
    box-shadow: 0 16px 48px color-mix(in srgb, var(--color-primary) 20%, transparent);
    overflow: hidden;
  }

  .spotlight-input {
    width: 100%;
    border: none;
    border-bottom: 1px solid color-mix(in srgb, var(--color-secondary) 15%, transparent);
    border-radius: 0;
    padding: 16px 20px;
    font-size: 1rem;
  }

  .spotlight-results {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 320px;
    overflow-y: auto;
  }

  .spotlight-result {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    padding: 12px 20px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    font-family: inherit;
    color: var(--color-primary);
  }

  .spotlight-result:hover,
  .spotlight-result--active {
    background: color-mix(in srgb, var(--color-tertiary) 8%, transparent);
  }

  .spotlight-result__type {
    font-size: var(--font-size-label);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .spotlight-result__summary {
    font-size: 0.85rem;
    color: var(--color-secondary);
    margin-top: 2px;
  }

  .spotlight-empty {
    padding: 16px 20px;
    color: var(--color-secondary);
  }
</style>
