<!-- What a dry run found. Note titles come from the notes themselves: text only. -->
<script lang="ts">
  import { describeStep, type StepTranslator } from "../../lib/automations/describe"
  import type { DryRunResult } from "../../lib/automations/dryRun"
  import type { Messages } from "../../lib/i18n"
  import { fill } from "../../lib/sync/format"

  interface Props {
    result: DryRunResult
    /** The form changed after this preview was made. */
    stale: boolean
    messages: Messages
  }

  const { result, stale, messages }: Props = $props()

  const t: StepTranslator = (key, vars) => fill(messages[key], vars ?? {})

  function reveal(node: HTMLElement) {
    node.scrollIntoView({ block: "nearest" })
  }
</script>

{#key result}
  <section class="settings-card" aria-labelledby="preview-title" data-preview data-stale={stale ? "" : undefined} {@attach reveal}>
    <h4 class="settings-card__title" id="preview-title">{messages["automations.preview.title"]}</h4>
    {#if stale}
      <p class="preview__stale" role="status">{messages["automations.preview.stale"]}</p>
    {/if}
    <div class="preview__counts" role="status">
      {#if result.matched === 0}
        <p>{fill(messages["automations.preview.none"], { scanned: result.scanned })}</p>
      {:else}
        <p>
          {fill(messages["automations.preview.counts"], {
            matched: result.matched,
            scanned: result.scanned,
            changing: result.wouldChange,
          })}
        </p>
      {/if}
      {#if result.truncated}<p>{messages["automations.preview.truncated"]}</p>{/if}
      {#if result.matched > result.matches.length}
        <p>{fill(messages["automations.preview.more"], { count: result.matches.length })}</p>
      {/if}
    </div>
    {#if result.matches.length > 0}
      <ul class="preview__list">
        {#each result.matches as match (match.memoId)}
          <li data-match={match.memoId}>
            <a href="/notes?note={encodeURIComponent(match.memoId)}" target="_blank" rel="noopener">
              {match.title || messages["automations.preview.untitled"]}
            </a>
            {#if !match.changes}
              <span class="settings-badge auto-badge" data-tone="muted">{messages["automations.preview.noChange"]}</span>
            {/if}
            <ul class="preview__steps">
              {#each match.steps as step, index (index)}
                <li data-noop={step.noop ? "" : undefined}>{describeStep(step, t)}</li>
              {/each}
            </ul>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/key}

<style>
  .preview__stale {
    margin: 0;
    padding: 0.7rem 1rem;
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.84rem;
  }

  .preview__counts {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.8rem 1rem;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--color-primary);
  }

  .preview__counts p {
    margin: 0;
  }

  .preview__list,
  .preview__steps {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .preview__list > li {
    padding: 0.5rem 1rem 0.7rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .preview__list > li + li {
    border-top: 1px solid var(--color-border);
  }

  .preview__list a {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    margin-right: 0.4rem;
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--color-primary);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .preview__list a:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .preview__steps li {
    font-size: 0.82rem;
    line-height: 1.55;
    color: var(--color-primary);
  }

  .preview__steps li[data-noop] {
    color: var(--color-secondary);
  }

  [data-stale] .preview__list {
    opacity: 0.6;
  }
</style>
