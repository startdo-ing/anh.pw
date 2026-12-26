<!-- The owner's rules, one row each, and the ready-made rules not added yet. -->
<script lang="ts">
  import { onMount } from "svelte"
  import { deleteRuleRequest, setRuleEnabledRequest } from "../../lib/automations/client"
  import { type AutomationRuleDto, RULE_MAX_COUNT, STARTER_RULES } from "../../lib/automations/model"
  import { describeRule, type MessageTranslator } from "../../lib/automations/summary"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import { fill, relativeTime } from "../../lib/sync/format"

  interface Props {
    rules: AutomationRuleDto[]
    messages: Messages
    locale: Locale
    /** "Run automations" as saved. */
    enabled: boolean
    focusOnOpen: (node: HTMLElement) => void
    onOpen: (params: Record<string, string>) => void
    onChanged: (rule: AutomationRuleDto) => void
    onRemoved: (id: string) => void
  }

  const { rules, messages, locale, enabled, focusOnOpen, onOpen, onChanged, onRemoved }: Props =
    $props()

  let now = $state(Date.now())
  let busyId = $state<string | null>(null)
  let confirmId = $state<string | null>(null)
  let failedId = $state<string | null>(null)

  const atLimit = $derived(rules.length >= RULE_MAX_COUNT)
  const starters = $derived(
    STARTER_RULES.filter((starter) => !rules.some((rule) => rule.starterKey === starter.key)),
  )
  const t: MessageTranslator = (key, vars) => fill(messages[key], vars ?? {})

  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000)
    return () => clearInterval(timer)
  })

  function lastRunText(rule: AutomationRuleDto): string {
    if (!rule.lastRunAt) return messages["automations.neverRan"]
    const when = relativeTime(rule.lastRunAt, now, localeToDateLocale(locale))
    return fill(messages["automations.lastRun"], { when })
  }

  async function toggle(rule: AutomationRuleDto) {
    if (busyId) return
    busyId = rule.id
    failedId = null
    const result = await setRuleEnabledRequest(rule.id, !rule.enabled)
    busyId = null
    if (result.ok) onChanged(result.rule)
    else failedId = rule.id
  }

  async function remove(rule: AutomationRuleDto) {
    if (busyId) return
    busyId = rule.id
    failedId = null
    const result = await deleteRuleRequest(rule.id)
    busyId = null
    confirmId = null
    if (result.ok || result.status === 404) onRemoved(rule.id)
    else failedId = rule.id
  }
</script>

<section class="settings-card" aria-labelledby="rules-title" data-rule-list>
  <h3 class="settings-card__title" id="rules-title" tabindex="-1" {@attach focusOnOpen}>
    {messages["automations.rules.title"]}
  </h3>

  {#if !enabled}
    <p class="rules-off" role="status">{messages["automations.rules.offNote"]}</p>
  {/if}

  {#if rules.length === 0}
    <div class="auto-state">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" />
      </svg>
      <p class="rules-empty">{messages["automations.empty.title"]}</p>
      <p>{messages["automations.empty.body"]}</p>
    </div>
  {:else}
    <ul class="rules">
      {#each rules as rule (rule.id)}
        {@const stopped = !rule.enabled && rule.disabledReason !== null}
        <li class="rule" data-rule={rule.id}>
          <p class="rule__name">
            <span class="rule__name-text">{rule.name}</span>
            {#if stopped}
              <span class="settings-badge auto-badge" data-tone="error">{messages["automations.stopped"]}</span>
            {:else}
              <span class="settings-badge auto-badge" data-tone={rule.enabled ? "ok" : "muted"} data-rule-state>
                {rule.enabled ? messages["automations.on"] : messages["automations.off"]}
              </span>
            {/if}
          </p>
          <p class="rule__sentence">{describeRule(rule, t)}</p>
          <p class="rule__meta">{lastRunText(rule)}</p>
          {#if stopped}
            <p class="auto-notice" data-tone="error">
              {fill(messages["automations.stoppedReason"], { reason: rule.disabledReason ?? "" })}
            </p>
          {/if}
          {#if failedId === rule.id}
            <p class="auto-notice" data-tone="error" role="alert">{messages["automations.saveFailed"]}</p>
          {/if}

          {#if confirmId === rule.id}
            <div class="rule__confirm" role="group" aria-label={messages["automations.remove"]}>
              <p>{fill(messages["automations.removeConfirm"], { name: rule.name })}</p>
              <div class="auto-actions">
                <button type="button" class="settings-btn auto-danger" disabled={busyId !== null} onclick={() => void remove(rule)} data-action="confirm-remove">
                  {messages["automations.removeYes"]}
                </button>
                <button type="button" class="settings-btn settings-btn--ghost" onclick={() => (confirmId = null)}>
                  {messages["automations.cancel"]}
                </button>
              </div>
            </div>
          {:else}
            <div class="auto-actions">
              <button type="button" class="settings-btn" disabled={busyId !== null} onclick={() => void toggle(rule)} data-action="toggle">
                {rule.enabled ? messages["automations.switchOff"] : messages["automations.switchOn"]}
              </button>
              <button type="button" class="settings-btn" onclick={() => onOpen({ edit: rule.id })} data-action="edit">
                {messages["automations.edit"]}
              </button>
              <button type="button" class="settings-btn" onclick={() => onOpen({ log: rule.id })} data-action="log">
                {messages["automations.log"]}
              </button>
              <button type="button" class="settings-btn settings-btn--ghost rule__remove" onclick={() => (confirmId = rule.id)} data-action="remove">
                {messages["automations.remove"]}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  <div class="rules-new">
    <button type="button" class="settings-btn" disabled={atLimit} onclick={() => onOpen({ edit: "new" })} data-action="new">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      {messages["automations.new"]}
    </button>
    {#if atLimit}
      <span class="settings-inline-note">{fill(messages["automations.limit"], { count: RULE_MAX_COUNT })}</span>
    {/if}
  </div>
</section>

{#if starters.length > 0}
  <section class="settings-card" aria-labelledby="starters-title">
    <h3 class="settings-card__title" id="starters-title">{messages["automations.starters.title"]}</h3>
    <ul class="rules">
      {#each starters as starter (starter.key)}
        <li class="starter" data-starter={starter.key}>
          <div class="starter__text">
            <p class="rule__name">{messages[starter.nameKey as keyof Messages]}</p>
            <p class="rule__meta">{messages[starter.descriptionKey as keyof Messages]}</p>
          </div>
          <button type="button" class="settings-btn" disabled={atLimit} onclick={() => onOpen({ starter: starter.key })} data-action="use-starter">
            {messages["automations.starters.use"]}
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .rules-off {
    margin: 0;
    padding: 0.7rem 1rem;
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.84rem;
    line-height: 1.5;
  }

  .rules-empty {
    font-weight: 650;
    color: var(--color-primary);
  }

  .rules {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .rules > li + li {
    border-top: 1px solid var(--color-border);
  }

  .rule {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.9rem 1rem;
    min-width: 0;
  }

  .rule__name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.95rem;
    font-weight: 650;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .rule__name-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .rule__sentence {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.55;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .rule__meta {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.45;
    color: var(--color-secondary);
  }

  .rule__remove {
    margin-left: auto;
  }

  .rule__confirm {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.75rem 0.85rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-rose-soft);
  }

  .rule__confirm p {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  .rules-new {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
  }

  .starter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem 0.9rem;
    padding: 0.8rem 1rem;
  }

  .starter__text {
    display: flex;
    flex: 1 1 15rem;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  @media (max-width: 679px) {
    .rule__remove {
      margin-left: 0;
    }
  }
</style>
