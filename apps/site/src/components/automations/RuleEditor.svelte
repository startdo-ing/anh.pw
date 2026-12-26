<!--
  One rule as a form. It sits inside the settings section's <form>, so no
  button here submits and Enter in a field is swallowed. Unsaved edits mark the
  bar with `data-dirty`, which is what the settings page looks for before
  leaving.
-->
<script lang="ts">
  import { onMount, untrack } from "svelte"
  import {
    createRuleRequest,
    dryRunRequest,
    fetchSuggestions,
    saveRuleRequest,
  } from "../../lib/automations/client"
  import type { DryRunResult } from "../../lib/automations/dryRun"
  import {
    actionRow,
    conditionRow,
    type DraftProblem,
    draftFromRule,
    draftSignature,
    emptyDraft,
    type RuleDraft,
    toRuleInput,
  } from "../../lib/automations/form"
  import {
    ACTION_TYPES,
    AUTOMATION_TRIGGERS,
    type AutomationRuleDto,
    CONDITION_TYPES,
    RULE_DAYS_MAX,
    RULE_KEY_MAX,
    RULE_MAX_ACTIONS,
    RULE_MAX_CONDITIONS,
    RULE_NAME_MAX,
    RULE_SPACE_MAX,
    RULE_TEXT_MAX,
    STARTER_RULES,
    type StarterKey,
  } from "../../lib/automations/model"
  import { TRIGGER_LABELS } from "../../lib/automations/summary"
  import type { Messages } from "../../lib/i18n"
  import { fill } from "../../lib/sync/format"
  import SettingToggle from "../notes-settings/SettingToggle.svelte"
  import RulePreview from "./RulePreview.svelte"

  interface Props {
    rules: AutomationRuleDto[]
    /** A rule id, "new", or empty when a starter is open. */
    editId: string
    starterKey: StarterKey | null
    messages: Messages
    focusOnOpen: (node: HTMLElement) => void
    onClose: () => void
    onSaved: (rule: AutomationRuleDto) => void
    onOpenExisting: (id: string) => void
  }

  const {
    rules,
    editId,
    starterKey,
    messages,
    focusOnOpen,
    onClose,
    onSaved,
    onOpenExisting,
  }: Props = $props()
  const uid = $props.id()

  const CONDITION_LABELS = {
    has_tag: "automations.form.cond.hasTag",
    in_space: "automations.form.cond.inSpace",
    no_space: "automations.form.cond.noSpace",
    content_contains: "automations.form.cond.contains",
    has_link: "automations.form.cond.hasLink",
    has_property: "automations.form.cond.hasProperty",
    property_equals: "automations.form.cond.equals",
    date_within: "automations.form.cond.dateWithin",
    is_task: "automations.form.cond.isTask",
    task_no_due: "automations.form.cond.taskNoDue",
  } as const
  const ACTION_LABELS = {
    set_property: "automations.form.act.setProperty",
    add_tags: "automations.form.act.addTags",
    move_to_space: "automations.form.act.moveToSpace",
    make_task: "automations.form.act.makeTask",
    create_event: "automations.form.act.createEvent",
    notify: "automations.form.act.notify",
  } as const

  // The editor is recreated whenever the address names another rule, so these are read once.
  const starter = untrack(() =>
    editId && editId !== "new" ? null : (STARTER_RULES.find((s) => s.key === starterKey) ?? null),
  )
  const existing = untrack(() => rules.find((rule) => rule.id === editId) ?? null)
  const missing = untrack(() => editId !== "" && editId !== "new" && !existing)

  function initialDraft(): RuleDraft {
    if (existing) return draftFromRule(existing)
    if (!starter) return emptyDraft()
    const built = draftFromRule(
      starter.build({
        name: messages[starter.nameKey as keyof Messages],
        eventTitle: messages["automations.starter.renewal.event"],
        space: starter.needsSpace ? "" : messages["automations.starter.reading.space"],
      }),
    )
    // Without a Space the rule would match every task: ask for one.
    if (starter.needsSpace) built.conditions.unshift(conditionRow("in_space"))
    return built
  }

  const start = untrack(initialDraft)
  const startSignature = draftSignature(start)
  let draft = $state<RuleDraft>(start)

  let saving = $state(false)
  let previewing = $state(false)
  let problem = $state<DraftProblem | null>(null)
  let failure = $state("")
  let preview = $state.raw<{ result: DryRunResult; signature: string } | null>(null)
  let spaces = $state.raw<string[]>([])
  let properties = $state.raw<string[]>([])

  const dirty = $derived(!missing && draftSignature(draft) !== startSignature)
  /** The name and the on/off switch do not change which notes match. */
  const matchSignature = $derived(draftSignature({ ...draft, name: "", enabled: false }))

  onMount(() => {
    // A starter that was added meanwhile (forward button, old link) opens the saved rule.
    const added = starter && rules.find((rule) => rule.starterKey === starter.key)
    if (added) onOpenExisting(added.id)
    void fetchSuggestions().then((found) => {
      spaces = found.spaces
      properties = found.properties
    })
  })

  /** The form's rule, or null after showing what is unfinished. */
  function checked() {
    failure = ""
    const result = toRuleInput(draft)
    problem = result.ok ? null : result.problem
    return result.ok ? result.rule : null
  }

  async function runPreview() {
    const rule = checked()
    if (!rule || previewing) return
    previewing = true
    const signature = matchSignature
    const response = await dryRunRequest(rule, existing?.id ?? null)
    previewing = false
    if (response.ok) preview = { result: response.result, signature }
    else failure = response.error || messages["automations.saveFailed"]
  }

  async function save() {
    const rule = checked()
    if (!rule || saving) return
    saving = true
    const response = existing
      ? await saveRuleRequest(existing.id, rule)
      : await createRuleRequest(rule, starter?.key ?? null)
    saving = false
    if (response.ok) onSaved(response.rule)
    else if (response.status === 404) failure = messages["automations.form.missing"]
    else failure = response.error || messages["automations.saveFailed"]
  }

  function leave() {
    if (dirty && !window.confirm(messages["automations.form.leave"])) return
    onClose()
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") {
      event.preventDefault()
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="editor" onkeydown={onKeydown} data-rule-editor>
  <div class="auto-head">
    <button type="button" class="settings-btn settings-btn--ghost" onclick={leave} data-action="back">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      {messages["automations.form.back"]}
    </button>
    <h3 tabindex="-1" {@attach focusOnOpen}>
      {existing ? messages["automations.form.editTitle"] : messages["automations.form.newTitle"]}
    </h3>
  </div>

  {#if missing}
    <div class="settings-card auto-state" role="alert">
      <p>{messages["automations.form.missing"]}</p>
    </div>
  {:else}
    <div class="settings-card">
      <div class="editor__block">
        <label class="editor__field">
          <span>{messages["automations.form.name"]}</span>
          <input type="text" name="rule-name" maxlength={RULE_NAME_MAX} autocomplete="off" placeholder={messages["automations.form.namePlaceholder"]} bind:value={draft.name} />
        </label>
        <label class="editor__field">
          <span>{messages["automations.form.when"]}</span>
          <select name="rule-trigger" bind:value={draft.trigger}>
            {#each AUTOMATION_TRIGGERS as trigger (trigger)}
              <option value={trigger}>{messages[TRIGGER_LABELS[trigger]]}</option>
            {/each}
          </select>
        </label>
      </div>
    </div>

    <section class="settings-card" aria-labelledby="{uid}-if">
      <h4 class="settings-card__title" id="{uid}-if">{messages["automations.form.if"]}</h4>
      {#if draft.conditions.length === 0}
        <p class="editor__none">{messages["automations.form.ifNone"]}</p>
      {/if}
      {#each draft.conditions as row, index (row.uid)}
        <div class="editor__row" data-condition={row.type}>
          <div class="editor__fields">
            <label class="editor__field">
              <span>{fill(messages["automations.form.conditionType"], { number: index + 1 })}</span>
              <select bind:value={row.type}>
                {#each CONDITION_TYPES as type (type)}
                  <option value={type}>{messages[CONDITION_LABELS[type]]}</option>
                {/each}
              </select>
            </label>
            {#if row.type === "has_tag"}
              <label class="editor__field">
                <span>{messages["automations.form.tag"]}</span>
                <input type="text" name="tag" autocomplete="off" autocapitalize="off" bind:value={row.tag} />
              </label>
            {:else if row.type === "in_space"}
              <label class="editor__field">
                <span>{messages["automations.form.space"]}</span>
                <input type="text" name="space" list="{uid}-spaces" maxlength={RULE_SPACE_MAX} autocomplete="off" bind:value={row.space} />
              </label>
            {:else if row.type === "content_contains"}
              <label class="editor__field">
                <span>{messages["automations.form.text"]}</span>
                <input type="text" name="text" maxlength={RULE_TEXT_MAX} autocomplete="off" bind:value={row.text} />
              </label>
            {:else if row.type === "has_property" || row.type === "property_equals" || row.type === "date_within"}
              <label class="editor__field">
                <span>{messages[row.type === "date_within" ? "automations.form.dateKey" : "automations.form.key"]}</span>
                <input type="text" name="key" list="{uid}-properties" maxlength={RULE_KEY_MAX} autocomplete="off" autocapitalize="off" bind:value={row.key} />
              </label>
              {#if row.type === "property_equals"}
                <label class="editor__field">
                  <span>{messages["automations.form.value"]}</span>
                  <input type="text" name="value" maxlength={RULE_TEXT_MAX} autocomplete="off" bind:value={row.value} />
                </label>
              {:else if row.type === "date_within"}
                <label class="editor__field">
                  <span>{messages["automations.form.withinDays"]}</span>
                  <input type="number" name="days" min="0" max={RULE_DAYS_MAX} inputmode="numeric" bind:value={row.days} />
                </label>
              {/if}
            {/if}
          </div>
          <button type="button" class="editor__remove" aria-label={fill(messages["automations.form.removeRow"], { number: index + 1 })} onclick={() => draft.conditions.splice(index, 1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      {/each}
      <div class="editor__add">
        <button type="button" class="settings-btn" disabled={draft.conditions.length >= RULE_MAX_CONDITIONS} onclick={() => draft.conditions.push(conditionRow("has_tag"))} data-action="add-condition">
          {messages["automations.form.addCondition"]}
        </button>
      </div>
    </section>

    <section class="settings-card" aria-labelledby="{uid}-then">
      <h4 class="settings-card__title" id="{uid}-then">{messages["automations.form.then"]}</h4>
      {#each draft.actions as row, index (row.uid)}
        <div class="editor__row" data-rule-action={row.type}>
          <div class="editor__fields">
            <label class="editor__field">
              <span>{fill(messages["automations.form.actionType"], { number: index + 1 })}</span>
              <select bind:value={row.type}>
                {#each ACTION_TYPES as type (type)}
                  <option value={type}>{messages[ACTION_LABELS[type]]}</option>
                {/each}
              </select>
            </label>
            {#if row.type === "set_property"}
              <label class="editor__field">
                <span>{messages["automations.form.key"]}</span>
                <input type="text" name="key" list="{uid}-properties" maxlength={RULE_KEY_MAX} autocomplete="off" autocapitalize="off" bind:value={row.key} />
              </label>
              <label class="editor__field">
                <span>{messages["automations.form.value"]}</span>
                <input type="text" name="value" maxlength={RULE_TEXT_MAX} autocomplete="off" bind:value={row.value} />
              </label>
            {:else if row.type === "add_tags"}
              <label class="editor__field">
                <span>{messages["automations.form.tags"]}</span>
                <input type="text" name="tags" autocomplete="off" autocapitalize="off" bind:value={row.tags} />
              </label>
            {:else if row.type === "move_to_space"}
              <label class="editor__field">
                <span>{messages["automations.form.space"]}</span>
                <input type="text" name="space" list="{uid}-spaces" maxlength={RULE_SPACE_MAX} autocomplete="off" bind:value={row.space} />
              </label>
            {:else if row.type === "make_task"}
              <label class="editor__field">
                <span>{messages["automations.form.due"]}</span>
                <select name="due" bind:value={row.dueMode}>
                  <option value="none">{messages["automations.form.due.none"]}</option>
                  <option value="relative">{messages["automations.form.due.relative"]}</option>
                  <option value="fixed">{messages["automations.form.due.fixed"]}</option>
                </select>
              </label>
              {#if row.dueMode === "relative"}
                <label class="editor__field">
                  <span>{messages["automations.form.days"]}</span>
                  <input type="number" name="days" min="0" max={RULE_DAYS_MAX} inputmode="numeric" bind:value={row.days} />
                </label>
              {:else if row.dueMode === "fixed"}
                <label class="editor__field">
                  <span>{messages["automations.form.date"]}</span>
                  <input type="date" name="date" bind:value={row.date} />
                </label>
              {/if}
              <p class="editor__hint">{messages["automations.form.dueHint"]}</p>
            {:else if row.type === "create_event"}
              <label class="editor__field">
                <span>{messages["automations.form.dateKey"]}</span>
                <input type="text" name="key" list="{uid}-properties" maxlength={RULE_KEY_MAX} autocomplete="off" autocapitalize="off" bind:value={row.key} />
              </label>
              <label class="editor__field">
                <span>{messages["automations.form.eventTitle"]}</span>
                <input type="text" name="title" maxlength={RULE_TEXT_MAX} autocomplete="off" bind:value={row.title} />
              </label>
              <p class="editor__hint">{messages["automations.form.titleHint"]}</p>
              <label class="editor__check">
                <input type="checkbox" name="yearly" bind:checked={row.yearly} />
                <span>{messages["automations.form.yearly"]}</span>
              </label>
            {:else if row.type === "notify"}
              <label class="editor__field">
                <span>{messages["automations.form.message"]}</span>
                <input type="text" name="message" maxlength={RULE_TEXT_MAX} autocomplete="off" bind:value={row.message} />
              </label>
              <p class="editor__hint">{messages["automations.form.titleHint"]}</p>
            {/if}
          </div>
          <button type="button" class="editor__remove" aria-label={fill(messages["automations.form.removeRow"], { number: index + 1 })} onclick={() => draft.actions.splice(index, 1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      {/each}
      <div class="editor__add">
        <button type="button" class="settings-btn" disabled={draft.actions.length >= RULE_MAX_ACTIONS} onclick={() => draft.actions.push(actionRow("add_tags"))} data-action="add-action">
          {messages["automations.form.addAction"]}
        </button>
      </div>
    </section>

    <datalist id="{uid}-spaces">
      {#each spaces as name (name)}<option value={name}></option>{/each}
    </datalist>
    <datalist id="{uid}-properties">
      {#each properties as name (name)}<option value={name}></option>{/each}
    </datalist>

    {#if starter}
      <p class="auto-notice">{messages["automations.form.starterOff"]}</p>
    {:else}
      <div class="settings-card">
        <SettingToggle label={messages["automations.form.enabled"]} bind:checked={draft.enabled} />
      </div>
    {/if}

    {#if problem}
      <p class="auto-notice" data-tone="error" role="alert" data-problem={problem}>
        {messages[`automations.problem.${problem}`]}
      </p>
    {/if}
    {#if failure}
      <p class="auto-notice" data-tone="error" role="alert">{failure}</p>
    {/if}

    <div class="settings-section__bar editor__bar" data-dirty={dirty ? "true" : undefined}>
      <button type="button" class="settings-btn" disabled={previewing} onclick={() => void runPreview()} data-action="preview">
        {previewing ? messages["automations.form.previewing"] : messages["automations.form.preview"]}
      </button>
      <div class="editor__bar-end">
        <button type="button" class="settings-btn settings-btn--ghost" onclick={leave} data-action="cancel">
          {messages["automations.cancel"]}
        </button>
        <button type="button" class="settings-btn settings-btn--primary" disabled={saving} onclick={() => void save()} data-action="save">
          {saving ? messages["automations.form.saving"] : messages["automations.form.save"]}
        </button>
      </div>
    </div>

    {#if preview}
      <RulePreview result={preview.result} stale={preview.signature !== matchSignature} {messages} />
    {/if}
  {/if}
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }

  .editor__block {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1rem;
  }

  .editor__row {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.85rem 0.6rem 0.85rem 1rem;
  }

  .editor__fields {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.7rem 0.8rem;
    min-width: 0;
  }

  /* The site styles every <label> as a small uppercase caption; these are ordinary fields. */
  .editor__field,
  .editor__check {
    min-width: 0;
    margin: 0;
    color: var(--color-primary);
    font-size: 0.84rem;
    font-weight: 600;
    letter-spacing: normal;
    text-transform: none;
  }

  .editor__field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .editor__check {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: 0.6rem;
    min-height: 40px;
    cursor: pointer;
  }

  .editor__check input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--color-tertiary);
  }

  .editor__field input,
  .editor__field select {
    width: 100%;
    min-height: 40px;
    padding: 0 0.65rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
    font-weight: 400;
    box-sizing: border-box;
  }

  .editor__field input:focus-visible,
  .editor__field select:focus-visible,
  .editor__check input:focus-visible,
  .editor__remove:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .editor__hint,
  .editor__none {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .editor__hint {
    grid-column: 1 / -1;
  }

  .editor__none {
    padding: 0.85rem 1rem;
  }

  .editor__remove {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    /* Level with the inputs, under their captions. */
    margin-top: 1.4rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .editor__remove:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .editor__add {
    padding: 0.7rem 1rem;
  }

  .editor__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.7rem 0.85rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
  }

  /* Only follows the viewport while there is something to save. */
  .editor__bar[data-dirty="true"] {
    position: sticky;
    bottom: 0.75rem;
    z-index: 2;
    border-color: var(--color-border-strong);
    box-shadow: var(--shadow-card-hover);
  }

  .editor__bar-end {
    display: flex;
    gap: 0.5rem;
    margin-left: auto;
  }

  @media (max-width: 679px) {
    .editor__fields {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
