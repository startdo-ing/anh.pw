<!-- Create or edit the details of one vault document. Files are handled by the list. -->
<script lang="ts">
  import { onMount } from "svelte"
  import { lifeRequest } from "../../lib/habits/client"
  import type { Translator } from "../../lib/i18n"
  import { toggleNumber } from "../../lib/notes/settings/format"
  import {
    DEFAULT_VAULT_REMINDER_DAYS,
    sanitizeVaultDocumentInput,
    VAULT_DOC_TYPES,
    VAULT_HOLDER_MAX,
    VAULT_NOTES_MAX,
    VAULT_REMINDER_CHOICES,
    VAULT_TITLE_MAX,
    type VaultDocType,
    type VaultDocumentDto,
    type VaultDocumentInput,
  } from "../../lib/vault/documents"
  import { VAULT_ACCEPT } from "../../lib/vault/files"

  interface Props {
    /** The document being edited; leave out to add one. */
    document?: VaultDocumentDto
    t: Translator["t"]
    saving: boolean
    error: string
    /** False when the vault key is missing: the file field is hidden. */
    canUpload: boolean
    onSubmit: (input: VaultDocumentInput, files: File[]) => void
    onCancel: () => void
  }

  const { document: doc, t, saving, error, canUpload, onSubmit, onCancel }: Props = $props()

  const uid = $props.id()

  // The form edits its own copy; the list replaces the document only after a save.
  // svelte-ignore state_referenced_locally
  let title = $state(doc?.title ?? "")
  // svelte-ignore state_referenced_locally
  let docType = $state<VaultDocType>(doc?.docType ?? "passport")
  // svelte-ignore state_referenced_locally
  let holderName = $state(doc?.holderName ?? "")
  // svelte-ignore state_referenced_locally
  let personId = $state(doc?.personId ?? "")
  // svelte-ignore state_referenced_locally
  let issueDateKey = $state(doc?.issueDateKey ?? "")
  // svelte-ignore state_referenced_locally
  let expiryDateKey = $state(doc?.expiryDateKey ?? "")
  // svelte-ignore state_referenced_locally
  let reminderDays = $state<number[]>([...(doc?.reminderDays ?? DEFAULT_VAULT_REMINDER_DAYS)])
  // svelte-ignore state_referenced_locally
  let notes = $state(doc?.notes ?? "")
  let files = $state.raw<File[]>([])
  let localError = $state("")
  let people = $state.raw<Array<{ id: string; name: string }>>([])
  let titleInput = $state<HTMLInputElement | null>(null)

  const ERROR_LABEL = {
    title: "life.vault.error.title",
    dates: "life.vault.error.dates",
    person: "life.vault.error.person",
  } as const

  onMount(() => {
    titleInput?.focus()
    void loadPeople()
  })

  async function loadPeople() {
    const result = await lifeRequest<{ people?: Array<{ id: string; name: string }> }>(
      "/api/notes/people",
    )
    if (!result.ok || !Array.isArray(result.data.people)) return
    people = result.data.people
      .map((person) => ({ id: person.id, name: person.name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    const checked = sanitizeVaultDocumentInput({
      title,
      docType,
      holderName,
      personId: personId || null,
      issueDateKey: issueDateKey || null,
      expiryDateKey: expiryDateKey || null,
      reminderDays,
      notes,
    })
    if (!checked.ok) {
      localError = t(ERROR_LABEL[checked.code])
      if (checked.code === "title") titleInput?.focus()
      return
    }
    localError = ""
    onSubmit(checked.value, files)
  }
</script>

<form class="life-form" onsubmit={submit} oninput={() => (localError = "")} novalidate data-vault-form>
  <h3 class="life-form-title">
    {doc ? t("life.vault.form.editTitle") : t("life.vault.form.newTitle")}
  </h3>

  <div class="life-field-row">
    <div class="life-field">
      <label for="{uid}-title">{t("life.vault.form.title")}</label>
      <input
        id="{uid}-title"
        class="life-input"
        type="text"
        maxlength={VAULT_TITLE_MAX}
        autocomplete="off"
        placeholder={t("life.vault.form.titlePlaceholder")}
        bind:value={title}
        bind:this={titleInput}
      />
    </div>
    <div class="life-field">
      <label for="{uid}-type">{t("life.vault.form.type")}</label>
      <select id="{uid}-type" class="life-input" bind:value={docType}>
        {#each VAULT_DOC_TYPES as option (option)}
          <option value={option}>{t(`life.vault.type.${option}`)}</option>
        {/each}
      </select>
    </div>
  </div>

  <div class="life-field-row">
    <div class="life-field">
      <label for="{uid}-holder">{t("life.vault.form.holder")}</label>
      <input
        id="{uid}-holder"
        class="life-input"
        type="text"
        maxlength={VAULT_HOLDER_MAX}
        autocomplete="off"
        placeholder={t("life.vault.form.holderPlaceholder")}
        bind:value={holderName}
      />
    </div>
    <div class="life-field">
      <label for="{uid}-person">{t("life.vault.form.person")}</label>
      <select id="{uid}-person" class="life-input" bind:value={personId}>
        <option value="">{t("life.vault.form.personNone")}</option>
        {#each people as person (person.id)}
          <option value={person.id}>{person.name}</option>
        {/each}
      </select>
    </div>
  </div>

  <div class="life-field-row">
    <div class="life-field">
      <label for="{uid}-issue">{t("life.vault.form.issued")}</label>
      <input id="{uid}-issue" class="life-input" type="date" bind:value={issueDateKey} />
    </div>
    <div class="life-field">
      <label for="{uid}-expiry">{t("life.vault.form.expires")}</label>
      <input id="{uid}-expiry" class="life-input" type="date" bind:value={expiryDateKey} />
    </div>
  </div>

  <fieldset class="life-field">
    <legend>{t("life.vault.form.reminders")}</legend>
    <div class="life-chips">
      {#each VAULT_REMINDER_CHOICES as days (days)}
        <button
          type="button"
          class="life-chip"
          aria-pressed={reminderDays.includes(days)}
          onclick={() =>
            (reminderDays = toggleNumber(reminderDays, days, !reminderDays.includes(days), "desc"))}
        >
          {t("life.vault.form.reminderDays", { count: days })}
        </button>
      {/each}
    </div>
    <p class="life-hint">{t("life.vault.form.remindersHint")}</p>
  </fieldset>

  <div class="life-field">
    <label for="{uid}-notes">{t("life.vault.form.notes")}</label>
    <textarea
      id="{uid}-notes"
      class="life-input"
      maxlength={VAULT_NOTES_MAX}
      placeholder={t("life.vault.form.notesPlaceholder")}
      bind:value={notes}
    ></textarea>
  </div>

  {#if !doc && canUpload}
    <div class="life-field">
      <label for="{uid}-files">{t("life.vault.form.files")}</label>
      <input
        id="{uid}-files"
        class="life-input file-input"
        type="file"
        accept={VAULT_ACCEPT}
        multiple
        onchange={(event) => (files = Array.from(event.currentTarget.files ?? []))}
      />
      <p class="life-hint">{t("life.vault.fileRules")}</p>
    </div>
  {/if}

  {#if localError || error}
    <p class="life-error" role="alert">{localError || error}</p>
  {/if}

  <div class="life-form-actions">
    <button type="submit" class="life-btn life-btn--primary" disabled={saving}>
      {saving ? t("life.common.saving") : doc ? t("life.common.save") : t("life.vault.form.create")}
    </button>
    <button type="button" class="life-btn life-btn--quiet" onclick={onCancel} disabled={saving}>
      {t("life.common.cancel")}
    </button>
  </div>
</form>

<style>
  .file-input {
    padding: 0.4rem;
    font-size: 0.84rem;
  }
</style>
