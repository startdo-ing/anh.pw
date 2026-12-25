<script lang="ts">
  import MarkdownEditor from "./MarkdownEditor.svelte"
  import {
    createSitePreviewRenderer,
    editorAttachmentAdapter,
    fullEditorSanitizer,
    notifyEditorNotice,
  } from "../lib/markdown/client"
  import { FULL_EDITOR_FEATURES, SITE_EMBED_PROVIDERS } from "../lib/markdown/config"
  import {
    getVietnameseLunarMonthName,
    parseIsoDateParts,
    resolveNextLunarOccurrences,
    solarToLunar,
  } from "../lib/lunar/vietnameseLunar"
  import {
    MR_STATUS_META,
    MR_STATUSES,
    type MrStatus,
    normalizeSearchFold,
    type PersonSummaryDto,
    SCHEDULE_RECURRENCE_META,
    SCHEDULE_RECURRENCES,
    type ScheduleItemDto,
    type ScheduleItemKind,
    type ScheduleRecurrence,
  } from "../lib/relationships/peopleHelpers"
  import { CALENDAR_EVENT_COLOR_NAMES, CALENDAR_EVENT_HUES } from "../lib/notes/calendarLayout"
  import { buildMrInviteText } from "../lib/relationships/scheduleResolver"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import { createResizableDialog } from "../lib/ui/resizableDialog.svelte"
  import DialogMaximizeButton from "./DialogMaximizeButton.svelte"
  import DialogResizeHandles from "./DialogResizeHandles.svelte"

  interface Props {
    open: boolean
    allPeople: PersonSummaryDto[]
    todayDateStr: string
    onClose: () => void
    onSaved: (item: ScheduleItemDto, isNew: boolean) => void
    onDeleted: (itemId: string) => void
  }

  const { open, allPeople, todayDateStr, onClose, onSaved, onDeleted }: Props = $props()

  const dialog = createResizableDialog({
    storageKey: "anh.scheduleModal.dialogSize",
    defaultW: 820,
    defaultH: 560,
    minW: 460,
    minH: 360,
  })

  const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

  type ScheduleSection = "basics" | "people" | "agenda" | "outcome"

  const previewRenderer = createSitePreviewRenderer({ personMentions: true })

  let editingItem = $state<ScheduleItemDto | null>(null)
  let kind = $state<ScheduleItemKind>("mr")
  let title = $state("")
  let mrStatus = $state<MrStatus>("confirmed")
  let dateStr = $state("")
  let endDateStr = $state("")
  /** Palette index, or null for "pick one that differs from nearby events". */
  let color = $state<number | null>(null)
  let isAllDay = $state(false)
  let startTime = $state("")
  let endTime = $state("")
  let lastTimedStart = $state("10:00")
  let lastTimedEnd = $state("11:00")
  let scheduleTimingTouched = $state(false)
  let recurrence = $state<ScheduleRecurrence>("none")
  let lunarMonth = $state(1)
  let lunarDay = $state(1)
  let originYear = $state("")
  let location = $state("")
  let agenda = $state("")
  let outcome = $state("")
  let selectedPersonIds = $state<string[]>([])
  let attendeeSearch = $state("")
  let createFollowUpTask = $state(false)
  let followUpTaskText = $state("")
  let followUpDueDate = $state("")

  let isSaving = $state(false)
  let isDeleting = $state(false)
  let errorMsg = $state<string | null>(null)
  let activeSection = $state<ScheduleSection>("basics")

  function seedLunarFromSolar(solarDate: string) {
    const parts = parseIsoDateParts(solarDate)
    if (!parts) return
    const lunar = solarToLunar(parts.year, parts.month, parts.day)
    lunarMonth = lunar.lunarMonth
    lunarDay = lunar.lunarDay
  }

  export function openCreate(defaults?: {
    kind?: ScheduleItemKind
    dateStr?: string
    endDateStr?: string
    isAllDay?: boolean
    personIds?: string[]
  }) {
    const initialDate =
      defaults?.dateStr && parseIsoDateParts(defaults.dateStr) ? defaults.dateStr : todayDateStr
    const initialEnd =
      defaults?.endDateStr &&
      parseIsoDateParts(defaults.endDateStr) &&
      defaults.endDateStr > initialDate
        ? defaults.endDateStr
        : ""
    editingItem = null
    kind = defaults?.kind ?? "mr"
    color = null
    title = ""
    mrStatus = "confirmed"
    dateStr = initialDate
    endDateStr = initialEnd
    isAllDay = defaults?.isAllDay ?? kind === "event"
    startTime = isAllDay ? "" : "10:00"
    endTime = isAllDay ? "" : "11:00"
    lastTimedStart = "10:00"
    lastTimedEnd = "11:00"
    scheduleTimingTouched = false
    recurrence = "none"
    seedLunarFromSolar(initialDate)
    originYear = ""
    location = ""
    agenda = ""
    outcome = ""
    selectedPersonIds = defaults?.personIds ? [...defaults.personIds] : []
    attendeeSearch = ""
    createFollowUpTask = false
    followUpTaskText = ""
    followUpDueDate = ""
    errorMsg = null
    activeSection = "basics"
  }

  export function openEdit(item: ScheduleItemDto) {
    editingItem = item
    kind = item.kind
    color = item.color ?? null
    title = item.title
    mrStatus = item.mrStatus
    dateStr = item.dateStr
    endDateStr = item.endDateStr ?? ""
    isAllDay = !item.startTime
    startTime = item.startTime ?? ""
    endTime = item.endTime ?? ""
    lastTimedStart = item.startTime ?? "10:00"
    lastTimedEnd = item.endTime ?? "11:00"
    scheduleTimingTouched = true
    recurrence = item.recurrence
    if (item.lunarMonth && item.lunarDay) {
      lunarMonth = item.lunarMonth
      lunarDay = item.lunarDay
    } else {
      seedLunarFromSolar(item.dateStr)
    }
    originYear = item.originYear ? String(item.originYear) : ""
    location = item.location ?? ""
    agenda = item.agenda
    outcome = item.outcome
    selectedPersonIds = item.attendees.map((a) => a.id)
    attendeeSearch = ""
    createFollowUpTask = false
    followUpTaskText = ""
    followUpDueDate = ""
    errorMsg = null
    activeSection = "basics"
  }

  const sections = $derived.by(() => {
    const base: Array<{
      id: ScheduleSection
      label: string
      icon: string
      description: string
      badge?: number
    }> = [
      {
        id: "basics",
        label: "Schedule",
        icon: kind === "mr" ? "🤝" : "📅",
        description:
          kind === "mr"
            ? "Title, date, time or all day, status, and meeting location."
            : "Title, date, time or all day, recurrence, and event location.",
      },
      {
        id: "people",
        label: "People",
        icon: "👥",
        description: "Select attendees and contacts linked to this item.",
        badge: selectedPersonIds.length > 0 ? selectedPersonIds.length : undefined,
      },
      {
        id: "agenda",
        label: kind === "mr" ? "Prep & Agenda" : "Event Notes",
        icon: "📝",
        description:
          kind === "mr"
            ? "Topics to discuss, questions to ask, and prep notes."
            : "Gift ideas, preparation notes, and reminders.",
      },
    ]
    if (kind === "mr") {
      base.push({
        id: "outcome",
        label: "Outcome",
        icon: "✅",
        description: "Post-meeting takeaways and optional follow-up task.",
      })
    }
    return base
  })

  const currentSection = $derived(sections.find((s) => s.id === activeSection) ?? sections[0])

  const activePeople = $derived(allPeople.filter((p) => !p.isArchived))

  const filteredAttendeeChoices = $derived.by(() => {
    const needle = normalizeSearchFold(attendeeSearch)
    if (!needle) return activePeople.slice(0, 12)
    return activePeople
      .filter((p) => {
        const text = normalizeSearchFold(`${p.name} ${p.nickname ?? ""} ${p.organization ?? ""}`)
        return text.includes(needle)
      })
      .slice(0, 12)
  })

  const selectedPeopleList = $derived.by(() => {
    const set = new Set(selectedPersonIds)
    return activePeople.filter((p) => set.has(p.id))
  })

  const lunarPreviewOccurrences = $derived.by(() => {
    if (kind !== "event" || recurrence !== "yearly_lunar") return []
    const baseYear = Number.parseInt(todayDateStr.slice(0, 4), 10) || 2026
    return resolveNextLunarOccurrences({
      lunarMonth,
      lunarDay,
      fromSolarYear: baseYear,
      count: 3,
      shortMonthFallback: "last_day",
    })
  })

  function setAllDay(next: boolean) {
    scheduleTimingTouched = true
    if (next) {
      if (startTime) lastTimedStart = startTime
      if (endTime) lastTimedEnd = endTime
      startTime = ""
      endTime = ""
      isAllDay = true
      return
    }
    isAllDay = false
    startTime = lastTimedStart || "10:00"
    endTime = lastTimedEnd || "11:00"
  }

  function applyKind(nextKind: ScheduleItemKind) {
    kind = nextKind
    if (nextKind === "mr") {
      recurrence = "none"
    } else if (activeSection === "outcome") {
      activeSection = "basics"
    }
    if (editingItem || scheduleTimingTouched) return
    if (nextKind === "event") {
      isAllDay = true
      startTime = ""
      endTime = ""
      return
    }
    isAllDay = false
    startTime = "10:00"
    endTime = "11:00"
    lastTimedStart = "10:00"
    lastTimedEnd = "11:00"
  }

  function toggleAttendee(personId: string) {
    if (selectedPersonIds.includes(personId)) {
      selectedPersonIds = selectedPersonIds.filter((id) => id !== personId)
    } else {
      selectedPersonIds = [...selectedPersonIds, personId]
    }
  }

  function focusOnMount(node: HTMLElement) {
    queueMicrotask(() => node.focus())
  }

  async function handleCopyInvite() {
    if (!editingItem) return
    const liveItem: ScheduleItemDto = {
      ...editingItem,
      kind,
      title: title.trim() || editingItem.title,
      mrStatus: kind === "mr" ? mrStatus : "confirmed",
      dateStr: parseIsoDateParts(dateStr) ? dateStr : editingItem.dateStr,
      endDateStr: recurrence === "none" && endDateStr && endDateStr > dateStr ? endDateStr : null,
      startTime: isAllDay ? null : startTime || null,
      endTime: isAllDay ? null : endTime || null,
      location: location.trim() || null,
      agenda: agenda.trim(),
      attendees: selectedPeopleList.map((p) => ({
        id: p.id,
        name: p.name,
        nickname: p.nickname,
        avatarUrl: p.avatarUrl,
      })),
    }
    const text = buildMrInviteText(liveItem)
    const ok = await copyToClipboard(text)
    if (ok) {
      toast.success("Copied appointment invite snippet!")
    } else {
      toast.error("Failed to copy invite")
    }
  }

  async function handleDelete() {
    if (!editingItem || isDeleting) return
    const targetItem = editingItem
    isDeleting = true
    errorMsg = null

    onDeleted(targetItem.id)
    onClose()
    toast.success(`Deleted "${targetItem.title}"`)

    try {
      const res = await fetch(`/api/notes/schedule/${targetItem.id}`, { method: "DELETE" })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        message?: string
        error?: string
      } | null
      if (!res.ok || !data?.ok) {
        onSaved(targetItem, true)
        toast.error(data?.message ?? data?.error ?? "Failed to delete item.")
        return
      }
    } catch (err: unknown) {
      onSaved(targetItem, true)
      toast.error(err instanceof Error ? err.message : "Network error while deleting.")
    } finally {
      isDeleting = false
    }
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (isSaving) return
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      errorMsg = "Title is required."
      activeSection = "basics"
      return
    }
    if (!parseIsoDateParts(dateStr)) {
      errorMsg = "Please choose a valid date."
      activeSection = "basics"
      return
    }
    if (!isAllDay && !startTime) {
      errorMsg = "Start time is required, or mark this as all day."
      activeSection = "basics"
      return
    }
    if (!isAllDay && startTime && endTime && !endDateStr && endTime <= startTime) {
      errorMsg = "End time must be after start time."
      activeSection = "basics"
      return
    }

    isSaving = true
    errorMsg = null
    const attendeePrefix =
      selectedPeopleList.length > 0
        ? ` (${selectedPeopleList.map((p) => `@${p.name}`).join(", ")})`
        : ""
    const followUpMarkdown =
      kind === "mr" && createFollowUpTask && followUpTaskText.trim()
        ? `**MR Follow-up: ${cleanTitle}**${attendeePrefix}\n${followUpTaskText.trim()}`
        : null

    const payload = {
      kind,
      title: cleanTitle,
      // null lets the server choose a colour that differs from the events around these dates.
      color,
      mrStatus: kind === "mr" ? mrStatus : "confirmed",
      dateStr,
      endDateStr: recurrence === "none" && endDateStr && endDateStr > dateStr ? endDateStr : null,
      startTime: isAllDay ? null : startTime || null,
      endTime: isAllDay ? null : endTime || null,
      recurrence: kind === "event" ? recurrence : "none",
      lunarMonth: kind === "event" && recurrence === "yearly_lunar" ? lunarMonth : null,
      lunarDay:
        kind === "event" && (recurrence === "yearly_lunar" || recurrence === "monthly_lunar")
          ? lunarDay
          : null,
      originYear: kind === "event" && originYear ? Number.parseInt(originYear, 10) : null,
      location: location.trim() || null,
      agenda: agenda.trim(),
      outcome: kind === "mr" ? outcome.trim() : "",
      personIds: selectedPersonIds,
      followUpTaskMarkdown: followUpMarkdown,
      followUpDueDate: followUpDueDate || null,
    }

    try {
      const isNew = editingItem === null
      const url = isNew ? "/api/notes/schedule" : `/api/notes/schedule/${editingItem?.id}`
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as {
        ok?: boolean
        item?: ScheduleItemDto
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok || !data.item) {
        errorMsg = data.message ?? data.error ?? "Failed to save schedule item."
        return
      }
      toast.success(
        isNew
          ? kind === "mr"
            ? "Appointment (MR) created"
            : "Event created"
          : "Saved changes",
      )
      onSaved(data.item, isNew)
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
    class="sm-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget && !isSaving) onClose()
    }}
  >
    <form
      class="sm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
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
      <header class="sm-header" ondblclick={dialog.handleHeaderDblClick}>
        <h2 id="schedule-modal-title" class="sm-title">
          {#if editingItem}
            {kind === "mr" ? "🤝 Edit Appointment (MR)" : "📅 Edit Event"}
          {:else}
            {kind === "mr" ? "🤝 New Appointment (MR)" : "📅 New Event / Milestone"}
          {/if}
        </h2>
        <div class="sm-header-actions">
          <DialogMaximizeButton full={dialog.full} onclick={dialog.toggleFull} />
          <button type="button" class="sm-close-btn" aria-label="Close modal" onclick={onClose}>
            ✕
          </button>
        </div>
      </header>

      <div class="sm-workspace">
        <aside class="sm-sidebar" role="tablist" aria-label="Appointment sections" aria-orientation="vertical">
          {#each sections as sec (sec.id)}
            <button
              type="button"
              role="tab"
              class="sm-nav-item"
              data-active={activeSection === sec.id ? "true" : undefined}
              aria-selected={activeSection === sec.id}
              onclick={() => (activeSection = sec.id)}
            >
              <span class="sm-nav-icon" aria-hidden="true">{sec.icon}</span>
              <span class="sm-nav-label">{sec.label}</span>
              {#if sec.badge}
                <span class="sm-nav-badge">{sec.badge}</span>
              {/if}
            </button>
          {/each}
        </aside>

        <div class="sm-body" role="tabpanel">
          <div class="sm-section-head">
            <h3 class="sm-section-title">{currentSection.label}</h3>
            <p class="sm-section-desc">{currentSection.description}</p>
          </div>

          {#if errorMsg}
            <div class="sm-error" role="alert">{errorMsg}</div>
          {/if}

          {#if activeSection === "basics"}
            <!-- Kind Toggle -->
            <div class="sm-kind-bar" role="tablist" aria-label="Schedule item type">
              <button
                type="button"
                role="tab"
                class="sm-kind-tab"
                class:active={kind === "mr"}
                aria-selected={kind === "mr"}
                onclick={() => applyKind("mr")}
              >
                🤝 Appointment (MR)
              </button>
              <button
                type="button"
                role="tab"
                class="sm-kind-tab"
                class:active={kind === "event"}
                aria-selected={kind === "event"}
                onclick={() => applyKind("event")}
              >
                📅 Event / Milestone
              </button>
            </div>

            <label class="sm-field">
              <span>Title *</span>
              <input
                type="text"
                required
                use:focusOnMount
                bind:value={title}
                placeholder={kind === "mr"
                  ? "e.g. Coffee catch-up, Q1 Architecture Sync"
                  : "e.g. Giỗ ông nội, Da Nang Trip, Launch Day"}
              />
            </label>

            <fieldset class="sm-color-field">
              <legend>Calendar colour</legend>
              <div class="sm-color-row">
                <label class="sm-color-auto">
                  <input
                    type="radio"
                    name="schedule-color"
                    checked={color === null}
                    onchange={() => (color = null)}
                  />
                  <span>Auto</span>
                </label>
                {#each CALENDAR_EVENT_HUES as hue, index (hue)}
                  <label class="sm-color-option" title={CALENDAR_EVENT_COLOR_NAMES[index]}>
                    <input
                      type="radio"
                      name="schedule-color"
                      aria-label={CALENDAR_EVENT_COLOR_NAMES[index]}
                      checked={color === index}
                      onchange={() => (color = index)}
                    />
                    <span class="sm-color-swatch" style:--event-hue={hue}></span>
                  </label>
                {/each}
              </div>
              {#if color === null}
                <p class="sm-color-hint">
                  Picks a colour that differs from the events around these dates.
                </p>
              {/if}
            </fieldset>

            <!-- Date & Time -->
            <div class={isAllDay ? "sm-grid-1" : "sm-grid-3"}>
              <label class="sm-field">
                <span>{recurrence === "none" ? "Date *" : "Anchor Solar Date *"}</span>
                <input
                  type="date"
                  required
                  value={dateStr}
                  oninput={(e) => {
                    const val = (e.currentTarget as HTMLInputElement).value
                    dateStr = val
                    if (recurrence === "yearly_lunar" || recurrence === "monthly_lunar") {
                      seedLunarFromSolar(val)
                    }
                  }}
                />
              </label>
              {#if !isAllDay}
                <label class="sm-field">
                  <span>Start Time</span>
                  <input
                    type="time"
                    bind:value={startTime}
                    oninput={() => (scheduleTimingTouched = true)}
                  />
                </label>
                <label class="sm-field">
                  <span>End Time</span>
                  <input
                    type="time"
                    bind:value={endTime}
                    oninput={() => (scheduleTimingTouched = true)}
                  />
                </label>
              {/if}
            </div>

            <label class="sm-all-day-toggle">
              <input
                type="checkbox"
                checked={isAllDay}
                onchange={(e) => setAllDay((e.currentTarget as HTMLInputElement).checked)}
              />
              <span>All day</span>
            </label>

            {#if kind === "mr"}
              <div class="sm-grid-2">
                <label class="sm-field">
                  <span>MR Status</span>
                  <select bind:value={mrStatus}>
                    {#each MR_STATUSES as st (st)}
                      <option value={st}>{MR_STATUS_META[st].icon} {MR_STATUS_META[st].label}</option>
                    {/each}
                  </select>
                </label>
                <label class="sm-field">
                  <span>Location / Meeting URL</span>
                  <input type="text" bind:value={location} placeholder="Highlands Coffee or meet.google.com/..." />
                </label>
              </div>
              <label class="sm-field">
                <span>End Date (multi-day optional)</span>
                <input type="date" bind:value={endDateStr} min={dateStr} />
              </label>
            {:else}
              <div class="sm-grid-2">
                <label class="sm-field">
                  <span>Recurrence</span>
                  <select
                    value={recurrence}
                    onchange={(e) => {
                      const next = (e.currentTarget as HTMLSelectElement).value as ScheduleRecurrence
                      recurrence = next
                      if ((next === "yearly_lunar" || next === "monthly_lunar") && dateStr) {
                        seedLunarFromSolar(dateStr)
                      }
                    }}
                  >
                    {#each SCHEDULE_RECURRENCES as rec (rec)}
                      <option value={rec}>{SCHEDULE_RECURRENCE_META[rec].label}</option>
                    {/each}
                  </select>
                </label>
                {#if recurrence === "none"}
                  <label class="sm-field">
                    <span>End Date (multi-day optional)</span>
                    <input type="date" bind:value={endDateStr} min={dateStr} />
                  </label>
                {:else}
                  <label class="sm-field">
                    <span>Origin Year (for anniversary count)</span>
                    <input type="number" min="1900" max="2100" bind:value={originYear} placeholder="e.g. 2020" />
                  </label>
                {/if}
              </div>

              {#if recurrence === "yearly_lunar" || recurrence === "monthly_lunar"}
                <div class="sm-lunar-box">
                  <div class="sm-lunar-fields">
                    <label class="sm-field">
                      <span>Ngày Âm lịch</span>
                      <select
                        value={lunarDay}
                        onchange={(e) => {
                          lunarDay = Number.parseInt((e.currentTarget as HTMLSelectElement).value, 10)
                        }}
                      >
                        {#each Array.from({ length: 30 }, (_, i) => i + 1) as d (d)}
                          <option value={d}>Ngày {d} ÂL</option>
                        {/each}
                      </select>
                    </label>
                    {#if recurrence === "yearly_lunar"}
                      <label class="sm-field">
                        <span>Tháng Âm lịch</span>
                        <select
                          value={lunarMonth}
                          onchange={(e) => {
                            lunarMonth = Number.parseInt((e.currentTarget as HTMLSelectElement).value, 10)
                          }}
                        >
                          {#each Array.from({ length: 12 }, (_, i) => i + 1) as m (m)}
                            <option value={m}>{m} · {getVietnameseLunarMonthName(m, false)}</option>
                          {/each}
                        </select>
                      </label>
                    {/if}
                  </div>

                  {#if lunarPreviewOccurrences.length > 0}
                    <div class="sm-lunar-preview">
                      <span class="sm-preview-label">Next 3 Solar dates:</span>
                      {#each lunarPreviewOccurrences as occ (occ.lunarYear)}
                        <span class="sm-preview-chip">
                          {occ.lunarYear}: {WEEKDAY_SHORT[occ.weekdayIndex]} {occ.solarDateStr}
                          {#if occ.adjustedTo29}
                            (29 ÂL)
                          {/if}
                        </span>
                      {/each}
                    </div>
                  {/if}
                </div>
              {/if}

              <label class="sm-field">
                <span>Location</span>
                <input type="text" bind:value={location} placeholder="Optional venue, city, or link" />
              </label>
            {/if}
          {:else if activeSection === "people"}
            <!-- Attendees Multi-Picker -->
            <div class="sm-attendees-box">
              <div class="sm-attendees-head">
                <span>👥 People ({selectedPersonIds.length})</span>
                <input
                  type="text"
                  class="sm-attendee-search"
                  bind:value={attendeeSearch}
                  placeholder="Filter people..."
                />
              </div>
              {#if selectedPeopleList.length > 0}
                <div class="sm-selected-pills">
                  {#each selectedPeopleList as person (person.id)}
                    <button
                      type="button"
                      class="sm-person-pill selected"
                      onclick={() => toggleAttendee(person.id)}
                    >
                      <span>@{person.name}</span>
                      <span aria-hidden="true">✕</span>
                    </button>
                  {/each}
                </div>
              {/if}
              {#if activePeople.length > 0}
                <div class="sm-choices-pills">
                  {#each filteredAttendeeChoices.filter((p) => !selectedPersonIds.includes(p.id)) as person (person.id)}
                    <button
                      type="button"
                      class="sm-person-pill"
                      onclick={() => toggleAttendee(person.id)}
                    >
                      + {person.name}
                    </button>
                  {/each}
                </div>
              {:else}
                <span class="sm-hint">No contacts added yet — you can still create solo MRs or events.</span>
              {/if}
            </div>
          {:else if activeSection === "agenda"}
            <div class="sm-field">
              <span>{kind === "mr" ? "Prep / Agenda" : "Event Notes"}</span>
              <MarkdownEditor
                bind:value={agenda}
                people={allPeople}
                name="schedule-agenda"
                placeholder={kind === "mr"
                  ? "Topics to discuss, questions to ask..."
                  : "Gift ideas, preparation notes, reminders..."}
                minHeight="210px"
                features={FULL_EDITOR_FEATURES}
                adapter={editorAttachmentAdapter}
                render={previewRenderer}
                sanitize={fullEditorSanitizer}
                embedProviders={SITE_EMBED_PROVIDERS}
                onNotice={notifyEditorNotice}
              />
            </div>
          {:else if activeSection === "outcome" && kind === "mr"}
            <div class="sm-outcome-section">
              <div class="sm-field">
                <span>Post-Meeting Outcome (auto-updates attendee last-met when Done)</span>
                <MarkdownEditor
                  bind:value={outcome}
                  people={allPeople}
                  name="schedule-outcome"
                  placeholder="Key takeaways, decisions, next steps..."
                  minHeight="140px"
                  features={FULL_EDITOR_FEATURES}
                  adapter={editorAttachmentAdapter}
                  render={previewRenderer}
                  sanitize={fullEditorSanitizer}
                  embedProviders={SITE_EMBED_PROVIDERS}
                  onNotice={notifyEditorNotice}
                />
              </div>

              <label class="sm-followup-toggle">
                <input type="checkbox" bind:checked={createFollowUpTask} />
                <span>☑️ Create follow-up task note in /notes</span>
              </label>

              {#if createFollowUpTask}
                <div class="sm-followup-fields">
                  <div class="sm-field">
                    <span>Follow-up Tasks</span>
                    <MarkdownEditor
                      bind:value={followUpTaskText}
                      people={allPeople}
                      name="schedule-followup"
                      placeholder="- [ ] Send recap deck&#10;- [ ] Intro to @Minh"
                      minHeight="110px"
                      features={FULL_EDITOR_FEATURES}
                      adapter={editorAttachmentAdapter}
                      render={previewRenderer}
                      sanitize={fullEditorSanitizer}
                      embedProviders={SITE_EMBED_PROVIDERS}
                      onNotice={notifyEditorNotice}
                    />
                  </div>
                  <label class="sm-field">
                    <span>Follow-up Due Date (optional)</span>
                    <input type="date" bind:value={followUpDueDate} />
                  </label>
                </div>
              {/if}
            </div>
          {/if}
        </div>
      </div>

      <DialogResizeHandles
        full={dialog.full}
        onResizeStart={dialog.startResize}
        onResetSize={dialog.resetSize}
      />

      <footer class="sm-footer">
        <div class="sm-footer-left">
          {#if editingItem}
            <button type="button" class="sm-util-btn" onclick={handleCopyInvite}>
              📋 Copy Invite
            </button>
            <a
              class="sm-util-btn"
              href={`/api/notes/schedule/${editingItem.id}/ics?date=${dateStr || editingItem.dateStr}`}
              download
            >
              📅 .ics
            </a>
            <button
              type="button"
              class="sm-delete-btn"
              disabled={isDeleting || isSaving}
              onclick={handleDelete}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </button>
          {/if}
        </div>
        <div class="sm-footer-right">
          <button type="button" class="sm-cancel-btn" disabled={isSaving} onclick={onClose}>
            Cancel
          </button>
          <button type="submit" class="sm-save-btn" disabled={isSaving}>
            {isSaving ? "Saving…" : editingItem ? "Save" : kind === "mr" ? "Create MR" : "Create Event"}
          </button>
        </div>
      </footer>
    </form>
  </div>
{/if}

<style>
  .sm-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(25, 25, 24, 0.5);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 1265;
  }

  .sm-modal {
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

  .sm-modal[data-full="true"] {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border-radius: 10px;
  }

  .sm-modal[data-resizing="true"] {
    transition: none;
    user-select: none;
  }

  .sm-backdrop:has(.sm-modal[data-full="true"]) {
    padding: 0.5rem;
  }

  .sm-header-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  :global(html[data-theme="dark"]) .sm-modal,
  :global(html.dark) .sm-modal {
    background: #18181b;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .sm-header,
  .sm-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.85rem 1.2rem;
    background: var(--color-surface-subtle, #faf8f4);
    flex-wrap: wrap;
  }

  .sm-header {
    border-bottom: 1px solid var(--color-border);
  }

  .sm-footer {
    border-top: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .sm-header,
  :global(html[data-theme="dark"]) .sm-footer,
  :global(html.dark) .sm-header,
  :global(html.dark) .sm-footer {
    background: #1f1f23;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .sm-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }

  .sm-close-btn {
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

  .sm-workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 205px minmax(0, 1fr);
  }

  .sm-sidebar {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.85rem 0.65rem;
    background: var(--color-surface-subtle, #faf8f4);
    border-right: 1px solid var(--color-border);
    overflow-y: auto;
  }

  :global(html[data-theme="dark"]) .sm-sidebar,
  :global(html.dark) .sm-sidebar {
    background: #1b1b1f;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .sm-nav-item {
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

  .sm-nav-item:hover {
    background: rgba(0, 0, 0, 0.04);
    color: var(--color-primary);
  }

  .sm-nav-item[data-active="true"] {
    background: var(--color-surface, #ffffff);
    color: var(--color-primary);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), inset 0 0 0 1px var(--color-border);
  }

  :global(html[data-theme="dark"]) .sm-nav-item:hover,
  :global(html.dark) .sm-nav-item:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #f4f4f5;
  }

  :global(html[data-theme="dark"]) .sm-nav-item[data-active="true"],
  :global(html.dark) .sm-nav-item[data-active="true"] {
    background: #27272a;
    color: #f4f4f5;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }

  .sm-nav-icon {
    flex-shrink: 0;
    font-size: 0.95rem;
    line-height: 1;
  }

  .sm-nav-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sm-nav-badge {
    flex-shrink: 0;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.7rem;
    font-weight: 700;
  }

  .sm-body {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 1.1rem 1.35rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .sm-section-head {
    padding-bottom: 0.65rem;
    border-bottom: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .sm-section-head,
  :global(html.dark) .sm-section-head {
    border-color: rgba(255, 255, 255, 0.08);
  }

  .sm-section-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .sm-section-title,
  :global(html.dark) .sm-section-title {
    color: #f4f4f5;
  }

  .sm-section-desc {
    margin: 0.2rem 0 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .sm-error {
    padding: 0.55rem 0.75rem;
    border-radius: 6px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .sm-kind-bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.3rem;
    padding: 0.25rem;
    border-radius: 6px;
    background: var(--color-neutral, #f5f2eb);
    border: 1px solid var(--color-border);
  }

  :global(html[data-theme="dark"]) .sm-kind-bar,
  :global(html.dark) .sm-kind-bar {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .sm-kind-tab {
    border: none;
    border-radius: 6px;
    padding: 0.45rem 0.7rem;
    font-size: 0.82rem;
    font-weight: 600;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .sm-kind-tab.active {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.07);
  }

  :global(html[data-theme="dark"]) .sm-kind-tab.active,
  :global(html.dark) .sm-kind-tab.active {
    background: #18181b;
    color: #f8fafc;
  }

  .sm-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .sm-grid-3 {
    display: grid;
    grid-template-columns: 1.3fr 1fr 1fr;
    gap: 0.65rem;
  }

  .sm-grid-1 {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.65rem;
  }

  .sm-all-day-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    width: fit-content;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-primary);
    cursor: pointer;
  }

  .sm-field {
    display: flex;
    flex-direction: column;
    gap: 0.26rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary);
    min-width: 0;
  }

  .sm-color-field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  /* Matches the uppercase field labels around it (a legend is not a <label>). */
  .sm-color-field legend {
    padding: 0;
    margin-bottom: 0.3rem;
    font-size: var(--font-size-label, 0.72rem);
    font-weight: 500;
    letter-spacing: var(--letter-spacing-label, 0.02em);
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .sm-color-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .sm-color-option,
  .sm-color-auto {
    position: relative;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
  }

  .sm-color-option {
    width: 30px;
    height: 30px;
  }

  /* The radios stay in the page for keyboard and screen readers; the swatch is what shows. */
  .sm-color-option input,
  .sm-color-auto input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .sm-color-swatch {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: oklch(0.52 0.125 var(--event-hue));
    transition:
      transform var(--duration-press, 140ms) var(--ease-out, ease-out),
      box-shadow var(--duration-ui, 180ms) ease;
  }

  .sm-color-option input:checked + .sm-color-swatch {
    box-shadow:
      0 0 0 2px var(--color-surface, #fff),
      0 0 0 4px oklch(0.52 0.125 var(--event-hue));
  }

  .sm-color-option:active .sm-color-swatch {
    transform: scale(0.9);
  }

  .sm-color-option input:focus-visible + .sm-color-swatch,
  .sm-color-auto input:focus-visible + span {
    outline: 2px solid var(--color-primary);
    outline-offset: 5px;
  }

  .sm-color-auto {
    margin-right: 0.2rem;
  }

  .sm-color-auto span {
    padding: 0.28rem 0.7rem;
    border-radius: 999px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
    transition: background-color var(--duration-ui, 180ms) ease;
  }

  .sm-color-auto input:checked + span {
    border-color: transparent;
    background: var(--color-surface-active, #e7e0d3);
    color: var(--color-primary);
  }

  .sm-color-auto input:focus-visible + span {
    outline-offset: 2px;
  }

  .sm-color-hint {
    margin: 0;
    font-size: 0.72rem;
    font-weight: 400;
    color: var(--color-secondary);
  }

  :global(html[data-theme="dark"]) .sm-color-swatch,
  :global(html.dark) .sm-color-swatch {
    background: oklch(0.6 0.12 var(--event-hue));
  }

  @media (prefers-reduced-motion: reduce) {
    .sm-color-option:active .sm-color-swatch {
      transform: none;
    }
  }

  .sm-field input,
  .sm-field select,
  .sm-field textarea,
  .sm-attendee-search,
  .sm-followup-fields textarea {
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

  :global(html[data-theme="dark"]) .sm-field input,
  :global(html[data-theme="dark"]) .sm-field select,
  :global(html[data-theme="dark"]) .sm-field textarea,
  :global(html[data-theme="dark"]) .sm-attendee-search,
  :global(html[data-theme="dark"]) .sm-followup-fields textarea,
  :global(html.dark) .sm-field input,
  :global(html.dark) .sm-field select,
  :global(html.dark) .sm-field textarea,
  :global(html.dark) .sm-attendee-search,
  :global(html.dark) .sm-followup-fields textarea {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .sm-lunar-box {
    border: 1px solid color-mix(in srgb, var(--color-tertiary) 30%, var(--color-border));
    background: var(--color-surface-subtle, #faf8f4);
    border-radius: 6px;
    padding: 0.7rem 0.8rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  :global(html[data-theme="dark"]) .sm-lunar-box,
  :global(html.dark) .sm-lunar-box {
    background: #222226;
  }

  .sm-lunar-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
  }

  .sm-lunar-preview {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    font-size: 0.74rem;
  }

  .sm-preview-label {
    font-weight: 700;
    color: var(--color-secondary);
  }

  .sm-preview-chip {
    padding: 0.14rem 0.48rem;
    border-radius: 4px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .sm-attendees-box {
    border: 1px solid var(--color-border);
    border-radius: 6px;
    padding: 0.65rem 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .sm-attendees-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--color-secondary);
  }

  .sm-attendee-search {
    max-width: 210px;
    height: 30px;
    font-size: 0.78rem !important;
    padding: 0.2rem 0.5rem !important;
  }

  .sm-selected-pills,
  .sm-choices-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .sm-person-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.22rem 0.55rem;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
  }

  .sm-person-pill.selected {
    background: var(--color-tertiary-soft);
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, transparent);
    color: var(--color-tertiary);
  }

  .sm-hint {
    font-size: 0.76rem;
    color: var(--color-secondary);
  }

  .sm-outcome-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .sm-followup-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .sm-followup-fields {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .sm-footer-left,
  .sm-footer-right {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .sm-util-btn,
  .sm-delete-btn,
  .sm-cancel-btn,
  .sm-save-btn {
    height: 34px;
    padding: 0 0.75rem;
    border-radius: 5px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .sm-util-btn,
  .sm-cancel-btn {
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  .sm-delete-btn {
    border: 1px solid color-mix(in srgb, var(--color-accent-rose, #be123c) 35%, transparent);
    background: transparent;
    color: var(--color-accent-rose, #be123c);
  }

  .sm-save-btn {
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
  }

  .sm-save-btn:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  @media (max-width: 640px) {
    .sm-modal:not([data-full="true"]) {
      height: auto;
      max-height: 92vh;
    }

    .sm-workspace {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }

    .sm-sidebar {
      flex-direction: row;
      gap: 0.35rem;
      padding: 0.55rem 0.75rem;
      border-right: none;
      border-bottom: 1px solid var(--color-border);
      overflow-x: auto;
      overflow-y: hidden;
    }

    .sm-nav-item {
      width: auto;
      flex-shrink: 0;
      padding: 0.4rem 0.65rem;
    }

    .sm-body {
      padding: 0.95rem 1rem;
    }

    .sm-grid-2,
    .sm-grid-3,
    .sm-grid-1,
    .sm-lunar-fields {
      grid-template-columns: 1fr;
    }
  }
</style>
