<!--
  Automations settings: the on/off switch and the owner's rules. The open
  screen is in the address: the list, a rule being edited (`edit=<id>|new` or
  `starter=<key>`), or one rule's run log (`log=<id>&page=<n>`).
-->
<script lang="ts">
  import { untrack } from "svelte"
  import { fetchRules } from "../../../lib/automations/client"
  import { type AutomationRuleDto, isStarterKey } from "../../../lib/automations/model"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import RuleEditor from "../../automations/RuleEditor.svelte"
  import RuleList from "../../automations/RuleList.svelte"
  import RuleRuns from "../../automations/RuleRuns.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, locale, params, onParamsChange, onSave }: NotesSettingsSectionProps =
    $props()

  const draft = new SectionDraft(() => settings.automations)

  let rules = $state.raw<AutomationRuleDto[]>([])
  let loadState = $state<"loading" | "ready" | "error">("loading")
  let latestRequest = 0

  const logId = $derived(params.log ?? "")
  const editId = $derived(params.edit ?? "")
  const starterKey = $derived(isStarterKey(params.starter) ? params.starter : null)
  const screen = $derived(logId ? "log" : editId || starterKey ? "editor" : "list")
  const screenKey = $derived(`${screen}:${logId}:${editId}:${starterKey ?? ""}`)
  const page = $derived(Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1))

  async function load() {
    const request = ++latestRequest
    if (loadState !== "ready") loadState = "loading"
    const result = await fetchRules()
    if (request !== latestRequest) return
    if (result.ok) {
      rules = result.rules
      loadState = "ready"
    } else if (loadState !== "ready") {
      loadState = "error"
    }
  }

  // Arriving on the list (first render, back, after saving) reads the rules again.
  $effect(() => {
    void screenKey
    untrack(() => {
      if (screen === "list" || loadState !== "ready") void load()
    })
  })

  /** Screens opened after the first one take the keyboard focus; the page load does not. */
  const firstScreen = untrack(() => screenKey)
  let moved = false

  function focusOnOpen(node: HTMLElement) {
    moved ||= untrack(() => screenKey) !== firstScreen
    if (moved) node.focus()
  }

  function replaceRule(rule: AutomationRuleDto) {
    // A reload that was already on its way would bring back the old state.
    latestRequest += 1
    rules = rules.some((item) => item.id === rule.id)
      ? rules.map((item) => (item.id === rule.id ? rule : item))
      : [...rules, rule]
  }

  function dropRule(id: string) {
    latestRequest += 1
    rules = rules.filter((item) => item.id !== id)
  }
</script>

<SettingsSection
  title={messages["settings.nav.automations"]}
  description={messages["settings.automations.desc"]}
  {messages}
  draft={screen === "list" || draft.dirty ? draft : undefined}
  onSave={() => void draft.save((automations) => onSave({ automations }))}
  onDiscard={() => draft.reset()}
>
  {#if screen === "list"}
    <div class="settings-card">
      <SettingToggle
        label={messages["settings.automations.enabled"]}
        hint={messages["settings.automations.enabled.hint"]}
        bind:checked={draft.value.enabled}
      />
    </div>
  {/if}

  {#if loadState === "loading"}
    <div class="settings-card auto-state" role="status">
      <p>{messages["automations.loading"]}</p>
    </div>
  {:else if loadState === "error"}
    <div class="settings-card auto-state" role="alert">
      <p>{messages["automations.loadFailed"]}</p>
      <button type="button" class="settings-btn" onclick={() => void load()}>
        {messages["automations.retry"]}
      </button>
    </div>
  {:else}
    {#key screenKey}
      {#if screen === "log"}
        <RuleRuns
          rule={rules.find((rule) => rule.id === logId) ?? null}
          {page}
          {messages}
          {locale}
          {focusOnOpen}
          onBack={() => onParamsChange({})}
          onPage={(next, replace) =>
            onParamsChange(next > 1 ? { log: logId, page: String(next) } : { log: logId }, { replace })}
        />
      {:else if screen === "editor"}
        <RuleEditor
          {rules}
          {editId}
          {starterKey}
          {messages}
          {focusOnOpen}
          onClose={() => onParamsChange({})}
          onSaved={(rule) => {
            replaceRule(rule)
            // Replaced, so that Back does not reopen a form that would add the rule twice.
            onParamsChange({}, { replace: true })
          }}
          onOpenExisting={(id) => onParamsChange({ edit: id }, { replace: true })}
        />
      {:else}
        <RuleList
          {rules}
          {messages}
          {locale}
          {focusOnOpen}
          enabled={settings.automations.enabled}
          onOpen={onParamsChange}
          onChanged={replaceRule}
          onRemoved={dropRule}
        />
      {/if}
    {/key}
  {/if}
</SettingsSection>

<style>
  :global(.auto-state) {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    padding: 1.6rem 1rem;
    text-align: center;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  :global(.settings-card.auto-state > * + *) {
    border-top: 0;
  }

  :global(.auto-state p) {
    margin: 0;
    max-width: 34rem;
  }

  :global(.auto-notice) {
    margin: 0;
    padding: 0.55rem 0.7rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  :global(.auto-notice[data-tone="error"]) {
    background: var(--color-accent-rose-soft);
  }

  :global(.auto-notice[data-tone="warn"]) {
    background: var(--color-accent-amber-soft);
  }

  :global(.auto-badge[data-tone="muted"]) {
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
  }

  :global(.auto-badge[data-tone="ok"]) {
    background: var(--color-accent-emerald-soft, var(--color-surface-subtle));
    color: var(--color-accent-emerald);
  }

  :global(.auto-badge[data-tone="error"]) {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  :global(.auto-head) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
  }

  :global(.auto-head h3) {
    margin: 0;
    min-width: 0;
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--color-primary);
    overflow-wrap: anywhere;
  }

  :global(.auto-head h3:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  :global(.auto-actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  :global(.auto-danger) {
    border-color: var(--color-accent-rose);
    background: var(--color-accent-rose);
    color: #fff;
  }

  :global(.settings-btn.auto-danger:hover:not(:disabled)) {
    background: color-mix(in oklab, var(--color-accent-rose) 88%, #000);
  }
</style>
