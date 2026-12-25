<!--
  One answer of the assistant: its text as paragraphs and lists, citations as
  numbered links, and the cited sources underneath. The text is rendered as
  elements from parsed parts (lib/assistant/answer.ts); no HTML is injected.
-->
<script lang="ts">
  import { type InlinePart, parseAnswer, sourceHref } from "../../lib/assistant/answer"
  import type { SourceRef } from "../../lib/assistant/types"
  import type { Messages } from "../../lib/i18n"
  import AssistantIcon from "./AssistantIcon.svelte"

  interface Props {
    content: string
    sources: SourceRef[]
    messages: Messages
    onOpenNote(id: string): void
  }

  const { content, sources, messages, onOpenNote }: Props = $props()

  const blocks = $derived(parseAnswer(content, sources))

  function openSource(event: MouseEvent, source: SourceRef) {
    // Notes open in the drawer over this view; a modified click keeps the browser's behaviour.
    if (source.type !== "note") return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    onOpenNote(source.id)
  }
</script>

{#snippet inline(parts: InlinePart[])}
  {#each parts as part, index (index)}
    {#if part.type === "text"}{part.text}{:else if part.type === "bold"}<strong>{part.text}</strong
      >{:else if part.type === "code"}<code>{part.text}</code>{:else}<a
        class="answer-cite"
        href={sourceHref(part.source)}
        title={part.source.title}
        aria-label="{messages[`assistant.source.${part.source.type}`]}: {part.source.title}"
        onclick={(event) => openSource(event, part.source)}>{part.index + 1}</a
      >{/if}
  {/each}
{/snippet}

<div class="answer">
  {#each blocks as block, index (index)}
    {#if block.type === "paragraph"}
      <p>{@render inline(block.parts)}</p>
    {:else if block.ordered}
      <ol>
        {#each block.items as item, itemIndex (itemIndex)}
          <li>{@render inline(item)}</li>
        {/each}
      </ol>
    {:else}
      <ul>
        {#each block.items as item, itemIndex (itemIndex)}
          <li>{@render inline(item)}</li>
        {/each}
      </ul>
    {/if}
  {/each}

  {#if sources.length > 0}
    <div class="answer-sources">
      <span class="answer-sources__label">{messages["assistant.sources"]}</span>
      <ol class="answer-sources__list">
        {#each sources as source, index (`${source.type}:${source.id}`)}
          <li>
            <a
              class="answer-source"
              href={sourceHref(source)}
              data-source-type={source.type}
              onclick={(event) => openSource(event, source)}
            >
              <span class="answer-source__index">{index + 1}</span>
              <span class="answer-source__icon"><AssistantIcon name={source.type} size={14} /></span>
              <span class="answer-source__title">{source.title}</span>
              {#if source.date && source.type === "event"}
                <span class="answer-source__meta">{source.date}</span>
              {:else}
                <span class="answer-source__meta">{messages[`assistant.source.${source.type}`]}</span>
              {/if}
            </a>
          </li>
        {/each}
      </ol>
    </div>
  {/if}
</div>

<style>
  .answer {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    font-size: 0.95rem;
    line-height: 1.6;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .answer p,
  .answer ul,
  .answer ol {
    margin: 0;
  }

  .answer ul,
  .answer ol {
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .answer ul {
    list-style: disc;
  }

  .answer ol {
    list-style: decimal;
  }

  .answer li::marker {
    color: var(--color-secondary);
  }

  .answer code {
    padding: 0.05rem 0.3rem;
    border-radius: var(--radius-sm, 4px);
    background: var(--color-surface-hover);
    font-size: 0.86em;
  }

  .answer-cite {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.25rem;
    height: 1.25rem;
    margin: 0 0.12rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.72rem;
    font-weight: 700;
    line-height: 1;
    text-decoration: none;
    vertical-align: 0.08em;
    box-sizing: border-box;
  }

  .answer-cite:hover {
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .answer-sources {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin-top: 0.25rem;
  }

  .answer-sources__label {
    font-size: var(--font-size-label, 0.72rem);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .answer .answer-sources__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .answer-sources__list li {
    min-width: 0;
    max-width: 100%;
  }

  .answer-source {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    max-width: 100%;
    min-height: 40px;
    padding: 0 0.7rem 0 0.45rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.84rem;
    text-decoration: none;
    box-sizing: border-box;
    transition: background var(--duration-ui, 180ms) var(--ease-out);
  }

  .answer-source:hover {
    background: var(--color-surface-hover);
  }

  .answer-source__index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.25rem;
    height: 1.25rem;
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.72rem;
    font-weight: 700;
  }

  .answer-source__icon {
    display: inline-flex;
    color: var(--color-secondary);
  }

  .answer-source__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }

  .answer-source__meta {
    flex-shrink: 0;
    color: var(--color-secondary);
    font-size: 0.76rem;
  }

  .answer-cite:focus-visible,
  .answer-source:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .answer-source {
      transition: none;
    }
  }
</style>
