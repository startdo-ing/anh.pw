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

  <div class="settings-card vault" data-vault-status={vaultState}>
    <h3>{messages["life.settings.vault.title"]}</h3>
    <p class="vault-desc">{messages["life.settings.vault.desc"]}</p>
    {#if vaultState === "loading"}
      <p class="vault-desc" role="status">{messages["life.settings.vault.loading"]}</p>
    {:else if vaultState === "error" || !vault}
      <p class="vault-desc vault-warn" role="alert">{messages["life.settings.vault.failed"]}</p>
    {:else}
      <dl>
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
          <dd><code>{vault.directory}</code></dd>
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
    <a class="vault-link" href={buildModuleViewHref("money", { tab: "documents" })}>
      {messages["life.settings.vault.open"]}
      <span aria-hidden="true">→</span>
    </a>
  </div>
</SettingsSection>

<style>
  .money-currency {
    width: 6rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .vault {
    display: grid;
    gap: 0.6rem;
  }
  .vault h3 {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
  }
  .vault-desc {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.84rem;
    line-height: 1.5;
  }
  .vault-warn {
    color: var(--color-accent-rose);
    font-weight: 600;
  }
  .vault dl {
    display: grid;
    gap: 0;
    margin: 0;
  }
  .vault dl > div {
    display: grid;
    grid-template-columns: minmax(7rem, 11rem) minmax(0, 1fr);
    gap: 0.75rem;
    padding: 0.45rem 0;
    border-top: 1px solid var(--color-border);
    font-size: 0.88rem;
  }
  .vault dt {
    color: var(--color-secondary);
  }
  .vault dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .vault code {
    font-size: 0.8rem;
  }
  .vault-key {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.1rem 0.5rem;
    border-radius: 99px;
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
    font-size: 0.8rem;
    font-weight: 600;
  }
  .vault-key[data-key="ok"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }
  .vault-link {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    width: fit-content;
    min-height: 40px;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
  }
  .vault-link:hover {
    background: var(--color-surface-hover);
  }
  .vault-link:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }
</style>
