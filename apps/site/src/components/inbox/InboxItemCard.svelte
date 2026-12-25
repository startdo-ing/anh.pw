<!--
  One captured item: where it came from, a preview, and the suggestion chips
  with the actions that file it.
-->
<script lang="ts">
  import type { Locale, Messages } from "../../lib/i18n"
  import type { InboxItemDto } from "../../lib/inbox/client"
  import { type FilingDecision, suggestionChips } from "../../lib/inbox/decision"
  import { fill, formatDateChip, formatFullTime, formatRelativeTime } from "../../lib/inbox/format"
  import type { InboxSuggestion } from "../../lib/inbox/triage"
  import InboxEditor from "./InboxEditor.svelte"
  import InboxIcon, { type InboxIconName } from "./InboxIcon.svelte"

  interface Props {
    item: InboxItemDto
    /** The suggestion to show: the AI's when there is one, else the rules'. */
    suggestion: InboxSuggestion
    accepted: readonly string[]
    focused: boolean
    selected: boolean
    busy: boolean
    aiBusy: boolean
    aiAvailable: boolean
    editing: boolean
    spaces: readonly string[]
    people: readonly { id: string; name: string }[]
    messages: Messages
    locale: Locale
    todayKey: string
    now: Date
    onFocus(): void
    onToggleChip(key: string): void
    onAcceptAll(): void
    onFile(): void
    onEdit(): void
    onCloseEditor(): void
    onSubmitEditor(decision: FilingDecision): void
    onDelete(): void
    onAskAi(): void
    onSelect(selected: boolean): void
    onOpen(): void
  }

  const {
    item,
    suggestion,
    accepted,
    focused,
    selected,
    busy,
    aiBusy,
    aiAvailable,
    editing,
    spaces,
    people,
    messages,
    locale,
    todayKey,
    now,
    onFocus,
    onToggleChip,
    onAcceptAll,
    onFile,
    onEdit,
    onCloseEditor,
    onSubmitEditor,
    onDelete,
    onAskAi,
    onSelect,
    onOpen,
  }: Props = $props()

  const sourceKind = $derived(item.source?.kind ?? "manual")
  const chips = $derived(suggestionChips(suggestion))
  const acceptedCount = $derived(chips.filter((chip) => accepted.includes(chip.key)).length)
  const origin = $derived(item.source?.from || item.link?.host || "")

  /** The excerpt without the title and link title it starts with, so nothing is shown twice. */
  const body = $derived.by(() => {
    const flat = (text: string) => text.replace(/\s+/g, " ").trim()
    let rest = flat(item.excerpt)
    for (const lead of [item.title, item.link?.title ?? "", item.title]) {
      const text = flat(lead)
      if (text && rest.startsWith(text)) rest = rest.slice(text.length).trim()
    }
    return rest
  })
  const showTitle = $derived(!(item.link && (item.link.title ?? item.link.url) === item.title))

  function chipLabel(chip: (typeof chips)[number]): string {
    if (chip.kind === "space") return fill(messages["inbox.chip.space"], { name: chip.space })
    if (chip.kind === "tag") return `#${chip.tag}`
    if (chip.kind === "due") {
      return fill(messages["inbox.chip.due"], {
        date: formatDateChip(chip.date, chip.time, locale, todayKey),
      })
    }
    if (chip.kind === "person") return fill(messages["inbox.chip.person"], { name: chip.name })
    if (chip.kind === "task") return messages["inbox.chip.task"]
    return fill(messages["inbox.chip.event"], {
      title: chip.title,
      date: formatDateChip(chip.date, chip.time, locale, todayKey),
    })
  }

  const CHIP_ICONS: Record<string, InboxIconName> = {
    space: "folder",
    tag: "tag",
    due: "clock",
    person: "user",
    task: "task",
    event: "calendar",
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<article
  class="inbox-item"
  data-inbox-item={item.id}
  data-focused={focused ? "true" : undefined}
  data-selected={selected ? "true" : undefined}
  data-busy={busy ? "true" : undefined}
  aria-labelledby="inbox-item-title-{item.id}"
  aria-current={focused ? "true" : undefined}
  tabindex="-1"
  onpointerdown={onFocus}
  onfocusin={onFocus}
>
  <header class="inbox-item__head">
    <label class="inbox-item__select">
      <input
        type="checkbox"
        checked={selected}
        onchange={(event) => onSelect(event.currentTarget.checked)}
        aria-label={fill(messages["inbox.item.select"], { title: item.title })}
      />
    </label>
    <span class="inbox-item__source" data-kind={sourceKind}>
      <InboxIcon name={sourceKind} size={14} />
      <span>{messages[`inbox.source.${sourceKind}`]}</span>
    </span>
    <time class="inbox-item__time" datetime={item.createdAt} title={formatFullTime(item.createdAt, locale)}>
      {formatRelativeTime(item.createdAt, locale, now)}
    </time>
    {#if origin}
      <span class="inbox-item__origin" title={origin}>
        {item.source?.from ? fill(messages["inbox.item.from"], { from: origin }) : origin}
      </span>
    {/if}
    <button type="button" class="inbox-item__open" onclick={onOpen} aria-label={messages["inbox.item.open"]} title={messages["inbox.item.open"]}>
      <InboxIcon name="open" size={16} />
    </button>
  </header>

  <div class="inbox-item__body">
    {#if showTitle}
      <h3 class="inbox-item__title" id="inbox-item-title-{item.id}">{item.title}</h3>
    {:else}
      <h3 class="inbox-item__title inbox-item__title--hidden" id="inbox-item-title-{item.id}">{item.title}</h3>
    {/if}

    {#if item.link}
      <a class="inbox-item__link" href={item.link.url} target="_blank" rel="noopener noreferrer nofollow">
        {#if item.link.image}
          <img class="inbox-item__link-image" src={item.link.image} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        {:else}
          <span class="inbox-item__link-glyph"><InboxIcon name="link" size={18} /></span>
        {/if}
        <span class="inbox-item__link-text">
          <span class="inbox-item__link-title">{item.link.title ?? item.link.url}</span>
          {#if item.link.description}
            <span class="inbox-item__link-desc">{item.link.description}</span>
          {/if}
          <span class="inbox-item__link-host">{item.link.host}</span>
        </span>
      </a>
    {/if}

    {#if body}<p class="inbox-item__excerpt">{body}</p>{/if}

    {#if item.images.length > 0}
      <div class="inbox-item__images">
        {#each item.images as src (src)}
          <a href={src} target="_blank" rel="noopener noreferrer">
            <img {src} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
          </a>
        {/each}
      </div>
    {/if}

    {#each item.audio as clip (clip.url)}
      <audio class="inbox-item__audio" controls preload="none" src={clip.url} aria-label={messages["inbox.item.recording"]}></audio>
    {/each}

    {#if item.checklist > 0}
      <p class="inbox-item__meta">
        <InboxIcon name="task" size={14} />
        {fill(messages["inbox.item.checklist"], { count: item.checklist })}
      </p>
    {/if}
  </div>

  {#if !editing}
    <div class="inbox-item__suggest">
      {#if chips.length > 0}
        <div class="inbox-item__chips" role="group" aria-label={messages["inbox.item.suggestions"]}>
          <span class="inbox-item__chips-label">
            {#if suggestion.origin === "ai"}<InboxIcon name="sparkle" size={13} />{/if}
            {messages["inbox.item.suggestions"]}
          </span>
          {#each chips as chip (chip.key)}
            {@const on = accepted.includes(chip.key)}
            <button
              type="button"
              class="inbox-chip"
              data-kind={chip.kind}
              data-chip={chip.key}
              aria-pressed={on}
              disabled={busy}
              onclick={() => onToggleChip(chip.key)}
            >
              <span class="inbox-chip__icon"><InboxIcon name={on ? "check" : CHIP_ICONS[chip.kind]} size={13} /></span>
              <span class="inbox-chip__label">{chipLabel(chip)}</span>
            </button>
          {/each}
        </div>
      {:else}
        <p class="inbox-item__meta">{messages["inbox.item.noSuggestions"]}</p>
      {/if}
      {#if suggestion.summary}
        <p class="inbox-item__summary">
          <span class="inbox-item__summary-tag">{messages["inbox.item.aiSummary"]}</span>
          {suggestion.summary}
        </p>
      {/if}
    </div>

    <div class="inbox-item__actions">
      {#if chips.length > 0}
        <button type="button" class="inbox-btn inbox-btn--primary" data-action="accept-all" disabled={busy} onclick={onAcceptAll}>
          <InboxIcon name="check" size={15} />
          {messages["inbox.action.acceptAll"]}
        </button>
      {/if}
      <button
        type="button"
        class="inbox-btn"
        class:inbox-btn--primary={chips.length === 0}
        data-action="file"
        disabled={busy}
        onclick={onFile}
      >
        {acceptedCount > 0
          ? fill(messages["inbox.action.fileSelected"], { count: acceptedCount })
          : messages["inbox.action.file"]}
      </button>
      <button type="button" class="inbox-btn inbox-btn--ghost" data-action="edit" disabled={busy} onclick={onEdit}>
        <InboxIcon name="edit" size={15} />
        {messages["inbox.action.edit"]}
      </button>
      {#if aiAvailable && suggestion.origin !== "ai"}
        <button type="button" class="inbox-btn inbox-btn--ghost" data-action="ask-ai" disabled={busy || aiBusy} onclick={onAskAi}>
          <InboxIcon name="sparkle" size={15} />
          {aiBusy ? messages["inbox.action.askingAi"] : messages["inbox.action.askAi"]}
        </button>
      {/if}
      <button type="button" class="inbox-btn inbox-btn--ghost inbox-btn--danger" data-action="delete" disabled={busy} onclick={onDelete}>
        <InboxIcon name="trash" size={15} />
        {messages["inbox.action.delete"]}
      </button>
    </div>
  {:else}
    <InboxEditor
      itemId={item.id}
      {suggestion}
      {spaces}
      {people}
      {messages}
      {busy}
      onSubmit={onSubmitEditor}
      onCancel={onCloseEditor}
    />
  {/if}
</article>

<style>
  .inbox-item {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding: 0.85rem 1rem 0.9rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    min-width: 0;
    transition:
      border-color 140ms ease,
      box-shadow 140ms ease,
      background-color 140ms ease,
      opacity 140ms ease;
    scroll-margin: 5rem 0 6rem;
  }

  .inbox-item[data-focused="true"] {
    border-color: color-mix(in oklab, var(--color-tertiary) 55%, var(--color-border-strong));
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-tertiary) 16%, transparent);
  }

  .inbox-item[data-selected="true"] {
    background: color-mix(in oklab, var(--color-tertiary) 6%, var(--color-surface));
  }

  .inbox-item[data-busy="true"] {
    opacity: 0.6;
  }

  .inbox-item__head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .inbox-item__select {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    margin: -0.5rem -0.35rem -0.5rem -0.6rem;
    flex: none;
    cursor: pointer;
  }

  .inbox-item__select input {
    width: 1.05rem;
    height: 1.05rem;
    margin: 0;
    accent-color: var(--color-tertiary);
    cursor: pointer;
  }

  .inbox-item__source {
    --source: var(--color-secondary);
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex: none;
    padding: 0.18rem 0.5rem;
    border-radius: 999px;
    background: color-mix(in oklab, var(--source) 13%, var(--color-surface));
    color: color-mix(in oklab, var(--source) 78%, var(--color-primary));
    font-size: 0.74rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .inbox-item__source[data-kind="share"],
  .inbox-item__source[data-kind="clipper"] {
    --source: var(--color-accent-cobalt);
  }
  .inbox-item__source[data-kind="email"] {
    --source: var(--color-accent-amber);
  }
  .inbox-item__source[data-kind="telegram"] {
    --source: var(--color-accent-teal);
  }
  .inbox-item__source[data-kind="voice"] {
    --source: var(--color-accent-rose);
  }
  .inbox-item__source[data-kind="photo"] {
    --source: var(--color-accent-violet);
  }
  .inbox-item__source[data-kind="api"] {
    --source: var(--color-accent-emerald);
  }

  .inbox-item__time {
    flex: none;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .inbox-item__origin {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inbox-item__origin::before {
    content: "·";
    margin-right: 0.5rem;
  }

  .inbox-item__open {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    margin: -0.5rem -0.55rem -0.5rem auto;
    padding: 0;
    flex: none;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .inbox-item__open:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .inbox-item__body {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
  }

  .inbox-item__title {
    margin: 0;
    font-size: 0.98rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--color-primary);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .inbox-item__title--hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .inbox-item__excerpt {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.55;
    color: var(--color-secondary);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .inbox-item__link {
    display: flex;
    align-items: stretch;
    gap: 0.7rem;
    min-width: 0;
    padding: 0.55rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
    color: inherit;
    text-decoration: none;
    transition: background-color 140ms ease;
  }

  .inbox-item__link:hover {
    background: var(--color-surface-hover);
  }

  .inbox-item__link-image,
  .inbox-item__link-glyph {
    flex: none;
    width: 4.2rem;
    height: 3.2rem;
    border-radius: var(--radius-sm, 4px);
    object-fit: cover;
    background: var(--color-surface-hover);
  }

  .inbox-item__link-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3.2rem;
    color: var(--color-secondary);
  }

  .inbox-item__link-text {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.1rem;
    min-width: 0;
  }

  .inbox-item__link-title {
    font-size: 0.9rem;
    font-weight: 650;
    line-height: 1.35;
    color: var(--color-primary);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .inbox-item__link-desc {
    font-size: 0.8rem;
    line-height: 1.4;
    color: var(--color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inbox-item__link-host {
    font-size: 0.76rem;
    color: var(--color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inbox-item__images {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .inbox-item__images a {
    display: block;
    border-radius: var(--radius-md, 6px);
    overflow: hidden;
  }

  .inbox-item__images img {
    display: block;
    width: 6.5rem;
    height: 5rem;
    object-fit: cover;
    background: var(--color-surface-hover);
  }

  .inbox-item__audio {
    width: 100%;
    max-width: 26rem;
    height: 40px;
  }

  .inbox-item__meta {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .inbox-item__suggest {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    min-width: 0;
  }

  .inbox-item__chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .inbox-item__chips-label {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    margin-right: 0.15rem;
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .inbox-chip {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    max-width: 100%;
    min-height: 32px;
    padding: 0 0.65rem 0 0.5rem;
    border: 1px dashed var(--color-border-strong);
    border-radius: 999px;
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      transform 100ms ease;
  }

  /* A 40 px touch target around a 32 px chip. */
  .inbox-chip::after {
    content: "";
    position: absolute;
    inset: -4px 0;
  }

  .inbox-chip:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .inbox-chip:active:not(:disabled) {
    transform: scale(0.97);
  }

  .inbox-chip[aria-pressed="true"] {
    border-style: solid;
    border-color: color-mix(in oklab, var(--color-tertiary) 45%, transparent);
    background: var(--color-tertiary-soft);
  }

  .inbox-chip:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .inbox-chip__icon {
    display: inline-flex;
    flex: none;
    color: var(--color-secondary);
  }

  .inbox-chip[aria-pressed="true"] .inbox-chip__icon {
    color: var(--color-tertiary);
  }

  .inbox-chip__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .inbox-item__summary {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .inbox-item__summary-tag {
    display: inline-block;
    margin-right: 0.35rem;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
    background: var(--color-accent-violet-soft);
    color: var(--color-accent-violet);
    font-size: 0.68rem;
    font-weight: 700;
  }

  .inbox-item__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .inbox-item__open:focus-visible,
  .inbox-item__link:focus-visible,
  .inbox-item__images a:focus-visible,
  .inbox-chip:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @media (max-width: 679px) {
    .inbox-item {
      padding: 0.8rem 0.8rem 0.85rem;
    }

    .inbox-chip {
      min-height: 36px;
    }

    .inbox-chip::after {
      inset: -2px 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .inbox-item,
    .inbox-chip,
    .inbox-item__link {
      transition: none;
    }
  }
</style>
