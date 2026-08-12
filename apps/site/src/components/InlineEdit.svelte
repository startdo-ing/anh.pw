<script lang="ts">
  import { tick } from "svelte"
  import type { Attachment } from "svelte/attachments"

  interface Props {
    value: string
    action: string
    name: string
    fields?: Record<string, string>
    display?: string
    prefix?: string
    placeholder?: string
    required?: boolean
    emptyLabel?: string
    mono?: boolean
    ariaLabel?: string
    class?: string
  }

  const {
    value,
    action,
    name,
    fields = {},
    display,
    prefix,
    placeholder,
    required = false,
    emptyLabel = "—",
    mono = false,
    ariaLabel,
    class: className = "",
  }: Props = $props()

  let editing = $state(false)
  let draft = $state("")
  let ignoreBlur = false
  let inputEl: HTMLInputElement | null = null
  let formEl: HTMLFormElement | null = null

  const viewLabel = $derived(
    !value ? emptyLabel : display !== undefined ? display : `${prefix ?? ""}${value}`,
  )
  const editAria = $derived(ariaLabel ?? "Edit")
  const fieldEntries = $derived(Object.entries(fields))

  const bindForm: Attachment<HTMLFormElement> = (node) => {
    formEl = node
    return () => {
      if (formEl === node) formEl = null
    }
  }

  const bindInput: Attachment<HTMLInputElement> = (node) => {
    inputEl = node
    return () => {
      if (inputEl === node) inputEl = null
    }
  }

  async function startEdit(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()
    ignoreBlur = false
    draft = value
    editing = true
    await tick()
    inputEl?.focus()
    inputEl?.select()
  }

  function exitEdit(restore = true) {
    ignoreBlur = true
    editing = false
    if (restore) draft = value
  }

  function commit() {
    if (ignoreBlur) {
      ignoreBlur = false
      return
    }

    const trimmed = draft.trim()

    if (required && !trimmed) {
      exitEdit()
      return
    }

    if (trimmed === value) {
      exitEdit()
      return
    }

    draft = trimmed
    ignoreBlur = true
    formEl?.requestSubmit()
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault()
      exitEdit()
      return
    }
    if (event.key === "Enter") {
      event.preventDefault()
      commit()
    }
  }

  function onBlur() {
    commit()
  }

  function onSubmit(event: SubmitEvent) {
    const trimmed = draft.trim()
    if (required && !trimmed) {
      event.preventDefault()
      exitEdit()
      return
    }
    if (trimmed === value) {
      event.preventDefault()
      exitEdit()
      return
    }
    draft = trimmed
  }
</script>

<form
  {@attach bindForm}
  class={["inline-edit", className, mono && "inline-edit--mono"]}
  class:inline-edit--editing={editing}
  method="post"
  {action}
  onsubmit={onSubmit}
>
  {#each fieldEntries as [key, val] (key)}
    <input type="hidden" name={key} value={val} />
  {/each}

  {#if editing}
    {#if prefix}
      <span class="inline-edit__prefix" aria-hidden="true">{prefix}</span>
    {/if}
    <input
      {@attach bindInput}
      class="inline-edit__input"
      type="text"
      {name}
      bind:value={draft}
      {placeholder}
      aria-label={editAria}
      onkeydown={onKeydown}
      onblur={onBlur}
    />
  {:else}
    <span class="inline-edit__label">{viewLabel}</span>
    <button
      type="button"
      class="inline-edit__edit hit-area"
      aria-label={editAria}
      title={editAria}
      onclick={startEdit}
    >
      <svg
        viewBox="0 0 24 24"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    </button>
  {/if}
</form>

<style>
  .inline-edit {
    display: inline-flex;
    align-items: center;
    gap: var(--spacing-sm, 0.35rem);
    max-width: 100%;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    vertical-align: middle;
  }

  .inline-edit__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inline-edit--mono .inline-edit__label,
  .inline-edit--mono .inline-edit__input,
  .inline-edit--mono .inline-edit__prefix {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  }

  .inline-edit__prefix {
    flex-shrink: 0;
    color: var(--color-secondary);
    user-select: none;
  }

  .inline-edit :global(input.inline-edit__input[type="text"]) {
    width: min(220px, 100%);
    min-width: 6ch;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    background: var(--color-surface);
    box-shadow: none;
    font: inherit;
    font-size: inherit;
    color: inherit;
    outline: none;
    transition: none;
  }

  .inline-edit :global(input.inline-edit__input[type="text"]:focus),
  .inline-edit :global(input.inline-edit__input[type="text"]:focus-visible) {
    outline: none;
    border: none;
    box-shadow: none;
  }

  .inline-edit__edit {
    --edit-hit-size: 28px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--edit-hit-size);
    height: var(--edit-hit-size);
    padding: 0;
    margin: 0;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    line-height: 1;
    opacity: 0;
    transition:
      opacity 0.15s ease,
      color 0.15s ease;
  }

  .inline-edit:hover .inline-edit__edit,
  .inline-edit:focus-within .inline-edit__edit {
    opacity: 1;
  }

  .inline-edit__edit:hover {
    color: var(--color-tertiary);
  }

  @media (hover: none) {
    .inline-edit__edit {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .inline-edit__edit {
      transition: none;
    }
  }
</style>
