<!--
  Documents tab of the Money view: the vault. Lists documents by how soon they
  expire; one can be open at a time (`m_doc`) to see its details and files.
  Files are downloaded through the signed-in route only; nothing here has a
  public address.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import type { Translator } from "../../lib/i18n"
  import { formatDateKeyShort } from "../../lib/money/format"
  import { daysBetweenKeys } from "../../lib/money/spend"
  import {
    createVaultDocumentRequest,
    deleteVaultDocumentRequest,
    deleteVaultFileRequest,
    fetchVault,
    precheckVaultFile,
    updateVaultDocumentRequest,
    uploadVaultFile,
    vaultFileUrl,
  } from "../../lib/vault/client"
  import type { VaultKeyState } from "../../lib/vault/crypto"
  import {
    sortVaultDocuments,
    type VaultDocumentDto,
    type VaultDocumentInput,
    type VaultExpiryState,
    vaultExpiryState,
  } from "../../lib/vault/documents"
  import {
    formatVaultBytes,
    isVaultImage,
    VAULT_ACCEPT,
    VAULT_MAX_FILES_PER_DOCUMENT,
  } from "../../lib/vault/files"
  import VaultForm from "./VaultForm.svelte"

  interface Props {
    todayKey: string
    selectedId: string
    dateLocale: string
    t: Translator["t"]
    onSelect: (id: string | null) => void
    onNotify: (message: string, tone?: "info" | "success" | "error") => void
  }

  const { todayKey, selectedId, dateLocale, t, onSelect, onNotify }: Props = $props()

  let status = $state<"loading" | "ready" | "error">("loading")
  let documents = $state.raw<VaultDocumentDto[]>([])
  let keyState = $state<VaultKeyState>("ok")
  let serverToday = $state("")
  let creating = $state(false)
  let editingId = $state<string | null>(null)
  let saving = $state(false)
  let formError = $state("")
  let uploadingFor = $state<string | null>(null)
  let confirmDelete = $state<string | null>(null)
  let confirmFile = $state<string | null>(null)

  const today = $derived(serverToday || todayKey)
  const sorted = $derived(sortVaultDocuments(documents, today))
  const canUpload = $derived(keyState === "ok")
  const year = $derived(today.slice(0, 4))

  const UPLOAD_ERROR = {
    empty: "life.vault.error.empty",
    too_large: "life.vault.error.tooLarge",
    type: "life.vault.error.type",
    too_many: "life.vault.error.tooMany",
    key_missing: "life.vault.error.key",
    key_weak: "life.vault.error.key",
    storage: "life.vault.error.key",
    not_found: "life.vault.error.gone",
  } as const

  async function load() {
    const result = await fetchVault()
    if (!result.ok) {
      status = "error"
      return
    }
    documents = result.data.documents
    keyState = result.data.keyState
    serverToday = result.data.todayKey
    status = "ready"
  }

  onMount(() => {
    void load()
  })

  function replaceDocument(next: VaultDocumentDto) {
    documents = documents.map((item) => (item.id === next.id ? next : item))
  }

  function uploadErrorText(code: string | null, status: number): string {
    if (status === 429) return t("life.common.tooMany")
    if (code && code in UPLOAD_ERROR) return t(UPLOAD_ERROR[code as keyof typeof UPLOAD_ERROR])
    return t("life.vault.error.upload")
  }

  /** Uploads files one at a time; returns how many were stored. */
  async function uploadFiles(documentId: string, files: readonly File[]): Promise<number> {
    let stored = 0
    uploadingFor = documentId
    for (const file of files) {
      const rejected = await precheckVaultFile(file)
      if (rejected) {
        onNotify(`${file.name}: ${uploadErrorText(rejected, 400)}`, "error")
        continue
      }
      const result = await uploadVaultFile(documentId, file)
      if (!result.ok) {
        onNotify(`${file.name}: ${uploadErrorText(result.code, result.status)}`, "error")
        continue
      }
      stored += 1
      const target = documents.find((item) => item.id === documentId)
      if (target) replaceDocument({ ...target, files: [...target.files, result.data.file] })
    }
    uploadingFor = null
    return stored
  }

  async function create(input: VaultDocumentInput, files: File[]) {
    saving = true
    formError = ""
    const result = await createVaultDocumentRequest(input)
    if (!result.ok) {
      saving = false
      formError = result.status === 429 ? t("life.common.tooMany") : t("life.common.saveFailed")
      return
    }
    documents = [...documents, result.data.document]
    creating = false
    saving = false
    onSelect(result.data.document.id)
    const stored = files.length > 0 ? await uploadFiles(result.data.document.id, files) : 0
    onNotify(
      files.length > 0
        ? t("life.vault.createdWithFiles", { count: stored })
        : t("life.vault.created"),
      "success",
    )
  }

  async function save(doc: VaultDocumentDto, input: VaultDocumentInput) {
    saving = true
    formError = ""
    const result = await updateVaultDocumentRequest(doc.id, input)
    saving = false
    if (!result.ok) {
      formError = result.status === 429 ? t("life.common.tooMany") : t("life.common.saveFailed")
      return
    }
    replaceDocument(result.data.document)
    editingId = null
    onNotify(t("life.common.saved"), "success")
  }

  async function remove(doc: VaultDocumentDto) {
    const result = await deleteVaultDocumentRequest(doc.id)
    confirmDelete = null
    if (!result.ok) {
      onNotify(t("life.common.deleteFailed"), "error")
      return
    }
    documents = documents.filter((item) => item.id !== doc.id)
    if (selectedId === doc.id) onSelect(null)
    onNotify(t("life.vault.deleted", { count: result.data.filesRemoved }), "success")
  }

  async function removeFile(doc: VaultDocumentDto, fileId: string) {
    const result = await deleteVaultFileRequest(fileId)
    confirmFile = null
    if (!result.ok) {
      onNotify(t("life.common.deleteFailed"), "error")
      return
    }
    replaceDocument({ ...doc, files: doc.files.filter((file) => file.id !== fileId) })
    onNotify(t("life.vault.fileRemoved"), "success")
  }

  async function addFiles(doc: VaultDocumentDto, input: HTMLInputElement) {
    const files = Array.from(input.files ?? [])
    input.value = ""
    if (files.length === 0) return
    const stored = await uploadFiles(doc.id, files)
    if (stored > 0) onNotify(t("life.vault.filesAdded", { count: stored }), "success")
  }

  function expiryText(doc: VaultDocumentDto, state: VaultExpiryState): string {
    if (state === "none" || !doc.expiryDateKey) return t("life.vault.state.none")
    const days = daysBetweenKeys(today, doc.expiryDateKey)
    if (state === "expired") {
      return days === -1
        ? t("life.vault.state.expiredYesterday")
        : t("life.vault.state.expired", { count: -days })
    }
    if (state === "expiring") {
      if (days === 0) return t("life.vault.state.expiresToday")
      return days === 1
        ? t("life.vault.state.expiresTomorrow")
        : t("life.vault.state.expiring", { count: days })
    }
    return t("life.vault.state.valid")
  }

  const TONE: Record<VaultExpiryState, string | undefined> = {
    expired: "bad",
    expiring: "warn",
    valid: "good",
    none: undefined,
  }
</script>

{#snippet stateIcon(state: VaultExpiryState)}
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if state === "valid"}
      <path d="M20 6 9 17l-5-5" />
    {:else if state === "expiring"}
      <path d="M12 7v6l3.500 2" /><circle cx="12" cy="12" r="9.500" />
    {:else if state === "expired"}
      <path d="M12 7v6M12 17v.500" />
    {/if}
  </svg>
{/snippet}

{#if status === "ready" && keyState !== "ok"}
  <div class="life-notice" role="status" data-vault-key={keyState}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.500" y="10.500" width="15" height="10" rx="2" /><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3" /></svg>
    <div>
      <p><strong>{t("life.vault.keyTitle")}</strong></p>
      <p>{keyState === "weak" ? t("life.vault.keyWeak") : t("life.vault.keyMissing")}</p>
    </div>
  </div>
{/if}

<div class="toolbar">
  <p class="life-sub">{t("life.vault.intro")}</p>
  <button
    type="button"
    class="life-btn life-btn--primary"
    data-action="new-document"
    onclick={() => {
      formError = ""
      creating = true
    }}
  >
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    {t("life.vault.new")}
  </button>
</div>

{#if creating}
  <div class="life-card new-doc">
    <VaultForm
      {t}
      {saving}
      error={formError}
      {canUpload}
      onSubmit={(input, files) => void create(input, files)}
      onCancel={() => (creating = false)}
    />
  </div>
{/if}

{#if status === "loading"}
  <div class="life-list" aria-busy="true" aria-label={t("notesModule.loading")}>
    {#each [0, 1, 2] as row (row)}<div class="life-skeleton"></div>{/each}
  </div>
{:else if status === "error"}
  <div class="life-card life-state" role="alert">
    <h3>{t("life.vault.loadFailed")}</h3>
    <p>{t("life.common.loadFailedHint")}</p>
    <button
      type="button"
      class="life-btn"
      onclick={() => {
        status = "loading"
        void load()
      }}
    >
      {t("notesModule.retry")}
    </button>
  </div>
{:else if sorted.length === 0 && !creating}
  <div class="life-card life-state" data-empty>
    <span class="life-state-icon">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 13h6M9 17h4" /></svg>
    </span>
    <h3>{t("life.vault.emptyTitle")}</h3>
    <p>{t("life.vault.emptyBody")}</p>
  </div>
{:else}
  <ul class="life-list" data-vault-list>
    {#each sorted as doc (doc.id)}
      {@const state = vaultExpiryState(doc.expiryDateKey, doc.reminderDays, today)}
      {@const expanded = selectedId === doc.id}
      <li class="life-card doc" data-doc={doc.id} data-state={state}>
        <button
          type="button"
          class="life-row doc-head"
          aria-expanded={expanded}
          aria-controls="vault-doc-{doc.id}"
          onclick={() => {
            editingId = null
            confirmDelete = null
            onSelect(expanded ? null : doc.id)
          }}
        >
          <span class="doc-text">
            <span class="life-row-title">{doc.title}</span>
            <span class="life-row-meta">
              <span>{t(`life.vault.type.${doc.docType}`)}</span>
              {#if doc.personName || doc.holderName}
                <span>· {doc.personName || doc.holderName}</span>
              {/if}
              <span>· {t("life.vault.fileCount", { count: doc.files.length })}</span>
            </span>
          </span>
          <span class="life-row-end">
            <span class="life-badge" data-tone={TONE[state]} data-expiry-state={state}>
              {@render stateIcon(state)}
              {expiryText(doc, state)}
            </span>
            {#if doc.expiryDateKey}
              <span class="life-muted">{formatDateKeyShort(doc.expiryDateKey, dateLocale, year)}</span>
            {/if}
          </span>
        </button>

        {#if expanded}
          <div class="doc-detail" id="vault-doc-{doc.id}">
            {#if editingId === doc.id}
              <VaultForm
                document={doc}
                {t}
                {saving}
                error={formError}
                {canUpload}
                onSubmit={(input) => void save(doc, input)}
                onCancel={() => (editingId = null)}
              />
            {:else}
              <dl class="facts">
                {#if doc.holderName || doc.personName}
                  <div>
                    <dt>{t("life.vault.form.holder")}</dt>
                    <dd>
                      {doc.holderName || doc.personName}
                      {#if doc.personName && doc.holderName && doc.personName !== doc.holderName}
                        <span class="life-muted">({doc.personName})</span>
                      {/if}
                    </dd>
                  </div>
                {/if}
                {#if doc.issueDateKey}
                  <div>
                    <dt>{t("life.vault.form.issued")}</dt>
                    <dd>{formatDateKeyShort(doc.issueDateKey, dateLocale)}</dd>
                  </div>
                {/if}
                <div>
                  <dt>{t("life.vault.form.expires")}</dt>
                  <dd>
                    {doc.expiryDateKey
                      ? formatDateKeyShort(doc.expiryDateKey, dateLocale)
                      : t("life.vault.state.none")}
                  </dd>
                </div>
                {#if doc.expiryDateKey}
                  <div>
                    <dt>{t("life.vault.form.reminders")}</dt>
                    <dd>
                      {doc.reminderDays.length > 0
                        ? doc.reminderDays
                            .map((days) => t("life.vault.form.reminderDays", { count: days }))
                            .join(", ")
                        : t("life.vault.noReminders")}
                    </dd>
                  </div>
                {/if}
              </dl>
              {#if doc.notes}<p class="doc-notes">{doc.notes}</p>{/if}

              <h4 class="files-title">{t("life.vault.files")}</h4>
              {#if doc.files.length === 0}
                <p class="life-hint">{t("life.vault.noFiles")}</p>
              {:else}
                <ul class="files">
                  {#each doc.files as file (file.id)}
                    <li data-file={file.id}>
                      <span class="file-icon" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          {#if isVaultImage(file.mime)}
                            <rect x="3.500" y="4.500" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.500" /><path d="m4 17 5-4.500 3.500 3 3-2.500 4.500 4" />
                          {:else}
                            <path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 13h6M9 17h4" />
                          {/if}
                        </svg>
                      </span>
                      <span class="file-text">
                        <span class="file-name">{file.name}</span>
                        <span class="life-muted">{formatVaultBytes(file.sizeBytes)}</span>
                      </span>
                      {#if confirmFile === file.id}
                        <button
                          type="button"
                          class="life-btn life-btn--danger life-btn--small"
                          data-action="file-delete-confirm"
                          onclick={() => void removeFile(doc, file.id)}
                        >
                          {t("life.vault.fileRemoveYes")}
                        </button>
                        <button type="button" class="life-btn life-btn--small" onclick={() => (confirmFile = null)}>
                          {t("life.common.keep")}
                        </button>
                      {:else}
                        <a
                          class="life-btn life-btn--small"
                          href={vaultFileUrl(file.id)}
                          download={file.name}
                          data-action="download"
                        >
                          {t("life.vault.download")}
                        </a>
                        <button
                          type="button"
                          class="life-icon-btn"
                          aria-label={t("life.vault.fileRemove", { name: file.name })}
                          title={t("life.vault.fileRemove", { name: file.name })}
                          data-action="file-delete"
                          onclick={() => (confirmFile = file.id)}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                        </button>
                      {/if}
                    </li>
                  {/each}
                </ul>
              {/if}

              {#if canUpload && doc.files.length < VAULT_MAX_FILES_PER_DOCUMENT}
                <div class="add-file">
                  <label class="life-btn life-btn--small" data-busy={uploadingFor === doc.id ? "" : undefined}>
                    <input
                      class="life-sr"
                      type="file"
                      accept={VAULT_ACCEPT}
                      multiple
                      disabled={uploadingFor !== null}
                      data-action="add-file"
                      onchange={(event) => void addFiles(doc, event.currentTarget)}
                    />
                    {uploadingFor === doc.id ? t("life.vault.uploading") : t("life.vault.addFile")}
                  </label>
                  <span class="life-hint">{t("life.vault.fileRules")}</span>
                </div>
              {:else if !canUpload}
                <p class="life-hint">{t("life.vault.uploadOff")}</p>
              {/if}

              <div class="life-form-actions doc-actions">
                {#if confirmDelete === doc.id}
                  <p class="confirm" role="alert">
                    {t("life.vault.deleteConfirm", { count: doc.files.length })}
                  </p>
                  <button
                    type="button"
                    class="life-btn life-btn--danger life-btn--small"
                    data-action="delete-confirm"
                    onclick={() => void remove(doc)}
                  >
                    {t("life.vault.deleteYes")}
                  </button>
                  <button type="button" class="life-btn life-btn--small" onclick={() => (confirmDelete = null)}>
                    {t("life.common.keep")}
                  </button>
                {:else}
                  <button
                    type="button"
                    class="life-btn life-btn--small"
                    data-action="edit"
                    onclick={() => {
                      formError = ""
                      editingId = doc.id
                    }}
                  >
                    {t("life.common.edit")}
                  </button>
                  <button
                    type="button"
                    class="life-btn life-btn--quiet life-btn--small"
                    data-action="delete"
                    onclick={() => (confirmDelete = doc.id)}
                  >
                    {t("life.common.delete")}
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem 1rem;
    margin-bottom: 0.9rem;
  }
  .toolbar :global(.life-sub) {
    flex: 1 1 18rem;
    margin: 0;
  }
  .new-doc {
    margin-bottom: 0.9rem;
  }

  .doc {
    overflow: hidden;
  }
  .doc-head {
    min-height: 60px;
    padding: 0.6rem 0.95rem;
    border-radius: 0;
  }
  .doc-text {
    min-width: 0;
  }
  .doc-detail {
    display: grid;
    gap: 0.85rem;
    padding: 0.9rem 0.95rem 1rem;
    border-top: 1px solid var(--color-border);
  }
  .doc-detail :global(.life-form) {
    padding: 0;
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9.500rem, 1fr));
    gap: 0.6rem 1rem;
    margin: 0;
  }
  .facts dt {
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 600;
  }
  .facts dd {
    margin: 0.1rem 0 0;
    font-size: 0.9rem;
    overflow-wrap: anywhere;
  }
  .doc-notes {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .files-title {
    margin: 0.2rem 0 -0.4rem;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 650;
  }
  .files {
    display: grid;
    gap: 0.15rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .files li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 48px;
    padding: 0.25rem 0;
  }
  .files li + li {
    border-top: 1px solid var(--color-border);
  }
  .file-icon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-md);
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
  }
  .file-text {
    display: grid;
    flex: 1;
    min-width: 0;
    font-size: 0.78rem;
  }
  .file-name {
    overflow: hidden;
    font-size: 0.88rem;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .add-file {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.75rem;
  }
  .add-file label {
    position: relative;
  }
  .add-file label:focus-within {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }
  .add-file label[data-busy] {
    opacity: 0.6;
    cursor: progress;
  }
  .doc-actions {
    padding-top: 0.2rem;
  }
  .confirm {
    flex-basis: 100%;
    margin: 0;
    font-size: 0.86rem;
    font-weight: 600;
  }

  @media (max-width: 639px) {
    .doc-head {
      grid-template-columns: minmax(0, 1fr);
    }
    .doc-head :global(.life-row-end) {
      flex-direction: row;
      align-items: center;
      gap: 0.5rem;
    }
  }
</style>
