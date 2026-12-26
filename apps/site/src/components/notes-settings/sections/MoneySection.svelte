<!--
  Money settings (workstream D): the default currency, and the state of the
  document vault (key set or not, where files live, how much is stored).
  Keys in lib/notes/settings/money.ts, copy in lib/i18n/modules/life.ts.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { lifeRequest } from "../../../lib/habits/client"
  import { buildModuleViewHref } from "../../../lib/notes/modules"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import { formatVaultBytes } from "../../../lib/vault/files"
  import type { VaultStatus } from "../../../lib/vault/model"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.money)
  const uid = $props.id()

  let vault = $state.raw<VaultStatus | null>(null)
  let vaultState = $state<"loading" | "ready" | "error">("loading")

  const KEY_LABEL = {
    ok: "life.settings.vault.keyOk",
    missing: "life.settings.vault.keyMissing",
    weak: "life.settings.vault.keyWeak",
  } as const

  onMount(async () => {
    const result = await lifeRequest<{ status: VaultStatus }>("/api/notes/vault/status")
    if (result.ok) {
      vault = result.data.status
      vaultState = "ready"
    } else {
      vaultState = "error"
    }
  })
</script>

<SettingsSection
  title={messages["settings.nav.money"]}
  description={messages["settings.money.desc"]}
  note={messages["life.settings.money.note"]}
  {messages}
  {draft}
  onSave={() => void draft.save((money) => onSave({ money }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingField
      label={messages["settings.money.defaultCurrency"]}
      hint={messages["settings.money.defaultCurrency.hint"]}
      for="{uid}-currency"
    >
      <input
        id="{uid}-currency"
        type="text"
        class="money-currency"
        maxlength="3"
        pattern={"[A-Za-z]{3}"}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        value={draft.value.defaultCurrency}
        oninput={(event) => {
          draft.value.defaultCurrency = event.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, "")
        }}
      />
    </SettingField>
  </div>

  <section class="settings-card" data-vault-status={vaultState} aria-labelledby="{uid}-vault-title">
    <h3 class="settings-card__title" id="{uid}-vault-title">{messages["life.settings.vault.title"]}</h3>
    <div class="vault">
      <p class="vault-desc">{messages["life.settings.vault.desc"]}</p>
      {#if vaultState === "loading"}
        <p class="vault-desc" role="status">{messages["life.settings.vault.loading"]}</p>
      {:else if vaultState === "error" || !vault}
        <p class="vault-desc vault-warn" role="alert">{messages["life.settings.vault.failed"]}</p>
      {:else}
        <dl class="vault-stats">
          <div>
            <dt>{messages["life.settings.vault.key"]}</dt>
            <dd>
              <span class="vault-key" data-key={vault.keyState}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  {#if vault.keyState === "ok"}
                    <path d="M20 6 9 17l-5-5" />
                  {:else}
                    <path d="M12 6v8M12 18v.500" />
                  {/if}
                </svg>
                {messages[KEY_LABEL[vault.keyState]]}
              </span>
            </dd>
          </div>
          <div>
            <dt>{messages["life.settings.vault.location"]}</dt>
            <dd><code class="vault-path">{vault.directory}</code></dd>
          </div>
          <div>
            <dt>{messages["life.settings.vault.documents"]}</dt>
            <dd>{vault.documentCount}</dd>
          </div>
          <div>
            <dt>{messages["life.settings.vault.files"]}</dt>
            <dd>{vault.fileCount}</dd>
          </div>
          <div>
            <dt>{messages["life.settings.vault.size"]}</dt>
            <dd>{formatVaultBytes(vault.totalBytes)}</dd>
          </div>
        </dl>
        {#if vault.filesOnDisk !== vault.fileCount}
          <p class="vault-desc vault-warn" role="alert">
            {messages["life.settings.vault.mismatch"]
              .replace("{disk}", String(vault.filesOnDisk))
              .replace("{db}", String(vault.fileCount))}
          </p>
        {/if}
        <p class="vault-desc">{messages["life.settings.vault.keyHint"]}</p>
      {/if}
      <div class="vault-actions">
        <a class="settings-btn vault-link" href={buildModuleViewHref("money", { tab: "documents" })}>
          {messages["life.settings.vault.open"]}
          <span aria-hidden="true">→</span>
        </a>
      </div>
    </div>
  </section>
</SettingsSection>

<style>
  :global(.setting-field__control) input[type="text"].money-currency {
    width: 6.5rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .vault {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.9rem 1rem 1rem;
    min-width: 0;
  }

  .vault-desc {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.84rem;
    line-height: 1.5;
    text-wrap: pretty;
  }

  .vault-warn {
    color: var(--color-accent-rose);
    font-weight: 600;
  }

  .vault-stats {
    display: flex;
    flex-direction: column;
    margin: 0;
    border-top: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
  }

  .vault-stats > div {
    display: grid;
    grid-template-columns: minmax(7.5rem, 11rem) minmax(0, 1fr);
    align-items: baseline;
    gap: 0.35rem 0.75rem;
    padding: 0.55rem 0;
    font-size: 0.86rem;
  }

  .vault-stats > div + div {
    border-top: 1px solid var(--color-border);
  }

  .vault-stats dt {
    color: var(--color-secondary);
    font-weight: 500;
  }

  .vault-stats dd {
    margin: 0;
    color: var(--color-primary);
    font-variant-numeric: tabular-nums;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .vault-path {
    display: inline-block;
    max-width: 100%;
    padding: 0.15rem 0.45rem;
    border-radius: var(--radius-sm, 4px);
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
    color: var(--color-primary);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.78rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
    box-sizing: border-box;
  }

  .vault-key {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.2rem 0.55rem;
    border-radius: var(--radius-sm, 4px);
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.3;
  }

  .vault-key[data-key="ok"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .vault-actions {
    display: flex;
    align-items: center;
    padding-top: 0.15rem;
  }

  .vault-link {
    width: fit-content;
  }

  @media (max-width: 520px) {
    .vault-stats > div {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.2rem;
    }
  }
</style>
