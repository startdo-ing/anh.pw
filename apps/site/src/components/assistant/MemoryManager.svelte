<!--
  What the assistant remembers (settings → AI & privacy): list, add, reword,
  switch off, remove. Every change is saved at once through
  /api/notes/assistant/memories; it does not wait for the section's Save bar.
-->
<script lang="ts">
  import { onMount, tick } from "svelte"
  import { assistantApi } from "../../lib/assistant/api"
  import { ASSISTANT_LIMITS, type MemoryDto } from "../../lib/assistant/types"
  import type { Messages } from "../../lib/i18n"
  import AssistantIcon from "./AssistantIcon.svelte"

  interface Props {
    messages: Messages
    /** `settings.ai.memoryEnabled` as it is saved. */
    memoryEnabled: boolean
  }

  const { messages, memoryEnabled }: Props = $props()

  let memories = $state.raw<MemoryDto[]>([])
  let loadState = $state<"loading" | "ready" | "error">("loading")
  let limit = $state<number>(ASSISTANT_LIMITS.maxMemories)
  let newText = $state("")
  let adding = $state(false)
  let addError = $state("")
  let editingId = $state<string | null>(null)
  let editText = $state("")
  let editError = $state("")
  let busyId = $state<string | null>(null)
  let editEl = $state<HTMLTextAreaElement | null>(null)

  const catalogue = $derived(messages as unknown as Record<string, string | undefined>)

  function errorText(code: string | undefined): string {
    return (
      catalogue[`assistant.memory.error.${code ?? "failed"}`] ??
      messages["assistant.memory.error.failed"]
    )
  }

  async function load() {
    loadState = "loading"
    const result = await assistantApi.listMemories()
    if (result.ok) {
      memories = result.memories
      limit = result.limit
      loadState = "ready"
    } else {
      loadState = "error"
    }
  }

  onMount(() => void load())

  async function add() {
    const text = newText.trim()
    if (!text || adding) return
    adding = true
    addError = ""
    const result = await assistantApi.createMemory(text)
    adding = false
    if (result.ok) {
      memories = [...memories, result.memory]
      newText = ""
    } else {
      addError = errorText(result.code)
    }
  }

  async function startEdit(memory: MemoryDto) {
    editingId = memory.id
    editText = memory.text
    editError = ""
    await tick()
    editEl?.focus()
  }

  async function saveEdit(memory: MemoryDto) {
    const text = editText.trim()
    if (busyId) return
    if (!text) {
      editError = errorText("invalid")
      return
    }
    if (text === memory.text) {
      editingId = null
      return
    }
    busyId = memory.id
    const result = await assistantApi.updateMemory(memory.id, { text })
    busyId = null
    if (result.ok) {
      memories = memories.map((entry) => (entry.id === memory.id ? result.memory : entry))
      editingId = null
    } else {
      editError = errorText(result.code)
    }
  }

  async function toggle(memory: MemoryDto, enabled: boolean) {
    if (busyId) return
    busyId = memory.id
    const result = await assistantApi.updateMemory(memory.id, { enabled })
    busyId = null
    if (result.ok) {
      memories = memories.map((entry) => (entry.id === memory.id ? result.memory : entry))
    } else {
      // Put the switch back where it was.
      memories = [...memories]
    }
  }

  async function remove(memory: MemoryDto) {
    if (busyId) return
    busyId = memory.id
    const result = await assistantApi.deleteMemory(memory.id)
    busyId = null
    if (result.ok || result.status === 404) {
      memories = memories.filter((entry) => entry.id !== memory.id)
      if (editingId === memory.id) editingId = null
    }
  }

  function onAddKeydown(event: KeyboardEvent) {
    // The section is one form: Enter here adds a memory instead of saving the section.
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void add()
  }

  function onEditKeydown(event: KeyboardEvent, memory: MemoryDto) {
    if (event.key === "Escape") {
      event.stopPropagation()
      editingId = null
    } else if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      void saveEdit(memory)
    }
  }
</script>

<div class="settings-card memory" data-memory-manager>
  <div class="memory__head">
    <div class="memory__heading">
      <h3>{messages["assistant.memory.title"]}</h3>
      {#if loadState === "ready"}
        <span class="memory__count">
          {messages["assistant.memory.counter"]
            .replace("{count}", String(memories.length))
            .replace("{max}", String(limit))}
        </span>
      {/if}
    </div>
    <p class="settings-inline-note">{messages["assistant.memory.desc"]}</p>
    {#if !memoryEnabled}
      <p class="memory__off">{messages["assistant.memory.off"]}</p>
    {/if}
  </div>

  {#if loadState === "loading"}
    <p class="memory__state" role="status">{messages["assistant.memory.loading"]}</p>
  {:else if loadState === "error"}
    <div class="memory__state" role="alert">
      <p>{messages["assistant.memory.loadFailed"]}</p>
      <button type="button" class="settings-btn" onclick={() => void load()}>
        {messages["assistant.retry"]}
      </button>
    </div>
  {:else}
    {#if memories.length === 0}
      <p class="memory__state">{messages["assistant.memory.empty"]}</p>
    {:else}
      <ul class="memory__list">
        {#each memories as memory (memory.id)}
          <li class="memory__item" data-memory-id={memory.id} data-enabled={memory.enabled}>
            {#if editingId === memory.id}
              <div class="memory__edit">
                <textarea
                  bind:this={editEl}
                  bind:value={editText}
                  class="memory__textarea"
                  rows="2"
                  maxlength={ASSISTANT_LIMITS.maxMemoryChars}
                  aria-label={messages["assistant.memory.editLabel"]}
                  onkeydown={(event) => onEditKeydown(event, memory)}
                ></textarea>
                {#if editError}<p class="memory__error" role="alert">{editError}</p>{/if}
                <div class="memory__row-actions">
                  <button
                    type="button"
                    class="settings-btn settings-btn--primary"
                    disabled={busyId !== null}
                    onclick={() => void saveEdit(memory)}
                  >
                    {messages["assistant.save"]}
                  </button>
                  <button type="button" class="settings-btn" onclick={() => (editingId = null)}>
                    {messages["assistant.cancel"]}
                  </button>
                </div>
              </div>
            {:else}
              <label class="memory__use" title={messages["assistant.memory.use"]}>
                <input
                  type="checkbox"
                  checked={memory.enabled}
                  disabled={busyId !== null}
                  aria-label="{messages['assistant.memory.use']}: {memory.text}"
                  onchange={(event) => void toggle(memory, event.currentTarget.checked)}
                />
              </label>
              <div class="memory__text">
                <p>{memory.text}</p>
                {#if memory.sourceConversationId}
                  <a
                    class="memory__source"
                    href="/notes?view=assistant&m_c={memory.sourceConversationId}"
                  >
                    {messages["assistant.memory.fromConversation"]}
                  </a>
                {/if}
              </div>
              <div class="memory__row-actions">
                <button
                  type="button"
                  class="memory__icon-btn"
                  data-action="edit-memory"
                  aria-label="{messages['assistant.memory.edit']}: {memory.text}"
                  title={messages["assistant.memory.edit"]}
                  onclick={() => void startEdit(memory)}
                >
                  <AssistantIcon name="pencil" size={16} />
                </button>
                <button
                  type="button"
                  class="memory__icon-btn"
                  data-action="delete-memory"
                  aria-label="{messages['assistant.memory.delete']}: {memory.text}"
                  title={messages["assistant.memory.delete"]}
                  disabled={busyId !== null}
                  onclick={() => void remove(memory)}
                >
                  <AssistantIcon name="trash" size={16} />
                </button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    <div class="memory__add">
      <label class="memory__add-label" for="assistant-memory-new">
        {messages["assistant.memory.addLabel"]}
      </label>
      <div class="memory__add-row">
        <input
          id="assistant-memory-new"
          class="memory__input"
          type="text"
          bind:value={newText}
          maxlength={ASSISTANT_LIMITS.maxMemoryChars}
          placeholder={messages["assistant.memory.addPlaceholder"]}
          autocomplete="off"
          onkeydown={onAddKeydown}
        />
        <button
          type="button"
          class="settings-btn"
          data-action="add-memory"
          disabled={adding || newText.trim().length === 0}
          onclick={() => void add()}
        >
          <AssistantIcon name="plus" size={15} />
          {messages["assistant.memory.add"]}
        </button>
      </div>
      {#if addError}<p class="memory__error" role="alert">{addError}</p>{/if}
    </div>
  {/if}
</div>

<style>
  .memory__head {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0.85rem 1rem;
  }

  .memory__heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .memory__heading h3 {
    margin: 0;
    font-size: 0.92rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .memory__count {
    font-size: 0.78rem;
    color: var(--color-secondary);
    font-variant-numeric: tabular-nums;
  }

  .memory__off {
    margin: 0.2rem 0 0;
    padding: 0.45rem 0.65rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.82rem;
    line-height: 1.45;
  }

  .memory__state {
    margin: 0;
    padding: 1.1rem 1rem;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .memory__state p {
    margin: 0 0 0.5rem;
  }

  .memory__list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .memory__item {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    padding: 0.55rem 0.6rem 0.55rem 1rem;
    border-top: 1px solid var(--color-border);
  }

  .memory__item:first-child {
    border-top: 0;
  }

  .memory__use {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 40px;
    flex-shrink: 0;
    cursor: pointer;
  }

  .memory__use input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--color-tertiary);
    cursor: pointer;
  }

  .memory__text {
    flex: 1;
    min-width: 0;
    padding: 0.55rem 0;
  }

  .memory__text p {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.45;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .memory__item[data-enabled="false"] .memory__text p {
    color: var(--color-secondary);
  }

  .memory__source {
    font-size: 0.76rem;
    color: var(--color-secondary);
    text-underline-offset: 2px;
  }

  .memory__row-actions {
    display: flex;
    gap: 0.15rem;
    flex-shrink: 0;
  }

  .memory__icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .memory__icon-btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .memory__icon-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .memory__edit {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.25rem 0.4rem 0.25rem 0;
  }

  .memory__edit .memory__row-actions {
    gap: 0.4rem;
  }

  .memory__textarea,
  .memory__input {
    width: 100%;
    min-width: 0;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 1rem;
    line-height: 1.45;
    box-sizing: border-box;
  }

  .memory__input {
    flex: 1;
    height: 40px;
    padding-top: 0;
    padding-bottom: 0;
  }

  .memory__textarea {
    resize: vertical;
  }

  .memory__add {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.85rem 1rem;
    border-top: 1px solid var(--color-border);
  }

  .memory__add-label {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .memory__add-row {
    display: flex;
    gap: 0.5rem;
  }

  .memory__error {
    margin: 0;
    font-size: 0.82rem;
    color: var(--color-accent-rose);
  }

  .memory__icon-btn:focus-visible,
  .memory__textarea:focus-visible,
  .memory__input:focus-visible,
  .memory__use input:focus-visible,
  .memory__source:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @media (max-width: 520px) {
    .memory__add-row {
      flex-direction: column;
    }
  }
</style>
