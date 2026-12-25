<!-- Inbox settings. Owned by workstream C. -->
<script lang="ts">
  import { onMount } from "svelte"
  import { fetchInbox, fileInboxItems } from "../../../lib/inbox/client"
  import { fill } from "../../../lib/inbox/format"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.inbox)
  const aiReady = $derived(settings.ai.allowPrivate && status.aiConfigured)

  /** Items still waiting: switching the Inbox off would hide them from every list. */
  let waiting = $state(0)
  let filing = $state(false)
  let fileOutcome = $state<"" | "done" | "failed">("")
  let filedCount = $state(0)

  async function countWaiting() {
    const result = await fetchInbox({ source: "all", q: "", limit: 1 })
    if (result.ok) waiting = result.waiting
  }

  onMount(() => void countWaiting())

  /** Files everything as it is, in batches. Each filing is logged and can be undone. */
  async function fileAll() {
    if (filing) return
    filing = true
    fileOutcome = ""
    let done = 0
    let failed = false
    for (let round = 0; round < 20; round++) {
      const page = await fetchInbox({ source: "all", q: "", limit: 50 })
      if (!page.ok) {
        failed = true
        break
      }
      if (page.items.length === 0) break
      const result = await fileInboxItems(page.items.map((item) => ({ id: item.id, decision: {} })))
      if (!result.ok) {
        failed = true
        break
      }
      const ok = result.results.filter((entry) => entry.ok).length
      done += ok
      if (ok === 0) {
        failed = true
        break
      }
    }
    filedCount = done
    fileOutcome = failed ? "failed" : "done"
    filing = false
    await countWaiting()
  }
</script>

<SettingsSection
  title={messages["settings.nav.inbox"]}
  description={messages["settings.inbox.desc"]}
  {messages}
  {draft}
  onSave={() => void draft.save((inbox) => onSave({ inbox }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.inbox.enabled"]}
      hint={messages["settings.inbox.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
    <SettingToggle
      label={messages["settings.inbox.autoTriage"]}
      hint={messages["settings.inbox.autoTriage.hint"]}
      bind:checked={draft.value.autoTriage}
    />
  </div>

  {#if !draft.value.enabled && waiting > 0}
    <div class="inbox-waiting" role="status" data-inbox-waiting-warning>
      <p>{fill(messages["capture.settings.inbox.waitingOff"], { count: waiting })}</p>
      <button type="button" class="settings-btn" disabled={filing} onclick={() => void fileAll()}>
        {filing ? messages["capture.settings.inbox.filing"] : messages["capture.settings.inbox.fileAll"]}
      </button>
    </div>
  {/if}
  {#if fileOutcome === "done" && filedCount > 0}
    <p class="settings-inline-note" role="status">
      {fill(messages["capture.settings.inbox.filedAll"], { count: filedCount })}
    </p>
  {:else if fileOutcome === "failed"}
    <p class="settings-inline-note" role="alert">{messages["capture.settings.inbox.fileFailed"]}</p>
  {/if}

  {#if !aiReady}
    <p class="settings-inline-note">
      {messages["capture.settings.inbox.aiNote"]}
      <a href="/notes/settings?section=ai">{messages["inbox.ai.openSettings"]}</a>
    </p>
  {/if}

  <p class="settings-inline-note">
    <a href="/notes?view=inbox">{messages["notesView.inbox"]} →</a>
  </p>
</SettingsSection>

<style>
  .inbox-waiting {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 1rem;
    padding: 0.8rem 1rem;
    border-radius: var(--radius-lg, 10px);
    background: var(--color-accent-amber-soft);
  }

  .inbox-waiting p {
    flex: 1 1 16rem;
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--color-primary);
  }
</style>
