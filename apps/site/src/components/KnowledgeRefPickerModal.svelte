<script lang="ts">
  import {
    formatKnowledgeRefToken,
    getMemoMaturityInfo,
    type KnowledgeEntityType,
    type MemoMaturity,
  } from "../lib/knowledge/refs"

  export interface KnowledgePickerItem {
    type: KnowledgeEntityType
    id: string
    title: string
    description: string
    slug: string | null
    contentType: string | null
    maturity: MemoMaturity | null
    visibility: string | null
    status: string | null
  }

  interface Props {
    open: boolean
    excludeId?: string
    mode?: "insert" | "replace"
    onSelect: (token: string, item: KnowledgePickerItem) => void
    onClose: () => void
  }

  const { open, excludeId, mode = "insert", onSelect, onClose }: Props = $props()

  let query = $state("")
  let items = $state.raw<KnowledgePickerItem[]>([])
  let loading = $state(false)
  let activeIndex = $state(0)
  let inputEl = $state<HTMLInputElement | null>(null)
  let listEl = $state<HTMLDivElement | null>(null)
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let searchRequestId = 0
  let activeAbortController: AbortController | null = null
  let previousFocusEl: HTMLElement | null = null

  const activeOptionId = $derived(
    items[activeIndex] ? `kg-picker-opt-${activeIndex}` : undefined,
  )

  async function runSearch(q: string) {
    activeAbortController?.abort()
    const controller = new AbortController()
    activeAbortController = controller
    const reqId = ++searchRequestId
    loading = true

    try {
      const params = new URLSearchParams({ q, limit: "14" })
      if (excludeId) params.set("excludeId", excludeId)
      const res = await fetch(`/api/knowledge/search.json?${params.toString()}`, {
        signal: controller.signal,
      })
      if (reqId !== searchRequestId) return
      if (!res.ok) {
        items = []
        return
      }
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        items?: KnowledgePickerItem[]
      } | null
      if (reqId !== searchRequestId) return
      items = data?.ok && Array.isArray(data.items) ? data.items : []
      activeIndex = 0
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (reqId === searchRequestId) items = []
    } finally {
      if (reqId === searchRequestId) {
        loading = false
        if (activeAbortController === controller) activeAbortController = null
      }
    }
  }

  $effect(() => {
    if (!open) return
    if (typeof document !== "undefined") {
      previousFocusEl = document.activeElement as HTMLElement | null
    }
    query = ""
    activeIndex = 0
    void runSearch("")
    const frame = requestAnimationFrame(() => {
      inputEl?.focus()
    })

    return () => {
      cancelAnimationFrame(frame)
      if (debounceTimer) {
        clearTimeout(debounceTimer)
        debounceTimer = undefined
      }
      activeAbortController?.abort()
      activeAbortController = null
      searchRequestId += 1
      if (previousFocusEl && previousFocusEl.isConnected) {
        previousFocusEl.focus()
      }
      previousFocusEl = null
    }
  })

  function handleQueryInput(value: string) {
    query = value
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      void runSearch(value)
    }, 150)
  }

  function pickItem(item: KnowledgePickerItem) {
    const token = formatKnowledgeRefToken(item.type, item.id, { metaTitle: item.title })
    onSelect(token, item)
    onClose()
  }

  function scrollActiveIntoView(index: number) {
    const el = listEl?.querySelector<HTMLElement>(`#kg-picker-opt-${index}`)
    el?.scrollIntoView({ block: "nearest" })
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (!open) return
    if (e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      if (items.length > 0) {
        activeIndex = (activeIndex + 1) % items.length
        scrollActiveIntoView(activeIndex)
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      if (items.length > 0) {
        activeIndex = (activeIndex - 1 + items.length) % items.length
        scrollActiveIntoView(activeIndex)
      }
    } else if (e.key === "Enter") {
      const chosen = items[activeIndex]
      if (chosen) {
        e.preventDefault()
        pickItem(chosen)
      }
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }}
/>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="kg-picker-backdrop" onclick={onClose}>
    <div
      class="kg-picker"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "replace"
        ? "Replace reference with another note or article"
        : "Insert reference to note or article"}
      onclick={(e) => e.stopPropagation()}
      onkeydown={handleKeyDown}
    >
      <div class="kg-picker__search">
        <span class="kg-picker__prompt" aria-hidden="true">[[</span>
        <input
          bind:this={inputEl}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="kg-picker-listbox"
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          class="kg-picker__input"
          placeholder={mode === "replace"
            ? "Search notes or articles to replace link…"
            : "Search notes or articles to link…"}
          value={query}
          oninput={(e) => handleQueryInput((e.currentTarget as HTMLInputElement).value)}
        />
        <button type="button" class="kg-picker__close" onclick={onClose} aria-label="Close picker">
          ✕
        </button>
      </div>

      <div id="kg-picker-listbox" class="kg-picker__list" role="listbox" bind:this={listEl}>
        {#if loading && items.length === 0}
          <div class="kg-picker__empty" role="status">Searching…</div>
        {:else if items.length === 0}
          <div class="kg-picker__empty">No matching notes or articles found.</div>
        {:else}
          {#each items as item, idx (`${item.type}:${item.id}`)}
            {@const mat = item.type === "memo" ? getMemoMaturityInfo(item.maturity) : null}
            <button
              id={`kg-picker-opt-${idx}`}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              class={["kg-picker__item", idx === activeIndex && "is-active"]}
              onmouseenter={() => (activeIndex = idx)}
              onclick={() => pickItem(item)}
            >
              <div class="kg-picker__item-top">
                <span class="kg-picker__item-title">
                  {#if mat}
                    <span aria-hidden="true">{mat.icon}</span>
                  {:else}
                    <span aria-hidden="true">📰</span>
                  {/if}
                  <span class="kg-picker__item-title-text">{item.title}</span>
                </span>
                <span class="kg-picker__item-badge">
                  {item.type === "memo"
                    ? `${item.visibility ?? "private"} note`
                    : `${item.status ?? "draft"} ${item.contentType ?? "article"}`}
                </span>
              </div>
              {#if item.description}
                <div class="kg-picker__item-desc">{item.description}</div>
              {/if}
            </button>
          {/each}
        {/if}
      </div>

      <footer class="kg-picker__footer">
        <span>Stable ID link with title reference — live title auto-syncs on publish</span>
        <span>↑↓ navigate · ↵ {mode === "replace" ? "replace" : "insert"} · Esc close</span>
      </footer>
    </div>
  </div>
{/if}

<style>
  .kg-picker-backdrop {
    position: fixed;
    inset: 0;
    z-index: 1400;
    background: var(--ui-overlay, rgba(25, 25, 24, 0.42));
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: min(14vh, 110px);
  }

  .kg-picker {
    width: min(560px, 92vw);
    background: var(--color-surface);
    color: var(--color-primary);
    border: 1px solid var(--color-border);
    border-radius: 12px;
    box-shadow: var(--shadow-modal, 0 20px 50px rgba(25, 25, 24, 0.22));
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .kg-picker__search {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--color-border);
  }

  .kg-picker__prompt {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--color-tertiary);
  }

  .kg-picker__input {
    flex: 1;
    border: none;
    outline: none;
    padding: 4px 0;
    background: transparent;
    font-size: 0.95rem;
    color: var(--color-primary);
  }

  .kg-picker__close {
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    padding: 4px 6px;
    border-radius: 6px;
  }

  .kg-picker__close:hover {
    background: var(--color-neutral);
  }

  .kg-picker__list {
    max-height: 340px;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .kg-picker__empty {
    padding: 28px 14px;
    text-align: center;
    font-size: 0.86rem;
    color: var(--color-secondary);
  }

  .kg-picker__item {
    width: 100%;
    text-align: left;
    border: none;
    background: transparent;
    padding: 9px 10px;
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    white-space: normal;
    gap: 3px;
    color: var(--color-primary);
  }

  .kg-picker__item.is-active {
    background: var(--color-neutral);
  }

  .kg-picker__item-top {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .kg-picker__item-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.88rem;
    font-weight: 600;
    min-width: 0;
    flex: 1;
  }

  .kg-picker__item-title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .kg-picker__item-badge {
    font-size: 0.7rem;
    color: var(--color-secondary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    padding: 1px 6px;
    border-radius: 999px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .kg-picker__item-desc {
    width: 100%;
    font-size: 0.78rem;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .kg-picker__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 14px;
    border-top: 1px solid var(--color-border);
    background: var(--color-neutral);
    font-size: 0.7rem;
    color: var(--color-secondary);
  }
</style>
