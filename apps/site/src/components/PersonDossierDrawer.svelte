<script lang="ts">
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import type { JournalHorizon } from "../lib/journal/periods"
  import type { MemoItem } from "../lib/models/memos"
  import { stripMarkdownForPreview } from "../lib/notes/attachments"
  import { isTaskMemo, resolveMemoTaskSummary } from "../lib/notes/metadata"
  import {
    computePersonWarmth,
    DEFAULT_PERSON_ASSET_TAGS,
    formatBirthdayLabel,
    getInitials,
    MR_STATUS_META,
    normalizeAssetTags,
    PERSON_CIRCLE_META,
    PERSON_GENDER_META,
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
  import ImageLightbox, { type LightboxImage } from "./ImageLightbox.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"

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
    onOpenImageLightbox?: (images: LightboxImage[], index: number) => void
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
    onOpenImageLightbox,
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

  // Assets upload & dynamic tags
  let avatarInput = $state<HTMLInputElement | null>(null)
  let assetInput = $state<HTMLInputElement | null>(null)
  let uploadTags = $state<string[]>([])
  let uploadTagDraft = $state("")
  let isDragOver = $state(false)
  let dragDepth = 0
  let uploadingAvatar = $state(false)
  let uploadingAsset = $state(false)
  let uploadProgress = $state<{ done: number; total: number } | null>(null)

  // Inline tag editor for existing assets
  let editingTagsAssetId = $state<string | null>(null)
  let assetTagDraft = $state("")
  let savingAssetTagIds = $state<string[]>([])

  // Fallback PhotoSwipe lightbox when parent doesn't supply onOpenImageLightbox
  let fallbackLightboxImages = $state.raw<LightboxImage[]>([])
  let fallbackLightboxOpenIndex = $state<number | null>(null)

  const peopleById = $derived(new Map(allPeople.map((p) => [p.id, p])))

  const warmth = $derived(person ? computePersonWarmth(person, todayDateStr) : null)
  const bday = $derived(person ? formatBirthdayLabel(person, todayDateStr) : null)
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

  const suggestedAssetTags = $derived.by(() => {
    const combined: string[] = [...DEFAULT_PERSON_ASSET_TAGS]
    for (const asset of dossierAssets) {
      for (const tag of asset.tags) {
        combined.push(tag)
      }
    }
    for (const tag of uploadTags) {
      combined.push(tag)
    }
    return normalizeAssetTags(combined)
  })

  const MR_ACTION_LABEL: Record<ScheduleItemDto["mrStatus"], string> = {
    draft: "Drafted MR",
    requested: "Requested MR",
    confirmed: "Confirmed MR",
    done: "Completed MR",
    cancelled: "Cancelled MR",
  }

  function openPhotoLightbox(clickedAsset: PersonAssetDto) {
    const images: LightboxImage[] = photoAssets.map((a) => ({
      src: a.cdnUrl,
      msrc: a.thumbnailUrl || a.cdnUrl,
      width: a.width,
      height: a.height,
      alt: a.title || a.filename,
    }))
    const index = Math.max(
      0,
      photoAssets.findIndex((a) => a.id === clickedAsset.id),
    )
    if (onOpenImageLightbox) {
      onOpenImageLightbox(images, index)
    } else {
      fallbackLightboxImages = images
      fallbackLightboxOpenIndex = index
    }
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
        action: isImage ? "Uploaded photo" : "Uploaded file",
        title: a.title || a.filename,
        subtitle: [
          a.tags.length > 0 ? a.tags.join(", ") : isImage ? "Photo" : "File",
          formatBytes(a.size),
          isCurrentAvatar ? "Current avatar" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        href: isImage ? undefined : a.cdnUrl,
        onClick: isImage ? () => openPhotoLightbox(a) : undefined,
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
      fallbackLightboxOpenIndex = null
      editingTagsAssetId = null
      assetTagDraft = ""
      uploadTags = []
      uploadTagDraft = ""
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
    const previousPerson = person
    savingFacts = true
    onPersonUpdated({ ...previousPerson, quickFacts: nextFacts })

    try {
      const res = await fetch(`/api/notes/people/${previousPerson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quickFacts: nextFacts }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        person?: PersonSummaryDto
        error?: string
      } | null
      if (!res.ok || !data?.ok || !data.person) {
        onPersonUpdated(previousPerson)
        toast.error(data?.error ?? "Failed to update metadata")
        return
      }
      onPersonUpdated(data.person)
    } catch {
      onPersonUpdated(previousPerson)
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
    newFactValue = ""
    newFactPinned = false
    showFactComposer = false
    await persistQuickFacts(nextFacts)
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

  export function removeDeletedMemo(memoId: string) {
    if (dossierMemos.some((m) => m.id === memoId)) {
      dossierMemos = dossierMemos.filter((m) => m.id !== memoId)
    }
    if (dossierScheduleItems.some((item) => item.outcomeMemoId === memoId)) {
      dossierScheduleItems = dossierScheduleItems.map((item) =>
        item.outcomeMemoId === memoId ? { ...item, outcomeMemoId: null } : item,
      )
    }
  }

  async function toggleMemoStreamScope(memo: MemoItem) {
    const previousMemo = memo
    const nextScope = memo.streamScope === "contact" ? "main" : "contact"
    const optimisticMemo: MemoItem = { ...memo, streamScope: nextScope }
    dossierMemos = dossierMemos.map((m) => (m.id === memo.id ? optimisticMemo : m))
    toast.success(
      nextScope === "main" ? "Now visible in main Notes" : "Hidden from main Notes",
    )

    try {
      const res = await fetch(`/api/notes/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ streamScope: nextScope }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        memo?: MemoItem
      } | null
      if (!res.ok || !data?.ok || !data.memo) {
        throw new Error("Failed to update note visibility")
      }
      dossierMemos = dossierMemos.map((m) => (m.id === memo.id ? data.memo! : m))
    } catch {
      dossierMemos = dossierMemos.map((m) => (m.id === memo.id ? previousMemo : m))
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

  function toggleUploadTag(tag: string) {
    const key = tag.toLowerCase()
    if (uploadTags.some((t) => t.toLowerCase() === key)) {
      uploadTags = uploadTags.filter((t) => t.toLowerCase() !== key)
    } else {
      uploadTags = normalizeAssetTags([...uploadTags, tag])
    }
  }

  function commitUploadTagDraft() {
    const added = normalizeAssetTags(uploadTagDraft)
    if (added.length > 0) {
      uploadTags = normalizeAssetTags([...uploadTags, ...added])
    }
    uploadTagDraft = ""
  }

  function handleUploadTagKeydown(e: KeyboardEvent) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault()
      commitUploadTagDraft()
    } else if (e.key === "Backspace" && !uploadTagDraft && uploadTags.length > 0) {
      uploadTags = uploadTags.slice(0, -1)
    }
  }

  async function uploadAssetFiles(files: File[]) {
    if (!person || files.length === 0 || uploadingAsset) return
    const targetPersonId = person.id
    const selectedTags = normalizeAssetTags([
      ...uploadTags,
      ...(uploadTagDraft.trim() ? normalizeAssetTags(uploadTagDraft) : []),
    ])
    if (uploadTagDraft.trim()) {
      uploadTags = selectedTags
      uploadTagDraft = ""
    }

    uploadingAsset = true
    uploadProgress = { done: 0, total: files.length }
    const uploaded: PersonAssetDto[] = []
    let failedCount = 0

    try {
      for (const file of files) {
        try {
          const form = new FormData()
          form.append("file", file)
          if (selectedTags.length > 0) {
            form.append("tags", JSON.stringify(selectedTags))
          }
          const res = await fetch(`/api/notes/people/${targetPersonId}/assets`, {
            method: "POST",
            body: form,
          })
          const data = (await res.json()) as {
            ok?: boolean
            asset?: PersonAssetDto
            error?: string
          }
          if (!res.ok || !data.ok || !data.asset) {
            failedCount += 1
          } else {
            uploaded.push(data.asset)
            if (person?.id === targetPersonId) {
              dossierAssets = [data.asset, ...dossierAssets]
            }
          }
        } catch {
          failedCount += 1
        } finally {
          uploadProgress = {
            done: (uploadProgress?.done ?? 0) + 1,
            total: files.length,
          }
        }
      }

      if (uploaded.length > 0 && failedCount === 0) {
        toast.success(
          uploaded.length === 1 ? "Asset uploaded" : `Uploaded ${uploaded.length} files`,
        )
      } else if (uploaded.length > 0 && failedCount > 0) {
        toast.error(`Uploaded ${uploaded.length}/${files.length} files (${failedCount} failed)`)
      } else {
        toast.error(files.length === 1 ? "Upload failed" : "All file uploads failed")
      }
    } finally {
      uploadingAsset = false
      uploadProgress = null
    }
  }

  async function handleAssetUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const files = Array.from(input.files ?? [])
    input.value = ""
    if (files.length === 0) return
    await uploadAssetFiles(files)
  }

  function handleDropzoneDragEnter(e: DragEvent) {
    e.preventDefault()
    dragDepth += 1
    isDragOver = true
  }

  function handleDropzoneDragOver(e: DragEvent) {
    e.preventDefault()
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy"
    }
  }

  function handleDropzoneDragLeave(e: DragEvent) {
    e.preventDefault()
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) {
      isDragOver = false
    }
  }

  function handleDropzoneDrop(e: DragEvent) {
    e.preventDefault()
    dragDepth = 0
    isDragOver = false
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (files.length > 0) {
      void uploadAssetFiles(files)
    }
  }

  function toggleAssetTagEditor(assetId: string) {
    if (editingTagsAssetId === assetId) {
      editingTagsAssetId = null
      assetTagDraft = ""
    } else {
      editingTagsAssetId = assetId
      assetTagDraft = ""
    }
  }

  async function saveAssetTags(asset: PersonAssetDto, nextTagsRaw: string[]) {
    if (!person) return
    const targetPersonId = person.id
    const nextTags = normalizeAssetTags(nextTagsRaw)
    const previousTags = asset.tags
    if (
      nextTags.length === previousTags.length &&
      nextTags.every((t, i) => t === previousTags[i])
    ) {
      return
    }

    // Optimistic update
    dossierAssets = dossierAssets.map((a) =>
      a.id === asset.id ? { ...a, tags: nextTags } : a,
    )
    savingAssetTagIds = [...savingAssetTagIds, asset.id]
    try {
      const res = await fetch(`/api/notes/people/${targetPersonId}/assets`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId: asset.id, tags: nextTags }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        asset?: PersonAssetDto
        error?: string
      }
      if (!res.ok || !data.ok || !data.asset) {
        if (person?.id === targetPersonId) {
          dossierAssets = dossierAssets.map((a) =>
            a.id === asset.id ? { ...a, tags: previousTags } : a,
          )
        }
        toast.error(data.error ?? "Failed to update tags")
        return
      }
      if (person?.id === targetPersonId) {
        dossierAssets = dossierAssets.map((a) => (a.id === asset.id ? data.asset! : a))
      }
    } catch {
      if (person?.id === targetPersonId) {
        dossierAssets = dossierAssets.map((a) =>
          a.id === asset.id ? { ...a, tags: previousTags } : a,
        )
      }
      toast.error("Failed to update tags")
    } finally {
      savingAssetTagIds = savingAssetTagIds.filter((id) => id !== asset.id)
    }
  }

  function addTagToAsset(asset: PersonAssetDto, tag: string) {
    const added = normalizeAssetTags(tag)
    if (added.length === 0) return
    void saveAssetTags(asset, [...asset.tags, ...added])
  }

  function removeTagFromAsset(asset: PersonAssetDto, tag: string) {
    const key = tag.toLowerCase()
    void saveAssetTags(
      asset,
      asset.tags.filter((t) => t.toLowerCase() !== key),
    )
  }

  function commitAssetTagDraft(asset: PersonAssetDto) {
    const raw = assetTagDraft.trim()
    if (!raw) return
    assetTagDraft = ""
    addTagToAsset(asset, raw)
  }

  function handleAssetTagDraftKeydown(e: KeyboardEvent, asset: PersonAssetDto) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault()
      commitAssetTagDraft(asset)
    } else if (e.key === "Escape") {
      e.stopPropagation()
      editingTagsAssetId = null
      assetTagDraft = ""
    }
  }

  async function promoteToAvatar(asset: PersonAssetDto) {
    if (!person) return
    const previousPerson = person
    onPersonUpdated({
      ...previousPerson,
      avatarUrl: asset.thumbnailUrl || asset.cdnUrl,
      avatarMediaAssetId: asset.mediaAssetId,
    })
    toast.success("Profile photo updated")

    try {
      const res = await fetch(`/api/notes/people/${previousPerson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_avatar_from_asset", assetId: asset.id }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        person?: PersonSummaryDto
        error?: string
      } | null
      if (!res.ok || !data?.ok || !data.person) {
        onPersonUpdated(previousPerson)
        toast.error(data?.error ?? "Failed to update profile photo")
        return
      }
      onPersonUpdated(data.person)
    } catch {
      onPersonUpdated(previousPerson)
      toast.error("Failed to update profile photo")
    }
  }

  async function removeAsset(asset: PersonAssetDto) {
    if (!person) return
    const targetPersonId = person.id
    const originalIndex = dossierAssets.findIndex((a) => a.id === asset.id)
    dossierAssets = dossierAssets.filter((a) => a.id !== asset.id)
    toast.success("Asset removed from contact")

    try {
      const res = await fetch(
        `/api/notes/people/${targetPersonId}/assets?assetId=${encodeURIComponent(asset.id)}`,
        { method: "DELETE" },
      )
      if (!res.ok) {
        throw new Error("Failed to remove asset")
      }
    } catch {
      if (person?.id === targetPersonId && !dossierAssets.some((a) => a.id === asset.id)) {
        const nextAssets = [...dossierAssets]
        const insertAt =
          originalIndex >= 0 && originalIndex <= nextAssets.length ? originalIndex : 0
        nextAssets.splice(insertAt, 0, asset)
        dossierAssets = nextAssets
      }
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
    if (hasUpperModalOpen || fallbackLightboxOpenIndex !== null || !person) return
    if (e.key === "Escape") {
      if (editingTagsAssetId) {
        e.preventDefault()
        editingTagsAssetId = null
        assetTagDraft = ""
        return
      }
      e.preventDefault()
      onClose()
    }
  }}
/>

{#snippet assetTagEditor(asset: PersonAssetDto)}
  {@const assetTagKeys = new Set(asset.tags.map((t) => t.toLowerCase()))}
  {@const quickSuggestions = suggestedAssetTags.filter((t) => !assetTagKeys.has(t.toLowerCase()))}
  <div class="pd-asset-tag-editor">
    <div class="pd-asset-tag-input-row">
      <input
        type="text"
        class="pd-asset-tag-input"
        placeholder="Type tag & press Enter…"
        bind:value={assetTagDraft}
        onkeydown={(e) => handleAssetTagDraftKeydown(e, asset)}
      />
      <button
        type="button"
        class="pd-mini-btn"
        disabled={!assetTagDraft.trim()}
        onclick={() => commitAssetTagDraft(asset)}
      >
        Add
      </button>
      <button
        type="button"
        class="pd-mini-btn"
        title="Close tag editor"
        onclick={() => toggleAssetTagEditor(asset.id)}
      >
        Done
      </button>
    </div>
    {#if quickSuggestions.length > 0}
      <div class="pd-tag-suggestions">
        {#each quickSuggestions as sug (sug)}
          <button
            type="button"
            class="pd-tag-suggestion-btn"
            onclick={() => addTagToAsset(asset, sug)}
          >
            + {sug}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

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
            <h2 class="pd-name">
              {#if person.salutation}
                <span class="pd-salutation">{person.salutation}</span>
              {/if}
              {person.name}
            </h2>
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
              {#if person.gender}
                <span class="pd-chip pd-gender-chip" data-gender={person.gender}>
                  {PERSON_GENDER_META[person.gender].symbol} {PERSON_GENDER_META[person.gender].label}
                </span>
              {/if}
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
              <VirtualWindow
                items={displayedSchedule}
                getKey={(item) => item.id}
                layout="list"
                estimateSize={88}
                gap={8}
                class="pd-schedule-list"
              >
                {#snippet item(item)}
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
                {/snippet}
              </VirtualWindow>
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
              <VirtualWindow
                items={dossierMemos}
                getKey={(memo) => memo.id}
                layout="list"
                estimateSize={88}
                gap={8}
                class="pd-memos-list"
              >
                {#snippet item(memo)}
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
                {/snippet}
              </VirtualWindow>
            {/if}
          </section>
          </TabsPanel>
          <TabsPanel value="assets" class="pd-tab-panel">
          <section class="pd-section">
            <h3 class="pd-section-title">Upload Contact Assets</h3>
            <div class="pd-asset-upload-container">
              <input
                bind:this={assetInput}
                type="file"
                multiple
                class="sr-only"
                onchange={handleAssetUpload}
              />
              <button
                type="button"
                class="pd-dropzone"
                data-drag-over={isDragOver ? "true" : "false"}
                data-uploading={uploadingAsset ? "true" : "false"}
                disabled={uploadingAsset}
                aria-busy={uploadingAsset}
                onclick={() => assetInput?.click()}
                ondragenter={handleDropzoneDragEnter}
                ondragover={handleDropzoneDragOver}
                ondragleave={handleDropzoneDragLeave}
                ondrop={handleDropzoneDrop}
              >
                <span class="pd-dropzone-icon" aria-hidden="true">
                  {uploadingAsset ? "⏳" : isDragOver ? "📥" : "☁️"}
                </span>
                <span class="pd-dropzone-title" aria-live="polite">
                  {#if uploadingAsset && uploadProgress}
                    Uploading {uploadProgress.done}/{uploadProgress.total}…
                  {:else if isDragOver}
                    Drop files to upload
                  {:else}
                    Drop files here or click to browse
                  {/if}
                </span>
                <span class="pd-dropzone-sub">
                  Supports multiple files · Photos, PDFs, documents & more
                </span>
              </button>

              <div class="pd-upload-tags-box">
                <div class="pd-upload-tags-head">
                  <span class="pd-upload-tags-label">Tags for upload</span>
                  {#if uploadTags.length === 0}
                    <span class="pd-upload-tags-hint">Auto: Photo / Document</span>
                  {:else}
                    <button
                      type="button"
                      class="pd-link-btn"
                      onclick={() => (uploadTags = [])}
                    >
                      Clear
                    </button>
                  {/if}
                </div>
                <div class="pd-tag-chip-list">
                  {#each suggestedAssetTags as tag (tag)}
                    {@const active = uploadTags.some(
                      (t) => t.toLowerCase() === tag.toLowerCase(),
                    )}
                    <button
                      type="button"
                      class="pd-tag-toggle"
                      data-active={active ? "true" : "false"}
                      onclick={() => toggleUploadTag(tag)}
                    >
                      {tag}
                    </button>
                  {/each}
                </div>
                <div class="pd-custom-tag-row">
                  <input
                    type="text"
                    class="pd-custom-tag-input"
                    placeholder="Add custom tag (press Enter or comma)…"
                    bind:value={uploadTagDraft}
                    onkeydown={handleUploadTagKeydown}
                  />
                  <button
                    type="button"
                    class="pd-mini-btn"
                    disabled={!uploadTagDraft.trim()}
                    onclick={commitUploadTagDraft}
                  >
                    + Tag
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section class="pd-section">
            <h3 class="pd-section-title">Photos & Avatar History ({photoAssets.length})</h3>
            {#if photoAssets.length === 0}
              <p class="pd-muted">No photos uploaded yet.</p>
            {:else}
              <VirtualWindow
                items={photoAssets}
                getKey={(asset) => asset.id}
                layout="grid"
                minColumnWidth={145}
                estimateSize={180}
                gap={10}
                class="pd-photo-grid"
              >
                {#snippet item(asset)}
                  {@const isCurrentAvatar = person.avatarMediaAssetId === asset.mediaAssetId}
                  {@const isEditingTags = editingTagsAssetId === asset.id}
                  <div class="pd-photo-card" data-editing-tags={isEditingTags ? "true" : "false"}>
                    <button
                      type="button"
                      class="pd-photo-thumb"
                      onclick={() => openPhotoLightbox(asset)}
                    >
                      <img src={asset.thumbnailUrl || asset.cdnUrl} alt={asset.title || asset.filename} />
                    </button>
                    <div class="pd-photo-tags-row">
                      {#each asset.tags as tag (tag)}
                        <span class="pd-asset-tag-pill">
                          {tag}
                          {#if isEditingTags}
                            <button
                              type="button"
                              class="pd-asset-tag-remove"
                              aria-label="Remove tag {tag}"
                              onclick={() => removeTagFromAsset(asset, tag)}
                            >
                              ×
                            </button>
                          {/if}
                        </span>
                      {/each}
                      <button
                        type="button"
                        class="pd-tag-edit-btn"
                        title="Edit tags"
                        onclick={() => toggleAssetTagEditor(asset.id)}
                      >
                        {isEditingTags ? "✓" : "+ Tag"}
                      </button>
                    </div>
                    {#if isEditingTags}
                      {@render assetTagEditor(asset)}
                    {/if}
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
                {/snippet}
              </VirtualWindow>
            {/if}
          </section>

          <section class="pd-section">
            <h3 class="pd-section-title">Documents & Files ({fileAssets.length})</h3>
            {#if fileAssets.length === 0}
              <p class="pd-muted">No documents attached yet.</p>
            {:else}
              <VirtualWindow
                items={fileAssets}
                getKey={(asset) => asset.id}
                layout="list"
                estimateSize={72}
                gap={8}
                class="pd-file-list"
              >
                {#snippet item(asset)}
                  {@const isEditingTags = editingTagsAssetId === asset.id}
                  <div class="pd-file-row">
                    <div class="pd-file-info">
                      <a href={asset.cdnUrl} target="_blank" rel="noopener noreferrer" class="pd-file-name">
                        📄 {asset.title || asset.filename}
                      </a>
                      <span class="pd-file-meta">
                        {formatBytes(asset.size)} · {asset.createdAt.slice(0, 10)}
                      </span>
                      <div class="pd-file-tags-row">
                        {#each asset.tags as tag (tag)}
                          <span class="pd-asset-tag-pill">
                            {tag}
                            {#if isEditingTags}
                              <button
                                type="button"
                                class="pd-asset-tag-remove"
                                aria-label="Remove tag {tag}"
                                onclick={() => removeTagFromAsset(asset, tag)}
                              >
                                ×
                              </button>
                            {/if}
                          </span>
                        {/each}
                        <button
                          type="button"
                          class="pd-tag-edit-btn"
                          title="Edit tags"
                          onclick={() => toggleAssetTagEditor(asset.id)}
                        >
                          {isEditingTags ? "Done" : "+ Tag"}
                        </button>
                      </div>
                      {#if isEditingTags}
                        {@render assetTagEditor(asset)}
                      {/if}
                    </div>
                    <button
                      type="button"
                      class="pd-mini-btn"
                      onclick={() => void removeAsset(asset)}
                    >
                      Remove
                    </button>
                  </div>
                {/snippet}
              </VirtualWindow>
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
              <VirtualWindow
                items={activityTimeline}
                getKey={(item) => item.id}
                layout="list"
                estimateSize={72}
                gap={8}
                class="pd-timeline"
              >
                {#snippet item(item)}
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
                {/snippet}
              </VirtualWindow>
            {/if}
          </section>
          </TabsPanel>
        </div>
      </Tabs>
    </aside>
  </div>
{/if}

{#if !onOpenImageLightbox}
  <ImageLightbox images={fallbackLightboxImages} bind:openIndex={fallbackLightboxOpenIndex} />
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
    border-radius: 6px;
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
    border-radius: 6px;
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
    border-radius: 6px;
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
    border-radius: 6px;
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
    border-radius: 6px;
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
    border-radius: 5px;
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
    border-radius: 6px;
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
    border-radius: 4px;
    border: 1px solid var(--color-border);
  }

  .pd-warmth[data-status="drifting"] {
    border-color: rgba(220, 38, 38, 0.4);
    color: #dc2626;
  }

  .pd-salutation {
    font-weight: 600;
    color: var(--color-secondary);
    margin-right: 0.2rem;
  }

  .pd-gender-chip[data-gender="male"] {
    background: var(--color-accent-cobalt-soft);
    border-color: color-mix(in oklab, var(--color-accent-cobalt) 28%, transparent);
    color: var(--color-accent-cobalt);
  }

  .pd-gender-chip[data-gender="female"] {
    background: var(--color-accent-rose-soft);
    border-color: color-mix(in oklab, var(--color-accent-rose) 28%, transparent);
    color: var(--color-accent-rose);
  }

  .pd-gender-chip[data-gender="other"] {
    background: var(--color-accent-violet-soft);
    border-color: color-mix(in oklab, var(--color-accent-violet) 28%, transparent);
    color: var(--color-accent-violet);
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
    border-radius: 6px;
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
    border-radius: 6px;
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
    border-radius: 6px;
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
    border-radius: 6px;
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

  :global(.pd-schedule-list),
  :global(.pd-file-list) {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  :global(.pd-memos-list),
  :global(.pd-timeline) {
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
    border-radius: 6px;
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
    border-radius: 4px;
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

  .pd-asset-upload-container {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .pd-dropzone {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    width: 100%;
    padding: 1.35rem 1rem;
    border: 1.5px dashed var(--color-border);
    border-radius: 8px;
    background: var(--color-surface-subtle, rgba(15, 23, 42, 0.02));
    color: var(--color-text);
    cursor: pointer;
    text-align: center;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      transform 120ms ease;
  }

  .pd-dropzone:hover:not(:disabled) {
    border-color: var(--color-accent, #2563eb);
    background: color-mix(in srgb, var(--color-accent, #2563eb) 5%, transparent);
  }

  .pd-dropzone[data-drag-over="true"] {
    border-color: var(--color-accent, #2563eb);
    border-style: solid;
    background: color-mix(in srgb, var(--color-accent, #2563eb) 10%, transparent);
    transform: scale(0.995);
  }

  .pd-dropzone:disabled {
    opacity: 0.7;
    cursor: progress;
  }

  .pd-dropzone-icon {
    font-size: 1.55rem;
    line-height: 1;
  }

  .pd-dropzone-title {
    font-size: 0.86rem;
    font-weight: 600;
  }

  .pd-dropzone-sub {
    font-size: 0.75rem;
    color: var(--color-text-muted);
  }

  .pd-upload-tags-box {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.65rem 0.75rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface-subtle, rgba(15, 23, 42, 0.015));
  }

  .pd-upload-tags-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .pd-upload-tags-label {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .pd-upload-tags-hint {
    font-size: 0.72rem;
    color: var(--color-text-muted);
  }

  .pd-link-btn {
    border: none;
    background: transparent;
    padding: 0;
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-accent, #2563eb);
    cursor: pointer;
  }

  .pd-link-btn:hover {
    text-decoration: underline;
  }

  .pd-tag-chip-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .pd-tag-toggle {
    border: 1px solid var(--color-border);
    background: var(--color-surface, #fff);
    color: var(--color-text-muted);
    font-size: 0.74rem;
    font-weight: 500;
    padding: 0.2rem 0.55rem;
    border-radius: 6px;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background-color 120ms ease,
      color 120ms ease;
  }

  .pd-tag-toggle:hover {
    border-color: var(--color-accent, #2563eb);
    color: var(--color-text);
  }

  .pd-tag-toggle[data-active="true"] {
    border-color: var(--color-accent, #2563eb);
    background: color-mix(in srgb, var(--color-accent, #2563eb) 14%, transparent);
    color: var(--color-accent, #2563eb);
    font-weight: 600;
  }

  .pd-custom-tag-row,
  .pd-asset-tag-input-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .pd-custom-tag-input,
  .pd-asset-tag-input {
    flex: 1;
    min-width: 0;
    padding: 0.32rem 0.55rem;
    font-size: 0.78rem;
    border: 1px solid var(--color-border);
    border-radius: 5px;
    background: var(--color-surface, #fff);
    color: var(--color-text);
  }

  :global(.pd-photo-grid) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
    gap: 0.65rem;
  }

  .pd-photo-card {
    border: 1px solid var(--color-border);
    border-radius: 6px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #fff);
  }

  .pd-photo-card[data-editing-tags="true"] {
    grid-column: 1 / -1;
  }

  .pd-photo-thumb {
    border: none;
    padding: 0;
    background: transparent;
    aspect-ratio: 1;
    cursor: zoom-in;
    overflow: hidden;
  }

  .pd-photo-card[data-editing-tags="true"] .pd-photo-thumb {
    aspect-ratio: 16 / 9;
    max-height: 220px;
  }

  .pd-photo-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pd-photo-tags-row,
  .pd-file-tags-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
  }

  .pd-photo-tags-row {
    padding: 0.35rem 0.4rem 0.15rem;
  }

  .pd-file-tags-row {
    margin-top: 0.2rem;
  }

  .pd-asset-tag-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    font-size: 0.68rem;
    font-weight: 500;
    padding: 0.1rem 0.42rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-accent, #2563eb) 10%, transparent);
    color: var(--color-accent, #2563eb);
    border: 1px solid color-mix(in srgb, var(--color-accent, #2563eb) 22%, transparent);
    max-width: 100%;
  }

  .pd-asset-tag-remove {
    border: none;
    background: transparent;
    color: inherit;
    font-size: 0.8rem;
    line-height: 1;
    padding: 0;
    cursor: pointer;
    opacity: 0.75;
  }

  .pd-asset-tag-remove:hover {
    opacity: 1;
  }

  .pd-tag-edit-btn {
    border: 1px dashed var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.68rem;
    font-weight: 500;
    padding: 0.1rem 0.4rem;
    border-radius: 6px;
    cursor: pointer;
  }

  .pd-tag-edit-btn:hover {
    border-color: var(--color-accent, #2563eb);
    color: var(--color-accent, #2563eb);
  }

  .pd-asset-tag-editor {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.45rem 0.5rem;
    margin: 0.25rem 0.35rem 0.15rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface-subtle, rgba(15, 23, 42, 0.03));
  }

  .pd-file-info .pd-asset-tag-editor {
    margin: 0.35rem 0 0;
  }

  .pd-tag-suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .pd-tag-suggestion-btn {
    border: 1px solid var(--color-border);
    background: var(--color-surface, #fff);
    color: var(--color-text-muted);
    font-size: 0.69rem;
    padding: 0.12rem 0.42rem;
    border-radius: 6px;
    cursor: pointer;
  }

  .pd-tag-suggestion-btn:hover {
    border-color: var(--color-accent, #2563eb);
    color: var(--color-accent, #2563eb);
  }

  .pd-photo-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.35rem 0.4rem;
    gap: 0.25rem;
    margin-top: auto;
  }

  .pd-current-avatar-badge {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-accent, #2563eb);
  }

  .pd-file-info {
    flex: 1;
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
    border-radius: 6px;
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
</style>
