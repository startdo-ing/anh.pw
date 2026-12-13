<script lang="ts">
  import { uploadNoteMediaFile } from "../lib/notes/clipboard"
  import {
    getInitials,
    PERSON_CIRCLE_META,
    PERSON_CIRCLES,
    type PersonCircle,
    type PersonQuickFact,
    type PersonSummaryDto,
  } from "../lib/relationships/peopleHelpers"
  import { toast } from "../lib/toast"

  interface Props {
    open: boolean
    allPeople: PersonSummaryDto[]
    onClose: () => void
    onSaved: (person: PersonSummaryDto, isNew: boolean) => void
  }

  const { open, allPeople, onClose, onSaved }: Props = $props()

  const CADENCE_OPTIONS: Array<{ value: string; label: string }> = [
    { value: "", label: "No keep-in-touch reminder" },
    { value: "7", label: "Every week (7 days)" },
    { value: "14", label: "Every 2 weeks (14 days)" },
    { value: "30", label: "Every month (30 days)" },
    { value: "60", label: "Every 2 months (60 days)" },
    { value: "90", label: "Every quarter (90 days)" },
    { value: "180", label: "Every 6 months (180 days)" },
  ]

  interface EditableQuickFact extends PersonQuickFact {
    id: string
  }

  function focusOnMount(node: HTMLElement) {
    queueMicrotask(() => node.focus())
  }

  let editingId = $state<string | null>(null)
  let name = $state("")
  let nickname = $state("")
  let avatarUrl = $state("")
  let avatarMediaAssetId = $state<string | null>(null)
  let circle = $state<PersonCircle>("close")
  let cadenceStr = $state("30")
  let role = $state("")
  let organization = $state("")
  let location = $state("")
  let memoryCue = $state("")
  let howWeMet = $state("")
  let introducedByPersonId = $state("")
  let tagsInput = $state("")
  let quickFacts = $state<EditableQuickFact[]>([])
  let birthdayMonth = $state("")
  let birthdayDay = $state("")
  let birthdayYear = $state("")
  let birthdayIsLunar = $state(false)
  let notes = $state("")

  let isSaving = $state(false)
  let isUploadingAvatar = $state(false)
  let errorMsg = $state<string | null>(null)
  let avatarFileInput = $state<HTMLInputElement | null>(null)

  const introducerOptions = $derived(
    allPeople.filter((p) => !p.isArchived && p.id !== editingId),
  )

  export function openForCreate(prefillName = "") {
    editingId = null
    name = prefillName
    nickname = ""
    avatarUrl = ""
    avatarMediaAssetId = null
    circle = "close"
    cadenceStr = "30"
    role = ""
    organization = ""
    location = ""
    memoryCue = ""
    howWeMet = ""
    introducedByPersonId = ""
    tagsInput = ""
    quickFacts = []
    birthdayMonth = ""
    birthdayDay = ""
    birthdayYear = ""
    birthdayIsLunar = false
    notes = ""
    errorMsg = null
  }

  export function openForEdit(person: PersonSummaryDto) {
    editingId = person.id
    name = person.name
    nickname = person.nickname ?? ""
    avatarUrl = person.avatarUrl ?? ""
    avatarMediaAssetId = person.avatarMediaAssetId ?? null
    circle = person.circle
    cadenceStr = person.cadenceDays ? String(person.cadenceDays) : ""
    role = person.role ?? ""
    organization = person.organization ?? ""
    location = person.location ?? ""
    memoryCue = person.memoryCue
    howWeMet = person.howWeMet
    introducedByPersonId = person.introducedByPersonId ?? ""
    tagsInput = person.tags.join(", ")
    quickFacts = person.quickFacts.map((f) => ({
      id: f.id || crypto.randomUUID(),
      label: f.label,
      value: f.value,
      kind: f.kind,
      pinned: f.pinned,
    }))
    birthdayMonth = person.birthdayMonth ? String(person.birthdayMonth) : ""
    birthdayDay = person.birthdayDay ? String(person.birthdayDay) : ""
    birthdayYear = person.birthdayYear ? String(person.birthdayYear) : ""
    birthdayIsLunar = person.birthdayIsLunar
    notes = person.notes
    errorMsg = null
  }

  function addQuickFact() {
    quickFacts = [...quickFacts, { id: crypto.randomUUID(), label: "", value: "" }]
  }

  function removeQuickFact(id: string) {
    quickFacts = quickFacts.filter((f) => f.id !== id)
  }

  async function handleAvatarUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file) return

    isUploadingAvatar = true
    errorMsg = null
    try {
      const formData = new FormData()
      formData.append("file", file)
      const endpoint = editingId
        ? `/api/notes/people/${editingId}/avatar`
        : "/api/dash/media/upload.json?variant=avatar"
      const res = await fetch(endpoint, { method: "POST", body: formData })
      const data = (await res.json()) as {
        ok?: boolean
        avatarUrl?: string
        url?: string
        id?: string
        person?: PersonSummaryDto
        error?: string
        message?: string
      }
      if (!res.ok || !data.ok) {
        toast.error(data.message ?? data.error ?? "Failed to upload photo")
        return
      }
      avatarUrl = data.avatarUrl ?? data.person?.avatarUrl ?? data.url ?? ""
      avatarMediaAssetId = data.person?.avatarMediaAssetId ?? data.id ?? avatarMediaAssetId
      toast.success("Profile photo resized & saved")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Upload failed")
    } finally {
      isUploadingAvatar = false
    }
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (isSaving) return
    const cleanName = name.trim()
    if (!cleanName) {
      errorMsg = "Name is required."
      return
    }

    isSaving = true
    errorMsg = null
    const parsedTags = tagsInput
      .split(",")
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean)

    const payload = {
      name: cleanName,
      nickname: nickname.trim() || null,
      avatarUrl: avatarUrl.trim() || null,
      avatarMediaAssetId,
      circle,
      cadenceDays: cadenceStr ? Number.parseInt(cadenceStr, 10) : null,
      role: role.trim() || null,
      organization: organization.trim() || null,
      location: location.trim() || null,
      memoryCue: memoryCue.trim(),
      howWeMet: howWeMet.trim(),
      introducedByPersonId: introducedByPersonId || null,
      tags: parsedTags,
      quickFacts: quickFacts
        .map((f) => ({
          id: f.id,
          label: f.label.trim(),
          value: f.value.trim(),
          ...(f.kind ? { kind: f.kind } : {}),
          ...(f.pinned ? { pinned: true } : {}),
        }))
        .filter((f) => f.label && f.value),
      birthdayMonth: birthdayMonth ? Number.parseInt(birthdayMonth, 10) : null,
      birthdayDay: birthdayDay ? Number.parseInt(birthdayDay, 10) : null,
      birthdayYear: birthdayYear ? Number.parseInt(birthdayYear, 10) : null,
      birthdayIsLunar,
      notes: notes.trim(),
    }

    try {
      const isNew = editingId === null
      const url = isNew ? "/api/notes/people" : `/api/notes/people/${editingId}`
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as {
        ok?: boolean
        person?: PersonSummaryDto
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok || !data.person) {
        errorMsg = data.message ?? data.error ?? "Failed to save contact."
        return
      }
      toast.success(isNew ? `Added ${data.person.name}` : `Updated ${data.person.name}`)
      onSaved(data.person, isNew)
      onClose()
    } catch (err: unknown) {
      errorMsg = err instanceof Error ? err.message : "Network error while saving."
    } finally {
      isSaving = false
    }
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (open && e.key === "Escape" && !isSaving) {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }}
/>

{#if open}
  <div
    class="pm-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget && !isSaving) onClose()
    }}
  >
    <form
      class="pm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="person-editor-title"
      onsubmit={handleSubmit}
      onkeydown={(e) => {
        if (e.key === "Escape" && !isSaving) {
          e.preventDefault()
          e.stopPropagation()
          onClose()
          return
        }
        e.stopPropagation()
      }}
    >
      <header class="pm-header">
        <h2 id="person-editor-title" class="pm-title">
          {editingId ? "Edit Contact" : "New Contact"}
        </h2>
        <button
          type="button"
          class="pm-close-btn"
          aria-label="Close contact editor"
          onclick={onClose}
        >
          ✕
        </button>
      </header>

      <div class="pm-body">
        {#if errorMsg}
          <div class="pm-error" role="alert">{errorMsg}</div>
        {/if}

        <!-- Identity + Photo -->
        <div class="pm-identity-row">
          <div class="pm-avatar-box">
            {#if avatarUrl}
              <img src={avatarUrl} alt={name || "Avatar preview"} class="pm-avatar-img" />
            {:else}
              <span class="pm-avatar-initials">{getInitials(name || "?")}</span>
            {/if}
            <input
              bind:this={avatarFileInput}
              type="file"
              accept="image/*"
              class="sr-only"
              onchange={handleAvatarUpload}
            />
            <button
              type="button"
              class="pm-upload-btn"
              disabled={isUploadingAvatar}
              onclick={() => avatarFileInput?.click()}
            >
              {isUploadingAvatar ? "Uploading…" : "📷 Photo"}
            </button>
          </div>

          <div class="pm-grid-2 pm-identity-fields">
            <label class="pm-field">
              <span>Full Name *</span>
              <input
                type="text"
                required
                use:focusOnMount
                bind:value={name}
                placeholder="e.g. Lan Nguyễn"
              />
            </label>
            <label class="pm-field">
              <span>Nickname / Call As</span>
              <input type="text" bind:value={nickname} placeholder="e.g. Chị Lan, Lan Figma" />
            </label>
            <label class="pm-field">
              <span>Circle</span>
              <select
                bind:value={circle}
                onchange={(e) => {
                  const next = (e.currentTarget as HTMLSelectElement).value as PersonCircle
                  if (!editingId) {
                    const def = PERSON_CIRCLE_META[next].defaultCadenceDays
                    cadenceStr = def ? String(def) : ""
                  }
                }}
              >
                {#each PERSON_CIRCLES as c (c)}
                  <option value={c}>{PERSON_CIRCLE_META[c].icon} {PERSON_CIRCLE_META[c].label}</option>
                {/each}
              </select>
            </label>
            <label class="pm-field">
              <span>Keep-in-Touch Cadence</span>
              <select bind:value={cadenceStr}>
                {#each CADENCE_OPTIONS as opt (opt.value)}
                  <option value={opt.value}>{opt.label}</option>
                {/each}
              </select>
            </label>
          </div>
        </div>

        <!-- Name-Recall Memory Hook (Prominent!) -->
        <label class="pm-field pm-cue-field">
          <span>🧠 Memory / Visual Cue (helps you recall their name)</span>
          <textarea
            rows="2"
            bind:value={memoryCue}
            placeholder="e.g. Round glasses, works on Rust payments, has a golden retriever, met at coffee shop..."
          ></textarea>
        </label>

        <div class="pm-grid-2">
          <label class="pm-field">
            <span>How / Where We Met</span>
            <input type="text" bind:value={howWeMet} placeholder="e.g. Saigon tech meetup Dec 2026" />
          </label>
          <label class="pm-field">
            <span>Introduced By</span>
            <select bind:value={introducedByPersonId}>
              <option value="">— None / Direct —</option>
              {#each introducerOptions as p (p.id)}
                <option value={p.id}>{p.name}{p.nickname ? ` (${p.nickname})` : ""}</option>
              {/each}
            </select>
          </label>
        </div>

        <div class="pm-grid-3">
          <label class="pm-field">
            <span>Role</span>
            <input type="text" bind:value={role} placeholder="Product Designer" />
          </label>
          <label class="pm-field">
            <span>Organization</span>
            <input type="text" bind:value={organization} placeholder="Company / School" />
          </label>
          <label class="pm-field">
            <span>Location</span>
            <input type="text" bind:value={location} placeholder="Saigon / Da Nang" />
          </label>
        </div>

        <!-- Birthday (Solar or Lunar) -->
        <fieldset class="pm-fieldset">
          <legend>🎂 Birthday</legend>
          <div class="pm-bday-row">
            <label class="pm-field">
              <span>Day</span>
              <select bind:value={birthdayDay}>
                <option value="">—</option>
                {#each Array.from({ length: birthdayIsLunar ? 30 : 31 }, (_, i) => i + 1) as d (d)}
                  <option value={String(d)}>{d}</option>
                {/each}
              </select>
            </label>
            <label class="pm-field">
              <span>Month</span>
              <select bind:value={birthdayMonth}>
                <option value="">—</option>
                {#each Array.from({ length: 12 }, (_, i) => i + 1) as m (m)}
                  <option value={String(m)}>Tháng {m}</option>
                {/each}
              </select>
            </label>
            <label class="pm-field">
              <span>Year (optional)</span>
              <input
                type="number"
                min="1900"
                max="2100"
                bind:value={birthdayYear}
                placeholder="1995"
              />
            </label>
            <label class="pm-lunar-check">
              <input
                type="checkbox"
                checked={birthdayIsLunar}
                onchange={(e) => {
                  const next = (e.currentTarget as HTMLInputElement).checked
                  birthdayIsLunar = next
                  if (next && birthdayDay === "31") {
                    birthdayDay = "30"
                  }
                }}
              />
              <span>🌙 Âm lịch (Lunar)</span>
            </label>
          </div>
        </fieldset>

        <!-- Tags & Avatar URL -->
        <div class="pm-grid-2">
          <label class="pm-field">
            <span>Tags / Groups (comma-separated)</span>
            <input type="text" bind:value={tagsInput} placeholder="saigon-meetup, founder, tennis" />
          </label>
          <label class="pm-field">
            <span>Avatar Image URL (optional)</span>
            <input type="url" bind:value={avatarUrl} placeholder="https://..." />
          </label>
        </div>

        <!-- Quick Facts -->
        <div class="pm-facts-section">
          <div class="pm-facts-header">
            <span>Quick Facts (coffee order, spouse/kids, gift ideas, contact handle)</span>
            <button type="button" class="pm-add-fact-btn" onclick={addQuickFact}>+ Add Fact</button>
          </div>
          {#each quickFacts as fact (fact.id)}
            <div class="pm-fact-row">
              <input
                type="text"
                placeholder="Label (e.g. Coffee)"
                bind:value={fact.label}
              />
              <input
                type="text"
                placeholder="Value (e.g. Oat latte)"
                bind:value={fact.value}
              />
              <button
                type="button"
                class="pm-fact-remove"
                aria-label="Remove fact"
                onclick={() => removeQuickFact(fact.id)}
              >
                ✕
              </button>
            </div>
          {/each}
        </div>

        <label class="pm-field">
          <span>Background Notes</span>
          <textarea
            rows="3"
            bind:value={notes}
            placeholder="Context, interests, topics they care about..."
          ></textarea>
        </label>
      </div>

      <footer class="pm-footer">
        <button type="button" class="pm-cancel-btn" disabled={isSaving} onclick={onClose}>
          Cancel
        </button>
        <button type="submit" class="pm-save-btn" disabled={isSaving}>
          {isSaving ? "Saving…" : editingId ? "Save Changes" : "Create Contact"}
        </button>
      </footer>
    </form>
  </div>
{/if}

<style>
  .pm-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(25, 25, 24, 0.5);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 1260;
  }

  .pm-modal {
    width: min(680px, 100%);
    max-height: min(90vh, 860px);
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    border: 1px solid var(--color-border-strong);
    border-radius: 14px;
    box-shadow: var(--shadow-modal);
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .pm-modal,
  :global(html.dark) .pm-modal {
    background: #18181b;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .pm-header,
  .pm-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.85rem 1.2rem;
    background: var(--color-surface-subtle, #faf8f4);
  }

  .pm-header {
    border-bottom: 1px solid var(--color-border);
  }

  .pm-footer {
    border-top: 1px solid var(--color-border);
    justify-content: flex-end;
  }

  :global(html[data-theme="dark"]) .pm-header,
  :global(html[data-theme="dark"]) .pm-footer,
  :global(html.dark) .pm-header,
  :global(html.dark) .pm-footer {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .pm-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }

  .pm-close-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 7px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    line-height: 1;
    cursor: pointer;
  }

  .pm-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .pm-error {
    padding: 0.55rem 0.75rem;
    border-radius: 8px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .pm-identity-row {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
  }

  .pm-avatar-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .pm-avatar-img,
  .pm-avatar-initials {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    object-fit: cover;
    border: 1px solid var(--color-border-strong);
  }

  .pm-avatar-initials {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 1.25rem;
    font-weight: 700;
    background: var(--color-neutral, #f5f2eb);
    color: var(--color-secondary);
  }

  .pm-upload-btn {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.22rem 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    cursor: pointer;
  }

  .pm-identity-fields {
    flex: 1;
  }

  .pm-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .pm-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .pm-field {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary);
    min-width: 0;
  }

  .pm-field input,
  .pm-field select,
  .pm-field textarea,
  .pm-fact-row input {
    width: 100%;
    box-sizing: border-box;
    padding: 0.45rem 0.65rem;
    border-radius: 7px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.84rem;
    font-family: inherit;
  }

  :global(html[data-theme="dark"]) .pm-field input,
  :global(html[data-theme="dark"]) .pm-field select,
  :global(html[data-theme="dark"]) .pm-field textarea,
  :global(html[data-theme="dark"]) .pm-fact-row input,
  :global(html.dark) .pm-field input,
  :global(html.dark) .pm-field select,
  :global(html.dark) .pm-field textarea,
  :global(html.dark) .pm-fact-row input {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .pm-cue-field textarea {
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, var(--color-border));
    background: color-mix(in srgb, var(--color-tertiary) 4%, var(--color-surface));
  }

  .pm-fieldset {
    margin: 0;
    padding: 0.65rem 0.8rem;
    border-radius: 9px;
    border: 1px solid var(--color-border);
  }

  .pm-fieldset legend {
    padding: 0 0.35rem;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--color-secondary);
  }

  .pm-bday-row {
    display: grid;
    grid-template-columns: 1fr 1.2fr 1fr auto;
    gap: 0.55rem;
    align-items: end;
  }

  .pm-lunar-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    height: 36px;
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  .pm-facts-section {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .pm-facts-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .pm-add-fact-btn {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    border-radius: 6px;
    padding: 0.2rem 0.55rem;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pm-fact-row {
    display: grid;
    grid-template-columns: 1fr 1.5fr auto;
    gap: 0.45rem;
    align-items: center;
  }

  .pm-fact-remove {
    width: 30px;
    height: 32px;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .pm-cancel-btn,
  .pm-save-btn {
    height: 36px;
    padding: 0 0.95rem;
    border-radius: 7px;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pm-cancel-btn {
    border: 1px solid var(--color-border-strong);
    background: transparent;
    color: var(--color-primary);
  }

  .pm-save-btn {
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
  }

  .pm-save-btn:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }

  @media (max-width: 640px) {
    .pm-identity-row {
      flex-direction: column;
      align-items: stretch;
    }

    .pm-grid-2,
    .pm-grid-3,
    .pm-bday-row {
      grid-template-columns: 1fr;
    }
  }
</style>
