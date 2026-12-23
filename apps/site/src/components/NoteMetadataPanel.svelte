<script lang="ts">
  import { untrack } from "svelte"
  import {
    addDaysToDateKey,
    buildGeoMapUrl,
    createCustomPropertyEntry,
    type CustomPropertyType,
    formatDateKey,
    formatGeoDisplay,
    type NoteDialogMetadataState,
    parseGeoLocationInput,
    TASK_PRIORITY_ICONS,
    TASK_PRIORITY_LABELS,
    TASK_STATUS_ICONS,
    TASK_STATUS_LABELS,
    type TaskPriority,
    type TaskStatus,
  } from "../lib/notes/metadata"
  import { toast } from "../lib/toast"

  type SectionId = "task" | "geo" | "custom"

  interface Props {
    value: NoteDialogMetadataState
    initialSection?: SectionId | null
  }

  let { value = $bindable(), initialSection = null }: Props = $props()

  const uid = $props.id()

  let expandedSection = $state<SectionId | null>(untrack(() => initialSection))
  let geoQuickInput = $state("")
  let isCapturingGeo = $state(false)
  let geoFeedback = $state<string | null>(null)

  const hasTaskSummary = $derived(
    Boolean(value.taskEnabled || value.dueDate || value.scheduledDate || value.priority),
  )

  const hasGeoSummary = $derived(
    Boolean(
      value.geoLabel.trim() ||
        value.geoAddress.trim() ||
        (value.geoLat.trim() && value.geoLng.trim()) ||
        value.geoMapUrl.trim(),
    ),
  )

  const activeCustomCount = $derived(
    value.customEntries.filter((e) => e.key.trim().length > 0).length,
  )

  const activeDuePreset = $derived.by<0 | 1 | 7 | null>(() => {
    if (!value.dueDate) return null
    const todayKey = formatDateKey(new Date())
    if (value.dueDate === todayKey) return 0
    if (value.dueDate === addDaysToDateKey(todayKey, 1)) return 1
    if (value.dueDate === addDaysToDateKey(todayKey, 7)) return 7
    return null
  })

  const taskPillBadge = $derived.by(() => {
    if (!hasTaskSummary) return ""
    const parts: string[] = []
    if (value.taskStatus === "done") parts.push("Done")
    else if (value.taskStatus === "in_progress") parts.push("In Progress")
    else if (value.taskStatus === "cancelled") parts.push("Cancelled")
    if (value.dueDate) parts.push(value.dueDate)
    if (value.priority) parts.push(`${TASK_PRIORITY_ICONS[value.priority]} ${TASK_PRIORITY_LABELS[value.priority]}`)
    return parts.join(" · ") || "Active"
  })

  const geoPillBadge = $derived.by(() => {
    if (!hasGeoSummary) return ""
    const latNum = Number(value.geoLat)
    const lngNum = Number(value.geoLng)
    return formatGeoDisplay({
      label: value.geoLabel || undefined,
      address: value.geoAddress || undefined,
      lat: value.geoLat.trim() && Number.isFinite(latNum) ? latNum : undefined,
      lng: value.geoLng.trim() && Number.isFinite(lngNum) ? lngNum : undefined,
      mapUrl: value.geoMapUrl || undefined,
    })
  })

  const previewMapUrl = $derived.by(() => {
    const latNum = Number(value.geoLat)
    const lngNum = Number(value.geoLng)
    return buildGeoMapUrl({
      lat: value.geoLat.trim() && Number.isFinite(latNum) ? latNum : undefined,
      lng: value.geoLng.trim() && Number.isFinite(lngNum) ? lngNum : undefined,
      mapUrl: value.geoMapUrl || undefined,
    })
  })

  function toggleSection(section: SectionId) {
    expandedSection = expandedSection === section ? null : section
  }

  function setTaskStatus(status: TaskStatus) {
    value.taskEnabled = true
    value.taskStatus = status
    if (status === "done" || status === "cancelled") {
      value.completedAt = value.completedAt ?? new Date().toISOString()
    } else {
      value.completedAt = null
    }
  }

  function applyDuePreset(offsetDays: number | null) {
    if (offsetDays === null) {
      value.dueDate = ""
      value.dueTime = ""
      return
    }
    const todayKey = formatDateKey(new Date())
    value.taskEnabled = true
    value.dueDate = addDaysToDateKey(todayKey, offsetDays)
  }

  function handleQuickGeoInput(raw: string) {
    geoQuickInput = raw
    geoFeedback = null
    const parsed = parseGeoLocationInput(raw)
    if (parsed) {
      value.geoLat = String(parsed.lat)
      value.geoLng = String(parsed.lng)
      if (/^https?:\/\//i.test(raw.trim())) {
        value.geoMapUrl = raw.trim()
      }
      geoFeedback = `Detected coordinates: ${parsed.lat}, ${parsed.lng}`
    }
  }

  function captureCurrentGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      geoFeedback = "Geolocation is not supported in this browser."
      toast.error(geoFeedback)
      return
    }

    isCapturingGeo = true
    geoFeedback = "Requesting GPS coordinates..."
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        isCapturingGeo = false
        value.geoLat = String(Number(pos.coords.latitude.toFixed(6)))
        value.geoLng = String(Number(pos.coords.longitude.toFixed(6)))
        value.geoAccuracyMeters = Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null
        geoFeedback = value.geoAccuracyMeters
          ? `Captured (±${value.geoAccuracyMeters}m)`
          : "Location captured"
        toast.success("Location attached to note")
      },
      (err) => {
        isCapturingGeo = false
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. You can still paste coordinates or a map link."
            : err.code === err.TIMEOUT
              ? "Location request timed out. Try again or enter coordinates manually."
              : "Unable to determine current location."
        geoFeedback = msg
        toast.error(msg)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  function clearGeo() {
    value.geoLat = ""
    value.geoLng = ""
    value.geoLabel = ""
    value.geoAddress = ""
    value.geoMapUrl = ""
    value.geoAccuracyMeters = null
    geoQuickInput = ""
    geoFeedback = null
  }

  function addCustomProperty(presetKey = "", presetType: CustomPropertyType = "text") {
    value.customEntries = [
      ...value.customEntries,
      createCustomPropertyEntry({ key: presetKey, type: presetType }),
    ]
  }

  function removeCustomProperty(id: string) {
    value.customEntries = value.customEntries.filter((entry) => entry.id !== id)
  }

  function updateEntryType(id: string, nextType: CustomPropertyType) {
    value.customEntries = value.customEntries.map((entry) =>
      entry.id === id ? { ...entry, type: nextType, value: "" } : entry,
    )
  }
</script>

<section class="meta-panel" aria-label="Note metadata">
  <div class="meta-header-bar">
    <span class="meta-bar-label">Metadata</span>

    <div class="meta-section-tabs" role="group" aria-label="Metadata sections">
      <button
        type="button"
        class={[
          "meta-section-tab",
          { "has-data": hasTaskSummary, expanded: expandedSection === "task" },
        ]}
        aria-expanded={expandedSection === "task"}
        onclick={() => toggleSection("task")}
      >
        <span class="meta-tab-icon" aria-hidden="true">☑️</span>
        <span class="meta-tab-label">Task</span>
        {#if hasTaskSummary}
          <span class="meta-tab-dot" aria-hidden="true"></span>
          {#if taskPillBadge}
            <span class="meta-tab-summary">{taskPillBadge}</span>
          {/if}
        {/if}
      </button>

      <button
        type="button"
        class={[
          "meta-section-tab",
          { "has-data": hasGeoSummary, expanded: expandedSection === "geo" },
        ]}
        aria-expanded={expandedSection === "geo"}
        onclick={() => toggleSection("geo")}
      >
        <span class="meta-tab-icon" aria-hidden="true">📍</span>
        <span class="meta-tab-label">Location</span>
        {#if hasGeoSummary}
          <span class="meta-tab-dot" aria-hidden="true"></span>
          {#if geoPillBadge}
            <span class="meta-tab-summary">{geoPillBadge}</span>
          {/if}
        {/if}
      </button>

      <button
        type="button"
        class={[
          "meta-section-tab",
          { "has-data": activeCustomCount > 0, expanded: expandedSection === "custom" },
        ]}
        aria-expanded={expandedSection === "custom"}
        onclick={() => toggleSection("custom")}
      >
        <span class="meta-tab-icon" aria-hidden="true">🧩</span>
        <span class="meta-tab-label">Properties</span>
        {#if activeCustomCount > 0}
          <span class="meta-tab-dot" aria-hidden="true"></span>
          <span class="meta-tab-summary">{activeCustomCount}</span>
        {/if}
      </button>
    </div>
  </div>

  {#if expandedSection === "task"}
    <div class="meta-section-body">
      <div class="meta-row-between">
        <label class="meta-checkbox-label" for="{uid}-task-enabled">
          <input
            id="{uid}-task-enabled"
            type="checkbox"
            bind:checked={value.taskEnabled}
          />
          <span>Track this note as a Task</span>
        </label>

        {#if hasTaskSummary}
          <button
            type="button"
            class="meta-text-btn danger"
            onclick={() => {
              value.taskEnabled = false
              value.taskStatus = "todo"
              value.dueDate = ""
              value.dueTime = ""
              value.scheduledDate = ""
              value.priority = ""
              value.completedAt = null
            }}
          >
            Clear task metadata
          </button>
        {/if}
      </div>

      <fieldset class="meta-fieldset">
        <legend class="meta-legend">Status</legend>
        <div class="meta-status-group">
          {#each (["todo", "in_progress", "done", "cancelled"] as TaskStatus[]) as statusOption (statusOption)}
            <button
              type="button"
              class={["meta-chip-btn", { active: value.taskEnabled && value.taskStatus === statusOption }]}
              aria-pressed={value.taskEnabled && value.taskStatus === statusOption}
              onclick={() => setTaskStatus(statusOption)}
            >
              <span class="meta-seg-label">
                {TASK_STATUS_ICONS[statusOption]} {TASK_STATUS_LABELS[statusOption]}
              </span>
            </button>
          {/each}
        </div>
      </fieldset>

      <div class="meta-grid-2">
        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-due-date">Due Date</label>
          <div class="meta-preset-row">
            <button
              type="button"
              class={["meta-mini-btn", { active: activeDuePreset === 0 }]}
              aria-pressed={activeDuePreset === 0}
              onclick={() => applyDuePreset(0)}
            >
              <span class="meta-seg-label">Today</span>
            </button>
            <button
              type="button"
              class={["meta-mini-btn", { active: activeDuePreset === 1 }]}
              aria-pressed={activeDuePreset === 1}
              onclick={() => applyDuePreset(1)}
            >
              <span class="meta-seg-label">Tomorrow</span>
            </button>
            <button
              type="button"
              class={["meta-mini-btn", { active: activeDuePreset === 7 }]}
              aria-pressed={activeDuePreset === 7}
              onclick={() => applyDuePreset(7)}
            >
              <span class="meta-seg-label">+1 Week</span>
            </button>
            {#if value.dueDate}
              <button type="button" class="meta-mini-btn clear" onclick={() => applyDuePreset(null)}>
                <span class="meta-seg-label">Clear</span>
              </button>
            {/if}
          </div>
          <div class="meta-date-time-pair">
            <input
              id="{uid}-due-date"
              type="date"
              class="meta-input"
              value={value.dueDate}
              oninput={(e) => {
                value.dueDate = (e.currentTarget as HTMLInputElement).value
                if (value.dueDate) value.taskEnabled = true
              }}
            />
            <input
              id="{uid}-due-time"
              type="time"
              class="meta-input meta-time-input"
              aria-label="Due time (optional)"
              disabled={!value.dueDate}
              value={value.dueTime}
              oninput={(e) => {
                value.dueTime = (e.currentTarget as HTMLInputElement).value
                if (value.dueTime) value.taskEnabled = true
              }}
            />
          </div>
        </div>

        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-scheduled-date">Scheduled / Plan Date</label>
          <input
            id="{uid}-scheduled-date"
            type="date"
            class="meta-input"
            value={value.scheduledDate}
            oninput={(e) => {
              value.scheduledDate = (e.currentTarget as HTMLInputElement).value
              if (value.scheduledDate) value.taskEnabled = true
            }}
          />

          <label class="meta-field-label meta-label-spacer" for="{uid}-priority">Priority</label>
          <select
            id="{uid}-priority"
            class="meta-input"
            value={value.priority}
            onchange={(e) => {
              const next = (e.currentTarget as HTMLSelectElement).value as TaskPriority | ""
              value.priority = next
              if (next) value.taskEnabled = true
            }}
          >
            <option value="">➖ None</option>
            {#each (["low", "medium", "high", "urgent"] as TaskPriority[]) as prio (prio)}
              <option value={prio}>{TASK_PRIORITY_ICONS[prio]} {TASK_PRIORITY_LABELS[prio]}</option>
            {/each}
          </select>
        </div>
      </div>
    </div>
  {:else if expandedSection === "geo"}
    <div class="meta-section-body">
      <div class="meta-row-between">
        <div class="meta-geo-actions">
          <button
            type="button"
            class="meta-gps-btn"
            disabled={isCapturingGeo}
            onclick={captureCurrentGps}
          >
            <span aria-hidden="true">📍</span>
            <span>{isCapturingGeo ? "Locating..." : "Use current location"}</span>
          </button>
          {#if previewMapUrl}
            <a
              href={previewMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="meta-map-link"
            >
              Open Map ↗
            </a>
          {/if}
        </div>
        {#if hasGeoSummary}
          <button type="button" class="meta-text-btn danger" onclick={clearGeo}>
            Clear location
          </button>
        {/if}
      </div>

      {#if geoFeedback}
        <p class="meta-geo-feedback" role="status">{geoFeedback}</p>
      {/if}

      <div class="meta-grid-2">
        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-geo-label">Place / Label</label>
          <input
            id="{uid}-geo-label"
            type="text"
            class="meta-input"
            placeholder="e.g. Home Office, Cafe..."
            bind:value={value.geoLabel}
          />
        </div>

        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-geo-quick">
            Paste Coordinates or Google/OSM Link
          </label>
          <input
            id="{uid}-geo-quick"
            type="text"
            class="meta-input"
            placeholder="10.7769, 106.7009 or https://maps.google.com/..."
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            value={geoQuickInput}
            oninput={(e) => handleQuickGeoInput((e.currentTarget as HTMLInputElement).value)}
          />
        </div>
      </div>

      <div class="meta-grid-3">
        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-geo-lat">Latitude</label>
          <input
            id="{uid}-geo-lat"
            type="text"
            inputmode="decimal"
            class="meta-input"
            placeholder="10.7769"
            autocorrect="off"
            spellcheck="false"
            bind:value={value.geoLat}
          />
        </div>
        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-geo-lng">Longitude</label>
          <input
            id="{uid}-geo-lng"
            type="text"
            inputmode="decimal"
            class="meta-input"
            placeholder="106.7009"
            autocorrect="off"
            spellcheck="false"
            bind:value={value.geoLng}
          />
        </div>
        <div class="meta-field">
          <label class="meta-field-label" for="{uid}-geo-address">Address / Note</label>
          <input
            id="{uid}-geo-address"
            type="text"
            class="meta-input"
            placeholder="Optional address"
            bind:value={value.geoAddress}
          />
        </div>
      </div>
    </div>
  {:else if expandedSection === "custom"}
    <div class="meta-section-body">
      <div class="meta-row-between">
        <span class="meta-custom-hint">
          Attach structured attributes stored cleanly with this note.
        </span>
        <button type="button" class="meta-mini-btn accent" onclick={() => addCustomProperty()}>
          + Add property
        </button>
      </div>

      {#if value.customEntries.length === 0}
        <div class="meta-quick-props">
          <span class="meta-quick-props-label">Quick add:</span>
          <button
            type="button"
            class="meta-mini-btn"
            onclick={() => addCustomProperty("effort", "text")}
          >
            + effort
          </button>
          <button
            type="button"
            class="meta-mini-btn"
            onclick={() => addCustomProperty("source", "text")}
          >
            + source
          </button>
          <button
            type="button"
            class="meta-mini-btn"
            onclick={() => addCustomProperty("mood", "text")}
          >
            + mood
          </button>
          <button
            type="button"
            class="meta-mini-btn"
            onclick={() => addCustomProperty("energy", "number")}
          >
            + energy
          </button>
        </div>
      {:else}
        <div class="meta-custom-list">
          {#each value.customEntries as entry (entry.id)}
            <div class="meta-custom-row">
              <input
                type="text"
                class="meta-input meta-prop-key"
                aria-label="Property key"
                placeholder="key (e.g. effort)"
                autocorrect="off"
                autocapitalize="none"
                spellcheck="false"
                bind:value={entry.key}
              />
              <select
                class="meta-input meta-prop-type"
                aria-label="Property type"
                value={entry.type}
                onchange={(e) =>
                  updateEntryType(
                    entry.id,
                    (e.currentTarget as HTMLSelectElement).value as CustomPropertyType,
                  )}
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="boolean">Yes/No</option>
                <option value="date">Date</option>
                <option value="select">Select</option>
                <option value="currency">Currency</option>
                <option value="url">URL</option>
              </select>

              {#if entry.type === "boolean"}
                <label class="meta-bool-toggle">
                  <input type="checkbox" bind:checked={entry.boolValue} />
                  <span>{entry.boolValue ? "Yes" : "No"}</span>
                </label>
              {:else if entry.type === "number" || entry.type === "currency"}
                <input
                  type="number"
                  step="any"
                  class="meta-input meta-prop-val"
                  aria-label="Property number value"
                  placeholder="0"
                  bind:value={entry.value}
                />
              {:else if entry.type === "date"}
                <input
                  type="date"
                  class="meta-input meta-prop-val"
                  aria-label="Property date value"
                  bind:value={entry.value}
                />
              {:else if entry.type === "url"}
                <input
                  type="url"
                  class="meta-input meta-prop-val"
                  aria-label="Property URL value"
                  placeholder="https://"
                  bind:value={entry.value}
                />
              {:else if entry.type === "select"}
                <select
                  class="meta-input meta-prop-val"
                  aria-label="Property select value"
                  bind:value={entry.value}
                >
                  <option value="">Select</option>
                  {#each entry.options ?? [] as option (option)}
                    <option value={option}>{option}</option>
                  {/each}
                </select>
              {:else}
                <input
                  type="text"
                  class="meta-input meta-prop-val"
                  aria-label="Property value"
                  placeholder="value"
                  bind:value={entry.value}
                />
              {/if}

              <button
                type="button"
                class="meta-remove-btn"
                title="Remove property"
                aria-label="Remove property"
                onclick={() => removeCustomProperty(entry.id)}
              >
                ✕
              </button>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .meta-panel {
    border-top: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-neutral, #f8fafc) 55%, transparent);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .meta-panel,
  :global(html.dark) .meta-panel {
    border-top-color: rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.02);
  }

  .meta-header-bar {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.45rem 1.25rem;
  }

  .meta-bar-label {
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-secondary, #64748b);
    flex-shrink: 0;
    user-select: none;
  }

  .meta-section-tabs {
    display: inline-flex;
    align-items: stretch;
    gap: 2px;
    padding: 3px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 70%, transparent);
    max-width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .meta-section-tabs::-webkit-scrollbar {
    display: none;
  }

  :global(html[data-theme="dark"]) .meta-section-tabs,
  :global(html.dark) .meta-section-tabs {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.08);
  }

  .meta-section-tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 30px;
    padding: 0.25rem 0.7rem;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: var(--color-secondary, #475569);
    font-size: 0.78rem;
    font-weight: 600;
    font-family: inherit;
    line-height: 1.2;
    cursor: pointer;
    flex-shrink: 0;
    white-space: nowrap;
    user-select: none;
    touch-action: manipulation;
    transform: none;
    transition:
      background-color 150ms ease,
      color 150ms ease,
      box-shadow 150ms ease;
  }

  /* Seamless hit area across track padding and inter-segment gap */
  .meta-section-tab::before {
    content: "";
    position: absolute;
    inset: -3px -1px;
    pointer-events: inherit;
  }

  .meta-section-tab:first-child::before {
    left: -3px;
  }

  .meta-section-tab:last-child::before {
    right: -3px;
  }

  @media (hover: hover) and (pointer: fine) {
    .meta-section-tab:hover {
      color: var(--color-primary, #0f172a);
      background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
      opacity: 1;
      transform: none;
    }

    :global(html[data-theme="dark"]) .meta-section-tab:hover,
    :global(html.dark) .meta-section-tab:hover {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.07);
    }
  }

  .meta-section-tab:active {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 16%, transparent);
    opacity: 1;
    transform: none;
  }

  .meta-section-tab.has-data {
    color: #0369a1;
  }

  .meta-section-tab.expanded {
    background: var(--color-surface, #ffffff);
    color: #0284c7;
    box-shadow:
      0 1px 3px rgba(15, 23, 42, 0.1),
      0 0 0 1px color-mix(in srgb, #0284c7 22%, var(--color-border, #cbd5e1));
  }

  .meta-section-tab.expanded::after {
    content: "";
    position: absolute;
    inset-inline: 10px;
    inset-block-end: 0;
    border-block-end: 2px solid #0284c7;
    border-radius: 2px;
    pointer-events: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .meta-section-tab.expanded:hover {
      background: var(--color-surface, #ffffff);
      color: #0284c7;
    }
  }

  .meta-section-tab:focus-visible,
  .meta-chip-btn:focus-visible,
  .meta-mini-btn:focus-visible,
  .meta-gps-btn:focus-visible,
  .meta-input:focus-visible {
    outline: 2px solid #0284c7;
    outline-offset: 2px;
  }

  :global(html[data-theme="dark"]) .meta-section-tab,
  :global(html.dark) .meta-section-tab {
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .meta-section-tab.has-data,
  :global(html.dark) .meta-section-tab.has-data {
    color: #7dd3fc;
  }

  :global(html[data-theme="dark"]) .meta-section-tab.expanded,
  :global(html.dark) .meta-section-tab.expanded {
    background: #1e293b;
    color: #38bdf8;
    box-shadow:
      0 1px 3px rgba(0, 0, 0, 0.35),
      0 0 0 1px rgba(56, 189, 248, 0.35);
  }

  :global(html[data-theme="dark"]) .meta-section-tab.expanded::after,
  :global(html.dark) .meta-section-tab.expanded::after {
    border-block-end-color: #38bdf8;
  }

  .meta-tab-icon {
    flex-shrink: 0;
    font-size: 0.82rem;
    line-height: 1;
  }

  .meta-tab-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta-tab-dot {
    width: 4px;
    height: 4px;
    border-radius: 9999px;
    background: currentColor;
    opacity: 0.55;
    flex-shrink: 0;
  }

  .meta-tab-summary {
    font-size: 0.72rem;
    font-weight: 500;
    opacity: 0.8;
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta-section-body {
    padding: 0.75rem 1.25rem 0.9rem;
    border-top: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 75%, transparent);
    background: color-mix(in srgb, var(--color-surface, #ffffff) 65%, transparent);
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    max-height: 230px;
    overflow-y: auto;
  }

  :global(html[data-theme="dark"]) .meta-section-body,
  :global(html.dark) .meta-section-body {
    border-top-color: rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.015);
  }

  .meta-row-between {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .meta-checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    margin-bottom: 0;
    font-size: 0.82rem;
    font-weight: 600;
    letter-spacing: normal;
    text-transform: none;
    color: var(--color-primary, #0f172a);
    cursor: pointer;
    accent-color: #0284c7;
  }

  :global(html[data-theme="dark"]) .meta-checkbox-label,
  :global(html.dark) .meta-checkbox-label {
    color: #f1f5f9;
  }

  .meta-fieldset {
    border: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .meta-legend,
  .meta-field-label {
    margin-bottom: 0;
    font-size: 0.74rem;
    font-weight: 600;
    letter-spacing: normal;
    text-transform: none;
    color: var(--color-secondary, #64748b);
    padding: 0;
  }

  .meta-label-spacer {
    margin-top: 0.45rem;
  }

  .meta-status-group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .meta-chip-btn {
    padding: 0.3rem 0.65rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #475569);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transform: none;
  }

  .meta-chip-btn:hover {
    opacity: 1;
    transform: none;
  }

  .meta-chip-btn.active {
    background: #0284c7;
    border-color: #0284c7;
    color: #ffffff;
  }

  :global(html[data-theme="dark"]) .meta-chip-btn,
  :global(html.dark) .meta-chip-btn {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.14);
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .meta-chip-btn.active,
  :global(html.dark) .meta-chip-btn.active {
    background: #0284c7;
    border-color: #38bdf8;
    color: #ffffff;
  }

  .meta-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .meta-grid-3 {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 0.6rem;
  }

  .meta-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .meta-preset-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-bottom: 0.15rem;
  }

  .meta-mini-btn {
    padding: 0.2rem 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transform: none;
  }

  .meta-mini-btn:hover {
    opacity: 1;
    transform: none;
  }

  .meta-mini-btn.accent,
  .meta-mini-btn.active {
    background: #0284c7;
    border-color: #0284c7;
    color: #ffffff;
  }

  .meta-mini-btn.clear {
    color: #dc2626;
  }

  :global(html[data-theme="dark"]) .meta-mini-btn,
  :global(html.dark) .meta-mini-btn {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.14);
    color: #e2e8f0;
  }

  :global(html[data-theme="dark"]) .meta-mini-btn.active,
  :global(html.dark) .meta-mini-btn.active {
    background: #0284c7;
    border-color: #38bdf8;
    color: #ffffff;
  }

  :global(html[data-theme="dark"]) .meta-mini-btn.clear,
  :global(html.dark) .meta-mini-btn.clear {
    color: #f87171;
  }

  .meta-date-time-pair {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    min-width: 0;
  }

  .meta-input {
    width: 100%;
    min-width: 0;
    min-height: 34px;
    box-sizing: border-box;
    padding: 0.35rem 0.55rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    font-family: inherit;
    font-size: 0.82rem;
    color-scheme: light;
  }

  .meta-input.meta-time-input {
    width: 120px;
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .meta-input,
  :global(html.dark) .meta-input {
    background: #09090b;
    border-color: rgba(255, 255, 255, 0.15);
    color: #f1f5f9;
    color-scheme: dark;
  }

  .meta-text-btn {
    border: none;
    background: transparent;
    padding: 0.2rem 0.4rem;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transform: none;
  }

  .meta-text-btn.danger {
    color: #dc2626;
  }

  .meta-geo-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .meta-gps-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.35rem 0.7rem;
    border-radius: 7px;
    border: 1px solid #0284c7;
    background: color-mix(in srgb, #0284c7 10%, var(--color-surface, #ffffff));
    color: #0369a1;
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transform: none;
  }

  .meta-gps-btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  :global(html[data-theme="dark"]) .meta-gps-btn,
  :global(html.dark) .meta-gps-btn {
    background: rgba(56, 189, 248, 0.14);
    border-color: #38bdf8;
    color: #7dd3fc;
  }

  .meta-map-link {
    font-size: 0.76rem;
    font-weight: 600;
    color: #0284c7;
    text-decoration: none;
  }

  .meta-map-link:hover {
    text-decoration: underline;
  }

  .meta-geo-feedback {
    margin: 0;
    font-size: 0.76rem;
    color: var(--color-secondary, #64748b);
  }

  .meta-custom-hint,
  .meta-quick-props-label {
    font-size: 0.76rem;
    color: var(--color-secondary, #64748b);
  }

  .meta-quick-props {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .meta-custom-list {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .meta-custom-row {
    display: grid;
    grid-template-columns: minmax(100px, 1fr) 96px minmax(110px, 1.4fr) 32px;
    gap: 0.4rem;
    align-items: center;
  }

  .meta-bool-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 34px;
    margin-bottom: 0;
    padding: 0 0.55rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    font-size: 0.82rem;
    font-weight: 500;
    letter-spacing: normal;
    text-transform: none;
    color: var(--color-primary, #0f172a);
    cursor: pointer;
    accent-color: #0284c7;
  }

  :global(html[data-theme="dark"]) .meta-bool-toggle,
  :global(html.dark) .meta-bool-toggle {
    background: #09090b;
    border-color: rgba(255, 255, 255, 0.15);
    color: #f1f5f9;
  }

  .meta-remove-btn {
    width: 32px;
    height: 34px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: var(--color-secondary, #64748b);
    cursor: pointer;
    transform: none;
  }

  .meta-remove-btn:hover {
    color: #dc2626;
    border-color: #fca5a5;
    opacity: 1;
    transform: none;
  }

  @media (max-width: 679px) {
    .meta-panel {
      display: flex;
      flex-direction: column-reverse;
    }

    .meta-bar-label {
      display: none;
    }

    .meta-header-bar {
      padding-inline: 0.85rem;
    }

    .meta-section-body {
      padding: 0.75rem 0.85rem 0.85rem;
      border-top: none;
      border-bottom: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 75%, transparent);
      max-height: min(230px, 38dvh);
      overscroll-behavior: contain;
    }

    :global(html[data-theme="dark"]) .meta-section-body,
    :global(html.dark) .meta-section-body {
      border-top: none;
      border-bottom-color: rgba(255, 255, 255, 0.08);
    }

    .meta-section-tabs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      width: 100%;
    }

    .meta-section-tab {
      min-height: 38px;
      min-width: 0;
      padding: 0.3rem 0.4rem;
      gap: 0.3rem;
    }

    .meta-section-tab.expanded::after {
      inset-block-start: 0;
      inset-block-end: auto;
      border-block-start: 2px solid #0284c7;
      border-block-end: none;
    }

    :global(html[data-theme="dark"]) .meta-section-tab.expanded::after,
    :global(html.dark) .meta-section-tab.expanded::after {
      border-block-start-color: #38bdf8;
      border-block-end: none;
    }

    .meta-tab-summary {
      display: none;
    }

    .meta-tab-dot {
      width: 6px;
      height: 6px;
      background: #0284c7;
      opacity: 1;
    }

    :global(html[data-theme="dark"]) .meta-tab-dot,
    :global(html.dark) .meta-tab-dot {
      background: #38bdf8;
    }

    .meta-grid-2,
    .meta-grid-3 {
      grid-template-columns: 1fr;
    }

    .meta-status-group,
    .meta-preset-row {
      display: flex;
      flex-wrap: nowrap;
      align-items: stretch;
      width: 100%;
      box-sizing: border-box;
      gap: 2px;
      padding: 3px;
      border-radius: 9px;
      background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 70%, transparent);
    }

    .meta-preset-row {
      margin-bottom: 0.25rem;
    }

    :global(html[data-theme="dark"]) .meta-status-group,
    :global(html.dark) .meta-status-group,
    :global(html[data-theme="dark"]) .meta-preset-row,
    :global(html.dark) .meta-preset-row {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.08);
    }

    .meta-chip-btn,
    .meta-mini-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      min-height: 36px;
      padding: 0.25rem 0.3rem;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--color-secondary, #475569);
      font-size: 0.74rem;
      font-weight: 600;
      line-height: 1.2;
      white-space: nowrap;
      user-select: none;
      touch-action: manipulation;
      transform: none;
    }

    @media (prefers-reduced-motion: no-preference) {
      .meta-chip-btn,
      .meta-mini-btn {
        transition:
          background-color 150ms ease,
          color 150ms ease,
          box-shadow 150ms ease;
      }
    }

    .meta-seg-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .meta-chip-btn {
      flex: 1 1 auto;
      font-size: 0.72rem;
    }

    .meta-mini-btn {
      flex: 1 1 0;
    }

    .meta-chip-btn::before,
    .meta-mini-btn::before {
      content: "";
      position: absolute;
      inset: -3px -1px;
      pointer-events: inherit;
    }

    .meta-chip-btn:first-child::before,
    .meta-mini-btn:first-child::before {
      left: -3px;
    }

    .meta-chip-btn:last-child::before,
    .meta-mini-btn:last-child::before {
      right: -3px;
    }

    .meta-chip-btn:active,
    .meta-mini-btn:active {
      opacity: 1;
      filter: none;
      transform: none;
    }

    .meta-chip-btn:not(.active):active,
    .meta-mini-btn:not(.active):not(.clear):active {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 16%, transparent);
    }

    .meta-chip-btn.active,
    .meta-mini-btn.active {
      background: var(--color-surface, #ffffff);
      border: none;
      color: #0284c7;
      box-shadow:
        0 1px 3px rgba(15, 23, 42, 0.1),
        0 0 0 1px color-mix(in srgb, #0284c7 22%, var(--color-border, #cbd5e1));
    }

    .meta-mini-btn.clear {
      color: #dc2626;
    }

    .meta-mini-btn.clear:active {
      background: rgba(220, 38, 38, 0.1);
      opacity: 1;
      filter: none;
      transform: none;
    }

    :global(html[data-theme="dark"]) .meta-chip-btn,
    :global(html.dark) .meta-chip-btn,
    :global(html[data-theme="dark"]) .meta-mini-btn,
    :global(html.dark) .meta-mini-btn {
      background: transparent;
      border: none;
      color: #cbd5e1;
    }

    :global(html[data-theme="dark"]) .meta-chip-btn:not(.active):active,
    :global(html.dark) .meta-chip-btn:not(.active):active,
    :global(html[data-theme="dark"]) .meta-mini-btn:not(.active):not(.clear):active,
    :global(html.dark) .meta-mini-btn:not(.active):not(.clear):active {
      background: rgba(255, 255, 255, 0.12);
    }

    :global(html[data-theme="dark"]) .meta-chip-btn.active,
    :global(html.dark) .meta-chip-btn.active,
    :global(html[data-theme="dark"]) .meta-mini-btn.active,
    :global(html.dark) .meta-mini-btn.active {
      background: #1e293b;
      border: none;
      color: #38bdf8;
      box-shadow:
        0 1px 3px rgba(0, 0, 0, 0.35),
        0 0 0 1px rgba(56, 189, 248, 0.35);
    }

    :global(html[data-theme="dark"]) .meta-mini-btn.clear,
    :global(html.dark) .meta-mini-btn.clear {
      color: #f87171;
    }

    :global(html[data-theme="dark"]) .meta-mini-btn.clear:active,
    :global(html.dark) .meta-mini-btn.clear:active {
      background: rgba(248, 113, 113, 0.16);
    }

    .meta-custom-row {
      grid-template-columns: 1fr 90px 1fr 32px;
    }

    .meta-input {
      font-size: max(1rem, 0.9rem);
      min-height: 40px;
    }

    .meta-date-time-pair {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: 0.45rem;
    }

    .meta-input.meta-time-input {
      width: 100%;
    }
  }
</style>
