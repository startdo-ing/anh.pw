<script lang="ts">
  import MarkdownEditor from "./MarkdownEditor.svelte"
  import {
    createSitePreviewRenderer,
    editorAttachmentAdapter,
    fullEditorSanitizer,
    notifyEditorNotice,
  } from "../lib/markdown/client"
  import { FULL_EDITOR_FEATURES, SITE_EMBED_PROVIDERS } from "../lib/markdown/config"
  import { uploadNoteMediaFile } from "../lib/notes/clipboard"
  import {
    getInitials,
    PERSON_CIRCLE_META,
    PERSON_CIRCLES,
    PERSON_GENDER_META,
    PERSON_GENDERS,
    PERSON_SALUTATION_PRESETS,
    type PersonCircle,
    type PersonGender,
    type PersonQuickFact,
    type PersonSummaryDto,
  } from "../lib/relationships/peopleHelpers"
  import { toast } from "../lib/toast"
  import { createResizableDialog } from "../lib/ui/resizableDialog.svelte"
  import DialogMaximizeButton from "./DialogMaximizeButton.svelte"
  import DialogResizeHandles from "./DialogResizeHandles.svelte"

  interface Props {
    open: boolean
    allPeople: PersonSummaryDto[]
    onClose: () => void
    onSaved: (person: PersonSummaryDto, isNew: boolean) => void
  }

  const { open, allPeople, onClose, onSaved }: Props = $props()

  const dialog = createResizableDialog({
    storageKey: "anh.personEditor.dialogSize",
    defaultW: 820,
    defaultH: 560,
    minW: 460,
    minH: 360,
  })

  const CADENCE_OPTIONS: Array<{ value: string; label: string }> = [
    { value: "", label: "No keep-in-touch reminder" },
    { value: "7", label: "Every week (7 days)" },
    { value: "14", label: "Every 2 weeks (14 days)" },
    { value: "30", label: "Every month (30 days)" },
    { value: "60", label: "Every 2 months (60 days)" },
    { value: "90", label: "Every quarter (90 days)" },
    { value: "180", label: "Every 6 months (180 days)" },
  ]

  type EditorSection = "identity" | "context" | "details" | "notes"

  const SECTIONS: Array<{
    id: EditorSection
    label: string
    icon: string
    description: string
  }> = [
    {
      id: "identity",
      label: "Identity",
      icon: "👤",
      description: "Name, photo, relationship circle, and keep-in-touch cadence.",
    },
    {
      id: "context",
      label: "Memory & Context",
      icon: "🧠",
      description: "Visual cues to recall their name, how you met, and tags.",
    },
    {
      id: "details",
      label: "Work & Birthday",
      icon: "🎂",
      description: "Role, organization, location, and solar or lunar birthday.",
    },
    {
      id: "notes",
      label: "Facts & Notes",
      icon: "📝",
      description: "Quick facts (coffee, gift ideas) and background notes.",
    },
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
  let salutation = $state("")
  let gender = $state<PersonGender | "">("")
  let isPinned = $state(false)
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
  let activeSection = $state<EditorSection>("identity")
  let avatarFileInput = $state<HTMLInputElement | null>(null)

  const previewRenderer = createSitePreviewRenderer({ personMentions: true })

  const currentSection = $derived(SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0])
  const introducerOptions = $derived(
    allPeople.filter((p) => !p.isArchived && p.id !== editingId),
  )

  export function openForCreate(prefillName = "") {
    editingId = null
    name = prefillName
    nickname = ""
    salutation = ""
    gender = ""
    isPinned = false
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
    activeSection = "identity"
  }

  export function openForEdit(person: PersonSummaryDto) {
    editingId = person.id
    name = person.name
    nickname = person.nickname ?? ""
    salutation = person.salutation ?? ""
    gender = person.gender ?? ""
    isPinned = person.isPinned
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
    activeSection = "identity"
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
      activeSection = "identity"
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
      salutation: salutation.trim() || null,
      gender: gender || null,
      isPinned,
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
      data-full={dialog.full}
      data-resizing={dialog.resizing}
      style:--dialog-w="{dialog.w}px"
      style:--dialog-h={dialog.hCss}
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
      <header class="pm-header" ondblclick={dialog.handleHeaderDblClick}>
        <h2 id="person-editor-title" class="pm-title">
          {editingId ? "Edit Contact" : "New Contact"}
        </h2>
        <div class="pm-header-actions">
          <DialogMaximizeButton full={dialog.full} onclick={dialog.toggleFull} />
          <button
            type="button"
            class="pm-close-btn"
            aria-label="Close contact editor"
            onclick={onClose}
          >
            ✕
          </button>
        </div>
      </header>

      <div class="pm-workspace">
        <aside class="pm-sidebar" role="tablist" aria-label="Contact sections" aria-orientation="vertical">
          {#each SECTIONS as sec (sec.id)}
            <button
              type="button"
              role="tab"
              class="pm-nav-item"
              data-active={activeSection === sec.id ? "true" : undefined}
              aria-selected={activeSection === sec.id}
              onclick={() => (activeSection = sec.id)}
            >
              <span class="pm-nav-icon" aria-hidden="true">{sec.icon}</span>
              <span class="pm-nav-label">{sec.label}</span>
              {#if sec.id === "notes" && quickFacts.length > 0}
                <span class="pm-nav-badge">{quickFacts.length}</span>
              {/if}
            </button>
          {/each}
        </aside>

        <div class="pm-body" role="tabpanel">
          <div class="pm-section-head">
            <h3 class="pm-section-title">{currentSection.label}</h3>
            <p class="pm-section-desc">{currentSection.description}</p>
          </div>

          {#if errorMsg}
            <div class="pm-error" role="alert">{errorMsg}</div>
          {/if}

          {#if activeSection === "identity"}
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

            <div class="pm-grid-2">
              <label class="pm-field">
                <span>How to Address (Xưng hô)</span>
                <input
                  type="text"
                  list="person-salutation-presets"
                  bind:value={salutation}
                  placeholder="e.g. Anh, Chị, Em, Bạn, Dr."
                />
                <datalist id="person-salutation-presets">
                  {#each PERSON_SALUTATION_PRESETS as preset (preset)}
                    <option value={preset}></option>
                  {/each}
                </datalist>
              </label>
              <label class="pm-field">
                <span>Gender</span>
                <select bind:value={gender}>
                  <option value="">— Unspecified —</option>
                  {#each PERSON_GENDERS as g (g)}
                    <option value={g}>{PERSON_GENDER_META[g].symbol} {PERSON_GENDER_META[g].label}</option>
                  {/each}
                </select>
              </label>
            </div>

            <div class="pm-grid-2">
              <label class="pm-field">
                <span>Avatar Image URL (optional)</span>
                <input type="url" bind:value={avatarUrl} placeholder="https://..." />
              </label>
              <label class="pm-lunar-check" style="align-self: end; padding-bottom: 0.45rem;">
                <input type="checkbox" bind:checked={isPinned} />
                <span>📌 Pin to top of People page</span>
              </label>
            </div>
          {:else if activeSection === "context"}
            <!-- Name-Recall Memory Hook (Prominent!) -->
            <div class="pm-field pm-cue-field">
              <span class="pm-field-label">🧠 Memory / Visual Cue (helps you recall their name)</span>
              <MarkdownEditor
                bind:value={memoryCue}
                people={allPeople}
                name="memoryCue"
                placeholder="e.g. Round glasses, works on Rust payments, has a golden retriever, met at coffee shop..."
                minHeight="130px"
                features={FULL_EDITOR_FEATURES}
                adapter={editorAttachmentAdapter}
                render={previewRenderer}
                sanitize={fullEditorSanitizer}
                embedProviders={SITE_EMBED_PROVIDERS}
                onNotice={notifyEditorNotice}
              />
            </div>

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

            <label class="pm-field">
              <span>Tags / Groups (comma-separated)</span>
              <input type="text" bind:value={tagsInput} placeholder="saigon-meetup, founder, tennis" />
            </label>
          {:else if activeSection === "details"}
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
          {:else if activeSection === "notes"}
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

            <div class="pm-field">
              <span class="pm-field-label">Background Notes</span>
              <MarkdownEditor
                bind:value={notes}
                people={allPeople}
                name="notes"
                placeholder="Context, interests, topics they care about..."
                minHeight="160px"
                features={FULL_EDITOR_FEATURES}
                adapter={editorAttachmentAdapter}
                render={previewRenderer}
                sanitize={fullEditorSanitizer}
                embedProviders={SITE_EMBED_PROVIDERS}
                onNotice={notifyEditorNotice}
              />
            </div>
          {/if}
        </div>
      </div>

      <DialogResizeHandles
        full={dialog.full}
        onResizeStart={dialog.startResize}
        onResetSize={dialog.resetSize}
      />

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
    position: relative;
    width: var(--dialog-w, 820px);
    max-width: calc(100vw - 16px);
    height: var(--dialog-h, 560px);
    max-height: calc(100dvh - 16px);
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    border: 1px solid var(--color-border-strong);
    border-radius: 10px;
    box-shadow: var(--shadow-modal);
    overflow: hidden;
  }

  .pm-modal[data-full="true"] {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border-radius: 10px;
  }

  .pm-modal[data-resizing="true"] {
    transition: none;
    user-select: none;
  }

  .pm-backdrop:has(.pm-modal[data-full="true"]) {
    padding: 0.5rem;
  }

  .pm-header-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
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
    border-radius: 5px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    line-height: 1;
    cursor: pointer;
  }

  .pm-workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 205px minmax(0, 1fr);
  }

  .pm-sidebar {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.85rem 0.65rem;
    background: var(--color-surface-subtle, #faf8f4);
    border-right: 1px solid var(--color-border);
    overflow-y: auto;
  }

  :global(html[data-theme="dark"]) .pm-sidebar,
  :global(html.dark) .pm-sidebar {
    background: #1b1b1f;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .pm-nav-item {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.52rem 0.65rem;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.82rem;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .pm-nav-item:hover {
    background: rgba(0, 0, 0, 0.04);
    color: var(--color-primary);
  }

  .pm-nav-item[data-active="true"] {
    background: var(--color-surface, #ffffff);
    color: var(--color-primary);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), inset 0 0 0 1px var(--color-border);
  }

  :global(html[data-theme="dark"]) .pm-nav-item:hover,
  :global(html.dark) .pm-nav-item:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #f4f4f5;
  }

  :global(html[data-theme="dark"]) .pm-nav-item[data-active="true"],
  :global(html.dark) .pm-nav-item[data-active="true"] {
    background: #27272a;
    color: #f4f4f5;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  .pm-nav-icon {
    flex-shrink: 0;
    font-size: 0.95rem;
    line-height: 1;
  }

  .pm-nav-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pm-nav-badge {
    flex-shrink: 0;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.7rem;
    font-weight: 700;
  }

  .pm-body {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 1.1rem 1.35rem;
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
  }

  .pm-section-head {
    padding-bottom: 0.65rem;
    border-bottom: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .pm-section-head,
  :global(html.dark) .pm-section-head {
    border-color: rgba(255, 255, 255, 0.08);
  }

  .pm-section-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .pm-section-title,
  :global(html.dark) .pm-section-title {
    color: #f4f4f5;
  }

  .pm-section-desc {
    margin: 0.2rem 0 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .pm-error {
    padding: 0.55rem 0.75rem;
    border-radius: 6px;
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
    border-radius: 5px;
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
    border-radius: 6px;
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
    border-radius: 5px;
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
    .pm-modal:not([data-full="true"]) {
      height: auto;
      max-height: 92vh;
    }

    .pm-workspace {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }

    .pm-sidebar {
      flex-direction: row;
      gap: 0.35rem;
      padding: 0.55rem 0.75rem;
      border-right: none;
      border-bottom: 1px solid var(--color-border);
      overflow-x: auto;
      overflow-y: hidden;
    }

    .pm-nav-item {
      width: auto;
      flex-shrink: 0;
      padding: 0.4rem 0.65rem;
    }

    .pm-body {
      padding: 0.95rem 1rem;
    }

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
