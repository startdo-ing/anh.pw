<script lang="ts">
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control"
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import type { JournalHorizon } from "../lib/journal/periods"
  import type { MemoItem } from "../lib/models/memos"
  import { stripMarkdownForPreview } from "../lib/notes/attachments"
  import { isTaskMemo, resolveMemoTaskSummary } from "../lib/notes/metadata"
  import {
    computePersonWarmth,
    formatBirthdayLabel,
    getInitials,
    MR_STATUS_META,
    PERSON_CIRCLE_META,
    type PersonAssetCategory,
    type PersonAssetDto,
    type PersonFactKind,
    type PersonJournalMentionDto,
    type PersonQuickFact,
    type PersonSummaryDto,
    type ScheduleItemDto,
  } from "../lib/relationships/peopleHelpers"
  import { buildMrInviteText } from "../lib/relationships/scheduleResolver"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  export type DossierTab = "overview" | "notes" | "assets" | "activity"

  interface Props {
    person: PersonSummaryDto | null
    allPeople: PersonSummaryDto[]
    scheduleItems: ScheduleItemDto[]
    todayDateStr: string
    hasUpperModalOpen?: boolean
    onClose: () => void
    onSelectPerson: (personId: string) => void
    onPersonUpdated: (person: PersonSummaryDto) => void
    onEditPerson: (person: PersonSummaryDto) => void
    onDeletePerson: (person: PersonSummaryDto) => Promise<void> | void
    onTouchContact: (person: PersonSummaryDto) => Promise<void> | void
    onCreateMr: (defaults?: { dateStr?: string; personIds?: string[] }) => void
    onCreateEvent: (defaults?: { dateStr?: string; personIds?: string[] }) => void
    onEditScheduleItem: (item: ScheduleItemDto) => void
    onOpenMemo: (memoId: string) => void
    onOpenJournal?: (horizon: JournalHorizon, periodKey: string) => void
    onOpenScopedSearch: (person: PersonSummaryDto) => void
  }

  const {
    person,
    allPeople,
    scheduleItems,
    todayDateStr,
    hasUpperModalOpen = false,
    onClose,
    onSelectPerson,
    onPersonUpdated,
    onEditPerson,
    onDeletePerson,
    onTouchContact,
    onCreateMr,
    onCreateEvent,
    onEditScheduleItem,
    onOpenMemo,
    onOpenJournal,
    onOpenScopedSearch,
  }: Props = $props()

  const FACT_PRESETS: Array<{ label: string; kind: PersonFactKind; placeholder: string }> = [
    { label: "Phone", kind: "phone", placeholder: "+84 90..." },
    { label: "Email", kind: "email", placeholder: "name@example.com" },
    { label: "Zalo / Chat", kind: "social", placeholder: "@handle or number" },
    { label: "Website / LinkedIn", kind: "url", placeholder: "https://..." },
    { label: "Address", kind: "address", placeholder: "Street, District..." },
    { label: "Key Date", kind: "date", placeholder: "YYYY-MM-DD" },
    { label: "Custom", kind: "text", placeholder: "Value..." },
  ]

  const ASSET_CATEGORIES: Array<{ value: PersonAssetCategory; label: string }> = [
    { value: "document", label: "Document" },
    { value: "photo", label: "Photo" },
    { value: "id_card", label: "ID / Card" },
    { value: "contract", label: "Contract" },
    { value: "other", label: "Other" },
  ]

  let activeTab = $state<DossierTab>("overview")
  let isExpanded = $state(false)

  // Dossier remote data
  let loading = $state(false)
  let loadedPersonId = $state<string | null>(null)
  let dossierScheduleItems = $state.raw<ScheduleItemDto[]>([])
  let dossierMemos = $state.raw<MemoItem[]>([])
  let dossierAssets = $state.raw<PersonAssetDto[]>([])
  let dossierJournal = $state.raw<PersonJournalMentionDto[]>([])
  let fetchSeq = 0

  // Dynamic metadata inline composer
  let showFactComposer = $state(false)
  let newFactLabel = $state("Phone")
  let newFactKind = $state<PersonFactKind>("phone")
  let newFactValue = $state("")
  let newFactPinned = $state(false)
  let savingFacts = $state(false)

  // Contact notes/tasks inline composer
  let newNoteContent = $state("")
  let newNoteIsTask = $state(false)
  let newNoteShowInMain = $state(false)
  let newNoteDueAt = $state("")
  let creatingNote = $state(false)

  // Assets upload
  let avatarInput = $state<HTMLInputElement | null>(null)
  let assetInput = $state<HTMLInputElement | null>(null)
  let uploadCategory = $state<PersonAssetCategory>("document")
  let uploadTitle = $state("")
  let uploadingAvatar = $state(false)
  let uploadingAsset = $state(false)
  let lightboxUrl = $state<string | null>(null)

  const peopleById = $derived(new Map(allPeople.map((p) => [p.id, p])))

  const warmth = $derived(person ? computePersonWarmth(person, todayDateStr) : null)
  const bday = $derived(person ? formatBirthdayLabel(person) : null)
  const introducer = $derived(
    person?.introducedByPersonId ? (peopleById.get(person.introducedByPersonId) ?? null) : null,
  )

  const fallbackSchedule = $derived.by(() => {
    if (!person) return []
    return scheduleItems.filter((item) => item.attendees.some((a) => a.id === person.id))
  })

  const displayedSchedule = $derived(
    loadedPersonId === person?.id ? dossierScheduleItems : fallbackSchedule,
  )

  const photoAssets = $derived(dossierAssets.filter((a) => a.mime.startsWith("image/")))
  const fileAssets = $derived(dossierAssets.filter((a) => !a.mime.startsWith("image/")))

  const MR_ACTION_LABEL: Record<ScheduleItemDto["mrStatus"], string> = {
    draft: "Drafted MR",
    requested: "Requested MR",
    confirmed: "Confirmed MR",
    done: "Completed MR",
    cancelled: "Cancelled MR",
  }

  const ASSET_ACTION_LABEL: Record<PersonAssetCategory, string> = {
    photo: "Uploaded photo",
    document: "Uploaded document",
    id_card: "Uploaded ID / card",
    contract: "Uploaded contract",
    other: "Uploaded file",
  }

  const activityTimeline = $derived.by(() => {
    const items: Array<{
      id: string
      kind: "mr" | "event" | "memo" | "task" | "asset" | "journal"
      dateKey: string
      action: string
      title: string
      subtitle: string
      href?: string
      onClick?: () => void
    }> = []

    for (const s of displayedSchedule) {
      items.push({
        id: `sched:${s.id}`,
        kind: s.kind === "mr" ? "mr" : "event",
        dateKey: s.dateStr,
        action: s.kind === "mr" ? MR_ACTION_LABEL[s.mrStatus] : "Scheduled event",
        title: s.title,
        subtitle: [
          s.kind === "mr" ? MR_STATUS_META[s.mrStatus].label : "Event",
          s.location,
          s.outcome,
        ]
          .filter(Boolean)
          .join(" · "),
        onClick: () => onEditScheduleItem(s),
      })
    }

    for (const m of dossierMemos) {
      const task = isTaskMemo(m) ? resolveMemoTaskSummary(m) : null
      const action = task
        ? task.isCompleted
          ? "Completed task"
          : m.streamScope === "contact"
            ? "Added contact task"
            : "Mentioned in task"
        : m.streamScope === "contact"
          ? "Added contact note"
          : "Mentioned in note"
      items.push({
        id: `memo:${m.id}`,
        kind: task ? "task" : "memo",
        dateKey: new Date(m.createdAt).toISOString().slice(0, 10),
        action,
        title: stripMarkdownForPreview(m.content, 90) || "Untitled note",
        subtitle: task
          ? `Task (${task.isCompleted ? "Done" : task.status})${m.streamScope === "contact" ? " · Contact-only" : ""}`
          : m.streamScope === "contact"
            ? "Contact-only note"
            : "Note",
        onClick: () => onOpenMemo(m.id),
      })
    }

    for (const a of dossierAssets) {
      const isImage = a.mime.startsWith("image/")
      const isCurrentAvatar = person?.avatarMediaAssetId === a.mediaAssetId
      items.push({
        id: `asset:${a.id}`,
        kind: "asset",
        dateKey: a.createdAt.slice(0, 10),
        action: ASSET_ACTION_LABEL[a.category] ?? "Uploaded file",
        title: a.title || a.filename,
        subtitle: [
          isImage ? "Photo" : a.category.replace("_", " "),
          formatBytes(a.size),
          isCurrentAvatar ? "Current avatar" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        href: isImage ? undefined : a.cdnUrl,
        onClick: isImage ? () => (lightboxUrl = a.cdnUrl) : undefined,
      })
    }

    for (const j of dossierJournal) {
      items.push({
        id: `journal:${j.id}`,
        kind: "journal",
        dateKey: j.startDateStr,
        action: "Mentioned in journal",
        title: j.headline || `${j.horizon} reflection (${j.periodKey})`,
        subtitle: `${j.horizon} reflection · ${j.periodKey}`,
        onClick: onOpenJournal
          ? () => onOpenJournal(j.horizon as JournalHorizon, j.periodKey)
          : undefined,
      })
    }

    return items.sort((a, b) => b.dateKey.localeCompare(a.dateKey))
  })

  async function loadDossier(personId: string) {
    const seq = ++fetchSeq
    loading = true
    try {
      const res = await fetch(`/api/notes/people/${personId}`)
      const data = (await res.json()) as {
        ok?: boolean
        person?: PersonSummaryDto
        scheduleItems?: ScheduleItemDto[]
        relatedMemos?: MemoItem[]
        assets?: PersonAssetDto[]
        journalMentions?: PersonJournalMentionDto[]
      }
      if (seq !== fetchSeq) return
      if (res.ok && data.ok) {
        loadedPersonId = personId
        dossierScheduleItems = data.scheduleItems ?? []
        dossierMemos = data.relatedMemos ?? []
        dossierAssets = data.assets ?? []
        dossierJournal = data.journalMentions ?? []
        if (data.person) onPersonUpdated(data.person)
      }
    } catch {
      // Keep fallback data
    } finally {
      if (seq === fetchSeq) loading = false
    }
  }

  $effect(() => {
    const id = person?.id ?? null
    if (!id) {
      loadedPersonId = null
      dossierScheduleItems = []
      dossierMemos = []
      dossierAssets = []
      dossierJournal = []
      lightboxUrl = null
      return
    }
    if (id !== loadedPersonId) {
      activeTab = "overview"
      void loadDossier(id)
    }
  })

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  function applyFactPreset(preset: (typeof FACT_PRESETS)[number]) {
    newFactLabel = preset.label === "Custom" ? "" : preset.label
    newFactKind = preset.kind
  }

  async function persistQuickFacts(nextFacts: PersonQuickFact[]) {
    if (!person || savingFacts) return
    savingFacts = true
    try {
      const res = await fetch(`/api/notes/people/${person.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quickFacts: nextFacts }),
      })
      const data = (await res.json()) as { ok?: boolean; person?: PersonSummaryDto; error?: string }
      if (!res.ok || !data.ok || !data.person) {
        toast.error(data.error ?? "Failed to update metadata")
        return
      }
      onPersonUpdated(data.person)
    } catch {
      toast.error("Failed to update metadata")
    } finally {
      savingFacts = false
    }
  }

  async function handleAddFact(e: SubmitEvent) {
    e.preventDefault()
    if (!person) return
    const label = newFactLabel.trim()
    const value = newFactValue.trim()
    if (!label || !value) return
    const nextFacts: PersonQuickFact[] = [
      ...person.quickFacts,
      {
        id: crypto.randomUUID(),
        label,
        value,
        kind: newFactKind,
        ...(newFactPinned ? { pinned: true } : {}),
      },
    ]
    await persistQuickFacts(nextFacts)
    newFactValue = ""
    newFactPinned = false
    showFactComposer = false
  }

  async function toggleFactPinned(idx: number) {
    if (!person) return
    const nextFacts = person.quickFacts.map((f, i) =>
      i === idx ? { ...f, pinned: !f.pinned } : f,
    )
    await persistQuickFacts(nextFacts)
  }

  async function removeFact(idx: number) {
    if (!person) return
    const nextFacts = person.quickFacts.filter((_, i) => i !== idx)
    await persistQuickFacts(nextFacts)
  }

  async function handleCreateContactMemo(e: SubmitEvent) {
    e.preventDefault()
    if (!person || creatingNote) return
    const content = newNoteContent.trim()
    if (!content) return
    creatingNote = true
    try {
      const res = await fetch(`/api/notes/people/${person.id}/memos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          isTask: newNoteIsTask,
          dueAt: newNoteIsTask && newNoteDueAt ? newNoteDueAt : null,
          streamScope: newNoteShowInMain ? "main" : "contact",
        }),
      })
      const data = (await res.json()) as { ok?: boolean; memo?: MemoItem; error?: string }
      if (!res.ok || !data.ok || !data.memo) {
        toast.error(data.error ?? "Failed to save note")
        return
      }
      dossierMemos = [data.memo, ...dossierMemos]
      newNoteContent = ""
      newNoteDueAt = ""
      toast.success(newNoteIsTask ? "Task added (synced to Tasks view)" : "Contact note saved")
    } catch {
      toast.error("Failed to save note")
    } finally {
      creatingNote = false
    }
  }

  async function toggleMemoStreamScope(memo: MemoItem) {
    const nextScope = memo.streamScope === "contact" ? "main" : "contact"
    try {
      const res = await fetch(`/api/notes/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ streamScope: nextScope }),
      })
      const data = (await res.json()) as { ok?: boolean; memo?: MemoItem }
      if (res.ok && data.ok && data.memo) {
        dossierMemos = dossierMemos.map((m) => (m.id === memo.id ? data.memo! : m))
        toast.success(
          nextScope === "main" ? "Now visible in main Notes" : "Hidden from main Notes",
        )
      }
    } catch {
      toast.error("Failed to update note visibility")
    }
  }

  async function handleAvatarUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file || !person) return
    uploadingAvatar = true
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch(`/api/notes/people/${person.id}/avatar`, {
        method: "POST",
        body: form,
      })
      const data = (await res.json()) as {
        ok?: boolean
        person?: PersonSummaryDto
        asset?: PersonAssetDto
        error?: string
      }
      if (!res.ok || !data.ok || !data.person) {
        toast.error(data.error ?? "Avatar upload failed")
        return
      }
      onPersonUpdated(data.person)
      if (data.asset) {
        dossierAssets = [data.asset, ...dossierAssets]
      }
      toast.success("Profile picture updated (original kept in Assets)")
    } catch {
      toast.error("Avatar upload failed")
    } finally {
      uploadingAvatar = false
    }
  }

  async function handleAssetUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file || !person) return
    uploadingAsset = true
    try {
      const form = new FormData()
      form.append("file", file)
      form.append("category", uploadCategory)
      if (uploadTitle.trim()) form.append("title", uploadTitle.trim())
      const res = await fetch(`/api/notes/people/${person.id}/assets`, {
        method: "POST",
        body: form,
      })
      const data = (await res.json()) as { ok?: boolean; asset?: PersonAssetDto; error?: string }
      if (!res.ok || !data.ok || !data.asset) {
        toast.error(data.error ?? "Upload failed")
        return
      }
      dossierAssets = [data.asset, ...dossierAssets]
      uploadTitle = ""
      toast.success("Asset uploaded")
    } catch {
      toast.error("Upload failed")
    } finally {
      uploadingAsset = false
    }
  }

  async function promoteToAvatar(asset: PersonAssetDto) {
    if (!person) return
    try {
      const res = await fetch(`/api/notes/people/${person.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_avatar_from_asset", assetId: asset.id }),
      })
      const data = (await res.json()) as { ok?: boolean; person?: PersonSummaryDto; error?: string }
      if (!res.ok || !data.ok || !data.person) {
        toast.error(data.error ?? "Failed to update profile photo")
        return
      }
      onPersonUpdated(data.person)
      toast.success("Profile photo updated")
    } catch {
      toast.error("Failed to update profile photo")
    }
  }

  async function removeAsset(asset: PersonAssetDto) {
    if (!person) return
    try {
      const res = await fetch(
        `/api/notes/people/${person.id}/assets?assetId=${encodeURIComponent(asset.id)}`,
        { method: "DELETE" },
      )
      if (!res.ok) {
        toast.error("Failed to remove asset")
        return
      }
      dossierAssets = dossierAssets.filter((a) => a.id !== asset.id)
      toast.success("Asset removed from contact")
    } catch {
      toast.error("Failed to remove asset")
    }
  }

  async function copyInviteForItem(item: ScheduleItemDto) {
    const ok = await copyToClipboard(buildMrInviteText(item))
    if (ok) toast.success("Copied appointment invite!")
    else toast.error("Failed to copy invite")
  }

  function factHref(fact: PersonQuickFact): string | null {
    const v = fact.value.trim()
    if (!v) return null
    if (fact.kind === "phone") return `tel:${v.replace(/\s+/g, "")}`
    if (fact.kind === "email") return `mailto:${v}`
    if (fact.kind === "url") return /^https?:\/\//i.test(v) ? v : `https://${v}`
    return null
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (hasUpperModalOpen || !person) return
    if (e.key === "Escape") {
      if (lightboxUrl) {
        e.preventDefault()
        lightboxUrl = null
        return
      }
      e.preventDefault()
      onClose()
    }
  }}
/>

{#if person}
  <div
    class="pd-backdrop"
    role="presentation"
    inert={hasUpperModalOpen}
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose()
    }}
  >
    <aside
      class="pd-drawer"
      class:expanded={isExpanded}
      role="dialog"
      aria-modal="true"
      aria-label="{person.name} contact hub"
    >
      <!-- Header -->
      <header class="pd-header">
        <div class="pd-head-id">
          <div class="pd-avatar-wrap">
            <button
              type="button"
              class="pd-avatar-btn"
              title="Upload new profile picture"
              disabled={uploadingAvatar}
              onclick={() => avatarInput?.click()}
            >
              {#if person.avatarUrl}
                <img src={person.avatarUrl} alt={person.name} />
      {:else}
                <span>{getInitials(person.name)}</span>
              {/if}
              <span class="pd-avatar-edit-badge">{uploadingAvatar ? "…" : "📷"}</span>
            </button>
            <input
              bind:this={avatarInput}
              type="file"
              accept="image/*"
              class="sr-only"
              onchange={handleAvatarUpload}
            />
          </div>
          <div class="pd-head-text">
            <h2 class="pd-name">{person.name}</h2>
            {#if person.nickname}
              <div class="pd-sub">Called: {person.nickname}</div>
            {/if}
            <div class="pd-sub">
              {[person.role, person.organization, person.location].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>

        <div class="pd-head-tools">
          <button
            type="button"
            class="pd-icon-btn"
            title="Search everything for {person.name}"
            aria-label="Search {person.name}"
            onclick={() => onOpenScopedSearch(person)}
          >
            🔍
          </button>
          <button
            type="button"
            class="pd-icon-btn"
            title={isExpanded ? "Collapse drawer" : "Expand to full view"}
            aria-label={isExpanded ? "Collapse drawer" : "Expand drawer"}
            onclick={() => (isExpanded = !isExpanded)}
          >
            {isExpanded ? "⤡" : "⤢"}
          </button>
          <button
            type="button"
            class="pd-icon-btn"
            aria-label="Close contact drawer"
            onclick={onClose}
          >
            ✕
          </button>
        </div>
      </header>

      <!-- Quick Action Bar -->
      <div class="pd-actions-bar">
        <button
          type="button"
          class="pd-primary-btn"
          onclick={() => onCreateMr({ personIds: [person.id] })}
        >
          🤝 Book MR
        </button>
        <button
          type="button"
          class="pd-sec-btn"
          onclick={() => onCreateEvent({ personIds: [person.id] })}
        >
          📅 Add Event
        </button>
        <button type="button" class="pd-sec-btn" onclick={() => void onTouchContact(person)}>
          ✓ Met Today
        </button>
        <button type="button" class="pd-sec-btn" onclick={() => onEditPerson(person)}>
          Edit
        </button>
        <button
          type="button"
          class="pd-danger-btn"
          onclick={() => void onDeletePerson(person)}
        >
          Delete
        </button>
      </div>

      <!-- TabControl -->
      <Tabs bind:value={activeTab} class="pd-tabs-root">
        <div class="pd-tabs-bar">
          <TabsList class="pd-tabs" aria-label="Contact sections">
            <TabsTab value="overview" class="pd-tab">
              <span>Overview</span>
            </TabsTab>
            <TabsTab value="notes" class="pd-tab">
              <span>Notes & Tasks</span>
              <span class="pd-tab-count">{dossierMemos.length}</span>
            </TabsTab>
            <TabsTab value="assets" class="pd-tab">
              <span>Assets</span>
              <span class="pd-tab-count">{dossierAssets.length}</span>
            </TabsTab>
            <TabsTab value="activity" class="pd-tab">
              <span>Activity</span>
              <span class="pd-tab-count">{activityTimeline.length}</span>
            </TabsTab>
          </TabsList>
        </div>

        <!-- Tab Body -->
        <div class="pd-body">
          <TabsPanel value="overview" class="pd-tab-panel">
          <!-- Memory Cue & Context -->
          <section class="pd-section">
            <h3 class="pd-section-title">🧠 Name & Memory Cues</h3>
            {#if person.memoryCue}
              <p class="pd-cue-box">{person.memoryCue}</p>
    {:else}
              <p class="pd-muted">No visual cue recorded yet.</p>
            {/if}
            <div class="pd-meta-chips">
              <span class="pd-chip">
                {PERSON_CIRCLE_META[person.circle].icon} {PERSON_CIRCLE_META[person.circle].label}
              </span>
              {#if warmth}
                <span class="pd-warmth" data-status={warmth.status}>{warmth.label}</span>
              {/if}
              {#if bday}
                <span class="pd-bday-chip">🎂 Birthday: {bday}</span>
              {/if}
            </div>
            {#if person.howWeMet}
              <div class="pd-kv"><strong>How we met:</strong> {person.howWeMet}</div>
            {/if}
            {#if introducer}
              <div class="pd-kv">
                <strong>Introduced by:</strong>
                <button
                  type="button"
                  class="pd-inline-link"
                  onclick={() => onSelectPerson(introducer.id)}
                >
                  @{introducer.name}
                </button>
              </div>
            {/if}
            {#if person.tags.length > 0}
              <div class="pd-tags">
                {#each person.tags as tag (tag)}
                  <span class="pd-tag-pill">#{tag}</span>
                {/each}
              </div>
            {/if}
          </section>

          <!-- Dynamic Metadata -->
          <section class="pd-section">
            <div class="pd-section-head">
              <h3 class="pd-section-title">📌 Dynamic Metadata</h3>
              <button
                type="button"
                class="pd-mini-btn"
                onclick={() => (showFactComposer = !showFactComposer)}
              >
                {showFactComposer ? "Cancel" : "+ Add field"}
              </button>
            </div>

            {#if showFactComposer}
              <form class="pd-fact-form" onsubmit={handleAddFact}>
                <div class="pd-preset-row">
                  {#each FACT_PRESETS as preset (preset.label)}
                    <button
                      type="button"
                      class="pd-preset-chip"
                      data-active={newFactKind === preset.kind && (preset.label === "Custom" ? newFactLabel === "" : newFactLabel === preset.label)}
                      onclick={() => applyFactPreset(preset)}
                    >
                      {preset.label}
                    </button>
                  {/each}
                </div>
                <div class="pd-fact-inputs">
                  <input
                    type="text"
                    placeholder="Field label"
                    bind:value={newFactLabel}
                    required
                  />
                  <input
                    type="text"
                    placeholder={FACT_PRESETS.find((p) => p.kind === newFactKind)?.placeholder ?? "Value"}
                    bind:value={newFactValue}
                    required
                  />
                </div>
                <div class="pd-fact-form-foot">
                  <label class="pd-check-label">
                    <input type="checkbox" bind:checked={newFactPinned} />
                    <span>Pin to contact card</span>
                  </label>
                  <button type="submit" class="pd-primary-btn" disabled={savingFacts}>
                    {savingFacts ? "Saving…" : "Save field"}
                  </button>
                </div>
              </form>
            {/if}

            {#if person.quickFacts.length === 0}
              <p class="pd-muted">No custom metadata yet. Add phone, email, social handles, or notes.</p>
    {:else}
              <div class="pd-facts-grid">
                {#each person.quickFacts as fact, idx (`${fact.id ?? idx}:${fact.label}`)}
                  {@const href = factHref(fact)}
                  <div class="pd-fact-item">
                    <div class="pd-fact-top">
                      <span class="pd-fact-label">
                        {fact.label}
                        {#if fact.pinned}
                          <span title="Pinned to card">📌</span>
                        {/if}
                      </span>
                      <div class="pd-fact-btns">
                        <button
                          type="button"
                          class="pd-fact-icon-btn"
                          title="Copy value"
                          onclick={() => void copyToClipboard(fact.value).then((ok) => ok && toast.success("Copied"))}
                        >
                          📋
                        </button>
                        <button
                          type="button"
                          class="pd-fact-icon-btn"
                          title={fact.pinned ? "Unpin from card" : "Pin to card"}
                          onclick={() => void toggleFactPinned(idx)}
                        >
                          {fact.pinned ? "★" : "☆"}
                        </button>
                        <button
                          type="button"
                          class="pd-fact-icon-btn"
                          title="Remove field"
                          onclick={() => void removeFact(idx)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    {#if href}
                      <a
                        class="pd-fact-val pd-fact-link"
                        {href}
                        target={fact.kind === "url" ? "_blank" : undefined}
                        rel={fact.kind === "url" ? "noopener noreferrer" : undefined}
                      >
                        {fact.value}
                      </a>
            {:else}
                      <span class="pd-fact-val">{fact.value}</span>
                    {/if}
                  </div>
                {/each}
              </div>
            {/if}

            {#if person.notes}
              <p class="pd-notes">{person.notes}</p>
            {/if}
          </section>

          <!-- Appointments & Events -->
          <section class="pd-section">
            <h3 class="pd-section-title">
              🤝 Appointments (MR) & Events ({displayedSchedule.length})
            </h3>
            {#if displayedSchedule.length === 0}
              <p class="pd-muted">No appointments or events linked yet.</p>
    {:else}
              <div class="pd-schedule-list">
                {#each displayedSchedule as item (item.id)}
                  <div class="pd-schedule-card">
                    <button
                      type="button"
                      class="pd-schedule-main"
                      onclick={() => onEditScheduleItem(item)}
                    >
                      <div class="pd-schedule-top">
                        <span class="pd-schedule-title">
                          {item.kind === "mr" ? "🤝" : "📅"} {item.title}
                        </span>
                        {#if item.kind === "mr"}
                          <span class="pd-mr-chip" data-status={item.mrStatus}>
                            {MR_STATUS_META[item.mrStatus].label}
                          </span>
                        {/if}
                      </div>
                      <div class="pd-schedule-sub">
                        {item.dateStr}
                        {#if item.startTime}
                          · {item.startTime}{item.endTime ? `–${item.endTime}` : ""}
                        {/if}
                        {#if item.location}
                          · 📍 {item.location}
                        {/if}
                      </div>
                      {#if item.outcome}
                        <div class="pd-schedule-outcome">{item.outcome}</div>
                      {/if}
                    </button>
                    <div class="pd-schedule-btns">
                      <button
                        type="button"
                        class="pd-mini-btn"
                        title="Copy invite"
                        onclick={() => void copyInviteForItem(item)}
                      >
                        📋
                      </button>
                      <a
                        class="pd-mini-btn"
                        href={`/api/notes/schedule/${item.id}/ics`}
                        download
                      >
                        .ics
                      </a>
                      {#if item.outcomeMemoId}
                        <button
                          type="button"
                          class="pd-mini-btn"
                          onclick={() => onOpenMemo(item.outcomeMemoId!)}
                        >
                          📝 Note
                        </button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </section>
          </TabsPanel>
          <TabsPanel value="notes" class="pd-tab-panel">
          <section class="pd-section">
            <h3 class="pd-section-title">Quick Add Note or Task for {person.name}</h3>
            <form class="pd-note-composer" onsubmit={handleCreateContactMemo}>
              <textarea
                rows="3"
                placeholder={newNoteIsTask
                  ? "Describe follow-up task…"
                  : `Write a private note about ${person.name}…`}
                bind:value={newNoteContent}
              ></textarea>
              <div class="pd-note-composer-foot">
                <div class="pd-note-toggles">
                  <label class="pd-check-label">
                    <input type="checkbox" bind:checked={newNoteIsTask} />
                    <span>As Task (shows in Tasks view)</span>
                  </label>
                  {#if newNoteIsTask}
                    <input type="date" bind:value={newNoteDueAt} class="pd-date-input" />
                  {/if}
                  <label class="pd-check-label">
                    <input type="checkbox" bind:checked={newNoteShowInMain} />
                    <span>Also show in main Notes</span>
                  </label>
                </div>
                <button type="submit" class="pd-primary-btn" disabled={creatingNote || !newNoteContent.trim()}>
                  {creatingNote ? "Saving…" : newNoteIsTask ? "+ Add Task" : "+ Add Note"}
                </button>
              </div>
            </form>
          </section>

          <section class="pd-section">
            <h3 class="pd-section-title">Linked Notes & Tasks ({dossierMemos.length})</h3>
            {#if loading && loadedPersonId !== person.id}
              <p class="pd-muted">Loading notes…</p>
            {:else if dossierMemos.length === 0}
              <p class="pd-muted">
                No notes or tasks linked yet. Add one above or mention <code>@{person.name}</code> in any note.
              </p>
    {:else}
              <div class="pd-memos-list">
                {#each dossierMemos as memo (memo.id)}
                  {@const task = isTaskMemo(memo) ? resolveMemoTaskSummary(memo) : null}
                  <div class="pd-memo-row">
                    <button
                      type="button"
                      class="pd-memo-card"
                      onclick={() => onOpenMemo(memo.id)}
                    >
                      <div class="pd-memo-meta">
                        <span class="pd-memo-date">
                          {new Date(memo.createdAt).toLocaleDateString("en-CA")}
                        </span>
                        {#if task}
                          <span class="pd-memo-badge" data-done={task.isCompleted}>
                            {task.isCompleted ? "✓ Done" : "☐ Task"}
                          </span>
                        {/if}
                        <span class="pd-memo-scope">
                          {memo.streamScope === "contact" ? "Contact-only" : "Main Notes"}
                        </span>
                      </div>
                      <span class="pd-memo-preview">
                        {stripMarkdownForPreview(memo.content, 160) || "Untitled note"}
                      </span>
                    </button>
                    <button
                      type="button"
                      class="pd-mini-btn"
                      title={memo.streamScope === "contact" ? "Show in main Notes" : "Keep contact-only"}
                      onclick={() => void toggleMemoStreamScope(memo)}
                    >
                      {memo.streamScope === "contact" ? "Show in Notes" : "Contact-only"}
                    </button>
                  </div>
                {/each}
              </div>
            {/if}
          </section>
          </TabsPanel>
          <TabsPanel value="assets" class="pd-tab-panel">
          <section class="pd-section">
            <h3 class="pd-section-title">Upload Contact Asset</h3>
            <div class="pd-asset-upload-bar">
              <SegmentedControl
                class="pd-seg-control"
                aria-label="Asset category"
                value={uploadCategory}
                onValueChange={(next) => {
                  if (next) uploadCategory = next as PersonAssetCategory
                }}
              >
                <SegmentedControlIndicator class="pd-seg-indicator" />
                {#each ASSET_CATEGORIES as cat (cat.value)}
                  <SegmentedControlItem class="pd-seg-item" value={cat.value}>
                    {cat.label}
                  </SegmentedControlItem>
                {/each}
              </SegmentedControl>
              <div class="pd-asset-upload-row">
                <input
                  type="text"
                  placeholder="Title (optional, defaults to filename)"
                  bind:value={uploadTitle}
                />
                <input
                  bind:this={assetInput}
                  type="file"
                  class="sr-only"
                  onchange={handleAssetUpload}
                />
                <button
                  type="button"
                  class="pd-primary-btn"
                  disabled={uploadingAsset}
                  onclick={() => assetInput?.click()}
                >
                  {uploadingAsset ? "Uploading…" : "+ Upload File"}
                </button>
              </div>
            </div>
          </section>

          <section class="pd-section">
            <h3 class="pd-section-title">Photos & Avatar History ({photoAssets.length})</h3>
            {#if photoAssets.length === 0}
              <p class="pd-muted">No photos uploaded yet.</p>
    {:else}
              <div class="pd-photo-grid">
                {#each photoAssets as asset (asset.id)}
                  {@const isCurrentAvatar = person.avatarMediaAssetId === asset.mediaAssetId}
                  <div class="pd-photo-card">
                    <button
                      type="button"
                      class="pd-photo-thumb"
                      onclick={() => (lightboxUrl = asset.cdnUrl)}
                    >
                      <img src={asset.thumbnailUrl || asset.cdnUrl} alt={asset.title || asset.filename} />
                    </button>
                    <div class="pd-photo-actions">
                      {#if isCurrentAvatar}
                        <span class="pd-current-avatar-badge">Current Avatar</span>
              {:else}
                        <button
                          type="button"
                          class="pd-mini-btn"
                          onclick={() => void promoteToAvatar(asset)}
                        >
                          Set Avatar
                        </button>
                      {/if}
                      <button
                        type="button"
                        class="pd-mini-btn"
                        onclick={() => void removeAsset(asset)}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </section>

          <section class="pd-section">
            <h3 class="pd-section-title">Documents & Files ({fileAssets.length})</h3>
            {#if fileAssets.length === 0}
              <p class="pd-muted">No documents attached yet.</p>
    {:else}
              <div class="pd-file-list">
                {#each fileAssets as asset (asset.id)}
                  <div class="pd-file-row">
                    <div class="pd-file-info">
                      <a href={asset.cdnUrl} target="_blank" rel="noopener noreferrer" class="pd-file-name">
                        📄 {asset.title || asset.filename}
                      </a>
                      <span class="pd-file-meta">
                        {asset.category} · {formatBytes(asset.size)} · {asset.createdAt.slice(0, 10)}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pd-mini-btn"
                      onclick={() => void removeAsset(asset)}
                    >
                      Remove
                    </button>
                  </div>
                {/each}
              </div>
            {/if}
          </section>
          </TabsPanel>
          <TabsPanel value="activity" class="pd-tab-panel">
          <section class="pd-section">
            <h3 class="pd-section-title">Unified Activity Timeline</h3>
            {#if activityTimeline.length === 0}
              <p class="pd-muted">No recorded activity yet.</p>
    {:else}
              {#snippet timelineCardBody(item: (typeof activityTimeline)[number])}
                <div class="pd-timeline-card-head">
                  <span class="pd-timeline-action">{item.action}</span>
                  {#if item.onClick || item.href}
                    <span class="pd-timeline-arrow" aria-hidden="true">{item.href ? "↗" : "→"}</span>
                  {/if}
                </div>
                <strong>{item.title}</strong>
                {#if item.subtitle}
                  <span class="pd-timeline-meta">{item.subtitle}</span>
                {/if}
              {/snippet}
              <div class="pd-timeline">
                {#each activityTimeline as item (item.id)}
                  <div class="pd-timeline-item">
                    <span class="pd-timeline-date">{item.dateKey}</span>
                    {#if item.href}
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="pd-timeline-card"
                      >
                        {@render timelineCardBody(item)}
                      </a>
                    {:else if item.onClick}
                      <button type="button" class="pd-timeline-card" onclick={item.onClick}>
                        {@render timelineCardBody(item)}
                      </button>
                    {:else}
                      <div class="pd-timeline-card static">
                        {@render timelineCardBody(item)}
                      </div>
                    {/if}
                  </div>
                {/each}
              </div>
            {/if}
          </section>
          </TabsPanel>
        </div>
      </Tabs>
    </aside>
  </div>
{/if}

{#if lightboxUrl}
  <div
    class="pd-lightbox"
    role="dialog"
    aria-modal="true"
    onclick={() => (lightboxUrl = null)}
  >
    <img src={lightboxUrl} alt="Full resolution preview" />
  </div>
{/if}

<style>
  .pd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(15, 23, 42, 0.35);
    display: flex;
    justify-content: flex-end;
  }

  .pd-drawer {
    width: min(560px, 100vw);
    height: 100%;
    background: var(--color-surface, #fff);
    color: var(--color-text);
    border-left: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    box-shadow: -8px 0 32px rgba(0, 0, 0, 0.16);
    transition: width 160ms ease;
  }

  .pd-drawer.expanded {
    width: min(1040px, 96vw);
  }

  :global(html[data-theme="dark"]) .pd-drawer,
  :global(html.dark) .pd-drawer {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .pd-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--color-border);
  }

  .pd-head-id {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    min-width: 0;
  }

  .pd-avatar-btn {
    position: relative;
    width: 56px;
    height: 56px;
    border-radius: 999px;
    overflow: hidden;
    border: 1px solid var(--color-border);
    background: var(--color-surface-elevated, #f3f4f6);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
    font-size: 1.05rem;
    cursor: pointer;
    padding: 0;
    flex-shrink: 0;
  }

  .pd-avatar-btn img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pd-avatar-edit-badge {
    position: absolute;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.68);
    color: #fff;
    font-size: 0.65rem;
    padding: 1px 4px;
    border-radius: 999px;
  }

  .pd-head-text {
    min-width: 0;
  }

  .pd-name {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .pd-sub {
    font-size: 0.82rem;
    color: var(--color-text-muted);
    margin-top: 2px;
  }

  .pd-head-tools {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .pd-icon-btn {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.9rem;
  }

  .pd-icon-btn:hover {
    background: var(--color-surface-hover, rgba(0, 0, 0, 0.05));
  }

  .pd-actions-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    padding: 0.65rem 1.25rem;
    border-bottom: 1px solid var(--color-border);
  }

  .pd-primary-btn {
    padding: 0.38rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--color-accent, #2563eb);
    background: var(--color-accent, #2563eb);
    color: #fff;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pd-sec-btn,
  .pd-mini-btn {
    padding: 0.35rem 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text);
    font-size: 0.8rem;
    cursor: pointer;
    text-decoration: none;
  }

  .pd-mini-btn {
    padding: 0.22rem 0.5rem;
    font-size: 0.75rem;
  }

  .pd-danger-btn {
    margin-left: auto;
    padding: 0.35rem 0.65rem;
    border-radius: 8px;
    border: 1px solid rgba(220, 38, 38, 0.35);
    background: transparent;
    color: #dc2626;
    font-size: 0.8rem;
    cursor: pointer;
  }

  :global(.pd-tabs-root) {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  .pd-tabs-bar {
    padding: 0.65rem 1.25rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .pd-tabs-bar,
  :global(html.dark) .pd-tabs-bar {
    background: #1c1c20;
    border-color: rgba(255, 255, 255, 0.08);
  }

  :global(.pd-tabs) {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 3px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 11%, transparent);
    border: 1px solid var(--color-border);
    overflow-x: auto;
  }

  :global(html[data-theme="dark"]) :global(.pd-tabs),
  :global(html.dark) :global(.pd-tabs) {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.09);
  }

  :global(.pd-tab) {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.42rem 0.7rem;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.8rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
  }

  :global(.pd-tab:hover) {
    color: var(--color-text);
  }

  :global(.pd-tab[data-selected]) {
    background: var(--color-surface, #ffffff);
    color: var(--color-text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08), inset 0 0 0 1px var(--color-border);
  }

  :global(html[data-theme="dark"]) :global(.pd-tab[data-selected]),
  :global(html.dark) :global(.pd-tab[data-selected]) {
    background: #27272a;
    color: #f4f4f5;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25), inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  .pd-tab-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.2rem;
    height: 1.15rem;
    padding: 0 0.35rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent);
    color: var(--color-text-muted);
    font-size: 0.7rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  :global(.pd-tab[data-selected]) .pd-tab-count {
    background: var(--color-tertiary-soft, rgba(217, 119, 6, 0.14));
    color: var(--color-tertiary, #d97706);
  }

  :global(.pd-tab-panel:not([hidden])) {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .pd-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.25rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .pd-section {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .pd-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .pd-section-title {
    margin: 0;
    font-size: 0.85rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--color-text-muted);
  }

  .pd-cue-box {
    margin: 0;
    padding: 0.6rem 0.75rem;
    border-radius: 8px;
    background: var(--color-surface-elevated, rgba(0, 0, 0, 0.04));
    font-size: 0.9rem;
  }

  .pd-muted {
    margin: 0;
    font-size: 0.84rem;
    color: var(--color-text-muted);
  }

  .pd-meta-chips,
  .pd-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .pd-chip,
  .pd-bday-chip,
  .pd-tag-pill,
  .pd-warmth {
    font-size: 0.75rem;
    padding: 0.18rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--color-border);
  }

  .pd-warmth[data-status="drifting"] {
    border-color: rgba(220, 38, 38, 0.4);
    color: #dc2626;
  }

  .pd-kv {
    font-size: 0.85rem;
  }

  .pd-inline-link {
    border: none;
    background: transparent;
    color: var(--color-accent, #2563eb);
    font-weight: 600;
    cursor: pointer;
    padding: 0;
  }

  .pd-fact-form {
    padding: 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .pd-preset-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .pd-preset-chip {
    padding: 0.18rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text);
    font-size: 0.74rem;
    cursor: pointer;
  }

  .pd-preset-chip[data-active="true"] {
    background: var(--color-accent, #2563eb);
    color: #fff;
    border-color: transparent;
  }

  .pd-fact-inputs {
    display: grid;
    grid-template-columns: 1fr 1.4fr;
    gap: 0.5rem;
  }

  .pd-fact-inputs input,
  .pd-note-composer textarea,
  .pd-asset-upload-row input {
    padding: 0.42rem 0.6rem;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-surface, transparent);
    color: var(--color-text);
    font-size: 0.84rem;
  }

  .pd-fact-form-foot,
  .pd-note-composer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .pd-check-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .pd-facts-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 0.55rem;
  }

  .pd-fact-item {
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .pd-fact-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
  }

  .pd-fact-label {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .pd-fact-btns {
    display: flex;
    gap: 0.15rem;
  }

  .pd-fact-icon-btn {
    border: none;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
    font-size: 0.72rem;
    padding: 0 3px;
  }

  .pd-fact-val {
    font-size: 0.86rem;
    word-break: break-word;
  }

  .pd-fact-link {
    color: var(--color-accent, #2563eb);
    text-decoration: none;
  }

  .pd-notes {
    margin: 0;
    white-space: pre-wrap;
    font-size: 0.86rem;
    line-height: 1.5;
  }

  .pd-schedule-list,
  .pd-memos-list,
  .pd-file-list,
  .pd-timeline {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .pd-schedule-card,
  .pd-memo-row,
  .pd-file-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 9px;
  }

  .pd-schedule-main,
  .pd-memo-card {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0;
    cursor: pointer;
  }

  .pd-schedule-top,
  .pd-memo-meta {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    margin-bottom: 0.2rem;
  }

  .pd-schedule-title {
    font-weight: 600;
    font-size: 0.86rem;
  }

  .pd-schedule-sub,
  .pd-schedule-outcome,
  .pd-memo-date,
  .pd-file-meta {
    font-size: 0.76rem;
    color: var(--color-text-muted);
  }

  .pd-mr-chip,
  .pd-memo-badge,
  .pd-memo-scope {
    font-size: 0.7rem;
    padding: 1px 6px;
    border-radius: 999px;
    border: 1px solid var(--color-border);
  }

  .pd-memo-preview {
    display: block;
    font-size: 0.84rem;
    line-height: 1.4;
  }

  .pd-schedule-btns {
    display: flex;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .pd-note-composer {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .pd-note-toggles {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
  }

  .pd-date-input {
    padding: 0.2rem 0.4rem;
    font-size: 0.76rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
  }

  .pd-asset-upload-bar {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .pd-asset-upload-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .pd-asset-upload-row input {
    flex: 1;
    min-width: 140px;
  }

  :global(.pd-seg-control) {
    position: relative;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 10px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, rgba(0, 0, 0, 0.04));
    isolation: isolate;
    max-width: 100%;
    align-self: flex-start;
  }

  :global(html[data-theme="dark"]) :global(.pd-seg-control),
  :global(html.dark) :global(.pd-seg-control) {
    background: rgba(255, 255, 255, 0.06);
  }

  :global(.pd-seg-item) {
    position: relative;
    z-index: 1;
    border: none;
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.34rem 0.65rem;
    border-radius: 7px;
    cursor: pointer;
    white-space: nowrap;
    transition: color 140ms ease;
  }

  :global(.pd-seg-item:hover) {
    color: var(--color-text);
  }

  :global(.pd-seg-item[data-checked]) {
    color: var(--color-text);
  }

  :global(html[data-theme="dark"]) :global(.pd-seg-item[data-checked]),
  :global(html.dark) :global(.pd-seg-item[data-checked]) {
    color: #f4f4f5;
  }

  :global(.pd-seg-indicator) {
    position: absolute;
    z-index: 0;
    top: var(--segmented-control-indicator-top);
    left: var(--segmented-control-indicator-left);
    width: var(--segmented-control-indicator-width);
    height: var(--segmented-control-indicator-height);
    border-radius: 7px;
    background: var(--color-surface, #ffffff);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08), inset 0 0 0 1px var(--color-border);
    pointer-events: none;
    transition-property: top, left, width, height;
    transition-duration: 160ms;
    transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  :global(html[data-theme="dark"]) :global(.pd-seg-indicator),
  :global(html.dark) :global(.pd-seg-indicator) {
    background: #27272a;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25), inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  :global(.pd-seg-indicator:not([data-visible])) {
    opacity: 0;
  }

  :global(.pd-seg-indicator[data-activation-direction="none"]) {
    transition: none;
  }

  .pd-photo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(115px, 1fr));
    gap: 0.6rem;
  }

  .pd-photo-card {
    border: 1px solid var(--color-border);
    border-radius: 8px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .pd-photo-thumb {
    border: none;
    padding: 0;
    background: transparent;
    aspect-ratio: 1;
    cursor: pointer;
    overflow: hidden;
  }

  .pd-photo-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pd-photo-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.3rem;
    gap: 0.25rem;
  }

  .pd-current-avatar-badge {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-accent, #2563eb);
  }

  .pd-file-info {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .pd-file-name {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-accent, #2563eb);
    text-decoration: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pd-timeline-item {
    display: grid;
    grid-template-columns: 84px 1fr;
    gap: 0.65rem;
    align-items: start;
  }

  .pd-timeline-date {
    font-size: 0.76rem;
    color: var(--color-text-muted);
    padding-top: 0.35rem;
    font-variant-numeric: tabular-nums;
  }

  .pd-timeline-card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.2rem;
    width: 100%;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: transparent;
    color: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    font-size: 0.84rem;
    transition: border-color 140ms ease, background-color 140ms ease;
  }

  .pd-timeline-card:not(.static):hover {
    border-color: var(--color-accent, #2563eb);
    background: color-mix(in srgb, var(--color-accent, #2563eb) 5%, transparent);
  }

  .pd-timeline-card.static {
    cursor: default;
  }

  .pd-timeline-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .pd-timeline-action {
    font-size: 0.72rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--color-accent, #2563eb);
  }

  .pd-timeline-arrow {
    font-size: 0.78rem;
    color: var(--color-text-muted);
    transition: transform 140ms ease, color 140ms ease;
  }

  .pd-timeline-card:not(.static):hover .pd-timeline-arrow {
    color: var(--color-accent, #2563eb);
    transform: translateX(2px);
  }

  .pd-timeline-meta {
    font-size: 0.76rem;
    color: var(--color-text-muted);
  }

  .pd-lightbox {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: rgba(0, 0, 0, 0.85);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.5rem;
    cursor: zoom-out;
  }

  .pd-lightbox img {
    max-width: 100%;
    max-height: 100%;
    border-radius: 10px;
  }
</style>
