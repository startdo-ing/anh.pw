<!--
  The "where does this go?" form of one Inbox item. Starts from the suggestion,
  lets the owner change every part, and hands back a filing decision.
-->
<script lang="ts">
  import type { Messages } from "../../lib/i18n"
  import { type FilingDecision, parseTagInput } from "../../lib/inbox/decision"
  import type { InboxSuggestion } from "../../lib/inbox/triage"

  interface Props {
    itemId: string
    suggestion: InboxSuggestion
    spaces: readonly string[]
    people: readonly { id: string; name: string }[]
    messages: Messages
    busy: boolean
    onSubmit(decision: FilingDecision): void
    onCancel(): void
  }

  const { itemId, suggestion, spaces, people, messages, busy, onSubmit, onCancel }: Props = $props()

  // The form is a draft that starts from the suggestion as it was when the editor opened.
  // svelte-ignore state_referenced_locally
  const initial = suggestion
  let space = $state(initial.space ?? "")
  let tags = $state(initial.tags.join(", "))
  let dueDate = $state(initial.event && !initial.task ? "" : (initial.due?.date ?? ""))
  let dueTime = $state(initial.event && !initial.task ? "" : (initial.due?.time ?? ""))
  let task = $state(initial.task)
  let personIds = $state<string[]>(initial.people.map((person) => person.id))
  let withEvent = $state(Boolean(initial.event))
  let eventTitle = $state(initial.event?.title ?? "")
  let eventDate = $state(initial.event?.date ?? initial.due?.date ?? "")
  let eventTime = $state(initial.event?.time ?? initial.due?.time ?? "")
  let error = $state("")

  const chosenPeople = $derived(people.filter((person) => personIds.includes(person.id)))
  const otherPeople = $derived(people.filter((person) => !personIds.includes(person.id)))
  const uid = $derived(`inbox-editor-${itemId}`)

  function addPerson(event: Event) {
    const select = event.currentTarget as HTMLSelectElement
    if (select.value && !personIds.includes(select.value)) personIds = [...personIds, select.value]
    select.value = ""
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (busy) return
    if (withEvent && (!eventTitle.trim() || !eventDate)) {
      error = messages["inbox.editor.eventNeedsDate"]
      return
    }
    error = ""
    const decision: FilingDecision = {}
    if (space.trim()) decision.space = space.trim()
    const tagList = parseTagInput(tags)
    if (tagList.length > 0) decision.tags = tagList
    if (dueDate) decision.due = { date: dueDate, ...(dueTime ? { time: dueTime } : {}) }
    if (task) decision.task = true
    if (personIds.length > 0) decision.personIds = [...personIds]
    if (withEvent) {
      decision.event = {
        title: eventTitle.trim(),
        date: eventDate,
        ...(eventTime ? { time: eventTime } : {}),
      }
    }
    onSubmit(decision)
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form class="inbox-editor" aria-label={messages["inbox.editor.title"]} onsubmit={submit} onkeydown={handleKeydown}>
  <p class="inbox-editor__title">{messages["inbox.editor.title"]}</p>

  <div class="inbox-editor__grid">
    <label class="inbox-editor__field">
      <span>{messages["inbox.editor.space"]}</span>
      <input
        type="text"
        data-inbox-editor-first
        bind:value={space}
        list="{uid}-spaces"
        maxlength="60"
        autocomplete="off"
        placeholder={messages["inbox.editor.spacePlaceholder"]}
      />
      <datalist id="{uid}-spaces">
        {#each spaces as name (name)}<option value={name}></option>{/each}
      </datalist>
    </label>

    <label class="inbox-editor__field">
      <span>{messages["inbox.editor.tags"]}</span>
      <input
        type="text"
        bind:value={tags}
        maxlength="300"
        autocomplete="off"
        autocapitalize="off"
        placeholder={messages["inbox.editor.tagsPlaceholder"]}
      />
    </label>

    <label class="inbox-editor__field inbox-editor__field--narrow">
      <span>{messages["inbox.editor.due"]}</span>
      <input type="date" bind:value={dueDate} />
    </label>

    <label class="inbox-editor__field inbox-editor__field--narrow">
      <span>{messages["inbox.editor.time"]}</span>
      <input type="time" bind:value={dueTime} disabled={!dueDate} />
    </label>
  </div>

  {#if people.length > 0}
    <div class="inbox-editor__field">
      <span id="{uid}-people">{messages["inbox.editor.people"]}</span>
      <div class="inbox-editor__people" role="group" aria-labelledby="{uid}-people">
        {#each chosenPeople as person (person.id)}
          <button
            type="button"
            class="inbox-editor__person"
            aria-pressed="true"
            onclick={() => (personIds = personIds.filter((id) => id !== person.id))}
          >
            <span>{person.name}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        {/each}
        {#if otherPeople.length > 0}
          <select aria-label={messages["inbox.editor.people"]} onchange={addPerson}>
            <option value="">+ {messages["inbox.editor.people"]}</option>
            {#each otherPeople as person (person.id)}
              <option value={person.id}>{person.name}</option>
            {/each}
          </select>
        {/if}
      </div>
    </div>
  {/if}

  <label class="inbox-editor__check">
    <input type="checkbox" bind:checked={task} />
    <span>{messages["inbox.editor.task"]}</span>
  </label>

  <label class="inbox-editor__check">
    <input type="checkbox" bind:checked={withEvent} />
    <span>{messages["inbox.editor.event"]}</span>
  </label>

  {#if withEvent}
    <div class="inbox-editor__grid">
      <label class="inbox-editor__field inbox-editor__field--wide">
        <span>{messages["inbox.editor.eventTitle"]}</span>
        <input type="text" bind:value={eventTitle} maxlength="120" autocomplete="off" />
      </label>
      <label class="inbox-editor__field inbox-editor__field--narrow">
        <span>{messages["inbox.editor.eventDate"]}</span>
        <input type="date" bind:value={eventDate} />
      </label>
      <label class="inbox-editor__field inbox-editor__field--narrow">
        <span>{messages["inbox.editor.eventTime"]}</span>
        <input type="time" bind:value={eventTime} />
      </label>
    </div>
  {/if}

  {#if error}<p class="inbox-editor__error" role="alert">{error}</p>{/if}

  <div class="inbox-editor__actions">
    <button type="submit" class="inbox-btn inbox-btn--primary" disabled={busy}>
      {messages["inbox.editor.save"]}
    </button>
    <button type="button" class="inbox-btn inbox-btn--ghost" onclick={onCancel} disabled={busy}>
      {messages["inbox.editor.cancel"]}
    </button>
  </div>
</form>

<style>
  .inbox-editor {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    margin-top: 0.2rem;
    padding: 0.85rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
  }

  .inbox-editor__title {
    margin: 0;
    font-size: 0.86rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .inbox-editor__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.6rem;
  }

  .inbox-editor__field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    grid-column: span 2;
  }

  .inbox-editor__field--narrow {
    grid-column: span 1;
  }

  .inbox-editor__field--wide {
    grid-column: span 2;
  }

  /* The site styles every <label> as a small-caps heading; these are plain form labels. */
  .inbox-editor label,
  .inbox-editor__field > span {
    text-transform: none;
    letter-spacing: normal;
  }

  .inbox-editor__field > span {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .inbox-editor input[type="text"],
  .inbox-editor input[type="date"],
  .inbox-editor input[type="time"],
  .inbox-editor select {
    width: 100%;
    min-width: 0;
    min-height: 40px;
    padding: 0 0.6rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
    box-sizing: border-box;
  }

  .inbox-editor input:disabled {
    opacity: 0.5;
  }

  .inbox-editor input:focus-visible,
  .inbox-editor select:focus-visible,
  .inbox-editor__person:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .inbox-editor__people {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .inbox-editor__people select {
    width: auto;
    max-width: 14rem;
  }

  .inbox-editor__person {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 40px;
    padding: 0 0.7rem;
    border: 1px solid transparent;
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
  }

  .inbox-editor__check {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 40px;
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--color-primary);
    cursor: pointer;
    width: fit-content;
  }

  .inbox-editor__check input {
    width: 1.1rem;
    height: 1.1rem;
    accent-color: var(--color-tertiary);
  }

  .inbox-editor__error {
    margin: 0;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--color-accent-rose);
  }

  .inbox-editor__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  @media (max-width: 679px) {
    .inbox-editor__grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .inbox-editor__field,
    .inbox-editor__field--wide {
      grid-column: span 2;
    }

    .inbox-editor__field--narrow {
      grid-column: span 1;
    }
  }
</style>
