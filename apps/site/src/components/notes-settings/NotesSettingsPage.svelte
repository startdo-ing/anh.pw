<!--
  /notes/settings shell: section list on the left (a scrolling strip on phones),
  the open section on the right. The open section is in the address
  (`?section=brief`); a section's own state (page, selection) is too.

  To add controls to a section, edit its component in ./sections/. To add a
  section: add its id to SETTINGS_SECTION_IDS and a group in lib/notes/settings/ui.ts,
  a `settings.nav.<id>` label, and one entry in SECTION_COMPONENTS below.
-->
<script lang="ts">
  import type { Component } from "svelte"
  import { onMount, tick } from "svelte"
  import { getMessages, type Locale } from "../../lib/i18n"
  import type { NotesSettings, NotesSettingsPatch } from "../../lib/notes/settings/schema"
  import {
    buildSettingsHref,
    DEFAULT_NOTES_BACK_HREF,
    NOTES_LAST_MAIN_PAGE_STORAGE_KEY,
    type NotesSettingsSectionProps,
    type NotesSettingsStatus,
    parseSectionParams,
    parseSettingsSection,
    resolveSettingsBackHref,
    SETTINGS_BACK_STORAGE_KEY,
    SETTINGS_SECTION_GROUPS,
    type SettingsSaveResult,
    type SettingsSectionId,
  } from "../../lib/notes/settings/ui"
  import ActivitySection from "./sections/ActivitySection.svelte"
  import AiSection from "./sections/AiSection.svelte"
  import AutomationsSection from "./sections/AutomationsSection.svelte"
  import BriefSection from "./sections/BriefSection.svelte"
  import CaptureSection from "./sections/CaptureSection.svelte"
  import HabitsSection from "./sections/HabitsSection.svelte"
  import InboxSection from "./sections/InboxSection.svelte"
  import MoneySection from "./sections/MoneySection.svelte"
  import NotificationsSection from "./sections/NotificationsSection.svelte"
  import NudgesSection from "./sections/NudgesSection.svelte"
  import OfflineSection from "./sections/OfflineSection.svelte"
  import SyncSection from "./sections/SyncSection.svelte"
  import WeeklyReviewSection from "./sections/WeeklyReviewSection.svelte"

  interface Props {
    initialSettings: NotesSettings
    initialStatus: NotesSettingsStatus
    initialSearch?: string
    initialBackHref?: string
    locale: Locale
  }

  const {
    initialSettings,
    initialStatus,
    initialSearch = "",
    initialBackHref = DEFAULT_NOTES_BACK_HREF,
    locale,
  }: Props = $props()

  const SECTION_COMPONENTS: Record<SettingsSectionId, Component<NotesSettingsSectionProps>> = {
    ai: AiSection,
    activity: ActivitySection,
    notifications: NotificationsSection,
    brief: BriefSection,
    weeklyReview: WeeklyReviewSection,
    nudges: NudgesSection,
    inbox: InboxSection,
    capture: CaptureSection,
    habits: HabitsSection,
    money: MoneySection,
    sync: SyncSection,
    automations: AutomationsSection,
    offline: OfflineSection,
  }

  const messages = $derived(getMessages(locale))

  // svelte-ignore state_referenced_locally
  let settings = $state.raw<NotesSettings>(initialSettings)
  // svelte-ignore state_referenced_locally
  let status = $state.raw<NotesSettingsStatus>(initialStatus)
  // svelte-ignore state_referenced_locally
  let section = $state<SettingsSectionId>(
    parseSettingsSection(new URLSearchParams(initialSearch).get("section")),
  )
  // svelte-ignore state_referenced_locally
  let sectionParams = $state.raw<Record<string, string>>(parseSectionParams(initialSearch))
  // svelte-ignore state_referenced_locally
  let backHref = $state(initialBackHref)

  let contentEl = $state<HTMLElement | null>(null)
  let navEl = $state<HTMLElement | null>(null)

  // On phones the section list is a scrolling strip: keep the open section in view.
  $effect(() => {
    void section
    const active = navEl?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!navEl || !active) return
    if (navEl.scrollWidth <= navEl.clientWidth) return
    const target = active.offsetLeft - (navEl.clientWidth - active.offsetWidth) / 2
    navEl.scrollTo({ left: Math.max(0, target) })
  })

  const ActiveSection = $derived(SECTION_COMPONENTS[section])

  /** Position among this page's history entries, so a refused Back or Forward can be reversed. */
  let historyIndex = 0
  let reversing = false

  onMount(() => {
    const known = window.history.state?.settingsIndex
    if (typeof known === "number") historyIndex = known
    else window.history.replaceState({ ...window.history.state, settingsIndex: 0 }, "")

    try {
      const resolved = resolveSettingsBackHref({
        referrer: document.referrer,
        origin: window.location.origin,
        storedBackHref: sessionStorage.getItem(SETTINGS_BACK_STORAGE_KEY),
        lastMainPage: sessionStorage.getItem(NOTES_LAST_MAIN_PAGE_STORAGE_KEY),
      })
      backHref = resolved.href
      if (resolved.persist) {
        sessionStorage.setItem(SETTINGS_BACK_STORAGE_KEY, resolved.persist)
      } else {
        sessionStorage.removeItem(SETTINGS_BACK_STORAGE_KEY)
      }
    } catch {
      const resolved = resolveSettingsBackHref({
        referrer: document.referrer,
        origin: window.location.origin,
      })
      backHref = resolved.href
    }
  })

  function writeAddress(replace: boolean) {
    const next = buildSettingsHref(section, sectionParams)
    const lang = new URLSearchParams(window.location.search).get("lang")
    const href = lang ? `${next}${next.includes("?") ? "&" : "?"}lang=${encodeURIComponent(lang)}` : next
    if (href === `${window.location.pathname}${window.location.search}`) return
    if (!replace) historyIndex += 1
    const state = { ...window.history.state, settingsIndex: historyIndex }
    if (replace) window.history.replaceState(state, "", href)
    else window.history.pushState(state, "", href)
  }

  async function selectSection(event: MouseEvent, next: SettingsSectionId) {
    // Let the browser handle new-tab clicks on the link.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    if (next === section) return
    if (hasUnsavedChanges() && !window.confirm(messages["settings.leaveUnsaved"])) return
    section = next
    sectionParams = {}
    writeAddress(false)
    await tick()
    contentEl?.scrollTo({ top: 0 })
    contentEl?.querySelector<HTMLElement>("#settings-section-title")?.focus({ preventScroll: true })
  }

  /** Saves are explicit per section, so leaving one with edits pending asks first. */
  function hasUnsavedChanges(): boolean {
    return Boolean(contentEl?.querySelector('.settings-section__bar[data-dirty="true"]'))
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (hasUnsavedChanges()) event.preventDefault()
  }

  function handleSectionParams(next: Record<string, string>, options?: { replace?: boolean }) {
    sectionParams = parseSectionParams(new URLSearchParams(next))
    writeAddress(Boolean(options?.replace))
  }

  function handlePopState(event: PopStateEvent) {
    if (reversing) {
      reversing = false
      return
    }
    const index = event.state?.settingsIndex
    if (typeof index === "number" && index !== historyIndex) {
      if (hasUnsavedChanges() && !window.confirm(messages["settings.leaveUnsaved"])) {
        reversing = true
        window.history.go(historyIndex - index)
        return
      }
      historyIndex = index
    }
    const search = window.location.search
    section = parseSettingsSection(new URLSearchParams(search).get("section"))
    sectionParams = parseSectionParams(search)
  }

  async function save(patch: NotesSettingsPatch): Promise<SettingsSaveResult> {
    try {
      const res = await fetch("/api/notes/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(patch),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        settings?: NotesSettings
        status?: NotesSettingsStatus
        message?: string
      }
      if (!res.ok || !data.settings) {
        return { ok: false, error: data.message || `HTTP ${res.status}` }
      }
      settings = data.settings
      if (data.status) status = data.status
      return { ok: true }
    } catch {
      return { ok: false, error: messages["settings.networkError"] }
    }
  }
</script>

<svelte:window onpopstate={handlePopState} onbeforeunload={handleBeforeUnload} />

<div class="notes-settings">
  <header class="notes-settings__top">
    <a class="notes-settings__back" href={backHref}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
      <span>{messages["settings.back"]}</span>
    </a>
    <h1 class="notes-settings__title">{messages["settings.title"]}</h1>
  </header>

  <div class="notes-settings__layout">
    <nav class="notes-settings__nav" aria-label={messages["settings.sectionsLabel"]} bind:this={navEl}>
      {#each SETTINGS_SECTION_GROUPS as group (group.id)}
        <div class="notes-settings__group">
          <p class="notes-settings__group-title">{messages[`settings.group.${group.id}`]}</p>
          <ul>
            {#each group.sections as id (id)}
              <li>
                <a
                  class="notes-settings__nav-item"
                  href={buildSettingsHref(id)}
                  aria-current={section === id ? "page" : undefined}
                  onclick={(event) => void selectSection(event, id)}
                >
                  {messages[`settings.nav.${id}`]}
                </a>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </nav>

    <main class="notes-settings__content" bind:this={contentEl}>
      <div class="notes-settings__inner">
        {#key section}
          <ActiveSection
            {settings}
            {status}
            {messages}
            {locale}
            onSave={save}
            params={sectionParams}
            onParamsChange={handleSectionParams}
          />
        {/key}
      </div>
    </main>
  </div>
</div>

<style>
  .notes-settings {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    min-height: 0;
    background: var(--color-neutral);
    color: var(--color-primary);
  }

  .notes-settings__top {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 0.9rem;
    min-height: 52px;
    padding: 0 1rem;
    padding-top: env(safe-area-inset-top, 0px);
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .notes-settings__back {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-height: 40px;
    padding: 0 0.6rem 0 0.35rem;
    border-radius: var(--radius-md, 6px);
    color: var(--color-secondary);
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }

  .notes-settings__back:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .notes-settings__back:focus-visible,
  .notes-settings__nav-item:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .notes-settings__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .notes-settings__layout {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 15.5rem minmax(0, 1fr);
  }

  .notes-settings__nav {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    padding: 1.1rem 0.75rem 2rem;
    border-right: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .notes-settings__group ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .notes-settings__group-title {
    margin: 0 0 0.3rem;
    padding: 0 0.65rem;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .notes-settings__nav-item {
    display: flex;
    align-items: center;
    min-height: 38px;
    padding: 0 0.65rem;
    border-radius: var(--radius-md, 6px);
    color: var(--color-secondary);
    font-size: 0.88rem;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .notes-settings__nav-item:hover {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  /* Selection is a fill and a heavier weight: no edge bars. */
  .notes-settings__nav-item[aria-current="page"] {
    background: var(--color-surface-active);
    color: var(--color-primary);
    font-weight: 700;
  }

  .notes-settings__content {
    min-width: 0;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .notes-settings__inner {
    max-width: 44rem;
    margin: 0 auto;
    padding: 1.6rem 1.5rem 3rem;
    padding-bottom: calc(3rem + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
  }

  @media (max-width: 859px) {
    .notes-settings__layout {
      display: flex;
      flex-direction: column;
    }

    .notes-settings__nav {
      flex-shrink: 0;
      flex-direction: row;
      align-items: flex-end;
      gap: 0.9rem;
      padding: 0.5rem 0.75rem 0.6rem;
      border-right: none;
      border-bottom: 1px solid var(--color-border);
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
      overscroll-behavior-x: contain;
    }

    .notes-settings__nav::-webkit-scrollbar {
      display: none;
    }

    .notes-settings__group {
      flex-shrink: 0;
    }

    .notes-settings__group ul {
      flex-direction: row;
      gap: 4px;
    }

    .notes-settings__group-title {
      padding: 0 0.2rem;
      font-size: 0.62rem;
    }

    .notes-settings__nav-item {
      min-height: 40px;
      padding: 0 0.8rem;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
    }

    .notes-settings__nav-item[aria-current="page"] {
      border-color: var(--color-border-strong);
      background: var(--color-surface-active);
    }

    .notes-settings__content {
      flex: 1;
      min-height: 0;
    }

    .notes-settings__inner {
      padding: 1.1rem 0.85rem 2.5rem;
      padding-bottom: calc(2.5rem + env(safe-area-inset-bottom, 0px));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .notes-settings__nav-item {
      transition: none;
    }
  }
</style>
