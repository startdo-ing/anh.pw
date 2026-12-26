<script lang="ts">
  import { flushSync, onMount, tick, untrack } from "svelte"
  import { createOTPInputController } from "@ui-sdk/svelte/otp-input"
  import {
    clearStoredSpacePasscode,
    DEFAULT_SPACE_UNLOCK_TIMEOUT_MS,
    getSpaceUnlockedUntil,
    hasStoredSpacePasscode,
    isValidSpacePasscode,
    lockSpacePasscodeNow,
    setStoredSpacePasscode,
    SPACE_PASSCODE_LENGTH,
    SPACE_PASSCODE_STORAGE_KEY,
    SPACE_UNLOCKED_UNTIL_STORAGE_KEY,
    unlockSpacePasscode,
    verifySpacePasscode,
  } from "../lib/notes/spacePasscode"
  import SpacePasscodeInput from "./SpacePasscodeInput.svelte"
  import type { Attachment } from "svelte/attachments"
  import { SvelteSet } from "svelte/reactivity"
  import { Marked, Renderer, type Tokens } from "marked"
  import { getReleaseInfo } from "../lib/release"
  import { toast } from "../lib/toast"
  import type { MemoItem, MemosStats } from "../lib/models/memos"
  import {
    isMemoMaturity,
    MEMO_MATURITY_LIST,
    type MemoMaturity,
    type ParsedKnowledgeRef,
    replaceKnowledgeRefAt,
  } from "../lib/knowledge/refs"
  import {
    getCachedKnowledgeRef,
    scheduleKnowledgeRefResolve,
    seedKnowledgeRefCache,
  } from "../lib/knowledge/clientCache"
  import {
    buildKnowledgeRefHtml,
    buildPendingKnowledgeRefHtml,
    type ResolvedKnowledgeRefLike,
    restoreKnowledgeRefPlaceholders,
    substituteKnowledgeRefPlaceholders,
  } from "../lib/knowledge/renderRef"
  import KnowledgeRefEditorOverlay from "./KnowledgeRefEditorOverlay.svelte"
  import KnowledgeRefPickerModal from "./KnowledgeRefPickerModal.svelte"
  import {
    checkRemoteRelease,
    clearAutoReloadGuard,
    consumePendingPwaUpdate,
    formatUpdateLabel,
    readAutoReloadGuard,
    type ReleaseSnapshot,
    resolveCompletedUpdateToast,
    shouldAutoReload,
    writeAutoReloadGuard,
    writePendingPwaUpdate,
  } from "../lib/notes/pwaUpdate"
  import { getMessages, resolveLocale } from "../lib/i18n"
  import {
    buildNotesQueryParams,
    DEFAULT_UNSPACED_SPACE_ID,
    DEFAULT_UNSPACED_SPACE_LABEL,
    filterAndSortMemos,
    getUnspacedNoteCount,
    isMemoContentOverflowing,
    mergeAndSortMemos,
    mergePreservingPagedTail,
    NOTES_PAGE_SIZE,
    partitionMobilePinnedMemos,
    resolveActiveSidebarStats,
    type SidebarStats,
    sortMemos,
  } from "../lib/notes/listing"
  import {
    buildGeoMapUrl,
    createEmptyNoteDialogMetadata,
    extractNoteDialogMetadata,
    formatDateKey,
    formatDueBadgeLabel,
    formatGeoDisplay,
    getCustomMetadataEntries,
    isTaskMemo,
    type MemoGeoMeta,
    type MemoTaskMeta,
    mergeIncomingMemoMetadata,
    mergeNoteDialogMetadata,
    type NoteDialogMetadataState,
    resolveMemoTaskSummary,
    serializeDialogMetadataState,
    TASK_PRIORITY_ICONS,
    TASK_PRIORITY_LABELS,
    type TaskPriority,
    type TaskScope,
    type TaskStatus,
    toMemoMetadataPatch,
  } from "../lib/notes/metadata"
  import type { TaskViewDisplayMode } from "../lib/notes/taskTable"
  import { applyTemplateToMetadata, type NoteTemplate } from "../lib/notes/templates"
  import {
    applySpaceView,
    BUILTIN_SPACE_VIEW_GRID,
    type NoteSpaceView,
    resolveSpaceViewLayout,
    type SpaceViewLayout,
  } from "../lib/notes/spaceViews"
  import { todayKeyInNotesZone } from "../lib/notes/pulse"
  import { finishHtml, prepareMarkdown } from "@startdoing/markdown-editor/render"
  import {
    createSitePreviewRenderer,
    editorAttachmentAdapter,
    fullEditorSanitizer,
    notifyEditorNotice,
  } from "../lib/markdown/client"
  import {
    FULL_EDITOR_FEATURES,
    mapLegacyEmbedTags,
    SITE_EMBED_PROVIDERS,
  } from "../lib/markdown/config"
  import { isMermaidLang, renderMermaidBlock } from "../lib/markdown/mermaid"
  import {
    type AttachmentFilter,
    type AttachmentsCounts,
    extractMemoAttachmentRefs,
    type NoteAttachmentItem,
  } from "../lib/notes/attachments"
  import {
    buildNotesUrlSearchParams,
    type NotesDialogType,
    type NotesPrimaryView,
    type NotesViewMode,
    parseNotesUrlState,
  } from "../lib/notes/urlState"
  import {
    disabledModuleViews,
    isNotesModuleView,
    moduleParamsEqual,
    NOTES_OPEN_VIEW_EVENT,
    type NotesModuleParams,
    type NotesModuleProps,
    type NotesOpenViewDetail,
    sanitizeModuleParams,
  } from "../lib/notes/modules"
  import type { NotesSettings } from "../lib/notes/settings/schema"
  import {
    isPrimaryUnmodifiedClick,
    type LinkContextTarget,
    MOBILE_LINK_MENU_MEDIA_QUERY,
  } from "../lib/notes/linkMenu"
  import { enrichRenderedLinksHtml, parseAndStripLinkDetails } from "../lib/notes/linkDetails"
  import { applyImageSizesToHtml, escapeImageSizePipes } from "../lib/imageSize"
  import {
    buildLinkContextTarget,
    createLinkHoverController,
    type LinkHoverTarget,
  } from "../lib/notes/linkPreview"
  import {
    appendClipboardContent,
    type ClipboardCaptureMode,
    type ClipboardReadResult,
    type ClipboardUploadProgress,
    combineClipboardParts,
    consumeClipboardPrefill,
    extractClipboardEventPayload,
    formatClipboardProgressLabel,
    getClipboardPermissionDeniedMessage,
    NOTES_CLIPBOARD_EVENT,
    readClipboardContent,
    replaceHtmlImagePlaceholder,
    resolveClipboardPayloadToMarkdown,
    uploadNoteMediaFile,
  } from "../lib/notes/clipboard"
  import {
    getCachedHighlightedCode,
    normalizeCodeLang,
    scheduleCodeHighlight,
    shouldHighlightLang,
  } from "../lib/notes/codeHighlight"
  import {
    extractTaskAriaLabel,
    reorderMemoTaskContent,
    resolveTaskCheckboxTarget,
    type TaskDropPosition,
  } from "../lib/notes/taskList"
  import { attachTaskReorder } from "../lib/notes/taskReorder"
  import { resolveClickedLightboxImages } from "../lib/ui/imageViewer"
  import { copyToClipboard } from "../lib/ui/overlay"
  import ImageLightbox, { type LightboxImage } from "./ImageLightbox.svelte"
  import LinkContextMenu from "./LinkContextMenu.svelte"
  import LinkHoverCard from "./LinkHoverCard.svelte"
  import NoteDetailDrawer from "./NoteDetailDrawer.svelte"
  import DeleteNoteDialog, { type DeleteNoteChoice } from "./DeleteNoteDialog.svelte"
  import LunarLookupModal from "./LunarLookupModal.svelte"
  import DeepSeekPriceChip from "./DeepSeekPriceChip.svelte"
  import QuickDashboardModal from "./QuickDashboardModal.svelte"
  import NoteMetadataPanel from "./NoteMetadataPanel.svelte"
  import NoteTemplatesModal from "./NoteTemplatesModal.svelte"
  import NotesSpaceWorkspace from "./NotesSpaceWorkspace.svelte"
  import type {
    GoalHorizon,
    GoalPillar,
    GoalSummaryDto,
  } from "../lib/goals/goalHelpers"
  import {
    type JournalHorizon,
    periodKeyForDate,
  } from "../lib/journal/periods"
  import {
    addDaysIso,
    formatCompactLunarCell,
    formatIsoDateParts,
    parseIsoDateParts,
    solarToLunar,
  } from "../lib/lunar/vietnameseLunar"
  import type { JournalEntryDto, JournalWorkspaceDto } from "../lib/models/journal"
  import type {
    PersonSummaryDto,
    ScheduleItemDto,
    ScheduleItemKind,
  } from "../lib/relationships/peopleHelpers"
  import {
    projectScheduleOccurrences,
    type ProjectedScheduleOccurrence,
  } from "../lib/relationships/scheduleResolver"
  import { renderLimitHooks } from "../lib/notes/renderLimits"
  import { sanitizeMemoHtml } from "../lib/notes/sanitizeMemoHtml"
  import { fetchUpcomingExternalOccurrences, mergeOccurrences } from "../lib/sync/client"
  import GoalEditorModal from "./GoalEditorModal.svelte"
  import NotesAttachmentsView from "./NotesAttachmentsView.svelte"
  import NotesCalendarView from "./NotesCalendarView.svelte"
  import NotesGoalsView from "./NotesGoalsView.svelte"
  import NotesJournalView from "./NotesJournalView.svelte"
  import NotesLifeView from "./NotesLifeView.svelte"
  import NotesPeopleView from "./NotesPeopleView.svelte"
  import type { LifeCalendarWorkspace } from "../lib/life/types"
  import {
    enrichUnlinkedPersonMentionsHtml,
    restorePersonMentionPlaceholders,
    substitutePersonMentionPlaceholders,
  } from "../lib/relationships/mentions"
  import NotesTasksView from "./NotesTasksView.svelte"
  import NotesTrashView from "./NotesTrashView.svelte"
  import PersonDossierDrawer from "./PersonDossierDrawer.svelte"
  import PersonEditorModal from "./PersonEditorModal.svelte"
  import PersonMentionHoverCard from "./PersonMentionHoverCard.svelte"
  import PinnedNotesSheet from "./PinnedNotesSheet.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"
  import ScheduleItemModal from "./ScheduleItemModal.svelte"
  import NotesAppUtilities from "./NotesAppUtilities.svelte"
  import NotesPrimaryViewTabs from "./NotesPrimaryViewTabs.svelte"
  import NotesModuleHost from "./notes-modules/NotesModuleHost.svelte"
  import NotificationBell from "./notes/NotificationBell.svelte"
  import OfflineStatus from "./offline/OfflineStatus.svelte"
  import OfflineViewNotice from "./offline/OfflineViewNotice.svelte"
  import { INBOX_COUNT_EVENT } from "../lib/inbox/model"
  import { notesViewLabels, notesViewTitles } from "../lib/notes/viewLabels"
  // Every request below goes through the offline layer: plain `fetch` while connected,
  // the copy on this device and the queue of unsent changes when not.
  import {
    getOfflineState,
    isViewInCopy,
    offlineFetch as fetch,
    type OfflineState,
  } from "../lib/offline/client"
  import { adoptMatchingWorker, hasTypedText, notifyWorkerReady } from "../lib/offline/update"

  interface Props {
    initialMemos: MemoItem[]
    initialStats: MemosStats
    initialFilteredTotal?: number
    initialUrlSearch?: string
    initialAttachments?: {
      items: NoteAttachmentItem[]
      counts: AttachmentsCounts
      viewStats: SidebarStats
    }
    initialCalendar?: {
      month: string
      memos: MemoItem[]
      viewStats: SidebarStats
    }
    initialTasks?: {
      memos: MemoItem[]
      viewStats: SidebarStats
    }
    initialTrash?: {
      memos: MemoItem[]
      viewStats?: SidebarStats
    }
    initialRelationships?: {
      people: PersonSummaryDto[]
      scheduleItems: ScheduleItemDto[]
    }
    initialJournal?: {
      workspace: JournalWorkspaceDto
      recentEntries: JournalEntryDto[]
    }
    initialGoals?: GoalSummaryDto[]
    initialLife?: LifeCalendarWorkspace
    initialResolvedRefs?: Record<string, ResolvedKnowledgeRefLike>
    /** Owner settings: decides which module views are shown. */
    initialNotesSettings?: NotesSettings
    locale?: string
    isAdmin?: boolean
    initialPath?: string
    /** Rendered without the owner's data, to be cached by the service worker. */
    isShell?: boolean
  }

  const {
    initialMemos,
    initialStats,
    initialFilteredTotal,
    initialUrlSearch = "",
    initialAttachments,
    initialCalendar,
    initialTasks,
    initialTrash,
    initialRelationships,
    initialJournal,
    initialGoals,
    initialLife,
    initialResolvedRefs,
    initialNotesSettings,
    locale,
    isAdmin = false,
    initialPath = "/notes",
    isShell = false,
  }: Props = $props()

  untrack(() => {
    seedKnowledgeRefCache(initialResolvedRefs, locale)
  })

  const memoEditorPreviewRenderer = createSitePreviewRenderer({
    locale: () => locale,
    personMentions: true,
  })
  let knowledgeRefRevision = $state(0)
  function triggerKnowledgeRefRefresh() {
    knowledgeRefRevision += 1
  }

  const resolvedLocale = $derived(resolveLocale(locale, undefined))
  const messages = $derived(getMessages(resolvedLocale))

  const viewLabels = $derived(notesViewLabels(messages))
  const viewTitles = $derived(notesViewTitles(messages))

  const calendarNow = new Date()
  const initialUrlState = parseNotesUrlState(
    initialUrlSearch || (typeof window !== "undefined" ? window.location.search : ""),
  )

  // State
  let memos = $state.raw<MemoItem[]>(sortMemos(initialMemos))
  let stats = $state<MemosStats>(initialStats)
  let filteredTotal = $state<number>(initialFilteredTotal ?? initialStats.total)
  let newContent = $state("")
  let newVisibility = $state<"private" | "protected" | "public">("private")
  let newSpace = $state("")
  let newIsPinned = $state(false)
  let isSubmitting = $state(false)
  let isUploadingImage = $state(false)
  let isLoadingMore = $state(false)
  let isFiltering = $state(false)
  let loadMoreError = $state(false)
  let hasExhaustedMore = $state(false)

  let latestFetchSeq = 0
  let activeFetchController: AbortController | null = null
  let activeLoadMoreController: AbortController | null = null
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null

  let feedScrollEl = $state<HTMLElement | null>(null)
  let loadMoreSentinelEl = $state<HTMLDivElement | null>(null)

  // Primary Views: timeline | tasks | calendar | attachments
  let activeView = $state<NotesPrimaryView>(initialUrlState.view)

  // Offline: what the device knows, and the view that has to wait for a connection.
  let offline = $state.raw<OfflineState>(getOfflineState())
  let offlineView = $state<NotesPrimaryView | null>(null)
  let inboxCount = $state(0)
  let shellBooting = false

  function handleOfflineChange(next: OfflineState) {
    const cameBack = offline.offline && !next.offline
    const lost = !offline.offline && next.offline
    offline = next
    // Opened from the cached page while the server is down: only the first request shows it.
    if (lost && shellBooting && !isViewInCopy(activeView)) offlineView = activeView
    if (cameBack && offlineView) {
      const view = offlineView
      offlineView = null
      if (view === activeView) void loadViewData(view)
    }
  }

  function handleOfflineSynced() {
    lastAutoRefreshAt = 0
    void refreshCurrentViewData()
  }

  async function loadInboxCount() {
    const res = await fetch("/api/notes/inbox/count").catch(() => null)
    if (!res?.ok) return
    const data = (await res.json()) as { count?: unknown }
    inboxCount = Number(data.count) || 0
  }

  function handleInboxCount(event: Event) {
    inboxCount = Number((event as CustomEvent<{ count?: unknown }>).detail?.count) || 0
  }

  // Module views (assistant, inbox, habits, money): each owns its data; this app
  // only keeps their `m_*` URL parameters and tells them where they are.
  let moduleParams = $state.raw<NotesModuleParams>(initialUrlState.moduleParams)
  let moduleRefreshKey = $state(0)
  const hiddenModuleViews = $derived<NotesPrimaryView[]>(
    initialNotesSettings ? disabledModuleViews(initialNotesSettings) : [],
  )

  // Layout Views (Timeline): single | 2-col | 3-col | auto
  type ViewMode = NotesViewMode
  let viewMode = $state<ViewMode>(initialUrlState.layout ?? "auto")

  // Tasks, Calendar & Attachments view state
  const ssrTasks = untrack(() => initialTasks)
  const ssrCalendar = untrack(() => initialCalendar)
  const ssrAttachments = untrack(() => initialAttachments)
  const ssrTrash = untrack(() => initialTrash)
  let tasksMemos = $state.raw<MemoItem[]>(ssrTasks ? sortMemos(ssrTasks.memos) : [])
  let tasksMemoPeopleMap = $state<Record<string, Array<{ id: string; name: string; nickname: string | null; avatarUrl: string | null }>>>({})
  let tasksStats = $state<SidebarStats | null>(ssrTasks?.viewStats ?? null)
  let isLoadingTasks = $state(false)
  let taskScope = $state<TaskScope>(initialUrlState.taskScope)
  let taskView = $state<TaskViewDisplayMode>(initialUrlState.taskView)
  let taskPriorityFilter = $state<TaskPriority | null>(initialUrlState.taskPriority)
  let calendarMemos = $state.raw<MemoItem[]>(ssrCalendar ? sortMemos(ssrCalendar.memos) : [])
  let calendarStats = $state<SidebarStats | null>(ssrCalendar?.viewStats ?? null)
  let isLoadingCalendar = $state(false)
  let calendarSelectedDate = $state<string | null>(initialUrlState.day)
  let attachmentItems = $state<NoteAttachmentItem[]>(ssrAttachments?.items ?? [])
  let attachmentCounts = $state<AttachmentsCounts>(
    ssrAttachments?.counts ?? {
      all: 0,
      media: 0,
      audio: 0,
      documents: 0,
      linkPreviews: 0,
      unused: 0,
    },
  )
  let attachmentViewStats = $state<SidebarStats | null>(ssrAttachments?.viewStats ?? null)
  let attachmentFilter = $state<AttachmentFilter>(initialUrlState.att)
  let attachmentPreviewId = $state<string | null>(initialUrlState.preview)
  let isLoadingAttachments = $state(false)
  let trashMemos = $state.raw<MemoItem[]>(ssrTrash ? ssrTrash.memos : [])
  let trashStats = $state<SidebarStats | null>(ssrTrash?.viewStats ?? null)
  let isLoadingTrash = $state(false)
  let isEmptyingTrash = $state(false)

  const activeSidebarStats = $derived.by((): SidebarStats =>
    resolveActiveSidebarStats({
      activeView,
      timelineStats: stats,
      tasksStats,
      calendarStats,
      attachmentViewStats,
      trashStats,
    }),
  )
  const isSidebarViewStatsPending = $derived(
    (activeView === "tasks" && !tasksStats && isLoadingTasks) ||
      (activeView === "calendar" && !calendarStats && isLoadingCalendar) ||
      (activeView === "attachments" && !attachmentViewStats && isLoadingAttachments) ||
      (activeView === "trash" && !trashStats && isLoadingTrash),
  )
  let latestTasksSeq = 0
  let activeTasksController: AbortController | null = null
  let latestCalendarSeq = 0
  let activeCalendarController: AbortController | null = null
  let latestAttachmentsSeq = 0
  let activeAttachmentsController: AbortController | null = null
  const pendingDeletedAttachmentIds = new Set<string>()
  let latestTrashSeq = 0
  let activeTrashController: AbortController | null = null

  // Right-side Note Detail Drawer
  let drawerMemoId = $state<string | null>(initialUrlState.noteId)
  let drawerOpen = $state(Boolean(initialUrlState.noteId))
  let drawerLoading = $state(false)
  let drawerError = $state<string | null>(null)
  let drawerMemo = $state<MemoItem | null>(null)
  let latestDrawerSeq = 0
  // Start with a fixed SSR-matching width; onMount updates to window.innerWidth after hydration so SSR/client columns never mismatch.
  let windowWidth = $state(1200)
  const overflowingMemoIds = new SvelteSet<string>()

  function setMemoOverflowing(memoId: string, overflowing: boolean) {
    const currentlyOverflowing = untrack(() => overflowingMemoIds.has(memoId))
    if (overflowing === currentlyOverflowing) return
    if (overflowing) {
      overflowingMemoIds.add(memoId)
    } else {
      overflowingMemoIds.delete(memoId)
    }
  }

  function observeMemoCardOverflow(memoId: string): Attachment<HTMLElement> {
    return (clipEl) => {
      const contentEl = clipEl.querySelector<HTMLElement>(".memo-html-content")
      const checkOverflow = () => {
        const naturalHeight = Math.max(
          clipEl.scrollHeight,
          contentEl ? Math.ceil(contentEl.getBoundingClientRect().height) : 0,
        )
        const visibleHeight = clipEl.clientHeight
        setMemoOverflowing(memoId, isMemoContentOverflowing(naturalHeight, visibleHeight))
      }

      let rafId = 0
      const scheduleCheck = () => {
        if (rafId) cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
          rafId = 0
          checkOverflow()
        })
      }

      scheduleCheck()

      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleCheck) : null
      ro?.observe(clipEl)
      if (contentEl) ro?.observe(contentEl)

      return () => {
        if (rafId) cancelAnimationFrame(rafId)
        ro?.disconnect()
      }
    }
  }

  // Composer DOM references
  let composerTextarea = $state<HTMLTextAreaElement | null>(null)
  let fileInputEl = $state<HTMLInputElement | null>(null)

  // Filters
  let activeTag = $state<string | null>(initialUrlState.tag)
  let activeSpace = $state<string | null>(initialUrlState.space)
  let activeDate = $state<string | null>(initialUrlState.date)
  let searchQuery = $state(initialUrlState.q)
  let isLoading = $state(false)

  // Search input element reference for keyboard shortcuts (Ctrl+F, /)
  let searchInputEl = $state<HTMLInputElement | null>(null)

  // Note Dialog Modal (Create & Edit)
  let isNoteModalOpen = $state(false)

  // Dialog sizing (desktop): resizable + fullscreen toggle, persisted.
  const DIALOG_SIZE_KEY = "notes:dialog-size"
  const DIALOG_MIN_W = 480
  const DIALOG_MIN_H = 360
  function loadDialogSize(): { w: number; h: number; full: boolean } {
    const fallback = { w: 840, h: 0, full: false }
    if (typeof localStorage === "undefined") return fallback
    try {
      const p = JSON.parse(localStorage.getItem(DIALOG_SIZE_KEY) ?? "null")
      if (!p) return fallback
      return {
        w: Number(p.w) >= DIALOG_MIN_W ? Number(p.w) : fallback.w,
        h: Number(p.h) >= DIALOG_MIN_H ? Number(p.h) : 0,
        full: Boolean(p.full),
      }
    } catch {
      return fallback
    }
  }
  const initialDialogSize = loadDialogSize()
  let dialogW = $state(initialDialogSize.w)
  let dialogH = $state(initialDialogSize.h) // 0 = auto height
  let dialogFull = $state(initialDialogSize.full)
  let dialogResizing = $state(false)

  function persistDialogSize() {
    try {
      localStorage.setItem(
        DIALOG_SIZE_KEY,
        JSON.stringify({ w: dialogW, h: dialogH, full: dialogFull }),
      )
    } catch {}
  }

  function toggleDialogFull() {
    dialogFull = !dialogFull
    persistDialogSize()
  }

  function resetDialogSize() {
    dialogW = 840
    dialogH = 0
    dialogFull = false
    persistDialogSize()
  }

  function startDialogResize(e: PointerEvent, axis: "x" | "y" | "xy") {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget as HTMLElement
    const dialog = handle.closest<HTMLElement>(".note-dialog")
    if (!dialog) return
    const startX = e.clientX
    const startY = e.clientY
    const rect = dialog.getBoundingClientRect()
    const startW = rect.width
    const startH = rect.height
    const maxW = window.innerWidth - 16
    const maxH = window.innerHeight - 16
    handle.setPointerCapture(e.pointerId)
    dialogResizing = true
    // Dialog is centered, so each pixel dragged grows the box by 2px.
    const onMove = (ev: PointerEvent) => {
      if (axis !== "y") {
        dialogW = Math.round(Math.min(maxW, Math.max(DIALOG_MIN_W, startW + (ev.clientX - startX) * 2)))
      }
      if (axis !== "x") {
        dialogH = Math.round(Math.min(maxH, Math.max(DIALOG_MIN_H, startH + (ev.clientY - startY) * 2)))
      }
    }
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove)
      handle.removeEventListener("pointerup", onUp)
      handle.removeEventListener("pointercancel", onUp)
      dialogResizing = false
      persistDialogSize()
    }
    handle.addEventListener("pointermove", onMove)
    handle.addEventListener("pointerup", onUp)
    handle.addEventListener("pointercancel", onUp)
  }
  let pendingEditMemoId = $state<string | null>(
    initialUrlState.dialog === "edit" ? initialUrlState.editId : null,
  )
  let pendingNewModal = $state<boolean>(initialUrlState.dialog === "new")
  let lastFocusedBeforeNoteModal: HTMLElement | null = null
  let modalMode = $state<"create" | "edit">("create")
  let modalMemoId = $state<string | null>(null)
  let modalContent = $state("")
  let modalVisibility = $state<"PRIVATE" | "PROTECTED" | "PUBLIC">("PRIVATE")
  let modalMaturity = $state<MemoMaturity>("seedling")
  let knowledgePickerOpen = $state(false)
  let knowledgePickerReplaceRef = $state<ParsedKnowledgeRef | null>(null)
  let modalEditorHost = $state<HTMLDivElement | null>(null)
  let modalPassword = $state("")
  let modalSpace = $state<string>("")
  let modalIsPinned = $state(false)
  let modalMetaState = $state<NoteDialogMetadataState>(createEmptyNoteDialogMetadata())
  let modalMetaInitialSnapshot = $state(
    serializeDialogMetadataState(createEmptyNoteDialogMetadata()),
  )
  let modalMetaInitialSection = $state<"task" | "geo" | "custom" | null>(null)
  let modalExistingMetadata = $state<unknown>(null)
  let modalEditor = $state<any>(null)
  // Editor (carta + plugins) is heavy: load it after first paint.
  let EditorComponent = $state.raw<any>(null)
  function loadEditor() {
    if (EditorComponent) return
    void import("./MarkdownEditor.svelte").then((m) => {
      EditorComponent = m.default
    })
  }
  let modalTextarea = $state<HTMLTextAreaElement | null>(null)
  let modalFileInput = $state<HTMLInputElement | null>(null)
  let isSaving = $state(false)
  let isReadingClipboard = $state(false)
  let showManualPasteFallback = $state(false)
  let manualPasteEl = $state<HTMLTextAreaElement | null>(null)
  let clipboardUploadProgress = $state<ClipboardUploadProgress | null>(null)
  let clipboardUploadController: AbortController | null = null

  function cancelClipboardUpload() {
    clipboardUploadController?.abort()
  }

  // Copy link & copy content feedback state
  let copiedNoteId = $state<string | null>(null)
  let copiedTimer: ReturnType<typeof setTimeout> | null = null
  let copiedContentNoteId = $state<string | null>(null)
  let copiedContentTimer: ReturnType<typeof setTimeout> | null = null

  // Spaces Manager Modal
  let isSpaceManagerOpen = $state(initialUrlState.dialog === "spaces")
  // Vietnamese Lunar Calendar Lookup & Converter Modal
  let isLunarModalOpen = $state(initialUrlState.dialog === "lunar")
  let lunarModalRef = $state<ReturnType<typeof LunarLookupModal> | null>(null)
  let isQuickDashboardOpen = $state(initialUrlState.dialog === "quick")
  let isTemplatesModalOpen = $state(false)
  let noteTemplates = $state.raw<NoteTemplate[]>([])
  let spaceViews = $state.raw<NoteSpaceView[]>([])
  let activeSpaceView = $state(initialUrlState.spaceView || BUILTIN_SPACE_VIEW_GRID)
  let newSpaceViewLayout = $state<SpaceViewLayout>("grid")

  // Relationship Management (People, MR Appointments & Events)
  let peopleList = $state.raw<PersonSummaryDto[]>(untrack(() => initialRelationships?.people ?? []))
  let scheduleItemsList = $state.raw<ScheduleItemDto[]>(
    untrack(() => initialRelationships?.scheduleItems ?? []),
  )
  let isLoadingRelationships = $state(false)
  let hasLoadedRelationships = $state(Boolean(untrack(() => initialRelationships)))
  let selectedPersonId = $state<string | null>(initialUrlState.personId)
  const selectedPerson = $derived(
    selectedPersonId ? (peopleList.find((p) => p.id === selectedPersonId) ?? null) : null,
  )
  let isPersonModalOpen = $state(false)
  let personModalRef = $state<ReturnType<typeof PersonEditorModal> | null>(null)
  let isScheduleModalOpen = $state(false)
  let scheduleModalRef = $state<ReturnType<typeof ScheduleItemModal> | null>(null)
  let dismissTimelinePulse = $state(false)

  // Journal & Multi-Horizon Self-Reflections
  let journalHorizon = $state<JournalHorizon>(initialUrlState.journalHorizon)
  let journalPeriodKey = $state<string>(
    initialUrlState.journalPeriod ??
      periodKeyForDate(initialUrlState.journalHorizon, formatDateKey(calendarNow)) ??
      formatDateKey(calendarNow),
  )
  let cachedJournalData = $state.raw<{
    workspace: JournalWorkspaceDto
    recentEntries: JournalEntryDto[]
  } | null>(untrack(() => initialJournal ?? null))
  let journalInitialSsrFresh = $state(Boolean(untrack(() => initialJournal)))
  let journalDailyDateSet = $state<Set<string>>(new Set())
  let isJournalDirty = $state(false)
  let journalViewRef = $state<ReturnType<typeof NotesJournalView> | null>(null)
  let peopleViewRef = $state<ReturnType<typeof NotesPeopleView> | null>(null)
  let personDossierRef = $state<ReturnType<typeof PersonDossierDrawer> | null>(null)
  let goalsViewRef = $state<ReturnType<typeof NotesGoalsView> | null>(null)

  // Personal Goals Compass
  let goalsList = $state.raw<GoalSummaryDto[]>(untrack(() => initialGoals ?? []))
  let isLoadingGoals = $state(false)
  let hasLoadedGoals = $state(Boolean(untrack(() => initialGoals)))
  let selectedGoalId = $state<string | null>(initialUrlState.goalId)
  let isGoalModalOpen = $state(false)
  let goalModalRef = $state<ReturnType<typeof GoalEditorModal> | null>(null)

  // Life Calendar (Life Timeline Explorer)
  let lifeWorkspace = $state.raw<LifeCalendarWorkspace | null>(untrack(() => initialLife ?? null))
  let isLoadingLife = $state(false)
  let hasLoadedLife = $state(Boolean(untrack(() => initialLife)))
  let newSpaceInput = $state("")
  let editingSpaceName = $state<string | null>(null)
  let renameSpaceInput = $state("")
  let mergingSpaceName = $state<string | null>(null)
  let mergeTargetSpace = $state("")
  let isSpaceActionLoading = $state(false)
  const unspacedCount = $derived(getUnspacedNoteCount(stats.total, stats.spaces))
  const lockedSpaces = $derived(stats.spaces.filter((sp) => sp.locked).map((sp) => sp.name))
  const lockedSpaceSet = $derived(new Set(lockedSpaces))

  // Soft Passcode for Locked Spaces (client-side, base64-encoded, multi-tab synced)
  let hasSpacePasscode = $state(hasStoredSpacePasscode())
  let spaceUnlockedUntil = $state(getSpaceUnlockedUntil())
  let passcodeNowTick = $state(Date.now())
  let spacePasscodeInput = $state("")
  let spacePasscodeError = $state("")
  let spacePasscodeShakeKey = $state(0)
  let spaceManagerPasscodeInput = $state("")
  let spaceManagerUnlockInput = $state("")
  let spaceManagerUnlockError = $state("")
  let spaceManagerUnlockShakeKey = $state(0)
  let isEditingSpacePasscode = $state(false)
  let showManagerNewPasscode = $state(false)
  const gatePasscodeController = createOTPInputController()
  const managerUnlockController = createOTPInputController()
  const managerSetController = createOTPInputController()
  let gatePasscodeClearTimer: ReturnType<typeof setTimeout> | undefined
  let managerUnlockClearTimer: ReturnType<typeof setTimeout> | undefined

  const isSpacePasscodeUnlocked = $derived(
    !hasSpacePasscode || spaceUnlockedUntil > passcodeNowTick,
  )
  const isActiveSpaceLocked = $derived(Boolean(activeSpace && lockedSpaceSet.has(activeSpace)))
  const isPasscodeGateActive = $derived(isActiveSpaceLocked && !isSpacePasscodeUnlocked)
  const spacePasscodeRemainingMin = $derived(
    isSpacePasscodeUnlocked && hasSpacePasscode
      ? Math.max(1, Math.ceil((spaceUnlockedUntil - passcodeNowTick) / 60_000))
      : 0,
  )

  function syncSpacePasscodeState() {
    const now = Date.now()
    passcodeNowTick = now
    hasSpacePasscode = hasStoredSpacePasscode()
    spaceUnlockedUntil = getSpaceUnlockedUntil(now)
  }

  $effect(() => {
    if (!hasSpacePasscode || spaceUnlockedUntil <= passcodeNowTick) return
    const delay = Math.max(50, spaceUnlockedUntil - Date.now() + 25)
    const timer = setTimeout(() => {
      syncSpacePasscodeState()
    }, delay)
    return () => clearTimeout(timer)
  })

  // Sidebar state (Responsive & Collapsible on desktop)
  let isMobileSidebarOpen = $state(false)
  let isSidebarCollapsed = $state(initialUrlState.sidebarCollapsed ?? false)
  let isCalendarSectionCollapsed = $state(false)
  let isAttachmentsSectionCollapsed = $state(false)

  const ATTACHMENT_FILTER_LABELS: Record<AttachmentFilter, string> = {
    all: "All",
    media: "Media",
    audio: "Audio",
    documents: "Documents",
    "link-previews": "Link Previews",
    unused: "Unused",
  }

  const activeAttachmentSummary = $derived.by(() => {
    const label = ATTACHMENT_FILTER_LABELS[attachmentFilter] ?? "All"
    const count =
      attachmentFilter === "link-previews"
        ? (attachmentCounts.linkPreviews ?? 0)
        : (attachmentCounts[attachmentFilter] ?? 0)
    return count > 0 ? `${label} (${count})` : label
  })

  function toggleCalendarSection() {
    isCalendarSectionCollapsed = !isCalendarSectionCollapsed
    try {
      localStorage.setItem("notes_sidebar_calendar_collapsed", String(isCalendarSectionCollapsed))
    } catch {}
  }

  function toggleAttachmentsSection() {
    isAttachmentsSectionCollapsed = !isAttachmentsSectionCollapsed
    try {
      localStorage.setItem(
        "notes_sidebar_attachments_collapsed",
        String(isAttachmentsSectionCollapsed),
      )
    } catch {}
  }

  function syncUrl(historyMode: "replace" | "push" = "replace") {
    if (typeof window === "undefined") return
    const editId =
      isNoteModalOpen && modalMode === "edit"
        ? modalMemoId
        : pendingEditMemoId
    const isNewModal =
      (isNoteModalOpen && modalMode === "create") || pendingNewModal
    const dialog: NotesDialogType | null = editId
      ? "edit"
      : isNewModal
        ? "new"
        : isSpaceManagerOpen
          ? "spaces"
          : isLunarModalOpen
            ? "lunar"
            : isQuickDashboardOpen
              ? "quick"
              : null
    const params = buildNotesUrlSearchParams(
      {
        view: activeView,
        layout: viewMode,
        onlyPinned: filterOnlyPinned,
        onlyTasks: filterOnlyTasks,
        taskScope,
        taskView,
        taskPriority: taskPriorityFilter,
        space: activeSpace,
        spaceView: activeSpaceView,
        tag: activeTag,
        date: activeDate,
        q: searchQuery,
        calendarYear,
        calendarMonth,
        day: calendarSelectedDate,
        att: attachmentFilter,
        preview: attachmentPreviewId,
        noteId: drawerOpen ? (drawerMemoId ?? drawerMemo?.id ?? null) : null,
        personId: activeView === "people" ? selectedPersonId : null,
        goalId: activeView === "goals" ? selectedGoalId : null,
        journalHorizon: activeView === "journal" ? journalHorizon : "day",
        journalPeriod: activeView === "journal" ? journalPeriodKey : null,
        dialog,
        editId,
        sidebarCollapsed: isSidebarCollapsed,
        moduleParams,
      },
      calendarNow,
    )
    const qs = params.toString()
    const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    const current = `${window.location.pathname}${window.location.search}`
    if (next === current) return
    if (historyMode === "push") {
      window.history.pushState(null, "", next)
    } else {
      window.history.replaceState(null, "", next)
    }
  }

  function setSpaceManagerOpen(open: boolean) {
    isSpaceManagerOpen = open
    syncUrl()
    if (!open) {
      maybeRunPendingAutoUpdate()
    }
  }

  function openLunarLookup(dateStr?: string | null) {
    const target = dateStr ?? calendarSelectedDate ?? activeDate ?? formatDateKey(new Date())
    lunarModalRef?.seedDate(target)
    isQuickDashboardOpen = false
    isLunarModalOpen = true
    syncUrl()
  }

  function closeLunarLookup() {
    isLunarModalOpen = false
    syncUrl()
    maybeRunPendingAutoUpdate()
  }

  function openQuickDashboard() {
    isLunarModalOpen = false
    isQuickDashboardOpen = true
    syncUrl()
  }

  function loadQuickDashboardData() {
    if (!hasLoadedRelationships) void fetchRelationships({ silent: true })
    if (!hasLoadedGoals) void fetchGoals({ silent: true })
  }

  function closeQuickDashboard() {
    isQuickDashboardOpen = false
    syncUrl()
    maybeRunPendingAutoUpdate()
  }

  function toggleQuickDashboard() {
    if (isQuickDashboardOpen) closeQuickDashboard()
    else openQuickDashboard()
  }

  function jumpToDateInCalendar(dateStr: string) {
    const parts = parseIsoDateParts(dateStr)
    if (!parts) return
    const needsFetch =
      activeView !== "calendar" ||
      calendarYear !== parts.year ||
      calendarMonth !== parts.month - 1
    isLunarModalOpen = false
    calendarYear = parts.year
    calendarMonth = parts.month - 1
    activeView = "calendar"
    calendarSelectedDate = dateStr
    syncUrl("push")
    if (needsFetch) {
      void fetchCalendarMemos()
    }
  }

  function createNoteForCalendarDate(dateStr: string, initialContent = "") {
    isLunarModalOpen = false
    openNewNoteModal({
      initialContent,
      taskDefaults: {
        taskEnabled: true,
        dueDate: dateStr,
        openMetaSection: "task",
      },
    })
  }

  const todayDateStr = $derived(formatDateKey(calendarNow))

  // Events of followed calendars for the "coming up" lists; empty while sync is off.
  let externalUpcoming = $state.raw<ProjectedScheduleOccurrence[]>([])
  $effect(() => {
    const today = todayDateStr
    let current = true
    void fetchUpcomingExternalOccurrences(today, addDaysIso(today, 14) ?? today).then((list) => {
      if (current) externalUpcoming = list
    })
    return () => {
      current = false
    }
  })

  const upcoming14DayOccurrences = $derived.by(() => {
    if (peopleList.length === 0 && scheduleItemsList.length === 0) return externalUpcoming
    const endStr = addDaysIso(todayDateStr, 14) ?? todayDateStr
    const own = projectScheduleOccurrences({
      items: scheduleItemsList,
      people: peopleList,
      startDateStr: todayDateStr,
      endDateStr: endStr,
    })
    return mergeOccurrences(own, externalUpcoming)
  })

  const upcoming7DayOccurrences = $derived.by(() => {
    const end7 = addDaysIso(todayDateStr, 7) ?? todayDateStr
    return upcoming14DayOccurrences.filter((o) => o.occurrenceDateStr <= end7)
  })

  const calendarScheduleOccurrences = $derived.by(() => {
    if (peopleList.length === 0 && scheduleItemsList.length === 0) return []
    const firstOfMonth = formatIsoDateParts(calendarYear, calendarMonth + 1, 1)
    const startStr = addDaysIso(firstOfMonth, -7) ?? firstOfMonth
    const endStr = addDaysIso(firstOfMonth, 42) ?? firstOfMonth
    return projectScheduleOccurrences({
      items: scheduleItemsList,
      people: peopleList,
      startDateStr: startStr,
      endDateStr: endStr,
    })
  })

  async function fetchRelationships(options: { silent?: boolean } = {}) {
    if (!options.silent) isLoadingRelationships = true
    try {
      const res = await fetch("/api/notes/people")
      if (!res.ok) return
      const data = (await res.json()) as {
        ok?: boolean
        people?: PersonSummaryDto[]
        scheduleItems?: ScheduleItemDto[]
      }
      if (data.ok) {
        peopleList = data.people ?? []
        scheduleItemsList = data.scheduleItems ?? []
        hasLoadedRelationships = true
      }
    } catch {
      // Non-fatal: keep existing cached state
    } finally {
      if (!options.silent) isLoadingRelationships = false
    }
  }

  function setSelectedPersonId(personId: string | null) {
    selectedPersonId = personId
    syncUrl("replace")
  }

  async function openPersonFromAnywhere(personId: string) {
    selectedPersonId = personId
    syncUrl("replace")
    if (!hasLoadedRelationships) {
      void fetchRelationships()
    }
  }

  function openScopedSearchForPerson(person: { id: string; name: string }) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("anh:open-command-panel", {
          detail: { scope: "all", person: { id: person.id, name: person.name } },
        }),
      )
    }
  }

  function handleJournalNavigate(nextHorizon: JournalHorizon, nextPeriodKey: string) {
    journalHorizon = nextHorizon
    journalPeriodKey = nextPeriodKey
    syncUrl("replace")
  }

  function openDiaryForDate(dateStr: string) {
    calendarSelectedDate = null
    activeView = "journal"
    journalHorizon = "day"
    journalPeriodKey = dateStr
    syncUrl("push")
    void journalViewRef?.navigateTo("day", dateStr, { skipParentNotify: true })
  }

  function openReflectionFromGoal(horizon: JournalHorizon, periodKey: string) {
    selectedGoalId = null
    activeView = "journal"
    journalHorizon = horizon
    journalPeriodKey = periodKey
    syncUrl("push")
    void journalViewRef?.navigateTo(horizon, periodKey, { skipParentNotify: true })
  }

  async function fetchGoals(options: { silent?: boolean } = {}) {
    if (!options.silent) isLoadingGoals = true
    try {
      const res = await fetch("/api/notes/goals")
      if (!res.ok) return
      const data = (await res.json()) as { ok?: boolean; goals?: GoalSummaryDto[] }
      if (data.ok) {
        goalsList = data.goals ?? []
        hasLoadedGoals = true
      }
    } catch {
      // Keep existing state
    } finally {
      if (!options.silent) isLoadingGoals = false
    }
  }

  async function fetchLifeWorkspace(options: { silent?: boolean } = {}) {
    if (!options.silent) isLoadingLife = true
    try {
      const res = await fetch("/api/notes/life")
      if (!res.ok) return
      const data = (await res.json()) as { ok?: boolean; workspace?: LifeCalendarWorkspace }
      if (data.ok && data.workspace) {
        lifeWorkspace = data.workspace
        hasLoadedLife = true
      }
    } catch {
      // Keep existing state
    } finally {
      if (!options.silent) isLoadingLife = false
    }
  }

  function openTimelineDateFromLife(dateStr: string) {
    activeView = "timeline"
    activeDate = dateStr
    syncUrl("push")
    void fetchMemos()
  }

  function setSelectedGoalId(goalId: string | null) {
    selectedGoalId = goalId
    syncUrl("replace")
  }

  async function openGoalFromAnywhere(goalId: string) {
    if (activeView === "journal" && journalViewRef?.hasUnsavedChanges()) {
      await journalViewRef.flushPendingSave()
      isJournalDirty = false
    }
    activeView = "goals"
    selectedGoalId = goalId
    syncUrl("push")
    if (!hasLoadedGoals) {
      void fetchGoals()
    } else {
      goalsViewRef?.syncSelectedGoal(goalId)
    }
  }

  function openCreateGoalModal(defaults?: {
    horizon?: GoalHorizon
    periodKey?: string
    pillar?: GoalPillar
  }) {
    goalModalRef?.openForCreate(defaults)
    isGoalModalOpen = true
  }

  function openEditGoalModal(goal: GoalSummaryDto) {
    goalModalRef?.openForEdit(goal)
    isGoalModalOpen = true
  }

  function handleGoalSaved(goal: GoalSummaryDto, isNew: boolean) {
    if (isNew) {
      goalsList = [goal, ...goalsList]
    } else {
      goalsList = goalsList.map((g) => (g.id === goal.id ? goal : g))
    }
  }

  function handleGoalUpdated(goal: GoalSummaryDto) {
    const exists = goalsList.some((g) => g.id === goal.id)
    goalsList = exists ? goalsList.map((g) => (g.id === goal.id ? goal : g)) : [goal, ...goalsList]
  }

  async function handleDeleteGoal(goal: GoalSummaryDto) {
    if (typeof window !== "undefined" && !window.confirm(`Delete goal "${goal.title}"?`)) {
      return
    }
    const originalIndex = goalsList.findIndex((g) => g.id === goal.id)
    const wasSelected = selectedGoalId === goal.id
    goalsList = goalsList.filter((g) => g.id !== goal.id)
    if (wasSelected) {
      setSelectedGoalId(null)
    }
    toast.success(`Deleted "${goal.title}"`)

    try {
      const res = await fetch(`/api/notes/goals/${goal.id}`, { method: "DELETE" })
      if (!res.ok) {
        throw new Error("Failed to delete goal")
      }
    } catch {
      if (!goalsList.some((g) => g.id === goal.id)) {
        const nextGoals = [...goalsList]
        const insertAt = originalIndex >= 0 && originalIndex <= nextGoals.length ? originalIndex : 0
        nextGoals.splice(insertAt, 0, goal)
        goalsList = nextGoals
      }
      if (wasSelected) {
        setSelectedGoalId(goal.id)
      }
      toast.error("Failed to delete goal")
    }
  }

  function createTaskForGoal(goal: GoalSummaryDto) {
    openNewNoteModal({
      initialContent: `- [ ]  ^${goal.slugKey}\n`,
      taskDefaults: {
        taskEnabled: true,
        openMetaSection: "task",
      },
    })
  }

  function openCreatePersonModal(prefillName = "") {
    personModalRef?.openForCreate(typeof prefillName === "string" ? prefillName : "")
    isPersonModalOpen = true
  }

  function openEditPersonModal(person: PersonSummaryDto) {
    personModalRef?.openForEdit(person)
    isPersonModalOpen = true
  }

  function openCreateScheduleModal(defaults?: {
    kind?: ScheduleItemKind
    dateStr?: string
    endDateStr?: string
    isAllDay?: boolean
    personIds?: string[]
  }) {
    scheduleModalRef?.openCreate(defaults)
    isScheduleModalOpen = true
  }

  function openEditScheduleModal(item: ScheduleItemDto) {
    scheduleModalRef?.openEdit(item)
    isScheduleModalOpen = true
  }

  function openScheduleOccurrence(occ: ProjectedScheduleOccurrence) {
    if (occ.source === "birthday" && occ.personId) {
      openPersonFromAnywhere(occ.personId)
      return
    }
    if (!occ.scheduleItemId) return
    const item = scheduleItemsList.find((i) => i.id === occ.scheduleItemId)
    if (item) {
      openEditScheduleModal(item)
    }
  }

  function handlePersonSaved(person: PersonSummaryDto, isNew: boolean) {
    if (isNew) {
      peopleList = [...peopleList, person].sort((a, b) => a.name.localeCompare(b.name))
    } else {
      peopleList = peopleList
        .map((p) => (p.id === person.id ? person : p))
        .sort((a, b) => a.name.localeCompare(b.name))
    }
  }

  async function handleTouchPersonContact(person: PersonSummaryDto) {
    const previousPerson = peopleList.find((p) => p.id === person.id) ?? person
    const optimisticPerson: PersonSummaryDto = {
      ...previousPerson,
      lastContactedAt: new Date().toISOString(),
    }
    peopleList = peopleList.map((p) => (p.id === person.id ? optimisticPerson : p))
    toast.success(`Logged catch-up with ${person.name}`)

    try {
      const res = await fetch(`/api/notes/people/${person.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "touch_contact" }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        person?: PersonSummaryDto
      } | null
      if (!res.ok || !data?.ok || !data.person) {
        throw new Error("Failed to update contact")
      }
      peopleList = peopleList.map((p) => (p.id === person.id ? data.person! : p))
    } catch {
      peopleList = peopleList.map((p) => (p.id === person.id ? previousPerson : p))
      toast.error("Failed to update contact")
    }
  }

  async function handleDeletePerson(person: PersonSummaryDto) {
    if (typeof window !== "undefined" && !window.confirm(`Delete contact "${person.name}"?`)) {
      return
    }
    const wasSelected = selectedPersonId === person.id
    peopleList = peopleList.filter((p) => p.id !== person.id)
    if (wasSelected) {
      setSelectedPersonId(null)
    }
    toast.success(`Deleted ${person.name}`)

    try {
      const res = await fetch(`/api/notes/people/${person.id}`, { method: "DELETE" })
      if (!res.ok) {
        throw new Error("Failed to delete contact")
      }
    } catch {
      if (!peopleList.some((p) => p.id === person.id)) {
        peopleList = [...peopleList, person].sort((a, b) => a.name.localeCompare(b.name))
      }
      if (wasSelected) {
        setSelectedPersonId(person.id)
      }
      toast.error("Failed to delete contact")
    }
  }

  function handleScheduleSaved(item: ScheduleItemDto, isNew: boolean) {
    if (isNew) {
      scheduleItemsList = [...scheduleItemsList, item]
    } else {
      scheduleItemsList = scheduleItemsList.map((existing) =>
        existing.id === item.id ? item : existing,
      )
    }
    // Refresh relationships silently so auto-touched lastContactedAt stays fresh
    if (item.kind === "mr" && item.mrStatus === "done") {
      void fetchRelationships({ silent: true })
    }
    if (item.outcomeMemoId) {
      void fetchMemos({ silent: true })
    }
  }

  function handleScheduleDeleted(itemId: string) {
    scheduleItemsList = scheduleItemsList.filter((item) => item.id !== itemId)
  }

  async function handleQuickMarkMrDone(item: ScheduleItemDto) {
    const previousItem = scheduleItemsList.find((existing) => existing.id === item.id) ?? item
    const optimisticItem: ScheduleItemDto = { ...previousItem, mrStatus: "done" }
    scheduleItemsList = scheduleItemsList.map((existing) =>
      existing.id === item.id ? optimisticItem : existing,
    )
    toast.success(`Marked "${item.title}" done`)

    try {
      const res = await fetch(`/api/notes/schedule/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mrStatus: "done" }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        item?: ScheduleItemDto
      } | null
      if (!res.ok || !data?.ok || !data.item) {
        throw new Error("Failed to update MR status")
      }
      handleScheduleSaved(data.item, false)
    } catch {
      scheduleItemsList = scheduleItemsList.map((existing) =>
        existing.id === item.id ? previousItem : existing,
      )
      toast.error("Failed to update MR status")
    }
  }

  function setAttachmentFilter(filter: AttachmentFilter) {
    attachmentFilter = filter
    isMobileSidebarOpen = false
    syncUrl()
  }

  function setCalendarSelectedDate(dateStr: string | null) {
    calendarSelectedDate = dateStr
    syncUrl()
  }

  function setAttachmentPreviewId(previewId: string | null) {
    attachmentPreviewId = previewId
    syncUrl()
  }

  function toggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth <= 899) {
      isMobileSidebarOpen = !isMobileSidebarOpen
    } else {
      isSidebarCollapsed = !isSidebarCollapsed
      try {
        localStorage.setItem("notes_sidebar_collapsed", String(isSidebarCollapsed))
      } catch {}
      syncUrl()
    }
  }

  // Active link context menu (mobile tap on note links) and desktop hovercard
  let activeLinkMenu = $state<LinkContextTarget | null>(null)
  let timelineHoverTarget = $state<LinkHoverTarget | null>(null)

  const timelineHoverController = createLinkHoverController({
    isDisabled: () =>
      isNoteModalOpen ||
      isSpaceManagerOpen ||
      isLunarModalOpen ||
      isQuickDashboardOpen ||
      isPersonModalOpen ||
      isScheduleModalOpen ||
      isGoalModalOpen ||
      drawerOpen ||
      isPinnedSheetOpen ||
      Boolean(activeLinkMenu) ||
      lightboxOpenIndex !== null,
    onChange: (target) => {
      timelineHoverTarget = target
    },
  })

  // Image Lightbox viewer state (shared across grid, calendar modal, attachments, and detail drawer)
  let lightboxImages = $state.raw<LightboxImage[]>([])
  let lightboxOpenIndex = $state<number | null>(null)

  function openAttachmentLightbox(images: LightboxImage[], index: number) {
    closeCardContextMenu()
    lightboxImages = images
    lightboxOpenIndex = index
  }

  function isMobileLinkMenuMode(): boolean {
    if (typeof window === "undefined") return false
    return window.matchMedia(MOBILE_LINK_MENU_MEDIA_QUERY).matches
  }

  function openLinkContextMenu(e: MouseEvent, linkEl: HTMLAnchorElement) {
    closeCardContextMenu()
    timelineHoverController.dismiss()
    activeLinkMenu = buildLinkContextTarget(e, linkEl)
  }

  function closeLinkContextMenu() {
    activeLinkMenu = null
  }

  // Active card for mobile tap-to-show floating action menu
  let activeCardMenuId = $state<string | null>(null)
  let cardMenuPos = $state<{
    top: number | null
    bottom: number | null
    right: number
    maxHeight: number
  } | null>(null)

  const activeContextMemo = $derived(
    activeCardMenuId ? (memos.find((m) => m.id === activeCardMenuId) ?? null) : null
  )

  function closeCardContextMenu() {
    activeCardMenuId = null
    cardMenuPos = null
  }

  function runContextMenuAction(action: (memo: MemoItem) => void) {
    // Snapshot before closeCardContextMenu() clears activeCardMenuId (reactive {@const} would evaluate to null).
    const memo = activeContextMemo
    closeCardContextMenu()
    if (memo) action(memo)
  }

  function openCardContextMenu(e: MouseEvent, id: string) {
    e.stopPropagation()
    if (activeCardMenuId === id) {
      closeCardContextMenu()
      return
    }
    const btn = e.currentTarget as HTMLElement | null
    const rect = btn?.getBoundingClientRect()
    if (!rect) {
      activeCardMenuId = id
      cardMenuPos = { top: 72, bottom: null, right: 12, maxHeight: 380 }
      return
    }
    const approxMenuHeight = 320
    const spaceBelow = window.innerHeight - rect.bottom
    const openAbove = spaceBelow < approxMenuHeight && rect.top > spaceBelow
    const right = Math.max(12, Math.round(window.innerWidth - rect.right))
    if (openAbove) {
      cardMenuPos = {
        top: null,
        bottom: Math.round(window.innerHeight - rect.top + 6),
        right,
        maxHeight: Math.max(180, Math.round(rect.top - 16)),
      }
    } else {
      cardMenuPos = {
        top: Math.min(window.innerHeight - 16, Math.round(rect.bottom + 6)),
        bottom: null,
        right,
        maxHeight: Math.max(180, Math.round(window.innerHeight - (rect.bottom + 16))),
      }
    }
    activeCardMenuId = id
  }

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;")
  }

  function handleCardClick(e: MouseEvent, id: string) {
    const target = e.target as HTMLElement
    if (
      window.matchMedia("(max-width: 679px)").matches ||
      target.closest(
        "button, a, input, textarea, select, summary, pre, .memo-menu, .copy-code-btn, .code-block-wrapper",
      )
    ) {
      return
    }
    const selection = window.getSelection()?.toString().trim()
    if (selection) return
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      void openNoteRightDrawer(id)
      return
    }
    activeCardMenuId = activeCardMenuId === id ? null : id
  }

  const RECYCLE_BIN_TOAST_ID = "note-moved-to-recycle-bin"

  function openRecycleBinFromToast() {
    toast.dismiss(RECYCLE_BIN_TOAST_ID)
    void switchPrimaryView("trash")
  }

  function handleWindowClick(e: MouseEvent) {
    const target = e.target as HTMLElement

    const recycleToast = target.closest<HTMLElement>("[data-sonner-toast].toast-open-recycle")
    if (
      recycleToast &&
      !target.closest("[data-close-button]") &&
      recycleToast.getAttribute("data-swiping") !== "true" &&
      recycleToast.getAttribute("data-swiped") !== "true"
    ) {
      openRecycleBinFromToast()
      return
    }

    // Handle code block copy button clicks
    const copyBtn = target.closest<HTMLButtonElement>(".copy-code-btn")
    if (copyBtn) {
      e.stopPropagation()
      e.preventDefault()
      const codeWrapper = copyBtn.closest(".code-block-wrapper")
      const codeEl = codeWrapper?.querySelector("code")
      const textToCopy = codeEl?.textContent || ""
      if (textToCopy) {
        navigator.clipboard
          .writeText(textToCopy)
          .then(() => {
            copyBtn.classList.add("copied")
            const textSpan = copyBtn.querySelector(".copy-text")
            if (textSpan) textSpan.textContent = "Copied!"
            setTimeout(() => {
              copyBtn.classList.remove("copied")
              if (textSpan) textSpan.textContent = "Copy"
            }, 2000)
          })
          .catch(() => {
            toast.error("Failed to copy code")
          })
      }
      return
    }

    if (!target.closest(".memo-card, .card-context-menu")) {
      closeCardContextMenu()
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (lightboxOpenIndex !== null) {
      return
    }

    if (e.key === "Enter" || e.key === " ") {
      const focused = document.activeElement
      if (
        focused instanceof HTMLElement &&
        focused.matches("[data-sonner-toast].toast-open-recycle")
      ) {
        e.preventDefault()
        openRecycleBinFromToast()
        return
      }
    }

    // 1. Ctrl+F / Cmd+F: Focus search input
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault()
      searchInputEl?.focus()
      searchInputEl?.select()
      return
    }

    // 2. Slash (/): Focus search input when not typing in an input/textarea and no modal open
    if (
      e.key === "/" &&
      !isNoteModalOpen &&
      !isSpaceManagerOpen &&
      !isLunarModalOpen &&
      !isQuickDashboardOpen &&
      !isPersonModalOpen &&
      !isScheduleModalOpen &&
      !isGoalModalOpen &&
      !calendarSelectedDate &&
      !drawerOpen &&
      !isPinnedSheetOpen
    ) {
      const activeEl = document.activeElement
      const isInput =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.getAttribute("contenteditable") === "true")
      if (!isInput) {
        e.preventDefault()
        searchInputEl?.focus()
        searchInputEl?.select()
        return
      }
    }

    // 3. Ctrl+B / Cmd+B: Toggle Sidebar collapse/expand
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault()
      toggleSidebar()
      return
    }

    // 3b. Alt+L: Toggle Vietnamese Lunar Calendar & Converter modal
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "l") {
      e.preventDefault()
      if (isGoalModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        isGoalModalOpen = false
        return
      }
      if (isScheduleModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        isScheduleModalOpen = false
        return
      }
      if (isPersonModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        isPersonModalOpen = false
        return
      }
      if (isLunarModalOpen) {
        closeLunarLookup()
      } else {
        openLunarLookup()
      }
      return
    }

    // 3c. Shortcut "q" / "Q": Toggle Quick dashboard when not typing and no blocking modal
    if (
      (e.key === "q" || e.key === "Q") &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isNoteModalOpen &&
      !isSpaceManagerOpen &&
      !isLunarModalOpen &&
      !isPersonModalOpen &&
      !isScheduleModalOpen &&
      !isGoalModalOpen &&
      !calendarSelectedDate &&
      !drawerOpen &&
      !isPinnedSheetOpen
    ) {
      const activeEl = document.activeElement
      const isInput =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.getAttribute("contenteditable") === "true")
      if (!isInput) {
        e.preventDefault()
        toggleQuickDashboard()
        return
      }
    }

    // 4. Shortcut "n" / "N": Create new note (or from clipboard with Shift+N) when not typing in an input/textarea and no modal open
    if (
      (e.key === "n" || e.key === "N") &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isNoteModalOpen &&
      !isSpaceManagerOpen &&
      !isLunarModalOpen &&
      !isQuickDashboardOpen &&
      !isPersonModalOpen &&
      !isScheduleModalOpen &&
      !isGoalModalOpen &&
      !calendarSelectedDate &&
      !drawerOpen &&
      !isPinnedSheetOpen
    ) {
      const activeEl = document.activeElement
      const isInput =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.getAttribute("contenteditable") === "true")
      if (!isInput) {
        e.preventDefault()
        if (e.shiftKey) {
          void createNoteFromClipboard("modal")
        } else {
          openHeaderNewNoteModal()
        }
        return
      }
    }

    // 5. Ctrl+Enter / Cmd+Enter: Save note if modal is open
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && isNoteModalOpen) {
      e.preventDefault()
      handleModalSave()
      return
    }

    // 6. Escape: Close topmost modal or context menu if open; blur search if focused
    if (e.key === "Escape") {
      if (knowledgePickerOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        knowledgePickerOpen = false
        return
      }
      if (activeLinkMenu) {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeLinkContextMenu()
        return
      }
      if (activeCardMenuId) {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeCardContextMenu()
        return
      }
      if (isNoteModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeNoteModal()
        return
      }
      if (isGoalModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        isGoalModalOpen = false
        return
      }
      if (isScheduleModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        isScheduleModalOpen = false
        return
      }
      if (isPersonModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        isPersonModalOpen = false
        return
      }
      if (isLunarModalOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeLunarLookup()
        return
      }
      if (isQuickDashboardOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeQuickDashboard()
        return
      }
      if (isSpaceManagerOpen) {
        e.preventDefault()
        e.stopImmediatePropagation()
        setSpaceManagerOpen(false)
        return
      }
      if (document.activeElement === searchInputEl) {
        if (searchQuery) {
          searchQuery = ""
          applyFilterChange()
        } else {
          searchInputEl?.blur()
        }
      }
    }
  }

  // PWA Install & Update Prompt
  const currentRelease = getReleaseInfo()
  let deferredPrompt = $state<any>(null)
  let canInstall = $state(false)
  let swRegistration = $state<ServiceWorkerRegistration | null>(null)
  let waitingWorker = $state<ServiceWorker | null>(null)
  let remoteRelease = $state<ReleaseSnapshot | null>(null)
  let isUpdatingApp = $state(false)
  let isCheckingUpdates = $state(false)
  let isRefreshingData = $state(false)
  const hasAppUpdate = $derived(Boolean(waitingWorker || remoteRelease))
  const updateBadgeLabel = $derived(formatUpdateLabel(remoteRelease))

  let reloadOnControllerChange = false
  let pendingAutoUpdate = false
  let lastNotifiedUpdateKey: string | null = null
  let lastUpdateCheckAt = 0
  let lastAutoRefreshAt = 0
  const AUTO_REFRESH_COOLDOWN_MS = 30_000
  let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null
  let activeUpdateCheck: Promise<void> | null = null
  let updateFallbackTimer: ReturnType<typeof setTimeout> | null = null

  // Client-side Shiki code highlighting cache trigger
  let codeHighlightRevision = $state(0)
  let highlightRefreshQueued = false
  function triggerCodeHighlightRefresh() {
    if (highlightRefreshQueued) return
    highlightRefreshQueued = true
    queueMicrotask(() => {
      highlightRefreshQueued = false
      codeHighlightRevision += 1
    })
  }

  // Custom Marked parser for memos with GFM, task checklists, and hashtags
  let pendingTaskAriaLabel = "Task item"
  const memoMarked = new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      listitem(this: Renderer, item: Tokens.ListItem) {
        pendingTaskAriaLabel = item.task ? extractTaskAriaLabel(item.text) : "Task item"
        try {
          const html = Renderer.prototype.listitem.call(this, item)
          if (!item.task) return html
          const handleLabel = escapeHtml(`Reorder ${pendingTaskAriaLabel}`)
          const handleHtml = `<button type="button" class="task-drag-handle" aria-label="${handleLabel}" aria-pressed="false" title="Drag to reorder"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.25"/><circle cx="10.5" cy="3.5" r="1.25"/><circle cx="5.5" cy="8" r="1.25"/><circle cx="10.5" cy="8" r="1.25"/><circle cx="5.5" cy="12.5" r="1.25"/><circle cx="10.5" cy="12.5" r="1.25"/></svg></button>`
          const nestedListIdx = html.search(/<(?:ul|ol)\b/i)
          if (nestedListIdx !== -1) {
            return `${html.slice(0, nestedListIdx)}${handleHtml}${html.slice(nestedListIdx)}`
          }
          const closingLiIdx = html.lastIndexOf("</li>")
          if (closingLiIdx !== -1) {
            return `${html.slice(0, closingLiIdx)}${handleHtml}${html.slice(closingLiIdx)}`
          }
          return html
        } finally {
          pendingTaskAriaLabel = "Task item"
        }
      },
      checkbox({ checked }) {
        const label = escapeHtml(pendingTaskAriaLabel)
        return `<input type="checkbox" class="task-checkbox" ${checked ? "checked" : ""} aria-label="${label}" />`
      },
      link({ href, title, text }) {
        const titleAttr = title ? ` title="${title}"` : ""
        return `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer" class="memo-link">${text}</a>`
      },
      image(this: Renderer, token: Tokens.Image) {
        const html = Renderer.prototype.image.call(this, token)
        if (!html.startsWith("<img ")) return html
        return html.replace("<img ", '<img loading="lazy" decoding="async" ')
      },
      code({ text, lang, escaped }: { text: string; lang?: string; escaped?: boolean }) {
        const normalizedLang = normalizeCodeLang(lang)
        if (isMermaidLang(normalizedLang)) return renderMermaidBlock(text)
        const cleanLang = lang ? escapeHtml(normalizedLang || lang.trim()) : ""
        const langLabel = cleanLang ? `<span class="code-lang">${cleanLang}</span>` : ""
        const copyBtnHtml = `<button type="button" class="copy-code-btn" aria-label="Copy code" title="Copy code to clipboard"><svg class="copy-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span class="copy-text">Copy</span></button>`
        if (shouldHighlightLang(normalizedLang)) {
          const highlighted = getCachedHighlightedCode(text, normalizedLang)
          if (highlighted) {
            return `<div class="code-block-wrapper"><div class="code-header">${langLabel}${copyBtnHtml}</div>${highlighted}</div>`
          }
          scheduleCodeHighlight(text, normalizedLang, triggerCodeHighlightRefresh)
        }
        const codeContent = escaped ? text : escapeHtml(text)
        return `<div class="code-block-wrapper"><div class="code-header">${langLabel}${copyBtnHtml}</div><pre><code${cleanLang ? ` class="language-${cleanLang}"` : ""}>${codeContent}</code></pre></div>`
      },
    },
  })

  // Hashtag inline token extension so it never conflicts with code blocks, links, or headings
  memoMarked.use({
    hooks: renderLimitHooks,
    extensions: [
      {
        name: "hashtag",
        level: "inline",
        start(src) {
          return src.indexOf("#")
        },
        tokenizer(src) {
          const rule = /^(?:^|(\s))#([\p{L}\p{N}_/-]+)/u
          const match = rule.exec(src)
          if (match) {
            return {
              type: "hashtag",
              raw: match[0],
              tag: match[2],
              prefix: match[1] || "",
            }
          }
        },
        renderer(token) {
          return `${token.prefix}<button type="button" class="inline-tag-pill" data-tag="${token.tag}" aria-label="Filter by tag #${token.tag}">#${token.tag}</button>`
        },
      },
    ],
  })

  // Quick Navigation Filters
  let filterOnlyPinned = $state(initialUrlState.onlyPinned)
  let filterOnlyTasks = $state(initialUrlState.onlyTasks)

  // Date counts mapping (always reflects full stats.heatmap across all notes)
  const memoCountByDate = $derived(stats.heatmap)

  // Calendar Navigation State
  let calendarYear = $state(initialUrlState.monthYear ?? calendarNow.getFullYear())
  let calendarMonth = $state(initialUrlState.monthZero ?? calendarNow.getMonth()) // 0 = Jan, 11 = Dec

  const calendarMonthLabel = $derived.by(() => {
    return new Date(calendarYear, calendarMonth, 1).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    })
  })

  function prevMonth() {
    if (calendarMonth === 0) {
      calendarMonth = 11
      calendarYear -= 1
    } else {
      calendarMonth -= 1
    }
    syncUrl()
    if (activeView === "calendar") void fetchCalendarMemos()
  }

  function nextMonth() {
    if (calendarMonth === 11) {
      calendarMonth = 0
      calendarYear += 1
    } else {
      calendarMonth += 1
    }
    syncUrl()
    if (activeView === "calendar") void fetchCalendarMemos()
  }

  function goToToday() {
    calendarYear = calendarNow.getFullYear()
    calendarMonth = calendarNow.getMonth()
    syncUrl()
    if (activeView === "calendar") void fetchCalendarMemos()
  }

  function getHeatLevel(count: number): number {
    if (count <= 0) return 0
    if (count === 1) return 1
    if (count <= 3) return 2
    if (count <= 6) return 3
    return 4
  }

  interface CalendarDay {
    day: number
    dateStr: string
    isCurrentMonth: boolean
    isToday: boolean
    count: number
    lunarTitle: string
  }

  const calendarDays = $derived.by(() => {
    const todayStr = `${calendarNow.getFullYear()}-${String(calendarNow.getMonth() + 1).padStart(2, "0")}-${String(calendarNow.getDate()).padStart(2, "0")}`
    const counts = memoCountByDate

    const firstDayOfWeek = new Date(calendarYear, calendarMonth, 1).getDay()
    const daysInCurrentMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate()
    const daysInPrevMonth = new Date(calendarYear, calendarMonth, 0).getDate()

    const days: CalendarDay[] = []

    const makeSidebarDay = (y: number, mZero: number, d: number, isCurrentMonth: boolean): CalendarDay => {
      const dateStr = `${y}-${String(mZero + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      const lunar = formatCompactLunarCell(solarToLunar(y, mZero + 1, d), d === 1)
      return {
        day: d,
        dateStr,
        isCurrentMonth,
        isToday: dateStr === todayStr,
        count: counts[dateStr] || 0,
        lunarTitle: lunar.shortTitle,
      }
    }

    // Previous month padding
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i
      const prevMonthIdx = calendarMonth === 0 ? 11 : calendarMonth - 1
      const prevYear = calendarMonth === 0 ? calendarYear - 1 : calendarYear
      days.push(makeSidebarDay(prevYear, prevMonthIdx, d, false))
    }

    // Current month days
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      days.push(makeSidebarDay(calendarYear, calendarMonth, d, true))
    }

    // Next month padding to fill rows
    const remaining = (7 - (days.length % 7)) % 7
    for (let d = 1; d <= remaining; d++) {
      const nextMonthIdx = calendarMonth === 11 ? 0 : calendarMonth + 1
      const nextYear = calendarMonth === 11 ? calendarYear + 1 : calendarYear
      days.push(makeSidebarDay(nextYear, nextMonthIdx, d, false))
    }

    return days
  })

  // Safe keyword search highlighter (matches outside HTML tags)
  function highlightSearchText(html: string, query: string): string {
    if (!query.trim()) return html
    const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const regex = new RegExp(`(?![^<]*>)(${escaped})`, "gi")
    return html.replace(regex, `<mark class="search-highlight">$1</mark>`)
  }

  function renderMemoHtml(content: string): string {
    void codeHighlightRevision
    void knowledgeRefRevision
    if (!content) return ""
    try {
      const { cleanedMarkdown, detailsList } = parseAndStripLinkDetails(content)
      if (!cleanedMarkdown.trim()) return ""
      const normalized = mapLegacyEmbedTags(cleanedMarkdown)
      const prepared = prepareMarkdown(normalized, {
        features: { embeds: true },
        embedProviders: SITE_EMBED_PROVIDERS,
      })
      const substituted = substituteKnowledgeRefPlaceholders(prepared.markdown, (ref) => {
        const cached = getCachedKnowledgeRef(ref.targetType, ref.targetId, locale)
        if (cached) {
          return buildKnowledgeRefHtml(cached, ref.label)
        }
        scheduleKnowledgeRefResolve(
          ref.targetType,
          ref.targetId,
          locale,
          triggerKnowledgeRefRefresh,
        )
        return buildPendingKnowledgeRefHtml(ref)
      })
      const personSub = substitutePersonMentionPlaceholders(substituted.markdown)
      let html = memoMarked.parse(escapeImageSizePipes(personSub.markdown)) as string
      html = restoreKnowledgeRefPlaceholders(html, substituted.tokens)
      if (searchQuery.trim()) {
        html = highlightSearchText(html, searchQuery.trim())
      }
      html = finishHtml(html, prepared)
      html = restorePersonMentionPlaceholders(html, personSub.tokens)
      html = enrichUnlinkedPersonMentionsHtml(html)
      // Always last: notes hold captured text (pages, mail), so nothing may follow the sanitizer.
      return sanitizeMemoHtml(applyImageSizesToHtml(enrichRenderedLinksHtml(html, detailsList)))
    } catch {
      return escapeHtml(content)
    }
  }

  let includeContactNotes = $state(false)

  const hasActiveFilters = $derived(
    Boolean(
      filterOnlyPinned ||
        filterOnlyTasks ||
        includeContactNotes ||
        activeTag ||
        activeSpace ||
        activeDate ||
        searchQuery.trim(),
    ),
  )

  function getActiveFilterOptions() {
    return {
      onlyPinned: filterOnlyPinned,
      onlyTasks: filterOnlyTasks,
      includeContactNotes,
      tag: activeTag,
      space: activeSpace,
      lockedSpaces,
      date: activeDate,
      searchQuery,
    }
  }

  function getTimelineFilterOptions() {
    return {
      ...getActiveFilterOptions(),
      excludeCompleted: true,
    }
  }

  function applyFilterChange(options: { historyMode?: "replace" | "push"; skipUrlSync?: boolean } = {}) {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer)
      searchDebounceTimer = null
    }
    if (!options.skipUrlSync) {
      syncUrl(options.historyMode ?? "replace")
    }
    if (activeView === "calendar") {
      void fetchCalendarMemos()
    } else if (activeView === "tasks") {
      void fetchTasksMemos()
    } else if (activeView === "attachments") {
      void fetchAttachments()
    } else if (activeView === "trash") {
      void fetchTrashMemos()
    } else if (activeView === "timeline") {
      void fetchMemos({ resetPagination: true, filtering: true })
    }
  }

  function handleSearchInput() {
    syncUrl("replace")
    if (activeView === "attachments") return
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer)
    }
    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null
      if (activeView === "calendar") {
        void fetchCalendarMemos()
      } else if (activeView === "tasks") {
        void fetchTasksMemos()
      } else if (activeView === "trash") {
        void fetchTrashMemos()
      } else if (activeView === "timeline") {
        void fetchMemos({ resetPagination: true, filtering: true })
      }
    }, 220)
  }

  function clearAllFilters() {
    filterOnlyPinned = false
    filterOnlyTasks = false
    activeTag = null
    activeSpace = null
    activeDate = null
    searchQuery = ""
    applyFilterChange()
  }

  // Filtered memos derived (always kept in pinned-first, newest-first order)
  const filteredMemos = $derived.by(() => {
    const base = filterAndSortMemos(memos, getTimelineFilterOptions())
    if (!activeSpace || activeView !== "timeline") return base
    const saved = spaceViews.find((view) => view.id === activeSpaceView)
    if (!saved) return base
    return applySpaceView(base, saved, todayKeyInNotesZone())
  })
  const activeSpaceViews = $derived(
    activeSpace ? spaceViews.filter((view) => view.space === activeSpace) : [],
  )
  const activeSpaceLayout = $derived.by(() => {
    if (!activeSpace || activeView !== "timeline") return null
    const saved = activeSpaceViews.find((view) => view.id === activeSpaceView) ?? null
    return resolveSpaceViewLayout(activeSpaceView, saved, newSpaceViewLayout)
  })
  const showSpaceCollection = $derived(Boolean(activeSpaceLayout && activeSpaceLayout !== "grid"))
  let isPinnedSheetOpen = $state(false)
  const mobilePinnedPartition = $derived.by(() =>
    partitionMobilePinnedMemos({
      memos: filteredMemos,
      windowWidth,
      onlyPinned: filterOnlyPinned,
      searchQuery,
    }),
  )
  const hasMoreMemos = $derived(
    !isLoading && !isFiltering && !hasExhaustedMore && filteredMemos.length < filteredTotal,
  )
  const hasMorePinnedOnServer = $derived(
    hasMoreMemos && Boolean(filteredMemos[filteredMemos.length - 1]?.isPinned),
  )

  const LOAD_MORE_ROOT_MARGIN_PX = 500
  let scrollLoadCheckRaf: number | null = null

  function isLoadMoreSentinelNearViewport(): boolean {
    if (activeView !== "timeline" || !feedScrollEl || !loadMoreSentinelEl) return false
    if (isFiltering || isLoading || isLoadingMore || loadMoreError || !hasMoreMemos) return false
    const rootRect = feedScrollEl.getBoundingClientRect()
    const sentinelRect = loadMoreSentinelEl.getBoundingClientRect()
    if (rootRect.height <= 0) return false
    return sentinelRect.top <= rootRect.bottom + LOAD_MORE_ROOT_MARGIN_PX
  }

  function scheduleLoadMoreCheck() {
    if (scrollLoadCheckRaf !== null || typeof requestAnimationFrame === "undefined") return
    scrollLoadCheckRaf = requestAnimationFrame(() => {
      scrollLoadCheckRaf = null
      if (isLoadMoreSentinelNearViewport()) {
        void loadMoreMemos()
      }
    })
  }

  $effect(() => {
    void mobilePinnedPartition.feedMemos.length
    if (activeView !== "timeline" || !feedScrollEl || !loadMoreSentinelEl || !hasMoreMemos) return
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            void loadMoreMemos()
          }
        },
        { root: feedScrollEl, rootMargin: `${LOAD_MORE_ROOT_MARGIN_PX}px 0px` },
      )
      observer.observe(loadMoreSentinelEl)
      scheduleLoadMoreCheck()
      return () => observer.disconnect()
    }
    scheduleLoadMoreCheck()
  })

  // Derived Column Count & Left-to-Right Fluid Masonry Data
  let columnCount = $derived.by(() => {
    if (viewMode === "single") return 1
    if (viewMode === "2-col") return windowWidth < 680 ? 1 : 2
    if (viewMode === "3-col") {
      if (windowWidth < 680) return 1
      if (windowWidth < 1050) return 2
      return 3
    }
    // "auto" dynamic masonry
    if (windowWidth < 680) return 1
    if (windowWidth < 1050) return 2
    if (windowWidth < 1440) return 3
    return 4
  })

  function applyUrlStateFromSearch(search: string) {
    const next = parseNotesUrlState(search)
    const nextMonthYear = next.monthYear ?? calendarNow.getFullYear()
    const nextMonthZero = next.monthZero ?? calendarNow.getMonth()
    const viewChanged = activeView !== next.view
    const monthChanged = calendarYear !== nextMonthYear || calendarMonth !== nextMonthZero
    const filtersChanged =
      filterOnlyPinned !== next.onlyPinned ||
      filterOnlyTasks !== next.onlyTasks ||
      activeSpace !== next.space ||
      activeTag !== next.tag ||
      activeDate !== next.date ||
      searchQuery !== next.q

    activeView = next.view
    if (next.layout) {
      viewMode = next.layout
    } else {
      try {
        const savedView = localStorage.getItem("notes_view_mode") as ViewMode | null
        viewMode =
          savedView && ["single", "2-col", "3-col", "auto"].includes(savedView)
            ? savedView
            : "auto"
      } catch {
        viewMode = "auto"
      }
    }

    filterOnlyPinned = next.onlyPinned
    filterOnlyTasks = next.onlyTasks
    taskScope = next.taskScope
    taskView = next.taskView
    taskPriorityFilter = next.taskPriority
    activeSpace = next.space
    activeSpaceView = next.spaceView || BUILTIN_SPACE_VIEW_GRID
    activeTag = next.tag
    activeDate = next.date
    searchQuery = next.q
    calendarYear = nextMonthYear
    calendarMonth = nextMonthZero
    calendarSelectedDate = next.day
    attachmentFilter = next.att
    attachmentPreviewId = next.preview
    isSpaceManagerOpen = next.dialog === "spaces"
    isLunarModalOpen = next.dialog === "lunar"
    isQuickDashboardOpen = next.dialog === "quick"
    selectedPersonId = next.personId
    selectedGoalId = next.goalId
    if (!moduleParamsEqual(moduleParams, next.moduleParams)) {
      moduleParams = next.moduleParams
    }
    if (next.view === "people") {
      peopleViewRef?.syncSelectedPerson(next.personId)
    }
    if (next.view === "goals") {
      goalsViewRef?.syncSelectedGoal(next.goalId)
    }
    if (next.view === "journal") {
      const nextHorizon = next.journalHorizon
      const nextPeriod =
        next.journalPeriod ??
        periodKeyForDate(nextHorizon, formatDateKey(calendarNow)) ??
        formatDateKey(calendarNow)
      journalHorizon = nextHorizon
      journalPeriodKey = nextPeriod
      void journalViewRef?.navigateTo(nextHorizon, nextPeriod, { skipParentNotify: true })
    }

    if (next.sidebarCollapsed !== null) {
      isSidebarCollapsed = next.sidebarCollapsed
    }

    if (next.noteId) {
      if (!drawerOpen || drawerMemoId !== next.noteId) {
        void openNoteRightDrawer(next.noteId, { skipUrlSync: true })
      }
    } else if (drawerOpen) {
      closeNoteRightDrawer({ skipUrlSync: true })
    }

    if (next.dialog === "edit" && next.editId) {
      if (!isNoteModalOpen || modalMode !== "edit" || modalMemoId !== next.editId) {
        void openEditModalById(next.editId)
      }
    } else if (next.dialog === "new") {
      if (!isNoteModalOpen || modalMode !== "create") {
        openNewNoteModal({ skipUrlSync: true })
      }
    } else if (isNoteModalOpen) {
      closeNoteModal({ skipUrlSync: true })
    }

    if (viewChanged || filtersChanged || (next.view === "calendar" && monthChanged)) {
      if (next.view === "calendar") {
        void fetchCalendarMemos()
      } else if (next.view === "tasks") {
        void fetchTasksMemos()
      } else if (next.view === "attachments") {
        void fetchAttachments()
      } else if (isNotesModuleView(next.view)) {
        // Module views load their own data.
      } else {
        void fetchMemos({ resetPagination: true, filtering: true })
      }
    }
  }

    onMount(() => {
    if (isShell) {
      shellBooting = true
      setTimeout(() => (shellBooting = false), 10_000)
      // The cached page knows neither the address nor any note yet.
      applyUrlStateFromSearch(window.location.search)
      void loadViewData(activeView)
    }
    void loadInboxCount()
    window.addEventListener(INBOX_COUNT_EVENT, handleInboxCount)
    notifyWorkerReady()
    if (!hasLoadedRelationships) {
      void fetchRelationships({ silent: true })
    }
    void loadNoteTemplates()
    void loadSpaceViews()
    // Window width tracking
    windowWidth = window.innerWidth
    const handleResize = () => {
      windowWidth = window.innerWidth
    }
    window.addEventListener("resize", handleResize)

    const handlePopState = () => {
      applyUrlStateFromSearch(window.location.search)
    }
    window.addEventListener("popstate", handlePopState)

    // Layout view fallback from localStorage only when URL did not specify one
    let appliedLocalStorageFallback = false
    if (!initialUrlState.layout) {
      try {
        const savedView = localStorage.getItem("notes_view_mode") as ViewMode | null
        if (savedView && ["single", "2-col", "3-col", "auto"].includes(savedView)) {
          viewMode = savedView
          if (savedView !== "auto") appliedLocalStorageFallback = true
        }
      } catch {}
    }

    // Sidebar collapse fallback from localStorage only when URL did not specify one
    if (initialUrlState.sidebarCollapsed === null) {
      try {
        const savedSidebar = localStorage.getItem("notes_sidebar_collapsed")
        if (savedSidebar === "true" && window.innerWidth > 899) {
          isSidebarCollapsed = true
          appliedLocalStorageFallback = true
        }
      } catch {}
    }

    // Sidebar section collapse preferences
    try {
      if (localStorage.getItem("notes_sidebar_calendar_collapsed") === "true") {
        isCalendarSectionCollapsed = true
      }
      if (localStorage.getItem("notes_sidebar_attachments_collapsed") === "true") {
        isAttachmentsSectionCollapsed = true
      }
    } catch {}

    if (appliedLocalStorageFallback) {
      syncUrl("replace")
    }

    // Load initial data for active URL view unless SSR already preloaded matching data
    if (activeView === "tasks") {
      if (!initialTasks) {
        void fetchTasksMemos()
      }
    } else if (activeView === "calendar") {
      const activeMonthKey = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}`
      if (!initialCalendar || initialCalendar.month !== activeMonthKey) {
        void fetchCalendarMemos()
      }
    } else if (activeView === "attachments") {
      if (!initialAttachments) {
        void fetchAttachments()
      }
    } else if (activeView === "trash") {
      if (!initialTrash) {
        void fetchTrashMemos()
      }
    }

    // Draft recovery (before restoring ?dialog=new so drafts & clipboard prefill merge cleanly)
    const savedDraft = localStorage.getItem("notes_draft_content")
    if (savedDraft) {
      newContent = savedDraft
      if (composerTextarea) autoResize(composerTextarea)
    }
    const clipboardPrefill = consumeClipboardPrefill()

    // Restore deep-linked overlays from URL
    if (initialUrlState.noteId) {
      void openNoteRightDrawer(initialUrlState.noteId, { skipUrlSync: true })
    }
    if (initialUrlState.dialog === "edit" && initialUrlState.editId) {
      void openEditModalById(initialUrlState.editId)
    } else if (initialUrlState.dialog === "new") {
      pendingNewModal = false
      openNewNoteModal({
        skipUrlSync: true,
        initialContent: clipboardPrefill
          ? appendClipboardContent(newContent, clipboardPrefill)
          : undefined,
      })
    }

    const handleClipboardShortcutEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ mode?: ClipboardCaptureMode }>).detail
      void createNoteFromClipboard(detail?.mode === "quick" ? "quick" : "modal")
    }
    window.addEventListener(NOTES_CLIPBOARD_EVENT, handleClipboardShortcutEvent)
    window.addEventListener(NOTES_OPEN_VIEW_EVENT, handleOpenViewEvent)

    // PWA Install Event Listener
    const earlyPrompt = (window as any).__pwaInstallPrompt
    if (earlyPrompt) {
      deferredPrompt = earlyPrompt
      canInstall = true
    }
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault()
      ;(window as any).__pwaInstallPrompt = e
      deferredPrompt = e
      canInstall = true
    }
    const handleAppInstalled = () => {
      ;(window as any).__pwaInstallPrompt = null
      deferredPrompt = null
      canInstall = false
    }
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt)
    window.addEventListener("appinstalled", handleAppInstalled)

    const completedUpdate = consumePendingPwaUpdate()
    const completedToastMessage = resolveCompletedUpdateToast(completedUpdate, currentRelease)
    if (completedToastMessage) {
      clearAutoReloadGuard()
      toast.success(completedToastMessage, { id: "pwa-update-complete" })
    }

    // Register Service Worker & wire update detection for PWA
    let updateInterval: ReturnType<typeof setInterval> | null = null
    const handleControllerChange = () => {
      if (!reloadOnControllerChange) return
      reloadOnControllerChange = false
      if (updateFallbackTimer) {
        clearTimeout(updateFallbackTimer)
        updateFallbackTimer = null
      }
      window.location.reload()
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange)
      swRegistrationPromise = navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((reg) => {
          swRegistration = reg
          if (reg.waiting) {
            setWaitingServiceWorker(reg.waiting)
          }
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing
            if (!installing) return
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingServiceWorker(reg.waiting ?? installing)
              }
            })
          })
          return reg
        })
        .catch(() => null)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForPwaUpdates()
        void refreshCurrentViewData()
      }
    }
    const handleWindowFocus = () => {
      void checkForPwaUpdates()
    }
    const handleWindowOnline = () => {
      void checkForPwaUpdates(true)
      void refreshCurrentViewData()
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("focus", handleWindowFocus)
    window.addEventListener("online", handleWindowOnline)
    updateInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkForPwaUpdates()
      }
    }, 10 * 60 * 1000)
    void checkForPwaUpdates(true)

    // Launch may have been served from the SW cache: refresh data silently.
    void fetchMemos({ silent: true })
    void fetchRelationships({ silent: hasLoadedRelationships })
    const idle = (window as any).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 300))
    idle(loadEditor)

    return () => {
      window.removeEventListener("resize", handleResize)
      window.removeEventListener("popstate", handlePopState)
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt)
      window.removeEventListener("appinstalled", handleAppInstalled)
      window.removeEventListener(NOTES_CLIPBOARD_EVENT, handleClipboardShortcutEvent)
      window.removeEventListener(NOTES_OPEN_VIEW_EVENT, handleOpenViewEvent)
      window.removeEventListener(INBOX_COUNT_EVENT, handleInboxCount)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("focus", handleWindowFocus)
      window.removeEventListener("online", handleWindowOnline)
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange)
      }
      if (updateInterval) clearInterval(updateInterval)
      if (updateFallbackTimer) clearTimeout(updateFallbackTimer)
      activeFetchController?.abort()
      activeLoadMoreController?.abort()
      activeTasksController?.abort()
      activeCalendarController?.abort()
      activeAttachmentsController?.abort()
      activeTrashController?.abort()
      clipboardUploadController?.abort()
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
      if (scrollLoadCheckRaf !== null && typeof cancelAnimationFrame !== "undefined") {
        cancelAnimationFrame(scrollLoadCheckRaf)
        scrollLoadCheckRaf = null
      }
    }
  })

  async function switchPrimaryView(view: NotesPrimaryView, nextModuleParams?: NotesModuleParams) {
    if (activeView === "journal" && view !== "journal") {
      journalInitialSsrFresh = false
      if (journalViewRef?.hasUnsavedChanges()) {
        await journalViewRef.flushPendingSave()
        isJournalDirty = false
      }
    }
    // Module params belong to one view: kept when it is re-selected, cleared on leaving it.
    moduleParams = isNotesModuleView(view)
      ? sanitizeModuleParams(nextModuleParams ?? (view === activeView ? moduleParams : {}))
      : {}
    activeView = view
    if (view !== "calendar") calendarSelectedDate = null
    if (view !== "attachments") attachmentPreviewId = null
    if (view !== "people") selectedPersonId = null
    if (view !== "goals") selectedGoalId = null
    isMobileSidebarOpen = false
    syncUrl("push")
    await loadViewData(view)
  }

  /** Loads what a view shows, or says that it needs a connection. */
  async function loadViewData(view: NotesPrimaryView) {
    offlineView = getOfflineState().offline && !isViewInCopy(view) ? view : null
    if (offlineView) return
    if (view === "people") {
      void fetchRelationships({ silent: hasLoadedRelationships })
    } else if (view === "goals") {
      void fetchGoals({ silent: hasLoadedGoals })
    } else if (view === "journal") {
      // NotesJournalView loads its own workspace on mount/navigation
    } else if (view === "calendar") {
      void fetchCalendarMemos()
      if (!hasLoadedRelationships) void fetchRelationships({ silent: true })
    } else if (view === "life") {
      void fetchLifeWorkspace({ silent: hasLoadedLife })
    } else if (view === "tasks") {
      void fetchTasksMemos()
    } else if (view === "attachments") {
      void fetchAttachments()
    } else if (view === "trash") {
      void fetchTrashMemos()
    } else if (isNotesModuleView(view)) {
      // Module views load their own data.
    } else {
      void fetchMemos({ silent: true })
    }
  }

  function handleModuleParamsChange(next: NotesModuleParams, options?: { replace?: boolean }) {
    const clean = sanitizeModuleParams(next)
    if (moduleParamsEqual(clean, moduleParams)) return
    moduleParams = clean
    syncUrl(options?.replace ? "replace" : "push")
  }

  function handleModuleNotify(message: string, tone: "info" | "success" | "error" = "info") {
    if (tone === "success") toast.success(message)
    else if (tone === "error") toast.error(message)
    else toast.info(message)
  }

  const moduleHostProps = $derived<NotesModuleProps>({
    locale: resolvedLocale,
    messages,
    todayDateStr,
    params: moduleParams,
    onParamsChange: handleModuleParamsChange,
    onOpenNote: (id) => void openNoteRightDrawer(id),
    onNavigate: (view, params) => void switchPrimaryView(view, params),
    onNotify: handleModuleNotify,
  })

  function handleOpenViewEvent(event: Event) {
    const detail = (event as CustomEvent<NotesOpenViewDetail>).detail
    if (!detail || typeof detail.view !== "string") return
    if (parseNotesUrlState(`?view=${encodeURIComponent(detail.view)}`).view !== detail.view) return
    void switchPrimaryView(detail.view, detail.params)
  }

  async function fetchTrashMemos() {
    const seq = ++latestTrashSeq
    activeTrashController?.abort()
    const controller = new AbortController()
    activeTrashController = controller
    isLoadingTrash = true

    try {
      const params = buildNotesQueryParams(
        {
          ...getActiveFilterOptions(),
          onlyDeleted: true,
        },
        { limit: 200 },
      )
      const res = await fetch(`/api/notes?${params.toString()}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("Failed to load Recycle Bin")
      const data = await res.json()
      if (seq !== latestTrashSeq) return
      trashMemos = Array.isArray(data.memos) ? data.memos : []
      if (data.viewStats) trashStats = data.viewStats
      if (data.stats) stats = data.stats
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (seq !== latestTrashSeq || offlineView === "trash") return
      toast.error("Could not load Recycle Bin")
    } finally {
      if (seq === latestTrashSeq) {
        isLoadingTrash = false
        activeTrashController = null
      }
    }
  }

  async function fetchTasksMemos() {
    const seq = ++latestTasksSeq
    activeTasksController?.abort()
    const controller = new AbortController()
    activeTasksController = controller
    isLoadingTasks = true

    try {
      const params = buildNotesQueryParams(
        {
          ...getActiveFilterOptions(),
          onlyTasks: true,
        },
        { limit: 500 },
      )
      params.set("view", "tasks")
      const res = await fetch(`/api/notes?${params.toString()}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("Failed to load tasks")
      const data = await res.json()
      if (seq !== latestTasksSeq) return
      tasksMemos = sortMemos(Array.isArray(data.memos) ? data.memos : [])
      if (data.memoPeopleMap && typeof data.memoPeopleMap === "object") {
        tasksMemoPeopleMap = data.memoPeopleMap
      }
      if (data.stats) stats = data.stats
      if (data.viewStats) tasksStats = data.viewStats
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (seq !== latestTasksSeq) return
      toast.error("Could not load tasks")
    } finally {
      if (seq === latestTasksSeq) {
        isLoadingTasks = false
        activeTasksController = null
      }
    }
  }

  function syncMemoAcrossViews(updated: MemoItem) {
    memos = sortMemos(memos.map((m) => (m.id === updated.id ? updated : m)))
    if (calendarMemos.length > 0) {
      calendarMemos = sortMemos(calendarMemos.map((m) => (m.id === updated.id ? updated : m)))
    }
    if (isTaskMemo(updated)) {
      const existsInTasks = tasksMemos.some((m) => m.id === updated.id)
      tasksMemos = sortMemos(
        existsInTasks
          ? tasksMemos.map((m) => (m.id === updated.id ? updated : m))
          : [updated, ...tasksMemos],
      )
    } else if (tasksMemos.length > 0) {
      tasksMemos = tasksMemos.filter((m) => m.id !== updated.id)
    }
    if (drawerMemo?.id === updated.id) {
      drawerMemo = updated
    }
  }

  async function handleUpdateTaskMeta(memo: MemoItem, patch: Partial<MemoTaskMeta>) {
    const prevMemos = memos
    const prevTasks = tasksMemos
    const prevCalendar = calendarMemos
    const prevDrawer = drawerMemo

    const existingTask = ((memo.metadata as { task?: MemoTaskMeta } | null)?.task ?? {}) as MemoTaskMeta
    const nextMetadata = mergeIncomingMemoMetadata(memo.metadata, {
      task: {
        ...existingTask,
        enabled: true,
        ...patch,
      },
    })
    const optimisticMemo = { ...memo, metadata: nextMetadata } as MemoItem
    syncMemoAcrossViews(optimisticMemo)
    toast.success("Task updated")

    try {
      const res = await fetch(`/api/notes/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // `taskPatch` alone is what waits offline when only the status changed.
        body: JSON.stringify({ metadata: nextMetadata, taskPatch: patch }),
      })
      if (!res.ok) throw new Error("Failed to update task")
      const data = await res.json()
      if (data?.memo) {
        syncMemoAcrossViews(data.memo as MemoItem)
      }
    } catch {
      memos = prevMemos
      tasksMemos = prevTasks
      calendarMemos = prevCalendar
      drawerMemo = prevDrawer
      toast.error("Failed to update task")
    }
  }

  async function handleToggleTaskComplete(memo: MemoItem, nextDone: boolean) {
    await handleUpdateTaskMeta(memo, {
      status: nextDone ? "done" : "todo",
      completedAt: nextDone ? new Date().toISOString() : null,
    })
  }

  function openDateInTimeline(dateStr: string) {
    calendarSelectedDate = null
    activeDate = dateStr
    activeView = "timeline"
    applyFilterChange({ historyMode: "push" })
  }

  async function fetchCalendarMemos() {
    const seq = ++latestCalendarSeq
    activeCalendarController?.abort()
    const controller = new AbortController()
    activeCalendarController = controller
    isLoadingCalendar = true

    try {
      const monthKey = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}`
      const params = buildNotesQueryParams(
        {
          ...getActiveFilterOptions(),
          date: null,
          month: monthKey,
        },
        { limit: 500 },
      )
      const res = await fetch(`/api/notes?${params.toString()}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("Failed to load calendar notes")
      const data = await res.json()
      if (seq !== latestCalendarSeq) return
      calendarMemos = sortMemos(data.memos)
      stats = data.stats
      if (data.viewStats) {
        calendarStats = data.viewStats
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (seq !== latestCalendarSeq) return
      toast.error("Could not load calendar notes")
    } finally {
      if (seq === latestCalendarSeq) {
        isLoadingCalendar = false
        activeCalendarController = null
      }
    }
  }

  async function fetchAttachments(options: { silent?: boolean } = {}) {
    const seq = ++latestAttachmentsSeq
    activeAttachmentsController?.abort()
    const controller = new AbortController()
    activeAttachmentsController = controller
    if (!options.silent) {
      isLoadingAttachments = true
    }

    try {
      const params = buildNotesQueryParams(
        {
          ...getActiveFilterOptions(),
          searchQuery: "",
          month: null,
        },
        { limit: 200 },
      )
      const res = await fetch(`/api/notes/attachments?${params.toString()}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("Failed to load attachments")
      const data = await res.json()
      if (seq !== latestAttachmentsSeq) return
      const rawItems: NoteAttachmentItem[] = Array.isArray(data.items) ? data.items : []
      const pendingItems =
        pendingDeletedAttachmentIds.size > 0
          ? rawItems.filter((entry) => pendingDeletedAttachmentIds.has(entry.id))
          : []
      attachmentItems =
        pendingItems.length > 0
          ? rawItems.filter((entry) => !pendingDeletedAttachmentIds.has(entry.id))
          : rawItems
      if (data.counts) {
        let nextCounts: AttachmentsCounts = data.counts
        for (const pendingItem of pendingItems) {
          nextCounts = adjustAttachmentCounts(nextCounts, pendingItem, -1)
        }
        attachmentCounts = nextCounts
      }
      if (data.viewStats) {
        attachmentViewStats = data.viewStats
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (seq !== latestAttachmentsSeq) return
      if (!options.silent && offlineView !== "attachments") {
        toast.error("Could not load attachments")
      }
    } finally {
      if (seq === latestAttachmentsSeq) {
        isLoadingAttachments = false
        activeAttachmentsController = null
      }
    }
  }

  async function openNoteRightDrawer(memoId: string, options: { skipUrlSync?: boolean } = {}) {
    closeCardContextMenu()
    closeLinkContextMenu()
    const seq = ++latestDrawerSeq
    drawerMemoId = memoId
    drawerOpen = true
    drawerError = null
    if (!options.skipUrlSync) {
      syncUrl()
    }

    const existing =
      memos.find((m) => m.id === memoId) ??
      tasksMemos.find((m) => m.id === memoId) ??
      calendarMemos.find((m) => m.id === memoId)
    if (existing) {
      drawerMemo = existing
      drawerLoading = false
      return
    }

    drawerMemo = null
    drawerLoading = true
    try {
      const res = await fetch(`/api/notes/${memoId}`)
      if (!res.ok) throw new Error("Note could not be loaded")
      const data = await res.json()
      if (seq !== latestDrawerSeq) return
      if (!data.memo) throw new Error("Note not found")
      drawerMemo = data.memo
    } catch (err) {
      if (seq !== latestDrawerSeq) return
      drawerError = err instanceof Error ? err.message : "Could not load original note"
    } finally {
      if (seq === latestDrawerSeq) {
        drawerLoading = false
      }
    }
  }

  function closeNoteRightDrawer(options: { skipUrlSync?: boolean } = {}) {
    drawerMemoId = null
    drawerOpen = false
    drawerLoading = false
    drawerError = null
    drawerMemo = null
    if (!options.skipUrlSync) {
      syncUrl()
    }
  }

  async function openEditModalById(memoId: string) {
    const existing =
      memos.find((m) => m.id === memoId) ??
      tasksMemos.find((m) => m.id === memoId) ??
      calendarMemos.find((m) => m.id === memoId)
    if (existing) {
      pendingEditMemoId = null
      startEdit(existing)
      return
    }
    pendingEditMemoId = memoId
    try {
      const res = await fetch(`/api/notes/${memoId}`)
      if (!res.ok) throw new Error("Memo not found")
      const data = await res.json()
      if (pendingEditMemoId !== memoId) return
      pendingEditMemoId = null
      if (data.memo) {
        startEdit(data.memo)
      } else {
        syncUrl()
      }
    } catch {
      if (pendingEditMemoId === memoId) {
        pendingEditMemoId = null
        syncUrl()
      }
      toast.error("Could not open linked note")
    }
  }

  function handleOpenMemoFromAttachment(memoId: string) {
    void openEditModalById(memoId)
  }

  async function handleDeleteUnusedAttachment(item: NoteAttachmentItem) {
    if (!item.assetId) return
    if (pendingDeletedAttachmentIds.has(item.id)) return
    if (!confirm(`Delete unused file "${item.filename}" permanently?`)) return

    const originalIndex = attachmentItems.findIndex((entry) => entry.id === item.id)
    pendingDeletedAttachmentIds.add(item.id)
    removeAttachmentFromState(item)
    toast.success("Unused file deleted")

    try {
      const res = await fetch("/api/notes/attachments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId: item.assetId }),
      })
      const data = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) {
        throw new Error(data?.error || "Failed to delete unused file")
      }
      pendingDeletedAttachmentIds.delete(item.id)
      if (pendingDeletedAttachmentIds.size === 0) {
        void fetchAttachments({ silent: true })
      }
    } catch (err) {
      pendingDeletedAttachmentIds.delete(item.id)
      restoreAttachmentToState(item, originalIndex)
      toast.error(err instanceof Error ? err.message : "Failed to delete unused file")
      if (pendingDeletedAttachmentIds.size === 0) {
        void fetchAttachments({ silent: true })
      }
    }
  }

  function adjustAttachmentCounts(
    counts: AttachmentsCounts,
    item: NoteAttachmentItem,
    delta: 1 | -1,
  ): AttachmentsCounts {
    const isLinkPreview = Boolean(item.isLinkPreview)
    const step = (value: number) => Math.max(0, value + delta)
    return {
      ...counts,
      all: isLinkPreview ? counts.all : step(counts.all),
      media: !isLinkPreview && item.category === "media" ? step(counts.media) : counts.media,
      audio: !isLinkPreview && item.category === "audio" ? step(counts.audio) : counts.audio,
      documents:
        !isLinkPreview && item.category === "documents" ? step(counts.documents) : counts.documents,
      linkPreviews: isLinkPreview ? step(counts.linkPreviews) : counts.linkPreviews,
      unused: item.isUnused ? step(counts.unused) : counts.unused,
    }
  }

  /** Drop a deleted attachment card immediately, then let the silent refresh reconcile counts. */
  function removeAttachmentFromState(item: NoteAttachmentItem) {
    attachmentItems = attachmentItems.filter((entry) => entry.id !== item.id)
    attachmentCounts = adjustAttachmentCounts(attachmentCounts, item, -1)
    if (attachmentPreviewId === item.id) {
      setAttachmentPreviewId(null)
    }
  }

  function restoreAttachmentToState(item: NoteAttachmentItem, index: number) {
    if (attachmentItems.some((entry) => entry.id === item.id)) return
    const nextItems = [...attachmentItems]
    const insertAt = index >= 0 && index <= nextItems.length ? index : 0
    nextItems.splice(insertAt, 0, item)
    attachmentItems = nextItems
    attachmentCounts = adjustAttachmentCounts(attachmentCounts, item, 1)
  }

  function changeViewMode(mode: ViewMode) {
    viewMode = mode
    try {
      localStorage.setItem("notes_view_mode", mode)
    } catch {}
    syncUrl()
  }

  function handleDraftChange(val: string) {
    newContent = val
    // Text for a locked Space stays out of the browser's storage.
    if ([newSpace, activeSpace].some((space) => space && lockedSpaceSet.has(space))) {
      localStorage.removeItem("notes_draft_content")
      return
    }
    localStorage.setItem("notes_draft_content", val)
  }

  async function handleInstallApp() {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    await deferredPrompt.userChoice
    ;(window as any).__pwaInstallPrompt = null
    deferredPrompt = null
    canInstall = false
  }

  function getCurrentUpdateKey(): string {
    if (remoteRelease) return `release:${remoteRelease.sha}:${remoteRelease.version}`
    if (waitingWorker) return "sw-waiting"
    return "manual"
  }

  function isAutoUpdateBlocked(): boolean {
    return Boolean(
      isNoteModalOpen ||
        isSpaceManagerOpen ||
        isLunarModalOpen ||
        isQuickDashboardOpen ||
        isPersonModalOpen ||
        isScheduleModalOpen ||
        isGoalModalOpen ||
        isJournalDirty ||
        hasTypedText(feedScrollEl) ||
        isSubmitting ||
        isSaving ||
        isUploadingImage ||
        isReadingClipboard ||
        isUpdatingApp,
    )
  }

  function maybeRunPendingAutoUpdate() {
    if (!pendingAutoUpdate || !hasAppUpdate || isAutoUpdateBlocked()) return
    const key = getCurrentUpdateKey()
    if (!shouldAutoReload(key, readAutoReloadGuard())) return
    pendingAutoUpdate = false
    void applyPwaUpdate({ auto: true })
  }

  function notifyPwaUpdate(updateKey: string, versionLabel?: string) {
    if (lastNotifiedUpdateKey === updateKey) return
    lastNotifiedUpdateKey = updateKey
    const label = versionLabel || updateBadgeLabel
    toast.info(label ? `New version released (${label})` : "New version released", {
      id: "pwa-update-available",
      duration: Number.POSITIVE_INFINITY,
      action: {
        label: "Update",
        onClick: () => {
          void applyPwaUpdate()
        },
      },
    })
  }

  function handleDetectedPwaUpdate(updateKey: string, versionLabel?: string) {
    if (!isAutoUpdateBlocked() && shouldAutoReload(updateKey, readAutoReloadGuard())) {
      pendingAutoUpdate = false
      void applyPwaUpdate({ auto: true })
      return
    }
    pendingAutoUpdate = true
    notifyPwaUpdate(updateKey, versionLabel)
  }

  async function setWaitingServiceWorker(worker: ServiceWorker | null) {
    if (!worker) return
    // This page already is the new version (it came from the network): nothing to reload.
    if (await adoptMatchingWorker(worker)) return
    waitingWorker = worker
    const key = remoteRelease ? `release:${remoteRelease.sha}:${remoteRelease.version}` : "sw-waiting"
    handleDetectedPwaUpdate(key, remoteRelease ? formatUpdateLabel(remoteRelease) : undefined)
  }

  async function checkForPwaUpdates(force = false, manual = false) {
    if (activeUpdateCheck) {
      await activeUpdateCheck
      return
    }
    const now = Date.now()
    if (!force && now - lastUpdateCheckAt < 30_000) return
    lastUpdateCheckAt = now
    if (manual) isCheckingUpdates = true

    activeUpdateCheck = (async () => {
      try {
        const reg = swRegistration ?? (await swRegistrationPromise)
        if (reg) {
          await reg.update().catch(() => {})
          if (reg.waiting) {
            setWaitingServiceWorker(reg.waiting)
          }
        }

        const next = await checkRemoteRelease(currentRelease)
        if (next) {
          remoteRelease = next
          const label = formatUpdateLabel(next)
          handleDetectedPwaUpdate(`release:${next.sha}:${next.version}`, label)
        } else if (waitingWorker) {
          handleDetectedPwaUpdate("sw-waiting")
        } else if (manual) {
          toast.success(`Up to date (${currentRelease.label})`)
        }
      } finally {
        activeUpdateCheck = null
        if (manual) isCheckingUpdates = false
      }
    })()

    await activeUpdateCheck
  }

  function hasUnsavedModalChanges(): boolean {
    if (!isNoteModalOpen) return false
    if (modalEditor?.hasPendingAttachmentChanges?.()) return true
    const metaChanged = serializeDialogMetadataState(modalMetaState) !== modalMetaInitialSnapshot
    if (metaChanged) return true
    if (modalMode === "create") {
      return modalContent.trim().length > 0 && modalContent !== newContent
    }
    if (modalMode === "edit" && modalMemoId) {
      const original =
        memos.find((m) => m.id === modalMemoId) ??
        tasksMemos.find((m) => m.id === modalMemoId) ??
        calendarMemos.find((m) => m.id === modalMemoId) ??
        (drawerMemo?.id === modalMemoId ? drawerMemo : undefined)
      return original
        ? modalContent !== original.content || modalMaturity !== (original.maturity ?? "seedling")
        : modalContent.trim().length > 0
    }
    return false
  }

  async function waitForInstallingServiceWorker(
    reg: ServiceWorkerRegistration,
    timeoutMs = 1500,
  ): Promise<ServiceWorker | null> {
    if (reg.waiting) return reg.waiting
    const installing = reg.installing
    if (!installing) return null
    return new Promise((resolve) => {
      let settled = false
      const finish = (worker: ServiceWorker | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        installing.removeEventListener("statechange", onStateChange)
        resolve(worker)
      }
      const onStateChange = () => {
        if (installing.state === "installed") {
          finish(reg.waiting ?? installing)
        } else if (installing.state === "redundant") {
          finish(reg.waiting ?? null)
        }
      }
      const timer = setTimeout(() => finish(reg.waiting ?? null), timeoutMs)
      installing.addEventListener("statechange", onStateChange)
    })
  }

  async function applyPwaUpdate(options: { auto?: boolean } = {}) {
    if (isUpdatingApp) return
    if (
      !options.auto &&
      hasUnsavedModalChanges() &&
      !window.confirm("You have unsaved changes in the note editor. Reload to update now?")
    ) {
      return
    }

    isUpdatingApp = true
    pendingAutoUpdate = false
    toast.dismiss("pwa-update-available")

    const label = updateBadgeLabel || (remoteRelease ? formatUpdateLabel(remoteRelease) : "")
    const updateKey = getCurrentUpdateKey()

    if (options.auto) {
      writeAutoReloadGuard(updateKey)
      toast.loading(label ? `Updating to ${label}...` : "Updating to new version...", {
        id: "pwa-updating",
      })
    }

    writePendingPwaUpdate({
      kind: remoteRelease ? "release" : "sw",
      fromVersion: currentRelease.version,
      fromSha: currentRelease.sha,
      targetVersion: remoteRelease?.version,
      targetSha: remoteRelease?.sha,
      targetLabel: label || undefined,
      createdAt: Date.now(),
    })

    const reg = swRegistration ?? (await swRegistrationPromise)
    if (reg && !waitingWorker) {
      await reg.update().catch(() => {})
      const readyWorker = reg.waiting ?? (await waitForInstallingServiceWorker(reg))
      if (readyWorker) {
        waitingWorker = readyWorker
      }
    }

    const targetWorker = waitingWorker ?? reg?.waiting ?? null
    if (targetWorker) {
      reloadOnControllerChange = true
      targetWorker.postMessage({ type: "SKIP_WAITING" })
      updateFallbackTimer = setTimeout(() => {
        reloadOnControllerChange = false
        window.location.reload()
      }, 1500)
      return
    }

    window.location.reload()
  }

  async function fetchMemos(
    options: { silent?: boolean; resetPagination?: boolean; filtering?: boolean } = {},
  ) {
    const seq = ++latestFetchSeq
    activeFetchController?.abort()
    activeLoadMoreController?.abort()
    activeLoadMoreController = null
    isLoadingMore = false
    loadMoreError = false
    hasExhaustedMore = false
    const controller = new AbortController()
    activeFetchController = controller

    if (options.filtering) {
      isFiltering = true
    } else if (!options.silent) {
      isLoading = true
    }

    try {
      const refreshLimit = options.resetPagination
        ? NOTES_PAGE_SIZE
        : Math.min(Math.max(memos.length, NOTES_PAGE_SIZE), 200)
      const params = buildNotesQueryParams(getTimelineFilterOptions(), { limit: refreshLimit })

      const res = await fetch(`/api/notes?${params.toString()}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("Failed to load notes")
      const data = await res.json()
      if (seq !== latestFetchSeq) return

      const incomingMemos = Array.isArray(data.memos) ? (data.memos as MemoItem[]) : []
      memos =
        !options.resetPagination && memos.length > 200
          ? mergePreservingPagedTail(memos, incomingMemos, 200)
          : sortMemos(incomingMemos)
      stats = data.stats
      filteredTotal = typeof data.filteredTotal === "number" ? data.filteredTotal : data.stats.total
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (seq !== latestFetchSeq) return
      toast.error("Could not refresh notes")
    } finally {
      if (seq === latestFetchSeq) {
        isFiltering = false
        isLoading = false
        activeFetchController = null
        await tick()
        scheduleLoadMoreCheck()
      }
    }
  }

  async function loadMoreMemos(options: { manual?: boolean } = {}) {
    if (
      isLoadingMore ||
      isFiltering ||
      hasExhaustedMore ||
      filteredMemos.length >= filteredTotal
    ) {
      return
    }
    if (!options.manual && loadMoreError) return

    const seq = latestFetchSeq
    activeLoadMoreController?.abort()
    const controller = new AbortController()
    activeLoadMoreController = controller
    isLoadingMore = true
    loadMoreError = false

    try {
      const params = buildNotesQueryParams(getTimelineFilterOptions(), {
        limit: NOTES_PAGE_SIZE,
        offset: filteredMemos.length,
      })
      const res = await fetch(`/api/notes?${params.toString()}`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("Failed to load older notes")
      const data = await res.json()
      if (seq !== latestFetchSeq) return

      const incomingMemos = Array.isArray(data.memos) ? (data.memos as MemoItem[]) : []
      const prevCount = memos.length
      memos = mergeAndSortMemos(memos, incomingMemos)
      stats = data.stats
      filteredTotal = typeof data.filteredTotal === "number" ? data.filteredTotal : data.stats.total

      if (incomingMemos.length < NOTES_PAGE_SIZE || memos.length <= prevCount) {
        hasExhaustedMore = true
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      if (seq !== latestFetchSeq) return
      loadMoreError = true
      toast.error("Could not load older notes")
    } finally {
      if (activeLoadMoreController === controller) {
        activeLoadMoreController = null
        isLoadingMore = false
      }
      if (seq === latestFetchSeq && !loadMoreError && hasMoreMemos) {
        await tick()
        if (isLoadMoreSentinelNearViewport()) {
          void loadMoreMemos()
        }
      }
    }
  }

  function applyCreatedMemo(created: MemoItem) {
    const isCreatedInLockedSpace = Boolean(created.space && lockedSpaceSet.has(created.space))
    memos = sortMemos([created, ...memos])
    if (
      (activeView === "calendar" || calendarMemos.length > 0) &&
      (!isCreatedInLockedSpace || activeSpace === created.space)
    ) {
      calendarMemos = sortMemos([created, ...calendarMemos.filter((m) => m.id !== created.id)])
    }
    if (
      (activeView === "tasks" || tasksMemos.length > 0) &&
      isTaskMemo(created) &&
      (!isCreatedInLockedSpace || activeSpace === created.space)
    ) {
      tasksMemos = sortMemos([created, ...tasksMemos.filter((m) => m.id !== created.id)])
    }
    if (!isCreatedInLockedSpace) {
      stats = {
        ...stats,
        total: stats.total + 1,
        pinnedCount: created.isPinned ? stats.pinnedCount + 1 : stats.pinnedCount,
        tasksCount: isTaskMemo(created) ? stats.tasksCount + 1 : stats.tasksCount,
      }
    }
    if (filterAndSortMemos([created], getTimelineFilterOptions()).length > 0) {
      filteredTotal += 1
    }
  }

  async function handleCreate() {
    if (!newContent.trim()) return
    isSubmitting = true

    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: newContent.trim(),
          visibility: newVisibility,
          isPinned: newIsPinned,
          space: newSpace.trim() || undefined,
        }),
      })

      if (!res.ok) throw new Error("Failed to save note")
      const data = await res.json()
      const created = data.memo || data
      applyCreatedMemo(created)
      newContent = ""
      localStorage.removeItem("notes_draft_content")
      if (composerTextarea) {
        composerTextarea.style.height = "80px"
      }
      toast.success("Note saved!")
      void fetchMemos({ silent: true })
    } catch {
      toast.error("Failed to save note")
    } finally {
      isSubmitting = false
    }
  }

  function autoResize(el: HTMLTextAreaElement | null) {
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.max(80, el.scrollHeight)}px`
  }

  async function uploadImageFile(file: File): Promise<string | null> {
    isUploadingImage = true
    try {
      const result = await uploadNoteMediaFile(file)
      if (result.url) return result.url

      toast.error(result.error || "Upload failed")
      return null
    } finally {
      isUploadingImage = false
    }
  }

  async function insertImageFile(file: File) {
    if (!composerTextarea) return
    const placeholder = `![Uploading ${file.name || "image"}...]()\n`
    const start = composerTextarea.selectionStart
    const end = composerTextarea.selectionEnd
    composerTextarea.setRangeText(placeholder, start, end, "end")
    handleDraftChange(composerTextarea.value)
    autoResize(composerTextarea)

    const url = await uploadImageFile(file)
    if (url) {
      const currentVal = composerTextarea.value
      const replacement = `![${file.name || "image"}](${url})\n`
      composerTextarea.value = currentVal.replace(placeholder, replacement)
      handleDraftChange(composerTextarea.value)
      autoResize(composerTextarea)
      toast.success("Image embedded!")
    } else {
      composerTextarea.value = composerTextarea.value.replace(placeholder, "")
      handleDraftChange(composerTextarea.value)
      autoResize(composerTextarea)
    }
  }

  async function handlePaste(e: ClipboardEvent) {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile()
        if (!file) continue
        e.preventDefault()
        await insertImageFile(file)
        return
      }
    }
  }

  function handleDrop(e: DragEvent) {
    if (!e.dataTransfer?.files?.length) return
    const file = e.dataTransfer.files[0]
    if (file.type.startsWith("image/")) {
      e.preventDefault()
      insertImageFile(file)
    }
  }

  async function handleFileSelect(e: Event) {
    const input = e.target as HTMLInputElement
    if (!input.files || input.files.length === 0) return
    const file = input.files[0]
    await insertImageFile(file)
    input.value = ""
  }

  function handleGenericEditorKeydown(
    e: KeyboardEvent,
    textarea: HTMLTextAreaElement | null,
    onDraft: (val: string) => void,
    onSubmit: () => void,
  ) {
    if (!textarea) return

    // 1. Submit on Cmd/Ctrl + Enter
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault()
      onSubmit()
      return
    }

    // 2. Tab / Shift+Tab indent & outdent
    if (e.key === "Tab") {
      e.preventDefault()
      const { selectionStart: start, selectionEnd: end, value } = textarea
      const lineStart = value.lastIndexOf("\n", start - 1) + 1

      if (e.shiftKey) {
        // Outdent: Remove up to 2 leading spaces on the current line
        if (value.slice(lineStart, lineStart + 2) === "  ") {
          textarea.setRangeText("", lineStart, lineStart + 2, "end")
        } else if (value.slice(lineStart, lineStart + 1) === " ") {
          textarea.setRangeText("", lineStart, lineStart + 1, "end")
        }
      } else {
        // Indent: Insert 2 spaces
        if (start === end) {
          textarea.setRangeText("  ", start, start, "end")
        } else {
          textarea.setRangeText("  ", lineStart, lineStart, "end")
        }
      }
      onDraft(textarea.value)
      return
    }

    // 3. Smart Enter (List continuation, task continuation, quote continuation)
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      const { selectionStart: start, selectionEnd: end, value } = textarea
      if (start !== end) return

      const lineStart = value.lastIndexOf("\n", start - 1) + 1
      const currentLine = value.slice(lineStart, start)

      // Task List: e.g. "- [ ] item" or "* [ ] item" or "  - [x] item"
      const taskMatch = currentLine.match(/^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/)
      if (taskMatch) {
        e.preventDefault()
        const [_, prefix, rest] = taskMatch
        if (!rest.trim()) {
          // Empty task item: user pressed enter on "- [ ] " -> exit list
          textarea.setRangeText("", lineStart, start, "end")
        } else {
          // Continue task item with "- [ ] "
          const indentMatch = prefix.match(/^(\s*)/)
          const indent = indentMatch ? indentMatch[1] : ""
          const nextPrefix = `\n${indent}- [ ] `
          textarea.setRangeText(nextPrefix, start, start, "end")
        }
        onDraft(textarea.value)
        autoResize(textarea)
        return
      }

      // Unordered List: e.g. "- item" or "* item" or "  - item"
      const unorderedMatch = currentLine.match(/^(\s*[-*]\s+)(.*)$/)
      if (unorderedMatch) {
        e.preventDefault()
        const [_, prefix, rest] = unorderedMatch
        if (!rest.trim()) {
          // Empty list item: exit list
          textarea.setRangeText("", lineStart, start, "end")
        } else {
          // Continue list with same bullet and indentation
          textarea.setRangeText(`\n${prefix}`, start, start, "end")
        }
        onDraft(textarea.value)
        autoResize(textarea)
        return
      }

      // Numbered List: e.g. "1. item" or "  2. item"
      const numberedMatch = currentLine.match(/^(\s*)(\d+)\.\s+(.*)$/)
      if (numberedMatch) {
        e.preventDefault()
        const [_, indent, numStr, rest] = numberedMatch
        if (!rest.trim()) {
          // Empty numbered item: exit list
          textarea.setRangeText("", lineStart, start, "end")
        } else {
          const nextNum = Number(numStr) + 1
          textarea.setRangeText(`\n${indent}${nextNum}. `, start, start, "end")
        }
        onDraft(textarea.value)
        autoResize(textarea)
        return
      }

      // Blockquote: e.g. "> quote"
      const quoteMatch = currentLine.match(/^(\s*>\s*)(.*)$/)
      if (quoteMatch) {
        e.preventDefault()
        const [_, prefix, rest] = quoteMatch
        if (!rest.trim()) {
          textarea.setRangeText("", lineStart, start, "end")
        } else {
          textarea.setRangeText(`\n${prefix}`, start, start, "end")
        }
        onDraft(textarea.value)
        autoResize(textarea)
        return
      }

      // Preserve leading whitespace indentation for normal lines
      const indentMatch = currentLine.match(/^(\s+)/)
      if (indentMatch) {
        e.preventDefault()
        textarea.setRangeText(`\n${indentMatch[1]}`, start, start, "end")
        onDraft(textarea.value)
        autoResize(textarea)
        return
      }
    }

    // 4. Auto-closing pairs and wrapping
    const pairs: Record<string, string> = {
      "(": ")",
      "[": "]",
      "{": "}",
      '"': '"',
      "'": "'",
      "`": "`",
      "*": "*",
    }
    if (pairs[e.key]) {
      const { selectionStart: start, selectionEnd: end, value } = textarea
      if (start !== end) {
        e.preventDefault()
        const selected = value.slice(start, end)
        const open = e.key
        const close = pairs[e.key]
        textarea.setRangeText(`${open}${selected}${close}`, start, end, "select")
        onDraft(textarea.value)
        return
      }
    }
  }

  function handleEditorKeydown(e: KeyboardEvent) {
    handleGenericEditorKeydown(e, composerTextarea, handleDraftChange, handleCreate)
  }

  function handleModalKeydown(e: KeyboardEvent) {
    handleGenericEditorKeydown(
      e,
      modalTextarea,
      (val) => {
        modalContent = val
        if (modalMode === "create") handleDraftChange(val)
      },
      handleModalSave,
    )
  }

  // Quick toolbar helpers
  function insertChecklist() {
    if (!composerTextarea) return
    const { selectionStart: start, selectionEnd: end, value } = composerTextarea
    const lineStart = value.lastIndexOf("\n", start - 1) + 1
    composerTextarea.setRangeText("- [ ] ", lineStart, lineStart, "end")
    handleDraftChange(composerTextarea.value)
    composerTextarea.focus()
    autoResize(composerTextarea)
  }

  function insertCodeBlock() {
    if (!composerTextarea) return
    const { selectionStart: start, selectionEnd: end, value } = composerTextarea
    const selected = value.slice(start, end)
    const block = `\n\`\`\`\n${selected}\n\`\`\`\n`
    composerTextarea.setRangeText(block, start, end, "end")
    handleDraftChange(composerTextarea.value)
    composerTextarea.focus()
    autoResize(composerTextarea)
  }

  function insertLink() {
    if (!composerTextarea) return
    const { selectionStart: start, selectionEnd: end, value } = composerTextarea
    const selected = value.slice(start, end)
    if (selected) {
      composerTextarea.setRangeText(`[${selected}](https://)`, start, end, "end")
    } else {
      composerTextarea.setRangeText("[title](https://)", start, end, "end")
    }
    handleDraftChange(composerTextarea.value)
    composerTextarea.focus()
  }

  function insertTagPrefix() {
    if (!composerTextarea) return
    const { selectionStart: start, selectionEnd: end } = composerTextarea
    composerTextarea.setRangeText("#", start, end, "end")
    handleDraftChange(composerTextarea.value)
    composerTextarea.focus()
  }

  // Handle in-content clicks (interactive tasks & inline tags)
  function handleContentClick(e: MouseEvent, memo: MemoItem) {
    const target = e.target as HTMLElement
    if (!target) return

    // Interactive Checklist toggle (both checkbox square and its item text)
    const taskTarget = resolveTaskCheckboxTarget(target, window.getSelection())
    if (taskTarget) {
      if (!taskTarget.isCheckboxInput && !isPrimaryUnmodifiedClick(e)) {
        return
      }
      e.stopPropagation()
      const currentStatus = taskTarget.isCheckboxInput
        ? !taskTarget.checkbox.checked
        : taskTarget.checkbox.checked
      if (!taskTarget.isCheckboxInput) {
        taskTarget.checkbox.checked = !currentStatus
      }
      handleToggleTask(memo.id, taskTarget.taskIndex, currentStatus)
      return
    }

    // Inline hashtag click
    if (target.matches(".inline-tag-pill")) {
      e.preventDefault()
      const tag = target.getAttribute("data-tag")
      if (tag) {
        if (drawerOpen) closeNoteRightDrawer()
        if (isPinnedSheetOpen) isPinnedSheetOpen = false
        activeTag = activeTag === tag ? null : tag
        applyFilterChange()
      }
      return
    }

    // Image click/tap -> open image in lightbox viewer
    const clickedImages = resolveClickedLightboxImages(target, ".memo-html-content")
    if (clickedImages && isPrimaryUnmodifiedClick(e)) {
      e.preventDefault()
      e.stopPropagation()
      closeCardContextMenu()
      lightboxImages = clickedImages.images
      lightboxOpenIndex = clickedImages.index
      return
    }

    // Mobile link tap -> open link context menu instead of navigating directly
    const linkEl = target.closest<HTMLAnchorElement>("a[href]")
    if (
      linkEl &&
      !linkEl.matches('[data-knowledge-ref="true"]') &&
      isMobileLinkMenuMode() &&
      isPrimaryUnmodifiedClick(e)
    ) {
      e.preventDefault()
      e.stopPropagation()
      openLinkContextMenu(e, linkEl)
    }
  }

  async function handleToggleTask(memoId: string, taskIndex: number, currentStatus: boolean) {
    const previousMemos = memos
    const previousTasksMemos = tasksMemos
    const previousCalendarMemos = calendarMemos
    const previousDrawerMemo = drawerMemo
    const toggleTaskLine = (m: MemoItem): MemoItem => {
      if (m.id !== memoId) return m
      const lines = m.content.split("\n")
      let idx = 0
      const newLines = lines.map((l) => {
        const mTask = l.match(/^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/)
        if (mTask) {
          if (idx === taskIndex) {
            l = `${mTask[1]}[${currentStatus ? " " : "x"}]${mTask[3]}`
          }
          idx++
        }
        return l
      })
      return { ...m, content: newLines.join("\n") }
    }
    // Optimistic UI update
    memos = memos.map(toggleTaskLine)
    if (tasksMemos.length > 0) {
      tasksMemos = tasksMemos.map(toggleTaskLine)
    }
    if (calendarMemos.length > 0) {
      calendarMemos = calendarMemos.map(toggleTaskLine)
    }
    if (drawerMemo?.id === memoId) {
      drawerMemo = toggleTaskLine(drawerMemo)
    }

    try {
      const res = await fetch(`/api/notes/${memoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskIndex,
          taskCompleted: !currentStatus,
        }),
      })
      if (!res.ok) throw new Error("Failed to update task")
    } catch {
      memos = previousMemos
      tasksMemos = previousTasksMemos
      calendarMemos = previousCalendarMemos
      drawerMemo = previousDrawerMemo
      toast.error("Failed to update task")
    }
  }

  async function handleReorderTask(
    memoId: string,
    fromIndex: number,
    targetIndex: number,
    position: TaskDropPosition,
  ) {
    const previousMemos = memos
    const previousTasksMemos = tasksMemos
    const previousCalendarMemos = calendarMemos
    const previousDrawerMemo = drawerMemo

    let didChange = false
    const applyReorder = (m: MemoItem): MemoItem => {
      if (m.id !== memoId) return m
      const nextContent = reorderMemoTaskContent(m.content, fromIndex, targetIndex, position)
      if (nextContent === null) return m
      didChange = true
      return { ...m, content: nextContent }
    }

    memos = memos.map(applyReorder)
    if (tasksMemos.length > 0) {
      tasksMemos = tasksMemos.map(applyReorder)
    }
    if (calendarMemos.length > 0) {
      calendarMemos = calendarMemos.map(applyReorder)
    }
    if (drawerMemo?.id === memoId) {
      drawerMemo = applyReorder(drawerMemo)
    }

    if (!didChange) return

    try {
      const res = await fetch(`/api/notes/${memoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reorderTask: { fromIndex, targetIndex, position },
        }),
      })
      if (!res.ok) throw new Error("Failed to reorder task")
    } catch {
      memos = previousMemos
      tasksMemos = previousTasksMemos
      calendarMemos = previousCalendarMemos
      drawerMemo = previousDrawerMemo
      toast.error("Failed to reorder task")
    }
  }

  const timelineTaskReorderAttachment = attachTaskReorder({
    onReorder: (fromIndex, targetIndex, position, container) => {
      const memoId = container.dataset.memoId
      if (memoId) {
        void handleReorderTask(memoId, fromIndex, targetIndex, position)
      }
    },
  })

  async function handleTogglePin(memo: MemoItem) {
    const updated = !memo.isPinned
    const previousMemos = memos
    const previousTasksMemos = tasksMemos
    const previousCalendarMemos = calendarMemos
    const previousDrawerMemo = drawerMemo
    const previousStats = stats
    const previousFilteredTotal = filteredTotal

    memos = sortMemos(memos.map((m) => (m.id === memo.id ? { ...m, isPinned: updated } : m)))
    if (tasksMemos.length > 0) {
      tasksMemos = sortMemos(
        tasksMemos.map((m) => (m.id === memo.id ? { ...m, isPinned: updated } : m)),
      )
    }
    if (calendarMemos.length > 0) {
      calendarMemos = sortMemos(
        calendarMemos.map((m) => (m.id === memo.id ? { ...m, isPinned: updated } : m)),
      )
    }
    if (drawerMemo?.id === memo.id) {
      drawerMemo = { ...drawerMemo, isPinned: updated }
    }
    const isLockedMemo = Boolean(memo.space && lockedSpaceSet.has(memo.space))
    if (!isLockedMemo) {
      stats = {
        ...stats,
        pinnedCount: Math.max(0, stats.pinnedCount + (updated ? 1 : -1)),
      }
    }
    if (filterOnlyPinned && !updated) {
      filteredTotal = Math.max(0, filteredTotal - 1)
    }
    toast.success(updated ? "Pinned to top" : "Unpinned")

    try {
      const res = await fetch(`/api/notes/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned: updated }),
      })
      if (!res.ok) throw new Error("Failed to update pin")
      const data = (await res.json().catch(() => null)) as { memo?: MemoItem } | null
      if (data?.memo) {
        syncMemoAcrossViews(data.memo)
      }
      if (filterOnlyPinned) {
        void fetchMemos({ silent: true })
      }
    } catch {
      memos = previousMemos
      tasksMemos = previousTasksMemos
      calendarMemos = previousCalendarMemos
      drawerMemo = previousDrawerMemo
      stats = previousStats
      filteredTotal = previousFilteredTotal
      toast.error("Failed to update pin")
    }
  }

  let deleteChoiceTarget = $state<{ id: string; attachmentCount: number; isTask: boolean } | null>(
    null,
  )

  function findMemoCandidate(id: string): MemoItem | undefined {
    return (
      memos.find((m) => m.id === id) ??
      tasksMemos.find((m) => m.id === id) ??
      trashMemos.find((m) => m.id === id) ??
      (drawerMemo?.id === id ? drawerMemo : calendarMemos.find((m) => m.id === id))
    )
  }

  async function handleDelete(id: string) {
    const candidate = findMemoCandidate(id)
    const isTask = candidate ? isTaskMemo(candidate) : false
    const isAlreadyTrashed = Boolean(candidate?.deletedAt)

    if (isAlreadyTrashed) {
      const attachmentCount = candidate
        ? extractMemoAttachmentRefs(candidate.content, candidate.metadata).length
        : 0
      if (attachmentCount > 0 && candidate) {
        deleteChoiceTarget = { id, attachmentCount, isTask }
        return
      }
      if (!confirm(`Permanently delete this ${isTask ? "task" : "note"}? This cannot be undone.`)) {
        return
      }
      await performDelete(id, false, true)
      return
    }

    await performDelete(id, false, false)
  }

  async function handleDeleteChoice(choice: DeleteNoteChoice) {
    const target = deleteChoiceTarget
    deleteChoiceTarget = null
    if (!target) return
    await performDelete(target.id, choice === "note-and-attachments", true)
  }

  function pruneDeletedMemoFromDerivedViews(id: string) {
    if (cachedJournalData) {
      const prevSummary = cachedJournalData.workspace.notesSummary
      const nextCaptured = prevSummary.capturedNotes.filter((n) => n.id !== id)
      const nextCompleted = prevSummary.completedTasks.filter((t) => t.id !== id)
      const removedCaptured = prevSummary.capturedNotes.length - nextCaptured.length
      const removedCompleted = prevSummary.completedTasks.length - nextCompleted.length
      if (removedCaptured > 0 || removedCompleted > 0) {
        cachedJournalData = {
          ...cachedJournalData,
          workspace: {
            ...cachedJournalData.workspace,
            notesSummary: {
              ...prevSummary,
              totalCount: Math.max(0, prevSummary.totalCount - removedCaptured - removedCompleted),
              completedTasksCount: Math.max(0, prevSummary.completedTasksCount - removedCompleted),
              capturedNotes: nextCaptured,
              completedTasks: nextCompleted,
            },
          },
        }
      }
    }
    journalViewRef?.removeMemoFromEvidence(id)
    goalsViewRef?.removeDeletedMemo(id)
    personDossierRef?.removeDeletedMemo(id)
    if (scheduleItemsList.some((item) => item.outcomeMemoId === id)) {
      scheduleItemsList = scheduleItemsList.map((item) =>
        item.outcomeMemoId === id ? { ...item, outcomeMemoId: null } : item,
      )
    }
    if (attachmentItems.some((item) => item.memoId === id)) {
      attachmentItems = attachmentItems.filter((item) => item.memoId !== id)
    }
  }

  async function performDelete(id: string, deleteAttachments: boolean, permanent: boolean) {
    const previousMemos = memos
    const previousTasksMemos = tasksMemos
    const previousCalendarMemos = calendarMemos
    const previousTrashMemos = trashMemos
    const previousCachedJournalData = cachedJournalData
    const previousScheduleItems = scheduleItemsList
    const previousAttachmentItems = attachmentItems
    const previousStats = stats
    const previousFilteredTotal = filteredTotal
    const targetMemo = findMemoCandidate(id)
    const wasInMemos = memos.some((m) => m.id === id)
    const isLockedMemo = Boolean(targetMemo?.space && lockedSpaceSet.has(targetMemo.space))
    const isTask = targetMemo ? isTaskMemo(targetMemo) : false

    if (permanent) {
      trashMemos = trashMemos.filter((m) => m.id !== id)
      if (!isLockedMemo) {
        stats = {
          ...stats,
          trashCount: Math.max(0, (stats.trashCount ?? 0) - 1),
        }
      }
    } else {
      memos = memos.filter((m) => m.id !== id)
      tasksMemos = tasksMemos.filter((m) => m.id !== id)
      if (!isLockedMemo) {
        stats = {
          ...stats,
          total: Math.max(0, stats.total - 1),
          pinnedCount: targetMemo?.isPinned ? Math.max(0, stats.pinnedCount - 1) : stats.pinnedCount,
          tasksCount: isTask ? Math.max(0, stats.tasksCount - 1) : stats.tasksCount,
          trashCount: (stats.trashCount ?? 0) + 1,
        }
      }
      if (wasInMemos) {
        filteredTotal = Math.max(0, filteredTotal - 1)
      }
    }
    calendarMemos = calendarMemos.filter((m) => m.id !== id)
    pruneDeletedMemoFromDerivedViews(id)
    if (drawerOpen && (drawerMemoId === id || drawerMemo?.id === id)) {
      closeNoteRightDrawer()
    }
    if (permanent) {
      toast.success(`${isTask ? "Task" : "Note"} permanently deleted`)
    } else {
      toast.success(`${isTask ? "Task" : "Note"} moved to Recycle Bin`, {
        id: RECYCLE_BIN_TOAST_ID,
        class: "toast-open-recycle",
        description: "Open Recycle Bin",
      })
    }

    try {
      const params = new URLSearchParams()
      if (deleteAttachments) params.set("attachments", "delete")
      if (permanent) params.set("permanent", "true")
      const query = params.toString()
      const res = await fetch(`/api/notes/${id}${query ? `?${query}` : ""}`, {
        method: "DELETE",
      })
      if (!res.ok) throw new Error("Failed to delete note")
      const data = (await res.json().catch(() => ({}))) as {
        softDeleted?: boolean
        memo?: MemoItem | null
      }
      if (data.softDeleted && data.memo && activeView === "trash") {
        trashMemos = [data.memo, ...trashMemos.filter((m) => m.id !== id)]
      }
      fetchStats()
      if (activeView === "trash") {
        void fetchTrashMemos()
      }
    } catch {
      memos = previousMemos
      tasksMemos = previousTasksMemos
      calendarMemos = previousCalendarMemos
      trashMemos = previousTrashMemos
      cachedJournalData = previousCachedJournalData
      scheduleItemsList = previousScheduleItems
      attachmentItems = previousAttachmentItems
      stats = previousStats
      filteredTotal = previousFilteredTotal
      if (activeView === "journal") {
        void journalViewRef?.reload({ silent: true })
      }
      toast.dismiss(RECYCLE_BIN_TOAST_ID)
      toast.error("Failed to delete note")
    }
  }

  async function handleRestore(memo: MemoItem) {
    const previousTrash = trashMemos
    const previousStats = stats
    const isTask = isTaskMemo(memo)
    const isLockedMemo = Boolean(memo.space && lockedSpaceSet.has(memo.space))

    trashMemos = trashMemos.filter((m) => m.id !== memo.id)
    if (!isLockedMemo) {
      stats = {
        ...stats,
        total: stats.total + 1,
        pinnedCount: memo.isPinned ? stats.pinnedCount + 1 : stats.pinnedCount,
        tasksCount: isTask ? stats.tasksCount + 1 : stats.tasksCount,
        trashCount: Math.max(0, (stats.trashCount ?? 0) - 1),
      }
    }
    toast.success(`${isTask ? "Task" : "Note"} restored`)

    try {
      const res = await fetch(`/api/notes/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      })
      if (!res.ok) throw new Error("Failed to restore")
      fetchStats()
      if (activeView === "trash") {
        void fetchTrashMemos()
      }
    } catch {
      trashMemos = previousTrash
      stats = previousStats
      toast.error("Failed to restore")
    }
  }

  async function handleEmptyTrash() {
    if (trashMemos.length === 0 || isEmptyingTrash) return
    if (!confirm("Permanently delete all items in the Recycle Bin? This cannot be undone.")) return

    isEmptyingTrash = true
    const previousTrash = trashMemos
    const previousStats = stats
    const previousTrashStats = trashStats
    trashMemos = []
    stats = { ...stats, trashCount: 0 }
    trashStats = {
      total: 0,
      pinnedCount: 0,
      tasksCount: 0,
      tags: [],
      spaces: stats.spaces.map((sp) => ({ ...sp, count: 0 })),
    }
    toast.success("Recycle Bin emptied")

    try {
      const res = await fetch("/api/notes/trash", { method: "DELETE" })
      if (!res.ok) throw new Error("Failed to empty Recycle Bin")
      fetchStats()
    } catch {
      trashMemos = previousTrash
      stats = previousStats
      trashStats = previousTrashStats
      toast.error("Failed to empty Recycle Bin")
    } finally {
      isEmptyingTrash = false
    }
  }

  function clearDraft() {
    try {
      localStorage.removeItem("notes_draft_content")
    } catch {}
  }

  function fetchStats() {
    journalInitialSsrFresh = false
    void fetchMemos({ silent: true })
    if (activeView === "tasks") {
      void fetchTasksMemos()
    } else if (activeView === "calendar") {
      void fetchCalendarMemos()
    } else if (activeView === "attachments") {
      void fetchAttachments()
    } else if (activeView === "trash") {
      void fetchTrashMemos()
    } else if (activeView === "journal") {
      void journalViewRef?.reload({ silent: true })
    } else if (activeView === "life") {
      void fetchLifeWorkspace({ silent: true })
    }
    if (activeView !== "journal") {
      cachedJournalData = null
    }
  }

  async function refreshCurrentViewData(options: { manual?: boolean } = {}) {
    const isManual = Boolean(options.manual)
    if (isRefreshingData || (offline.offline && offlineView === activeView)) return
    if (!isManual && Date.now() - lastAutoRefreshAt < AUTO_REFRESH_COOLDOWN_MS) {
      return
    }
    if (!isManual && activeView === "journal" && journalViewRef?.hasUnsavedChanges()) {
      return
    }

    lastAutoRefreshAt = Date.now()
    if (isManual) {
      isRefreshingData = true
      void checkForPwaUpdates(true)
    }

    try {
      const tasks: Promise<unknown>[] = [fetchMemos({ silent: true })]
      if (activeView === "tasks") {
        tasks.push(fetchTasksMemos())
      } else if (activeView === "calendar") {
        tasks.push(fetchCalendarMemos(), fetchRelationships({ silent: true }))
      } else if (activeView === "attachments") {
        tasks.push(fetchAttachments({ silent: !isManual }))
      } else if (activeView === "trash") {
        tasks.push(fetchTrashMemos())
      } else if (activeView === "people") {
        tasks.push(fetchRelationships({ silent: !isManual }))
      } else if (activeView === "goals") {
        tasks.push(fetchGoals({ silent: !isManual }))
      } else if (activeView === "journal") {
        tasks.push(journalViewRef?.reload({ silent: !isManual }) ?? Promise.resolve())
      } else if (activeView === "life") {
        tasks.push(fetchLifeWorkspace({ silent: !isManual }))
      } else if (isNotesModuleView(activeView) && isManual) {
        // A module owns its data: a manual refresh remounts it so it loads again.
        moduleRefreshKey += 1
      }
      await Promise.allSettled(tasks)
    } finally {
      if (isManual) {
        isRefreshingData = false
      }
    }
  }

  async function copyNoteContent(id: string, content: string): Promise<boolean> {
    const ok = await copyToClipboard(content)
    if (ok) {
      copiedContentNoteId = id
      if (copiedContentTimer) clearTimeout(copiedContentTimer)
      copiedContentTimer = setTimeout(() => {
        copiedContentNoteId = null
      }, 2000)
      toast.success("Copied note content!")
    } else {
      toast.error("Failed to copy note")
    }
    return ok
  }

  function copyPublicLink(id: string) {
    if (typeof window === "undefined") return
    const url = `${window.location.origin}/notes/${id}`

    const onSuccess = () => {
      copiedNoteId = id
      if (copiedTimer) clearTimeout(copiedTimer)
      copiedTimer = setTimeout(() => {
        copiedNoteId = null
      }, 2000)
      toast.success("Copied note link to clipboard!")
    }

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(onSuccess)
        .catch(() => {
          fallbackCopyText(url, onSuccess)
        })
    } else {
      fallbackCopyText(url, onSuccess)
    }
  }

  function fallbackCopyText(text: string, onSuccess: () => void) {
    try {
      const textarea = document.createElement("textarea")
      textarea.value = text
      textarea.style.position = "fixed"
      textarea.style.opacity = "0"
      document.body.appendChild(textarea)
      textarea.focus()
      textarea.select()
      const successful = document.execCommand("copy")
      document.body.removeChild(textarea)
      if (successful) {
        onSuccess()
      } else {
        toast.error("Failed to copy link")
      }
    } catch {
      toast.error("Failed to copy link")
    }
  }

  function focusModalEditor() {
    // Flush DOM updates synchronously so .focus() runs inside the user's tap gesture (required for mobile keyboards).
    flushSync()
    if (modalEditor?.focus) {
      modalEditor.focus()
    } else {
      document
        .querySelector<HTMLTextAreaElement>(".note-dialog .carta-input textarea, .note-dialog textarea")
        ?.focus()
    }
  }

  const isMobileTasksNew = $derived(windowWidth <= 679 && activeView === "tasks")

  function openHeaderNewNoteModal() {
    if (isMobileTasksNew) {
      openNewNoteModal({
        taskDefaults: {
          taskEnabled: true,
          dueDate:
            taskScope === "today" || taskScope === "agenda"
              ? formatDateKey(new Date())
              : undefined,
          openMetaSection: "task",
        },
      })
      return
    }
    openNewNoteModal()
  }

  function openNewNoteModal(
    options: {
      skipUrlSync?: boolean
      initialContent?: string
      taskDefaults?: {
        taskEnabled?: boolean
        dueDate?: string
        taskStatus?: TaskStatus
        openMetaSection?: "task" | "geo" | "custom"
      }
    } = {},
  ) {
    lastFocusedBeforeNoteModal =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    pendingEditMemoId = null
    pendingNewModal = false
    modalMode = "create"
    modalMemoId = null
    modalContent = options.initialContent !== undefined ? options.initialContent : newContent || ""
    modalVisibility = newVisibility ? (newVisibility.toUpperCase() as "PRIVATE" | "PROTECTED" | "PUBLIC") : "PRIVATE"
    modalMaturity = "seedling"
    modalPassword = ""
    modalSpace = activeSpace && activeSpace !== DEFAULT_UNSPACED_SPACE_ID ? activeSpace : ""
    modalIsPinned = false
    modalExistingMetadata = null
    const defaultTaskForFilter = activeView !== "tasks" && filterOnlyTasks
    modalMetaState = createEmptyNoteDialogMetadata(
      options.taskDefaults ?? (defaultTaskForFilter ? { taskEnabled: true } : {}),
    )
    applyDefaultTemplateToNewModal()
    modalMetaInitialSnapshot = serializeDialogMetadataState(modalMetaState)
    modalMetaInitialSection =
      options.taskDefaults?.openMetaSection ??
      (options.taskDefaults || defaultTaskForFilter
        ? "task"
        : modalMetaState.customEntries.length > 0
          ? "custom"
          : null)
    loadEditor()
    isNoteModalOpen = true
    if (!options.skipUrlSync) {
      syncUrl()
    }
    void tick().then(() => {
      modalEditor?.resetAttachmentSession?.()
      if (showManualPasteFallback && manualPasteEl) {
        manualPasteEl.focus()
      } else {
        focusModalEditor()
      }
    })
  }

  function openManualPasteFallback() {
    showManualPasteFallback = true
    void tick().then(() => {
      manualPasteEl?.focus()
    })
  }

  async function applyClipboardPayloadToModal(payload: ClipboardReadResult) {
    const directPlaceholders = payload.images.map(
      (file, idx) => `![Uploading ${file.name || `image-${idx + 1}`}...]()`,
    )
    const incomingDraft = combineClipboardParts([payload.text, ...directPlaceholders])
    if (incomingDraft) {
      modalContent = appendClipboardContent(modalContent, incomingDraft)
    }
    showManualPasteFallback = false
    focusModalEditor()
    if (payload.images.length > 0 || payload.htmlImages.length > 0) {
      await resolveModalClipboardImages(payload, directPlaceholders)
    }
  }

  function handleManualPasteEvent(event: ClipboardEvent) {
    const payload = extractClipboardEventPayload(event.clipboardData)
    if (!payload.text && payload.images.length === 0 && payload.htmlImages.length === 0) {
      return
    }
    event.preventDefault()
    if (manualPasteEl) manualPasteEl.value = ""
    void applyClipboardPayloadToModal(payload)
  }

  function handleManualPasteInput(event: Event) {
    const target = event.currentTarget
    if (!(target instanceof HTMLTextAreaElement)) return
    const pasted = target.value.trim()
    if (!pasted) return
    target.value = ""
    modalContent = appendClipboardContent(modalContent, pasted)
    showManualPasteFallback = false
    focusModalEditor()
  }

  async function resolveModalClipboardImages(
    payload: ClipboardReadResult,
    directPlaceholders: string[],
  ) {
    const totalImages = payload.htmlImages.length + payload.images.length
    if (totalImages === 0) return

    const controller = new AbortController()
    clipboardUploadController = controller

    let result: { uploadedCount: number; failedCount: number; cancelled: boolean } = {
      uploadedCount: 0,
      failedCount: 0,
      cancelled: false,
    }

    isUploadingImage = true
    try {
      result = await resolveClipboardPayloadToMarkdown(payload, {
        signal: controller.signal,
        onProgress: (progress) => {
          clipboardUploadProgress = progress
        },
        onMediaUploaded: (asset) => {
          modalEditor?.trackSessionUpload?.(asset)
        },
        onHtmlImageResolved: (placeholder, replacementUrl) => {
          modalContent = replaceHtmlImagePlaceholder(modalContent, placeholder, replacementUrl)
        },
        onDirectImageResolved: (index, url) => {
          const file = payload.images[index]
          const placeholder = directPlaceholders[index]
          if (!placeholder) return
          if (url) {
            modalContent = modalContent.replace(
              placeholder,
              `![${file?.name || "clipboard-image"}](${url})`,
            )
          } else {
            modalContent = modalContent.replace(placeholder, "").replace(/\n{3,}/g, "\n\n").trim()
          }
        },
      })
    } finally {
      if (clipboardUploadController === controller) {
        clipboardUploadController = null
      }
      clipboardUploadProgress = null
      isUploadingImage = false
    }

    const { uploadedCount, failedCount, cancelled } = result

    if (cancelled) {
      toast.info(
        uploadedCount > 0
          ? `Upload cancelled (${uploadedCount} image(s) kept).`
          : "Clipboard image upload cancelled.",
      )
      return
    }

    if (uploadedCount > 0 && failedCount === 0) {
      toast.success(
        uploadedCount === 1
          ? "Clipboard image uploaded!"
          : `${uploadedCount} clipboard images uploaded!`,
      )
    } else if (uploadedCount > 0 && failedCount > 0) {
      toast.warning(
        `${uploadedCount} image(s) uploaded; ${failedCount} kept as original link or skipped.`,
      )
    } else if (failedCount > 0) {
      toast.warning(
        "Could not upload clipboard image(s); original image links kept where available.",
      )
    }
  }

  async function createNoteFromClipboard(mode: ClipboardCaptureMode = "modal") {
    if (isReadingClipboard || isSubmitting || isSaving) return
    isReadingClipboard = true

    try {
      const payload = await readClipboardContent()
      if (payload.unsupported) {
        toast.error("Clipboard access is not supported in this browser.")
        showManualPasteFallback = true
        openNewNoteModal()
        return
      }
      if (payload.permissionDenied) {
        toast.error(getClipboardPermissionDeniedMessage())
        showManualPasteFallback = true
        openNewNoteModal()
        return
      }
      if (!payload.text && payload.images.length === 0 && payload.htmlImages.length === 0) {
        toast.info("Clipboard is empty.")
        return
      }

      const hasImages = payload.images.length > 0 || payload.htmlImages.length > 0

      if (mode === "modal") {
        if (!hasImages) {
          openNewNoteModal({
            initialContent: appendClipboardContent(newContent, payload.text),
          })
          return
        }

        const directPlaceholders = payload.images.map(
          (file, idx) => `![Uploading ${file.name || `image-${idx + 1}`}...]()`,
        )
        const initialDraft = combineClipboardParts([payload.text, ...directPlaceholders])
        openNewNoteModal({
          initialContent: appendClipboardContent(newContent, initialDraft),
        })

        await resolveModalClipboardImages(payload, directPlaceholders)
        return
      }

      // Quick-save mode: immediately convert HTML, upload all images in-place, and save private note
      isSubmitting = true
      const controller = new AbortController()
      const totalImages = payload.htmlImages.length + payload.images.length
      const pendingToastId = hasImages
        ? toast.loading(
            totalImages === 1
              ? "Uploading clipboard image..."
              : `Uploading clipboard images (0/${totalImages})...`,
            {
              action: {
                label: "Cancel",
                onClick: () => controller.abort(),
              },
            },
          )
        : undefined
      try {
        const resolved = await resolveClipboardPayloadToMarkdown(payload, {
          signal: controller.signal,
          onProgress: (progress) => {
            if (pendingToastId === undefined || progress.cancelled) return
            toast.loading(formatClipboardProgressLabel(progress), {
              id: pendingToastId,
              action: {
                label: "Cancel",
                onClick: () => controller.abort(),
              },
            })
          },
        })
        if (resolved.cancelled) {
          toast.info("Clipboard note save cancelled.", { id: pendingToastId })
          return
        }
        if (!resolved.markdown) {
          if (pendingToastId !== undefined) toast.dismiss(pendingToastId)
          toast.error("Could not extract content from clipboard.")
          return
        }

        const targetSpace =
          activeSpace && activeSpace !== DEFAULT_UNSPACED_SPACE_ID ? activeSpace.trim() : null

        const res = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: resolved.markdown,
            visibility: "private",
            isPinned: false,
            space: targetSpace,
          }),
        })

        if (!res.ok) throw new Error("Failed to save note")
        const data = await res.json()
        const created = (data.memo || data) as MemoItem
        applyCreatedMemo(created)
        const summary =
          resolved.failedCount > 0
            ? `Note saved (${resolved.failedCount} image(s) kept as original links).`
            : "Note saved from clipboard!"
        toast.success(summary, {
          id: pendingToastId,
          action: {
            label: "Edit",
            onClick: () => startEdit(created),
          },
        })
        void fetchMemos({ silent: true })
        fetchStats()
      } catch {
        toast.error("Failed to save clipboard note", { id: pendingToastId })
      } finally {
        isSubmitting = false
      }
    } finally {
      isReadingClipboard = false
    }
  }

  async function pasteClipboardIntoModal() {
    if (isReadingClipboard || isSaving) return
    isReadingClipboard = true
    try {
      const payload = await readClipboardContent()
      if (payload.unsupported) {
        toast.error("Clipboard access is not supported in this browser.")
        openManualPasteFallback()
        return
      }
      if (payload.permissionDenied) {
        toast.error(getClipboardPermissionDeniedMessage())
        openManualPasteFallback()
        return
      }
      if (!payload.text && payload.images.length === 0 && payload.htmlImages.length === 0) {
        toast.info("Clipboard is empty.")
        return
      }

      await applyClipboardPayloadToModal(payload)
    } finally {
      isReadingClipboard = false
    }
  }

  function startEdit(memo: MemoItem, options: { skipUrlSync?: boolean } = {}) {
    if (offline.offline) {
      toast.info(messages["offline.edit.readOnly"], { id: "offline-read-only" })
      void openNoteRightDrawer(memo.id, options)
      return
    }
    lastFocusedBeforeNoteModal =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    pendingEditMemoId = null
    pendingNewModal = false
    modalMode = "edit"
    modalMemoId = memo.id
    modalContent = memo.content
    modalVisibility = memo.visibility ? (memo.visibility.toUpperCase() as "PRIVATE" | "PROTECTED" | "PUBLIC") : "PRIVATE"
    modalMaturity = isMemoMaturity(memo.maturity) ? memo.maturity : "seedling"
    modalPassword = ""
    modalSpace = memo.space || ""
    modalIsPinned = Boolean(memo.isPinned)
    modalExistingMetadata = memo.metadata ?? null
    modalMetaState = extractNoteDialogMetadata(memo.metadata)
    modalMetaInitialSnapshot = serializeDialogMetadataState(modalMetaState)
    modalMetaInitialSection = null
    loadEditor()
    isNoteModalOpen = true
    if (!options.skipUrlSync) {
      syncUrl()
    }
    void tick().then(() => {
      modalEditor?.resetAttachmentSession?.()
      focusModalEditor()
    })
  }

  function closeNoteModal(options: { skipUrlSync?: boolean; saved?: boolean } = {}) {
    clipboardUploadController?.abort()
    if (!options.saved && modalEditor?.discardPendingAttachmentChanges) {
      const keepUrls = extractMemoAttachmentRefs(newContent).map((ref) => ref.url)
      void modalEditor.discardPendingAttachmentChanges({ keepUrls })
    }
    isNoteModalOpen = false
    showManualPasteFallback = false
    pendingEditMemoId = null
    pendingNewModal = false
    modalMemoId = null
    modalPassword = ""
    modalExistingMetadata = null
    modalMetaInitialSection = null
    if (!options.skipUrlSync) {
      syncUrl()
    }
    const restoreTarget = lastFocusedBeforeNoteModal
    lastFocusedBeforeNoteModal = null
    if (restoreTarget) {
      void tick().then(() => {
        if (restoreTarget.isConnected) {
          restoreTarget.focus()
        }
      })
    }
    queueMicrotask(() => maybeRunPendingAutoUpdate())
  }

  async function handleModalSave() {
    if (!modalContent.trim()) return
    isSaving = true

    if (modalMode === "create") {
      if (modalVisibility === "PROTECTED" && !modalPassword.trim()) {
        toast.error("Please enter a password for protected note")
        isSaving = false
        return
      }
      try {
        const renamesOk = (await modalEditor?.commitPendingRenames?.()) ?? true
        if (!renamesOk) {
          isSaving = false
          return
        }
        const mergedMetadata = toMemoMetadataPatch(
          mergeNoteDialogMetadata(modalExistingMetadata, modalMetaState),
        )
        const res = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: modalContent.trim(),
            visibility: modalVisibility.toLowerCase(),
            maturity: modalMaturity,
            password: modalVisibility === "PROTECTED" ? modalPassword.trim() : null,
            space: modalSpace.trim() || null,
            isPinned: modalIsPinned,
            metadata: mergedMetadata,
          }),
        })
        if (res.ok) {
          const data = await res.json()
          const created = data.memo || data
          await modalEditor?.commitPendingDeletes?.()
          applyCreatedMemo(created)
          newContent = ""
          clearDraft()
          closeNoteModal({ saved: true })
          toast.success("Note saved!")
          fetchStats()
          if (activeView === "attachments" || attachmentItems.length > 0) {
            void fetchAttachments()
          }
        } else {
          toast.error("Failed to save note")
        }
      } catch {
        toast.error("Network error saving note")
      } finally {
        isSaving = false
        maybeRunPendingAutoUpdate()
      }
    } else if (modalMode === "edit" && modalMemoId) {
      try {
        const renamesOk = (await modalEditor?.commitPendingRenames?.()) ?? true
        if (!renamesOk) {
          isSaving = false
          return
        }
        const mergedMetadata = toMemoMetadataPatch(
          mergeNoteDialogMetadata(modalExistingMetadata, modalMetaState),
        )
        const res = await fetch(`/api/notes/${modalMemoId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: modalContent.trim(),
            visibility: modalVisibility.toLowerCase(),
            maturity: modalMaturity,
            password: modalVisibility === "PROTECTED" ? (modalPassword.trim() || undefined) : null,
            space: modalSpace.trim() || null,
            isPinned: modalIsPinned,
            metadata: mergedMetadata,
          }),
        })
        if (res.ok) {
          const data = await res.json()
          const updated = (data.memo || data) as MemoItem
          await modalEditor?.commitPendingDeletes?.()
          syncMemoAcrossViews(updated)
          closeNoteModal({ saved: true })
          toast.success("Note updated!")
          fetchStats()
          if (activeView === "attachments" || attachmentItems.length > 0) {
            void fetchAttachments()
          }
        } else {
          toast.error("Failed to update note")
        }
      } catch {
        toast.error("Failed to update note")
      } finally {
        isSaving = false
        maybeRunPendingAutoUpdate()
      }
    }
  }

  async function handleQuickCreateSpace(name: string): Promise<boolean> {
    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", name }),
      })
      if (res.ok) {
        const data = await res.json()
        stats = data.stats ?? { ...stats, spaces: data.spaces }
        toast.success(`Space "${name}" created!`)
        return true
      }
      const errData = await res.json().catch(() => null)
      toast.error(errData?.message || "Failed to create space")
      return false
    } catch {
      toast.error("Failed to create space")
      return false
    }
  }

  async function handleCreateSpace() {
    const name = newSpaceInput.trim()
    if (!name) return
    isSpaceActionLoading = true
    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", name }),
      })
      if (res.ok) {
        const data = await res.json()
        stats = data.stats ?? { ...stats, spaces: data.spaces }
        newSpaceInput = ""
        toast.success(`Space "${name}" created!`)
      } else {
        const errData = await res.json().catch(() => null)
        toast.error(errData?.message || "Failed to create space")
      }
    } catch {
      toast.error("Error creating space")
    } finally {
      isSpaceActionLoading = false
    }
  }

  function handleUnlockSpacePasscode(
    candidate: string,
    source: "gate" | "manager" = "gate",
  ): boolean {
    if (!verifySpacePasscode(candidate)) {
      toast.error("Incorrect passcode")
      if (source === "manager") {
        spaceManagerUnlockError = "Incorrect passcode."
        spaceManagerUnlockShakeKey += 1
        clearTimeout(managerUnlockClearTimer)
        managerUnlockClearTimer = setTimeout(() => {
          managerUnlockController.clear()
          spaceManagerUnlockInput = ""
          managerUnlockController.focus()
        }, 360)
      } else {
        spacePasscodeError = "Incorrect passcode."
        spacePasscodeShakeKey += 1
        clearTimeout(gatePasscodeClearTimer)
        gatePasscodeClearTimer = setTimeout(() => {
          gatePasscodeController.clear()
          spacePasscodeInput = ""
          gatePasscodeController.focus()
        }, 360)
      }
      return false
    }
    clearTimeout(gatePasscodeClearTimer)
    clearTimeout(managerUnlockClearTimer)
    const now = Date.now()
    passcodeNowTick = now
    spaceUnlockedUntil = unlockSpacePasscode(DEFAULT_SPACE_UNLOCK_TIMEOUT_MS, now)
    spacePasscodeInput = ""
    spaceManagerUnlockInput = ""
    spacePasscodeError = ""
    spaceManagerUnlockError = ""
    toast.success("Locked spaces unlocked for 15 minutes")
    return true
  }

  function handleLockSpacePasscodeNow() {
    clearTimeout(gatePasscodeClearTimer)
    clearTimeout(managerUnlockClearTimer)
    lockSpacePasscodeNow()
    syncSpacePasscodeState()
    spacePasscodeInput = ""
    spaceManagerUnlockInput = ""
    spacePasscodeError = ""
    spaceManagerUnlockError = ""
    toast.success("Locked spaces relocked")
  }

  function handleSaveSpacePasscode() {
    if (!isValidSpacePasscode(spaceManagerPasscodeInput)) {
      toast.error(`Passcode must be ${SPACE_PASSCODE_LENGTH} digits`)
      return
    }
    setStoredSpacePasscode(spaceManagerPasscodeInput)
    const now = Date.now()
    passcodeNowTick = now
    hasSpacePasscode = true
    spaceUnlockedUntil = unlockSpacePasscode(DEFAULT_SPACE_UNLOCK_TIMEOUT_MS, now)
    spaceManagerPasscodeInput = ""
    isEditingSpacePasscode = false
    showManagerNewPasscode = false
    spacePasscodeError = ""
    spaceManagerUnlockError = ""
    toast.success("4-digit passcode saved (15 min timeout, synced across tabs)")
  }

  function handleClearSpacePasscode() {
    if (hasSpacePasscode && !isSpacePasscodeUnlocked) {
      toast.error("Unlock with your current passcode first")
      return
    }
    clearStoredSpacePasscode()
    syncSpacePasscodeState()
    spaceManagerPasscodeInput = ""
    isEditingSpacePasscode = false
    showManagerNewPasscode = false
    spacePasscodeError = ""
    spaceManagerUnlockError = ""
    toast.success("Soft passcode removed")
  }

  async function handleToggleSpaceLock(spaceName: string, locked: boolean) {
    if (!locked && hasSpacePasscode && !isSpacePasscodeUnlocked) {
      toast.error("Unlock with your passcode first")
      return
    }
    const previousStats = stats
    stats = {
      ...stats,
      spaces: stats.spaces.map((sp) => (sp.name === spaceName ? { ...sp, locked } : sp)),
    }
    toast.success(
      locked
        ? `Space "${spaceName}" locked (excluded from All Spaces)`
        : `Space "${spaceName}" unlocked (included in All Spaces)`,
    )

    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_locked", spaceName, locked }),
      })
      if (res.ok) {
        const data = await res.json()
        stats = data.stats ?? { ...stats, spaces: data.spaces }
        fetchStats()
      } else {
        const errData = await res.json().catch(() => null)
        stats = previousStats
        toast.error(errData?.message || "Failed to update space lock")
      }
    } catch {
      stats = previousStats
      toast.error("Error updating space lock")
    }
  }

  async function handleRenameSpace(oldName: string) {
    if (lockedSpaceSet.has(oldName) && !isSpacePasscodeUnlocked) {
      toast.error("Unlock with your passcode first")
      return
    }
    const newName = renameSpaceInput.trim()
    if (!newName || newName === oldName) {
      editingSpaceName = null
      return
    }
    const previousStats = stats
    const previousActiveSpace = activeSpace
    stats = {
      ...stats,
      spaces: stats.spaces.map((sp) => (sp.name === oldName ? { ...sp, name: newName } : sp)),
    }
    if (activeSpace === oldName) {
      activeSpace = newName
      syncUrl()
    }
    editingSpaceName = null
    renameSpaceInput = ""
    toast.success(`Renamed to "${newName}"`)

    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rename", oldName, newName }),
      })
      if (res.ok) {
        const data = await res.json()
        stats = data.stats ?? { ...stats, spaces: data.spaces }
        fetchStats()
      } else {
        const errData = await res.json().catch(() => null)
        stats = previousStats
        if (activeSpace !== previousActiveSpace) {
          activeSpace = previousActiveSpace
          syncUrl()
        }
        toast.error(errData?.message || "Failed to rename space")
      }
    } catch {
      stats = previousStats
      if (activeSpace !== previousActiveSpace) {
        activeSpace = previousActiveSpace
        syncUrl()
      }
      toast.error("Error renaming space")
    }
  }

  async function handleMergeSpaces(sourceName: string) {
    if (lockedSpaceSet.has(sourceName) && !isSpacePasscodeUnlocked) {
      toast.error("Unlock with your passcode first")
      return
    }
    const targetName = mergeTargetSpace.trim()
    if (!targetName || targetName === sourceName) {
      mergingSpaceName = null
      return
    }
    const sourceLabel =
      sourceName === DEFAULT_UNSPACED_SPACE_ID
        ? `${DEFAULT_UNSPACED_SPACE_LABEL} (Default)`
        : sourceName
    const targetLabel =
      targetName === DEFAULT_UNSPACED_SPACE_ID
        ? `${DEFAULT_UNSPACED_SPACE_LABEL} (Default)`
        : targetName
    if (!confirm(`Merge all notes from "${sourceLabel}" into "${targetLabel}"?`)) return

    const previousStats = stats
    const previousActiveSpace = activeSpace
    const sourceCount =
      sourceName === DEFAULT_UNSPACED_SPACE_ID
        ? unspacedCount
        : (stats.spaces.find((sp) => sp.name === sourceName)?.count ?? 0)
    stats = {
      ...stats,
      spaces: stats.spaces
        .filter((sp) => sp.name !== sourceName)
        .map((sp) =>
          sp.name === targetName ? { ...sp, count: sp.count + sourceCount } : sp,
        ),
    }
    if (activeSpace === sourceName) {
      activeSpace = targetName === DEFAULT_UNSPACED_SPACE_ID ? null : targetName
      syncUrl()
    }
    mergingSpaceName = null
    mergeTargetSpace = ""
    toast.success(`Merged "${sourceLabel}" into "${targetLabel}"`)

    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "merge", sourceName, targetName }),
      })
      if (res.ok) {
        const data = await res.json()
        stats = data.stats ?? { ...stats, spaces: data.spaces }
        fetchStats()
      } else {
        const errData = await res.json().catch(() => null)
        stats = previousStats
        if (activeSpace !== previousActiveSpace) {
          activeSpace = previousActiveSpace
          syncUrl()
        }
        toast.error(errData?.message || "Failed to merge spaces")
      }
    } catch {
      stats = previousStats
      if (activeSpace !== previousActiveSpace) {
        activeSpace = previousActiveSpace
        syncUrl()
      }
      toast.error("Error merging spaces")
    }
  }

  async function handleDeleteSpace(spaceName: string, count: number) {
    if (lockedSpaceSet.has(spaceName) && !isSpacePasscodeUnlocked) {
      toast.error("Unlock with your passcode first")
      return
    }
    let deleteNotes = false
    if (count > 0) {
      const choice = confirm(
        `Space "${spaceName}" has ${count} note(s).\n\nClick OK to KEEP all notes (unassign from space).\nClick Cancel to abort.`,
      )
      if (!choice) return
      deleteNotes = false
    } else {
      if (!confirm(`Delete empty space "${spaceName}"?`)) return
    }

    const previousStats = stats
    const previousActiveSpace = activeSpace
    stats = {
      ...stats,
      spaces: stats.spaces.filter((sp) => sp.name !== spaceName),
    }
    if (activeSpace === spaceName) {
      activeSpace = null
      syncUrl()
    }
    toast.success(`Space "${spaceName}" removed`)

    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", spaceName, deleteNotes }),
      })
      if (res.ok) {
        const data = await res.json()
        stats = data.stats ?? { ...stats, spaces: data.spaces }
        fetchStats()
      } else {
        const errData = await res.json().catch(() => null)
        stats = previousStats
        if (activeSpace !== previousActiveSpace) {
          activeSpace = previousActiveSpace
          syncUrl()
        }
        toast.error(errData?.message || "Failed to remove space")
      }
    } catch {
      stats = previousStats
      if (activeSpace !== previousActiveSpace) {
        activeSpace = previousActiveSpace
        syncUrl()
      }
      toast.error("Error removing space")
    }
  }

  async function insertModalImageFile(file: File) {
    isUploadingImage = true
    try {
      const result = await uploadNoteMediaFile(file)
      if (!result.url) {
        toast.error(result.error || "Upload failed")
        return
      }
      if (result.asset) {
        modalEditor?.trackSessionUpload?.(result.asset)
      }
      if (modalEditor?.appendMarkdown) {
        modalEditor.appendMarkdown(`![${file.name || "image"}](${result.url})`)
      } else {
        const pad = modalContent.length > 0 && !modalContent.endsWith("\n") ? "\n" : ""
        modalContent = `${modalContent}${pad}![${file.name || "image"}](${result.url})\n`
      }
      toast.success("Image embedded!")
    } finally {
      isUploadingImage = false
    }
  }

  async function handleModalPaste(e: ClipboardEvent) {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile()
        if (!file) continue
        e.preventDefault()
        await insertModalImageFile(file)
        return
      }
    }
  }

  function handleModalDrop(e: DragEvent) {
    if (!e.dataTransfer?.files?.length) return
    const file = e.dataTransfer.files[0]
    if (file.type.startsWith("image/")) {
      e.preventDefault()
      insertModalImageFile(file)
    }
  }

  async function handleModalFileSelect(e: Event) {
    const input = e.target as HTMLInputElement
    if (!input.files || input.files.length === 0) return
    const file = input.files[0]
    await insertModalImageFile(file)
    input.value = ""
  }

  function insertModalChecklist() {
    if (!modalTextarea) return
    const { selectionStart: start } = modalTextarea
    const lineStart = modalTextarea.value.lastIndexOf("\n", start - 1) + 1
    modalTextarea.setRangeText("- [ ] ", lineStart, lineStart, "end")
    modalContent = modalTextarea.value
    modalTextarea.focus()
    autoResize(modalTextarea)
  }

  function insertModalCodeBlock() {
    if (!modalTextarea) return
    const { selectionStart: start, selectionEnd: end } = modalTextarea
    const selected = modalTextarea.value.slice(start, end)
    const block = `\n\`\`\`\n${selected}\n\`\`\`\n`
    modalTextarea.setRangeText(block, start, end, "end")
    modalContent = modalTextarea.value
    modalTextarea.focus()
    autoResize(modalTextarea)
  }

  function insertModalLink() {
    if (!modalTextarea) return
    const { selectionStart: start, selectionEnd: end } = modalTextarea
    const selected = modalTextarea.value.slice(start, end)
    if (selected) {
      modalTextarea.setRangeText(`[${selected}](https://)`, start, end, "end")
    } else {
      modalTextarea.setRangeText("[title](https://)", start, end, "end")
    }
    modalContent = modalTextarea.value
    modalTextarea.focus()
  }

  function insertModalTagPrefix() {
    if (!modalTextarea) return
    const { selectionStart: start, selectionEnd: end } = modalTextarea
    modalTextarea.setRangeText("#", start, end, "end")
    modalContent = modalTextarea.value
    modalTextarea.focus()
  }

  function formatRelativeDate(isoStr: string | Date): string {
    const d = new Date(isoStr)
    const now = new Date()
    const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000)

    if (diffSec < 60) return "Just now"
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`

    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    })
  }

  // Draft Article with Lily helper (connects note to long-form post composer)
  function triggerDraftWithLily(memo: MemoItem) {
    const url = `/dash/posts/new?type=article&memo_source=${memo.id}`
    window.open(url, "_blank")
  }
  function handleWindowStorage(e: StorageEvent) {
    if (
      e.key === null ||
      e.key === SPACE_PASSCODE_STORAGE_KEY ||
      e.key === SPACE_UNLOCKED_UNTIL_STORAGE_KEY
    ) {
      syncSpacePasscodeState()
    }
  }

  function handleWindowFocusOrVisibility() {
    syncSpacePasscodeState()
  }

  async function loadNoteTemplates() {
    try {
      const res = await fetch("/api/notes/templates")
      if (!res.ok) return
      const data = await res.json()
      noteTemplates = data.templates ?? []
    } catch {}
  }

  async function loadSpaceViews() {
    try {
      const res = await fetch("/api/notes/views")
      if (!res.ok) return
      const data = await res.json()
      spaceViews = data.views ?? []
    } catch {}
  }

  function applyDefaultTemplateToNewModal() {
    const spaceName = modalSpace.trim()
    if (!spaceName) return
    const templateId = stats.spaces.find((sp) => sp.name === spaceName)?.defaultTemplateId
    const template = noteTemplates.find((item) => item.id === templateId)
    if (!template) return
    const stamped = applyTemplateToMetadata(
      mergeNoteDialogMetadata(null, modalMetaState),
      template,
      "create",
    )
    modalMetaState = extractNoteDialogMetadata(stamped)
    if (!modalContent.trim() && template.starterBody) {
      modalContent = template.starterBody
    }
    modalMetaInitialSection = "custom"
  }

  async function handleSetSpaceTemplate(spaceName: string, defaultTemplateId: string) {
    isSpaceActionLoading = true
    try {
      const res = await fetch("/api/notes/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_template",
          spaceName,
          defaultTemplateId: defaultTemplateId || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to set template")
      if (data.stats) stats = data.stats
      toast.success(defaultTemplateId ? "Default template assigned" : "Default template cleared")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to set template")
    } finally {
      isSpaceActionLoading = false
    }
  }
</script>

<svelte:window
  onkeydown={handleWindowKeydown}
  onclick={handleWindowClick}
  onstorage={handleWindowStorage}
  onfocus={handleWindowFocusOrVisibility}
/>
<svelte:document onvisibilitychange={handleWindowFocusOrVisibility} />

<div class="notes-container">
  {#snippet activeFiltersBar()}
    <div class="active-filters" role="region" aria-label="Active filters">
      <span class="filter-label">Filtering by:</span>
      {#if filterOnlyPinned}
        <button
          class="filter-chip"
          aria-label="Remove pinned filter"
          onclick={() => {
            filterOnlyPinned = false
            applyFilterChange()
          }}
        >
          <span class="chip-text">📌 Pinned only</span>
          <span class="chip-remove" aria-hidden="true">✕</span>
        </button>
      {/if}
      {#if filterOnlyTasks}
        <button
          class="filter-chip"
          aria-label="Remove tasks filter"
          onclick={() => {
            filterOnlyTasks = false
            applyFilterChange()
          }}
        >
          <span class="chip-text">☑️ Tasks only</span>
          <span class="chip-remove" aria-hidden="true">✕</span>
        </button>
      {/if}
      {#if activeTag}
        <button
          class="filter-chip"
          aria-label="Remove tag filter #{activeTag}"
          onclick={() => {
            activeTag = null
            applyFilterChange()
          }}
        >
          <span class="chip-text">#{activeTag}</span>
          <span class="chip-remove" aria-hidden="true">✕</span>
        </button>
      {/if}
      {#if activeSpace}
        <button
          class="filter-chip"
          aria-label="Remove space filter {activeSpace}"
          onclick={() => {
            activeSpace = null
            applyFilterChange()
          }}
        >
          <span class="chip-text">
            Space: {lockedSpaceSet.has(activeSpace) ? "🔒 " : ""}{activeSpace}
          </span>
          <span class="chip-remove" aria-hidden="true">✕</span>
        </button>
        {#if isActiveSpaceLocked && hasSpacePasscode && isSpacePasscodeUnlocked}
          <button
            type="button"
            class="filter-chip filter-chip-relock"
            title="Lock passcode-protected spaces immediately across all tabs"
            aria-label="Lock spaces now"
            onclick={handleLockSpacePasscodeNow}
          >
            <span class="chip-text">🔒 Lock now ({spacePasscodeRemainingMin}m)</span>
          </button>
        {/if}
      {/if}
      {#if activeDate}
        <button
          class="filter-chip"
          aria-label="Remove date filter {activeDate}"
          onclick={() => {
            activeDate = null
            applyFilterChange()
          }}
        >
          <span class="chip-text">Date: {activeDate}</span>
          <span class="chip-remove" aria-hidden="true">✕</span>
        </button>
      {/if}
      {#if searchQuery}
        <button
          class="filter-chip"
          aria-label="Remove search filter {searchQuery}"
          onclick={() => {
            searchQuery = ""
            applyFilterChange()
          }}
        >
          <span class="chip-text">"{searchQuery}"</span>
          <span class="chip-remove" aria-hidden="true">✕</span>
        </button>
      {/if}
      <button
        class="clear-all-btn"
        aria-label="Clear all active filters"
        onclick={clearAllFilters}
      >
        Clear all
      </button>
    </div>
  {/snippet}

  {#snippet primaryViewTabsControl()}
    <div class="primary-view-tabs" role="tablist" aria-label={messages["notesView.listLabel"]}>
      <button
        type="button"
        data-view="timeline"
        class="primary-view-tab"
        class:active={activeView === "timeline"}
        role="tab"
        aria-selected={activeView === "timeline"}
        title={viewTitles.timeline}
        aria-label={viewLabels.timeline}
        onclick={() => switchPrimaryView("timeline")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 19V5" />
          <path d="M8 19V5" />
          <path d="M12 19V5" />
          <path d="m16 6 4 13" />
        </svg>
        <span class="primary-view-label">{viewLabels.timeline}</span>
      </button>

      <button
        type="button"
        data-view="journal"
        class="primary-view-tab"
        class:active={activeView === "journal"}
        role="tab"
        aria-selected={activeView === "journal"}
        title={viewTitles.journal}
        aria-label={viewLabels.journal}
        onclick={() => switchPrimaryView("journal")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
        </svg>
        <span class="primary-view-label">{viewLabels.journal}</span>
      </button>

      <button
        type="button"
        data-view="people"
        class="primary-view-tab"
        class:active={activeView === "people"}
        role="tab"
        aria-selected={activeView === "people"}
        title={viewTitles.people}
        aria-label={viewLabels.people}
        onclick={() => switchPrimaryView("people")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <span class="primary-view-label">{viewLabels.people}</span>
      </button>

      <button
        type="button"
        data-view="goals"
        class="primary-view-tab"
        class:active={activeView === "goals"}
        role="tab"
        aria-selected={activeView === "goals"}
        title={viewTitles.goals}
        aria-label={viewLabels.goals}
        onclick={() => switchPrimaryView("goals")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="12" cy="12" r="2" />
        </svg>
        <span class="primary-view-label">{viewLabels.goals}</span>
      </button>

      <button
        type="button"
        data-view="tasks"
        class="primary-view-tab"
        class:active={activeView === "tasks"}
        role="tab"
        aria-selected={activeView === "tasks"}
        title={viewTitles.tasks}
        aria-label={viewLabels.tasks}
        onclick={() => switchPrimaryView("tasks")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="6" height="6" rx="1" />
          <path d="m3 17 2 2 4-4" />
          <path d="M13 6h8" />
          <path d="M13 12h8" />
          <path d="M13 18h8" />
        </svg>
        <span class="primary-view-label">{viewLabels.tasks}</span>
      </button>

      <button
        type="button"
        data-view="calendar"
        class="primary-view-tab"
        class:active={activeView === "calendar"}
        role="tab"
        aria-selected={activeView === "calendar"}
        title={viewTitles.calendar}
        aria-label={viewLabels.calendar}
        onclick={() => switchPrimaryView("calendar")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        <span class="primary-view-label">{viewLabels.calendar}</span>
      </button>

      <button
        type="button"
        data-view="life"
        class="primary-view-tab"
        class:active={activeView === "life"}
        role="tab"
        aria-selected={activeView === "life"}
        title={viewTitles.life}
        aria-label={viewLabels.life}
        onclick={() => switchPrimaryView("life")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
        <span class="primary-view-label">{viewLabels.life}</span>
      </button>

      {#if !hiddenModuleViews.includes("inbox") || activeView === "inbox"}
        <button
          type="button"
          data-view="inbox"
          class="primary-view-tab"
          class:active={activeView === "inbox"}
          role="tab"
          aria-selected={activeView === "inbox"}
          title={viewTitles.inbox}
          aria-label={inboxCount > 0
            ? `${viewLabels.inbox}, ${messages["notesView.inbox.count"].replace("{count}", String(inboxCount))}`
            : viewLabels.inbox}
          onclick={() => switchPrimaryView("inbox")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
            <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          </svg>
          <span class="primary-view-label">{viewLabels.inbox}
            {#if inboxCount > 0}
              <span class="primary-view-count" data-inbox-count>{inboxCount > 99 ? "99+" : inboxCount}</span>
            {/if}
          </span>
        </button>
      {/if}

      {#if !hiddenModuleViews.includes("assistant") || activeView === "assistant"}
        <button
          type="button"
          data-view="assistant"
          class="primary-view-tab"
          class:active={activeView === "assistant"}
          role="tab"
          aria-selected={activeView === "assistant"}
          title={viewTitles.assistant}
          aria-label={viewLabels.assistant}
          onclick={() => switchPrimaryView("assistant")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z" />
          </svg>
          <span class="primary-view-label">{viewLabels.assistant}</span>
        </button>
      {/if}

      {#if !hiddenModuleViews.includes("habits") || activeView === "habits"}
        <button
          type="button"
          data-view="habits"
          class="primary-view-tab"
          class:active={activeView === "habits"}
          role="tab"
          aria-selected={activeView === "habits"}
          title={viewTitles.habits}
          aria-label={viewLabels.habits}
          onclick={() => switchPrimaryView("habits")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m17 2 4 4-4 4" />
            <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
            <path d="m7 22-4-4 4-4" />
            <path d="M21 13v1a4 4 0 0 1-4 4H3" />
          </svg>
          <span class="primary-view-label">{viewLabels.habits}</span>
        </button>
      {/if}

      {#if !hiddenModuleViews.includes("money") || activeView === "money"}
        <button
          type="button"
          data-view="money"
          class="primary-view-tab"
          class:active={activeView === "money"}
          role="tab"
          aria-selected={activeView === "money"}
          title={viewTitles.money}
          aria-label={viewLabels.money}
          onclick={() => switchPrimaryView("money")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
            <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
          </svg>
          <span class="primary-view-label">{viewLabels.money}</span>
        </button>
      {/if}

      <button
        type="button"
        data-view="attachments"
        class="primary-view-tab"
        class:active={activeView === "attachments"}
        role="tab"
        aria-selected={activeView === "attachments"}
        title={viewTitles.attachments}
        aria-label={viewLabels.attachments}
        onclick={() => switchPrimaryView("attachments")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
        </svg>
        <span class="primary-view-label">{viewLabels.attachments}</span>
      </button>

      <button
        type="button"
        data-view="trash"
        class="primary-view-tab"
        class:active={activeView === "trash"}
        role="tab"
        aria-selected={activeView === "trash"}
        title={viewTitles.trash}
        aria-label={viewLabels.trash}
        onclick={() => switchPrimaryView("trash")}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h18" />
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </svg>
        <span class="primary-view-label">
          {viewLabels.trash}
          {#if (stats.trashCount ?? 0) > 0}
            <span class="primary-view-count">{stats.trashCount}</span>
          {/if}
        </span>
      </button>
    </div>
  {/snippet}

  {#snippet categoryFilterControl()}
    <div class="segmented-control" role="tablist" aria-label="Filter notes category">
      <button
        type="button"
        class="segmented-btn"
        class:active={!filterOnlyPinned && !filterOnlyTasks && !activeTag && !activeSpace && !activeDate}
        role="tab"
        aria-selected={!filterOnlyPinned && !filterOnlyTasks && !activeTag && !activeSpace && !activeDate}
        onclick={() => {
          filterOnlyPinned = false
          filterOnlyTasks = false
          activeTag = null
          activeSpace = null
          activeDate = null
          isMobileSidebarOpen = false
          applyFilterChange()
        }}
      >
        <span class="seg-icon">📝</span>
        <span class="seg-label">All</span>
        {#if !isSidebarViewStatsPending}
          <span class="seg-badge">{activeSidebarStats.total}</span>
        {/if}
      </button>
      <button
        type="button"
        class="segmented-btn"
        class:active={filterOnlyPinned}
        role="tab"
        aria-selected={filterOnlyPinned}
        onclick={() => {
          filterOnlyPinned = !filterOnlyPinned
          filterOnlyTasks = false
          isMobileSidebarOpen = false
          applyFilterChange()
        }}
      >
        <span class="seg-icon">📌</span>
        <span class="seg-label">Pinned</span>
        {#if !isSidebarViewStatsPending}
          <span class="seg-badge">{activeSidebarStats.pinnedCount}</span>
        {/if}
      </button>
      <button
        type="button"
        class="segmented-btn"
        class:active={filterOnlyTasks}
        role="tab"
        aria-selected={filterOnlyTasks}
        onclick={() => {
          filterOnlyTasks = !filterOnlyTasks
          filterOnlyPinned = false
          isMobileSidebarOpen = false
          applyFilterChange()
        }}
      >
        <span class="seg-icon">☑️</span>
        <span class="seg-label">Tasks</span>
        {#if !isSidebarViewStatsPending}
          <span class="seg-badge">{activeSidebarStats.tasksCount}</span>
        {/if}
      </button>
      <button
        type="button"
        class="segmented-btn"
        class:active={includeContactNotes}
        role="tab"
        aria-selected={includeContactNotes}
        title="Include private contact-only notes in main Notes feed"
        onclick={() => {
          includeContactNotes = !includeContactNotes
          isMobileSidebarOpen = false
          applyFilterChange()
        }}
      >
        <span class="seg-icon">👤</span>
        <span class="seg-label">Contacts</span>
      </button>
    </div>
  {/snippet}

  {#snippet spaceSelectControl(selectId: string)}
    <select
      id={selectId}
      class="space-dropdown"
      aria-label="Filter by space"
      value={activeSpace || ""}
      onchange={(e) => {
        const val = (e.target as HTMLSelectElement).value
        activeSpace = val ? val : null
        clearTimeout(gatePasscodeClearTimer)
        spacePasscodeInput = ""
        spacePasscodeError = ""
        if (isMobileSidebarOpen) isMobileSidebarOpen = false
        applyFilterChange()
      }}
    >
      <option value="">All Spaces{#if !isSidebarViewStatsPending} ({activeSidebarStats.total}){/if}</option>
      {#each activeSidebarStats.spaces as sp (sp.name)}
        <option value={sp.name}>
          {sp.locked ? "🔒 " : ""}{sp.name}{#if !isSidebarViewStatsPending} ({sp.count}){/if}
        </option>
      {/each}
    </select>
  {/snippet}

  {#snippet manageSpacesButton()}
    <button
      type="button"
      class="manage-spaces-btn"
      title="Manage Spaces (Add, Rename, Merge, Delete)"
      aria-label="Manage Spaces"
      onclick={() => setSpaceManagerOpen(true)}
    >
      ⚙️ Manage
    </button>
    <button
      type="button"
      class="manage-spaces-btn"
      title="Manage note templates"
      aria-label="Manage note templates"
      onclick={() => (isTemplatesModalOpen = true)}
    >
      Templates
    </button>
  {/snippet}

  <!-- Top App Bar -->
  <header class="notes-header">
    <div class="header-left">
      <button
        type="button"
        class="sidebar-toggle-btn"
        class:active={!isSidebarCollapsed}
        aria-label="Toggle sidebar"
        title="Toggle sidebar (Ctrl+B / ⌘B)"
        onclick={toggleSidebar}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="9" y1="3" x2="9" y2="21"></line>
        </svg>
        {#if hasActiveFilters}
          <span class="sidebar-filter-dot" aria-hidden="true"></span>
        {/if}
      </button>

      <div class="header-brand">
        <h1 class="header-title">Notes</h1>
      </div>

      <span class="header-divider header-divider--brand" aria-hidden="true"></span>

      <div class="header-pc-filters">
        <NotesPrimaryViewTabs
          {activeView}
          trashCount={stats.trashCount ?? 0}
          {inboxCount}
          hiddenViews={hiddenModuleViews}
          labels={viewLabels}
          titles={viewTitles}
          {messages}
          onSelect={(view) => switchPrimaryView(view)}
        />
      </div>
    </div>

    <div class="header-right">
      {#if hasAppUpdate}
        <button
          type="button"
          class="update-btn"
          disabled={isUpdatingApp}
          title={updateBadgeLabel
            ? `New version ${updateBadgeLabel} available — click to update`
            : "New version available — click to update"}
          aria-label={updateBadgeLabel
            ? `Update to ${updateBadgeLabel}`
            : "Update to new version"}
          onclick={() => void applyPwaUpdate()}
        >
          {isUpdatingApp ? "Updating..." : "↻ Update"}
        </button>
      {/if}
      {#if canInstall}
        <button class="install-btn" onclick={handleInstallApp}>
          📲 Install App
        </button>
      {/if}

      <div class="search-box">
        <svg
          class="search-box__icon"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          bind:this={searchInputEl}
          type="text"
          placeholder={activeView === "attachments"
            ? "Filter attachments..."
            : "Search notes..."}
          aria-label={activeView === "attachments" ? "Filter attachments" : "Search notes"}
          bind:value={searchQuery}
          oninput={handleSearchInput}
        />
        {#if searchQuery}
          <button
            class="clear-search"
            aria-label="Clear search query"
            onclick={() => {
              searchQuery = ""
              applyFilterChange()
            }}
          >
            ✕
          </button>
        {:else}
          <kbd class="search-box__kbd" aria-hidden="true">/</kbd>
        {/if}
      </div>

      <!-- One group for every action button, so phones can give them a row of their own. -->
      <div class="header-actions">
        <div class="header-quick-tools">
          <button
            type="button"
            class="refresh-header-btn"
            class:is-refreshing={isRefreshingData}
            disabled={isRefreshingData}
            aria-label="Refresh notes data"
            title="Refresh data"
            onclick={() => void refreshCurrentViewData({ manual: true })}
          >
            <svg
              class="refresh-header-icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </svg>
            <span class="refresh-btn-label">{isRefreshingData ? "Refreshing..." : "Refresh"}</span>
          </button>
          <button
            type="button"
            class="lunar-header-btn"
            aria-label={messages["lunar.openAria"]}
            title={messages["lunar.openTitle"]}
            onclick={() => openLunarLookup()}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
            <span class="lunar-btn-label">{messages["lunar.navLabel"]}</span>
          </button>
          <button
            type="button"
            class="clipboard-note-btn"
            disabled={isReadingClipboard || isSubmitting}
            aria-label="Create note from clipboard"
            title="New note from clipboard (Shift+N · Shift+Click to quick-save)"
            onclick={(e) => void createNoteFromClipboard(e.shiftKey ? "quick" : "modal")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
              <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            </svg>
            <span class="clipboard-note-label">{isReadingClipboard ? "Reading..." : "Clipboard"}</span>
          </button>
        </div>

        <div class="header-new-group">
          <button
            type="button"
            class="new-note-btn"
            aria-label={isMobileTasksNew ? "Create new task" : "Create new note"}
            title={isMobileTasksNew ? "Create new task (N)" : "Create new note (N)"}
            onclick={openHeaderNewNoteModal}
          >
            <span class="plus-icon">+</span>
            <span class="new-note-label">New</span>
          </button>

          <DeepSeekPriceChip locale={resolvedLocale} onclick={toggleQuickDashboard} />
        </div>
      </div>

      <span class="header-divider header-divider--utilities" aria-hidden="true"></span>

      <div class="header-utilities">
        <NotificationBell locale={resolvedLocale} {messages} />
        <NotesAppUtilities
          locale={resolvedLocale}
          path={initialPath}
          search={initialUrlSearch}
          {messages}
          {isAdmin}
          onOpenQuick={openQuickDashboard}
        />
      </div>
    </div>
  </header>

  <OfflineStatus
    enabled={initialNotesSettings?.offline.enabled ?? false}
    locale={resolvedLocale}
    {messages}
    onStateChange={handleOfflineChange}
    onSynced={handleOfflineSynced}
  />

  <!-- Main Layout: Left Sidebar + Content Feed -->
  <div class="notes-layout">
    {#if isMobileSidebarOpen}
      <button
        type="button"
        class="mobile-backdrop"
        aria-label="Close sidebar overlay"
        onclick={() => (isMobileSidebarOpen = false)}
      ></button>
    {/if}

    <!-- Left Sidebar: Navigation, Spaces, Calendar, Tags (Independent scroll, Collapsible) -->
    <aside
      class="sidebar-column"
      class:collapsed={isSidebarCollapsed}
      class:mobile-open={isMobileSidebarOpen}
      aria-label="Sidebar navigation and filters"
    >
      {#if hasActiveFilters}
        <div class="mobile-sidebar-filters">
          {@render activeFiltersBar()}
        </div>
      {/if}

      <!-- Primary View Mode Switcher: Timeline | Journal | People | Goals | Tasks | Calendar | Attachments | Trash (Sidebar on mobile/tablet) -->
      <div class="sidebar-section primary-views-section">
        {@render primaryViewTabsControl()}
      </div>

      {#if activeView === "timeline" || activeView === "tasks" || activeView === "trash" || activeView === "people" || activeView === "goals"}
        <!-- Column Layout Switcher -->
        <div class="sidebar-section view-switcher-section">
          <div class="view-switcher" role="radiogroup" aria-label="View Layout">
            <button
              type="button"
              class="view-btn"
              class:active={viewMode === "single"}
              title="Single Column (Centered)"
              aria-label="Single column layout"
              aria-pressed={viewMode === "single"}
              onclick={() => changeViewMode("single")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/></svg>
              <span>1 Col</span>
            </button>
            <button
              type="button"
              class="view-btn"
              class:active={viewMode === "2-col"}
              title="2 Columns Grid"
              aria-label="2 columns layout"
              aria-pressed={viewMode === "2-col"}
              onclick={() => changeViewMode("2-col")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="18" rx="2"/><rect x="13" y="3" width="8" height="18" rx="2"/></svg>
              <span>2 Col</span>
            </button>
            <button
              type="button"
              class="view-btn"
              class:active={viewMode === "3-col"}
              title="3 Columns Grid"
              aria-label="3 columns layout"
              aria-pressed={viewMode === "3-col"}
              onclick={() => changeViewMode("3-col")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="5.5" height="18" rx="1.5"/><rect x="9.25" y="3" width="5.5" height="18" rx="1.5"/><rect x="16.5" y="3" width="5.5" height="18" rx="1.5"/></svg>
              <span>3 Col</span>
            </button>
            <button
              type="button"
              class="view-btn"
              class:active={viewMode === "auto"}
              title="Auto Responsive Masonry Grid"
              aria-label="Auto responsive grid layout"
              aria-pressed={viewMode === "auto"}
              onclick={() => changeViewMode("auto")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              <span>Auto</span>
            </button>
          </div>
        </div>
      {/if}

      <!-- Spaces Dropdown with Management Trigger -->
      <div class="sidebar-section space-section">
        <div class="section-header">
          <label for="space-select-sidebar" class="section-title">Spaces</label>
          {@render manageSpacesButton()}
        </div>
        <div class="space-select-wrapper">
          {@render spaceSelectControl("space-select-sidebar")}
        </div>
      </div>

      {#if activeView !== "tasks"}
        <!-- Segmented Navigation: All Notes | Pinned | Tasks -->
        <div class="sidebar-section nav-section">
          {@render categoryFilterControl()}
        </div>
      {/if}

      {#if activeView === "attachments"}
        <!-- Attachments Categories Sidebar -->
        <div
          class={[
            "sidebar-section attachments-sidebar-section",
            { collapsed: isAttachmentsSectionCollapsed },
          ]}
        >
          <div class="section-header">
            <h2 class="section-title">
              <button
                type="button"
                class="section-collapse-btn"
                aria-expanded={!isAttachmentsSectionCollapsed}
                aria-controls="sidebar-attachments-panel"
                onclick={toggleAttachmentsSection}
              >
                <svg
                  class="section-collapse-chevron"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
                <span>Attachments</span>
              </button>
            </h2>
            {#if isAttachmentsSectionCollapsed}
              <span class="section-collapsed-summary">{activeAttachmentSummary}</span>
            {/if}
          </div>
          <div
            id="sidebar-attachments-panel"
            class={["sidebar-collapsible", { "is-collapsed": isAttachmentsSectionCollapsed }]}
            inert={isAttachmentsSectionCollapsed}
            aria-hidden={isAttachmentsSectionCollapsed ? "true" : undefined}
          >
            <div class="sidebar-collapsible-inner">
              <div class="attachments-nav-list" role="tablist" aria-label="Attachment categories">
                <button
                  type="button"
                  class="att-nav-btn"
                  class:active={attachmentFilter === "all"}
                  role="tab"
                  aria-selected={attachmentFilter === "all"}
                  onclick={() => setAttachmentFilter("all")}
                >
                  <span class="att-nav-left"><span>☰</span><span>All</span></span>
                  {#if attachmentCounts.all > 0}
                    <span class="att-nav-count">{attachmentCounts.all}</span>
                  {/if}
                </button>
                <button
                  type="button"
                  class="att-nav-btn"
                  class:active={attachmentFilter === "media"}
                  role="tab"
                  aria-selected={attachmentFilter === "media"}
                  onclick={() => setAttachmentFilter("media")}
                >
                  <span class="att-nav-left"><span>🖼️</span><span>Media</span></span>
                  {#if attachmentCounts.media > 0}
                    <span class="att-nav-count">{attachmentCounts.media}</span>
                  {/if}
                </button>
                <button
                  type="button"
                  class="att-nav-btn"
                  class:active={attachmentFilter === "audio"}
                  role="tab"
                  aria-selected={attachmentFilter === "audio"}
                  onclick={() => setAttachmentFilter("audio")}
                >
                  <span class="att-nav-left"><span>🎵</span><span>Audio</span></span>
                  {#if attachmentCounts.audio > 0}
                    <span class="att-nav-count">{attachmentCounts.audio}</span>
                  {/if}
                </button>
                <button
                  type="button"
                  class="att-nav-btn"
                  class:active={attachmentFilter === "documents"}
                  role="tab"
                  aria-selected={attachmentFilter === "documents"}
                  onclick={() => setAttachmentFilter("documents")}
                >
                  <span class="att-nav-left"><span>📄</span><span>Documents</span></span>
                  {#if attachmentCounts.documents > 0}
                    <span class="att-nav-count">{attachmentCounts.documents}</span>
                  {/if}
                </button>
                <button
                  type="button"
                  class="att-nav-btn"
                  class:active={attachmentFilter === "link-previews"}
                  role="tab"
                  aria-selected={attachmentFilter === "link-previews"}
                  onclick={() => setAttachmentFilter("link-previews")}
                >
                  <span class="att-nav-left"><span>🔗</span><span>Link Previews</span></span>
                  {#if attachmentCounts.linkPreviews > 0}
                    <span class="att-nav-count">{attachmentCounts.linkPreviews}</span>
                  {/if}
                </button>
                <button
                  type="button"
                  class="att-nav-btn"
                  class:active={attachmentFilter === "unused"}
                  role="tab"
                  aria-selected={attachmentFilter === "unused"}
                  onclick={() => setAttachmentFilter("unused")}
                >
                  <span class="att-nav-left"><span>🗑️</span><span>Unused</span></span>
                  {#if attachmentCounts.unused > 0}
                    <span class="att-nav-count">{attachmentCounts.unused}</span>
                  {/if}
                </button>
              </div>
            </div>
          </div>
        </div>
      {/if}

      {#if activeView === "timeline" || activeView === "journal"}
        <!-- Monthly Calendar in Sidebar -->
        <div class="sidebar-section calendar-section">
          <div class={["calendar-header", { collapsed: isCalendarSectionCollapsed }]}>
            <div class="cal-title-wrap">
              <h2 class="cal-heading">
                <button
                  type="button"
                  class="section-collapse-btn"
                  aria-expanded={!isCalendarSectionCollapsed}
                  aria-controls="sidebar-calendar-panel"
                  aria-label="{calendarMonthLabel} calendar"
                  onclick={toggleCalendarSection}
                >
                  <svg
                    class="section-collapse-chevron"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                  <span class="cal-month-name">{calendarMonthLabel}</span>
                </button>
              </h2>
              {#if !isCalendarSectionCollapsed && (calendarYear !== calendarNow.getFullYear() || calendarMonth !== calendarNow.getMonth())}
                <button
                  type="button"
                  class="cal-today-pill"
                  title="Jump to current month"
                  onclick={goToToday}
                >
                  Today
                </button>
              {/if}
            </div>
            {#if isCalendarSectionCollapsed}
              {#if activeView === "journal" && journalHorizon === "day"}
                <span class="section-collapsed-summary">{journalPeriodKey}</span>
              {:else if activeDate}
                <span class="section-collapsed-summary">{activeDate}</span>
              {/if}
            {:else}
              <div class="cal-nav-group">
                <button
                  type="button"
                  class="cal-nav-btn"
                  title="Previous month"
                  aria-label="Previous month"
                  onclick={prevMonth}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="cal-nav-btn"
                  title="Next month"
                  aria-label="Next month"
                  onclick={nextMonth}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
            {/if}
          </div>

          <div
            id="sidebar-calendar-panel"
            class={["sidebar-collapsible", { "is-collapsed": isCalendarSectionCollapsed }]}
            inert={isCalendarSectionCollapsed}
            aria-hidden={isCalendarSectionCollapsed ? "true" : undefined}
          >
            <div class="sidebar-collapsible-inner">
              <div class="calendar-table">
                <div class="cal-weekdays">
                  <span>Su</span>
                  <span>Mo</span>
                  <span>Tu</span>
                  <span>We</span>
                  <span>Th</span>
                  <span>Fr</span>
                  <span>Sa</span>
                </div>

                <div class="cal-days-grid" role="grid" aria-label={activeView === "journal" ? "Monthly journal calendar" : "Monthly notes calendar"}>
                  {#each calendarDays as cd (cd.dateStr)}
                    {@const isJournalMode = activeView === "journal"}
                    {@const hasDiaryEntry = isJournalMode && journalDailyDateSet.has(cd.dateStr)}
                    {@const isDaySelected = isJournalMode
                      ? journalHorizon === "day" && journalPeriodKey === cd.dateStr
                      : activeDate === cd.dateStr}
                    {@const hasIndicator = isJournalMode ? hasDiaryEntry : cd.count > 0}
                    <button
                      type="button"
                      class="cal-day-cell"
                      class:other-month={!cd.isCurrentMonth}
                      class:today={cd.isToday}
                      class:selected={isDaySelected}
                      class:has-notes={hasIndicator}
                      data-level={isJournalMode ? (hasDiaryEntry ? 2 : 0) : getHeatLevel(cd.count)}
                      title={isJournalMode
                        ? `${cd.dateStr} (${cd.lunarTitle})${hasDiaryEntry ? ": Diary entry saved" : ""}`
                        : `${cd.dateStr} (${cd.lunarTitle}): ${cd.count} note${cd.count === 1 ? "" : "s"}`}
                      aria-label={isJournalMode
                        ? `${cd.dateStr}, ${cd.lunarTitle}${hasDiaryEntry ? ", diary entry saved" : ""}`
                        : `${cd.dateStr}, ${cd.lunarTitle}, ${cd.count} notes`}
                      aria-pressed={isDaySelected}
                      onclick={() => {
                        if (isJournalMode) {
                          if (isMobileSidebarOpen) isMobileSidebarOpen = false
                          openDiaryForDate(cd.dateStr)
                        } else {
                          activeDate = activeDate === cd.dateStr ? null : cd.dateStr
                          if (isMobileSidebarOpen) isMobileSidebarOpen = false
                          applyFilterChange()
                        }
                      }}
                    >
                      {#if hasIndicator}
                        <span class="cal-day-part" aria-hidden="true">
                          <span class="cal-num">{cd.day}</span>
                        </span>
                        <span class="cal-counter-part" aria-hidden="true">
                          <span class="cal-counter">{isJournalMode ? "•" : cd.count}</span>
                        </span>
                      {:else}
                        <span class="cal-num">{cd.day}</span>
                      {/if}
                    </button>
                  {/each}
                </div>
              </div>
            </div>
          </div>
        </div>
      {/if}

      <!-- Tags Cloud (Dynamic Remaining Height, Independent Scroll, Rebuilt per View) -->
      <div class="sidebar-section tags-section">
        <div class="section-header">
          <h2 class="section-title">
            Tags{#if !isSidebarViewStatsPending} ({activeSidebarStats.tags.length}){/if}
          </h2>
        </div>
        <div class="tags-cloud">
          {#if isSidebarViewStatsPending}
            <div class="tags-empty">Loading tags...</div>
          {:else if activeSidebarStats.tags.length === 0}
            <div class="tags-empty">No tags in this view</div>
          {:else}
            {#each activeSidebarStats.tags as t}
              <button
                class="tag-badge"
                class:active={activeTag === t.name}
                aria-label="Filter by tag #{t.name} ({t.count})"
                onclick={() => {
                  activeTag = activeTag === t.name ? null : t.name
                  if (isMobileSidebarOpen) isMobileSidebarOpen = false
                  applyFilterChange()
                }}
              >
                <span class="tag-hash">#</span><span class="tag-name">{t.name}</span>
                <span class="tag-count">{t.count}</span>
              </button>
            {/each}
          {/if}
        </div>
      </div>

      <!-- Sidebar Version Footer (Desktop & Mobile Drawer) -->
      <div class="sidebar-version-footer">
        <button
          type="button"
          class="sidebar-version-btn"
          disabled={isCheckingUpdates}
          title={hasAppUpdate && updateBadgeLabel
            ? `Current: ${currentRelease.label} · New: ${updateBadgeLabel}`
            : `Current version ${currentRelease.label} — click to check for updates`}
          aria-label={`Version ${currentRelease.label}. Click to check for updates`}
          onclick={() => void checkForPwaUpdates(true, true)}
        >
          <span class="sidebar-version-dot" data-update={hasAppUpdate ? "true" : undefined} aria-hidden="true"></span>
          <span class="sidebar-version-text">
            {isCheckingUpdates ? "Checking..." : currentRelease.label}
          </span>
        </button>

        {#if hasAppUpdate}
          <button
            type="button"
            class="sidebar-version-update"
            disabled={isUpdatingApp}
            onclick={() => void applyPwaUpdate()}
          >
            {isUpdatingApp ? "Updating..." : "Update"}
          </button>
        {:else}
          <a href="/" class="sidebar-site-link" title="Go to anh.pw">
            anh.pw <span aria-hidden="true">↗</span>
          </a>
        {/if}
      </div>
    </aside>

    <!-- Center / Main: Feed / Calendar / Attachments (The ONLY element that scrolls!) -->
    <main
      bind:this={feedScrollEl}
      onscroll={scheduleLoadMoreCheck}
      class="feed-column"
      class:view-single={(activeView === "timeline" || activeView === "tasks" || activeView === "trash") && viewMode === "single"}
      class:view-calendar={activeView === "calendar"}
      class:view-life={activeView === "life"}
      class:view-journal={activeView === "journal"}
      class:view-goals={activeView === "goals"}
      class:view-people={activeView === "people"}
      class:view-tasks={activeView === "tasks"}
      class:view-trash={activeView === "trash"}
      class:view-module={isNotesModuleView(activeView)}
    >

      <!-- Active Filters Bar (Hidden on mobile where filters live inside the sidebar) -->
      {#if hasActiveFilters}
        <div class="feed-active-filters">
          {@render activeFiltersBar()}
        </div>
      {/if}

      {#if isPasscodeGateActive}
        <section class="space-passcode-gate" aria-label="Locked space passcode prompt">
          <div class="space-passcode-card">
            <div class="space-passcode-header">
              <div class="space-passcode-header-top">
                <div class="space-passcode-badge" aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <div class="space-passcode-heading">
                  <span class="space-passcode-eyebrow">Locked Space</span>
                  <h2 class="space-passcode-title">{activeSpace}</h2>
                </div>
              </div>
              <p class="space-passcode-desc">
                Enter your 4-digit passcode to unlock across all tabs for 15 minutes.
              </p>
            </div>
            <SpacePasscodeInput
              bind:value={spacePasscodeInput}
              controller={gatePasscodeController}
              label={`4-digit passcode for ${activeSpace}`}
              invalid={Boolean(spacePasscodeError)}
              shakeKey={spacePasscodeShakeKey}
              showKeypad={true}
              autoFocus={isPasscodeGateActive && !isSpaceManagerOpen}
              focusKey={activeSpace}
              onChange={() => {
                if (spacePasscodeError) spacePasscodeError = ""
              }}
              onComplete={(code) => {
                handleUnlockSpacePasscode(code, "gate")
              }}
            />
            <p class="space-passcode-error" role="alert" aria-live="polite">
              {spacePasscodeError}
            </p>
            <button
              type="button"
              class="space-passcode-back"
              onclick={() => {
                clearTimeout(gatePasscodeClearTimer)
                activeSpace = null
                spacePasscodeInput = ""
                spacePasscodeError = ""
                applyFilterChange()
              }}
            >
              Back to All Spaces
            </button>
          </div>
        </section>
      {:else if offlineView === activeView}
        <OfflineViewNotice
          name={viewLabels[activeView]}
          {messages}
          onBack={() => void switchPrimaryView("timeline")}
        />
      {:else if activeView === "tasks"}
        <NotesTasksView
          memos={tasksMemos}
          memoPeopleMap={tasksMemoPeopleMap}
          onOpenPerson={(id) => void openPersonFromAnywhere(id)}
          scope={taskScope}
          displayMode={taskView}
          priorityFilter={taskPriorityFilter}
          {columnCount}
          layoutMode={viewMode}
          isLoading={isLoadingTasks}
          {copiedContentNoteId}
          {renderMemoHtml}
          onScopeChange={(nextScope) => {
            taskScope = nextScope
            syncUrl("push")
          }}
          onDisplayModeChange={(nextMode) => {
            taskView = nextMode
            syncUrl("replace")
          }}
          onPriorityFilterChange={(nextPriority) => {
            taskPriorityFilter = nextPriority
            syncUrl("replace")
          }}
          onNewTask={(defaults) =>
            openNewNoteModal({
              taskDefaults: {
                taskEnabled: true,
                dueDate: defaults?.dueDate,
                taskStatus: defaults?.taskStatus,
                openMetaSection: "task",
              },
            })}
          onToggleTaskComplete={handleToggleTaskComplete}
          onUpdateTaskMeta={handleUpdateTaskMeta}
          onReorderTask={(m, from, target, pos) => handleReorderTask(m.id, from, target, pos)}
          onViewMemo={(m) => void openNoteRightDrawer(m.id)}
          onEditMemo={(m) => startEdit(m)}
          onDeleteMemo={(m) => void handleDelete(m.id)}
          onCopyMemo={(m) => copyNoteContent(m.id, m.content)}
          onContentClick={handleContentClick}
        />
      {:else if activeView === "attachments"}
        <NotesAttachmentsView
          items={attachmentItems}
          filter={attachmentFilter}
          {searchQuery}
          isLoading={isLoadingAttachments}
          {copiedContentNoteId}
          previewId={attachmentPreviewId}
          onPreviewChange={setAttachmentPreviewId}
          onOpenImageLightbox={openAttachmentLightbox}
          onViewMemo={openNoteRightDrawer}
          onEditMemo={handleOpenMemoFromAttachment}
          onCopyMemo={(memoId, content) => copyNoteContent(memoId, content)}
          onDeleteUnused={handleDeleteUnusedAttachment}
        />
      {:else if activeView === "journal"}
        <NotesJournalView
          bind:this={journalViewRef}
          horizon={journalHorizon}
          periodKey={journalPeriodKey}
          {todayDateStr}
          {locale}
          people={peopleList}
          initialWorkspace={cachedJournalData?.workspace.period.horizon === journalHorizon &&
          cachedJournalData?.workspace.period.periodKey === journalPeriodKey
            ? cachedJournalData.workspace
            : null}
          initialRecentEntries={cachedJournalData?.workspace.period.horizon === journalHorizon
            ? cachedJournalData.recentEntries
            : []}
          refreshOnMount={!journalInitialSsrFresh}
          onNavigate={handleJournalNavigate}
          onOpenMemo={(id) => void openNoteRightDrawer(id)}
          onOpenPerson={(id) => void openPersonFromAnywhere(id)}
          onOpenGoal={(id) => void openGoalFromAnywhere(id)}
          onGoalCheckedIn={handleGoalUpdated}
          onDirtyChange={(dirty) => (isJournalDirty = dirty)}
          onWorkspaceSynced={(next) => {
            cachedJournalData = { workspace: next.workspace, recentEntries: next.recentEntries }
            if (next.dailyEntryDates) {
              journalDailyDateSet = new Set(next.dailyEntryDates)
            } else if (next.workspace.period.horizon === "day") {
              const nextSet = new Set(journalDailyDateSet)
              if (next.workspace.entry) {
                nextSet.add(next.workspace.period.periodKey)
              } else {
                nextSet.delete(next.workspace.period.periodKey)
              }
              journalDailyDateSet = nextSet
            }
          }}
        />
      {:else if activeView === "goals"}
        <NotesGoalsView
          bind:this={goalsViewRef}
          goals={goalsList}
          {todayDateStr}
          isLoading={isLoadingGoals}
          {selectedGoalId}
          layoutMode={viewMode}
          hasUpperModalOpen={isGoalModalOpen || isLunarModalOpen || isQuickDashboardOpen || isNoteModalOpen || drawerOpen}
          onSelectGoal={setSelectedGoalId}
          onCreateGoal={openCreateGoalModal}
          onEditGoal={openEditGoalModal}
          onGoalUpdated={handleGoalUpdated}
          onDeleteGoal={handleDeleteGoal}
          onCreateLinkedTask={createTaskForGoal}
          onOpenMemo={(id) => void openNoteRightDrawer(id)}
          onOpenReflection={openReflectionFromGoal}
        />
      {:else if activeView === "life"}
        <NotesLifeView
          workspace={lifeWorkspace}
          {todayDateStr}
          isLoading={isLoadingLife}
          locale={resolvedLocale}
          onWorkspaceChange={(next) => {
            lifeWorkspace = next
            hasLoadedLife = true
          }}
          onOpenTimelineDate={openTimelineDateFromLife}
          onOpenReflection={openReflectionFromGoal}
          onOpenPerson={(id) => void openPersonFromAnywhere(id)}
          onOpenGoal={(id) => void openGoalFromAnywhere(id)}
          onOpenPeopleView={() => void switchPrimaryView("people")}
          onOpenGoalsView={() => void switchPrimaryView("goals")}
        />
      {:else if activeView === "people"}
        <NotesPeopleView
          bind:this={peopleViewRef}
          people={peopleList}
          scheduleItems={scheduleItemsList}
          upcomingOccurrences={upcoming14DayOccurrences}
          {todayDateStr}
          isLoading={isLoadingRelationships}
          {selectedPersonId}
          layoutMode={viewMode}
          hasUpperModalOpen={isPersonModalOpen || isScheduleModalOpen || isLunarModalOpen || isQuickDashboardOpen || isNoteModalOpen || drawerOpen}
          onSelectPerson={setSelectedPersonId}
          onCreatePerson={openCreatePersonModal}
          onEditPerson={openEditPersonModal}
          onDeletePerson={handleDeletePerson}
          onTouchContact={handleTouchPersonContact}
          onCreateMr={(defaults) => openCreateScheduleModal({ kind: "mr", ...defaults })}
          onCreateEvent={(defaults) => openCreateScheduleModal({ kind: "event", ...defaults })}
          onEditScheduleItem={openEditScheduleModal}
          onQuickMarkMrDone={handleQuickMarkMrDone}
          onOpenMemo={(id) => void openNoteRightDrawer(id)}
          onOpenScopedSearch={(p) => openScopedSearchForPerson(p)}
        />
      {:else if activeView === "calendar"}
        <NotesCalendarView
          year={calendarYear}
          month={calendarMonth}
          memos={calendarMemos}
          heatmap={stats.heatmap}
          hasNonDateFilters={Boolean(
            filterOnlyPinned || filterOnlyTasks || activeTag || activeSpace || searchQuery.trim(),
          )}
          isLoading={isLoadingCalendar}
          {copiedContentNoteId}
          selectedDate={calendarSelectedDate}
          onSelectedDateChange={setCalendarSelectedDate}
          hasUpperModalOpen={isNoteModalOpen || isSpaceManagerOpen || isLunarModalOpen || isQuickDashboardOpen || isPersonModalOpen || isScheduleModalOpen || drawerOpen || Boolean(activeLinkMenu) || lightboxOpenIndex !== null}
          onPrevMonth={prevMonth}
          onNextMonth={nextMonth}
          onGoToday={goToToday}
          onOpenLunarLookup={(d) => openLunarLookup(d)}
          onCreateNoteOnDate={(d, prefill) => createNoteForCalendarDate(d, prefill)}
          scheduleOccurrences={calendarScheduleOccurrences}
          onOpenScheduleItem={openScheduleOccurrence}
          onOpenPerson={openPersonFromAnywhere}
          onCreateMrOnDate={(d) => openCreateScheduleModal({ kind: "mr", dateStr: d })}
          onCreateEventOnRange={(startDateStr, endDateStr) =>
            openCreateScheduleModal({
              kind: "event",
              dateStr: startDateStr,
              endDateStr,
              isAllDay: true,
            })
          }
          onOpenDiaryOnDate={openDiaryForDate}
          locale={resolvedLocale}
          onViewMemo={(m) => void openNoteRightDrawer(m.id)}
          onEditMemo={(m) => startEdit(m)}
          onCopyMemo={(m) => copyNoteContent(m.id, m.content)}
          onOpenDateInTimeline={openDateInTimeline}
          onContentClick={handleContentClick}
          onReorderTask={(m, from, target, pos) => handleReorderTask(m.id, from, target, pos)}
          {renderMemoHtml}
        />
      {:else if isNotesModuleView(activeView)}
        {#key moduleRefreshKey}
          <NotesModuleHost
            view={activeView}
            enabled={!hiddenModuleViews.includes(activeView)}
            moduleProps={moduleHostProps}
          />
        {/key}
      {:else if activeView === "trash"}
        <NotesTrashView
          memos={trashMemos}
          isLoading={isLoadingTrash}
          isEmptying={isEmptyingTrash}
          {columnCount}
          layoutMode={viewMode}
          {renderMemoHtml}
          {formatRelativeDate}
          onRestore={handleRestore}
          onHardDelete={(m) => void handleDelete(m.id)}
          onEmptyTrash={handleEmptyTrash}
          onContentClick={handleContentClick}
        />
      {:else}
        {#if !dismissTimelinePulse && upcoming7DayOccurrences.length > 0 && !hasActiveFilters}
          <div class="timeline-pulse-strip" role="region" aria-label="Upcoming appointments and events in the next 7 days">
            <div class="timeline-pulse-left">
              <span class="timeline-pulse-label">Coming Up (7d):</span>
              <div class="timeline-pulse-chips">
                {#each upcoming7DayOccurrences.slice(0, 4) as occ (occ.occurrenceKey)}
                  <button
                    type="button"
                    class="timeline-pulse-chip"
                    data-source={occ.source}
                    onclick={() => openScheduleOccurrence(occ)}
                  >
                    <span>{occ.source === "birthday" ? "🎂" : occ.source === "mr" ? "🤝" : "📅"}</span>
                    <span>{occ.occurrenceDateStr.slice(5)}{occ.startTime ? ` ${occ.startTime}` : ""}</span>
                    <strong>{occ.title}</strong>
                  </button>
                {/each}
                {#if upcoming7DayOccurrences.length > 4}
                  <button
                    type="button"
                    class="timeline-pulse-more"
                    onclick={() => switchPrimaryView("people")}
                  >
                    +{upcoming7DayOccurrences.length - 4} more
                  </button>
                {/if}
              </div>
            </div>
            <button
              type="button"
              class="timeline-pulse-close"
              aria-label="Dismiss coming up strip"
              onclick={() => (dismissTimelinePulse = true)}
            >
              ✕
            </button>
          </div>
        {/if}

        {#if activeSpace && activeView === "timeline"}
          <!-- Keyed by Space only: the workspace keeps its state (and the sliding view pill) across view switches. -->
          {#key activeSpace}
            <NotesSpaceWorkspace
              space={activeSpace}
              memos={filterAndSortMemos(memos, getTimelineFilterOptions())}
              views={activeSpaceViews}
              activeViewId={activeSpaceView}
              newViewLayout={newSpaceViewLayout}
              onNewViewLayoutChange={(layout) => {
                newSpaceViewLayout = layout
              }}
              onSelectView={(viewId) => {
                activeSpaceView = viewId
                syncUrl()
              }}
              onOpenNote={(memo) => startEdit(memo)}
              onCreateNote={() => openNewNoteModal()}
              spaceIsEmpty={!isSidebarViewStatsPending &&
                (stats.spaces.find((sp) => sp.name === activeSpace)?.count ?? 0) === 0}
              onViewsChanged={(views) => {
                spaceViews = [
                  ...spaceViews.filter((view) => view.space !== activeSpace),
                  ...views,
                ]
              }}
            />
          {/key}
        {/if}

        <!-- Feed List with Left-to-Right Fluid Masonry -->
        {#if showSpaceCollection}
        <div></div>
      {:else if isLoading || (isFiltering && filteredMemos.length === 0)}
        <div class="empty-state">Loading notes...</div>
      {:else if memos.length === 0 && !hasActiveFilters}
        <div class="empty-state">No notes found. Click "+ New" above to write your first note! 🌸</div>
      {:else if filteredMemos.length === 0}
        <div class="empty-state empty-state-filtered">
          <p>No notes match the current filters.</p>
          <button type="button" class="clear-filters-cta" onclick={clearAllFilters}>
            Clear all filters
          </button>
        </div>
      {:else}
        {#if mobilePinnedPartition.isGrouped}
          <div class="mobile-pinned-strip">
            <button
              type="button"
              class="mobile-pinned-pill"
              aria-haspopup="dialog"
              aria-expanded={isPinnedSheetOpen}
              onclick={() => (isPinnedSheetOpen = true)}
            >
              <span class="mobile-pinned-pin" aria-hidden="true">📌</span>
              <span class="mobile-pinned-count">
                {mobilePinnedPartition.pinnedMemos.length}{hasMorePinnedOnServer ? "+" : ""} pinned
              </span>
              <span class="mobile-pinned-sep" aria-hidden="true">·</span>
              <span class="mobile-pinned-action">View ▾</span>
            </button>
          </div>
        {/if}

        {#if mobilePinnedPartition.isGrouped && mobilePinnedPartition.feedMemos.length === 0}
          {#if !hasMoreMemos}
            <div class="empty-state mobile-only-pinned-empty">
              <p>
                All {mobilePinnedPartition.pinnedMemos.length}
                {mobilePinnedPartition.pinnedMemos.length === 1 ? "note" : "notes"} here are pinned.
              </p>
              <button
                type="button"
                class="mobile-only-pinned-btn"
                onclick={() => (isPinnedSheetOpen = true)}
              >
                View pinned
              </button>
            </div>
          {/if}
        {:else}
          {#snippet timelineMemoCard(memo: MemoItem)}
                {@const isNoteTruncated = overflowingMemoIds.has(memo.id)}
                {@const taskSummary = resolveMemoTaskSummary(memo)}
                {@const cardGeo = (memo.metadata as { geo?: MemoGeoMeta } | null)?.geo ?? null}
                {@const cardGeoLabel = formatGeoDisplay(cardGeo)}
                {@const cardGeoUrl = buildGeoMapUrl(cardGeo)}
                {@const cardCustomProps = getCustomMetadataEntries(memo.metadata)}
                <article
                  class="memo-card"
                  class:pinned={memo.isPinned}
                  class:show-actions={activeCardMenuId === memo.id}
                  onclick={(e) => handleCardClick(e, memo.id)}
                >
                  <!-- Floating Action Toolbar (does not occupy cell spacing; shows on hover or mobile tap) -->
                  <div class="memo-menu" role="toolbar" aria-label="Note actions">
                    <button
                      class="action-btn pin-action-btn"
                      class:active={memo.isPinned}
                      aria-pressed={Boolean(memo.isPinned)}
                      title={memo.isPinned ? "Unpin note" : "Pin note to top"}
                      aria-label={memo.isPinned ? "Unpin" : "Pin"}
                      onclick={(e) => {
                        e.stopPropagation()
                        handleTogglePin(memo)
                      }}
                    >
                      📌
                    </button>
                    <button
                      class="action-btn article-btn"
                      title="Draft Article with Lily"
                      aria-label="Draft Article with Lily"
                      onclick={(e) => {
                        e.stopPropagation()
                        triggerDraftWithLily(memo)
                      }}
                    >
                      🌸 Article
                    </button>
                    {#if memo.visibility === 'public' || memo.visibility === 'protected'}
                      <button
                        class="action-btn link-btn"
                        class:copied={copiedNoteId === memo.id}
                        title={copiedNoteId === memo.id ? "Link copied to clipboard!" : "Copy note's link"}
                        aria-label="Copy note's link"
                        onclick={(e) => {
                          e.stopPropagation()
                          copyPublicLink(memo.id)
                        }}
                      >
                        {copiedNoteId === memo.id ? "✓" : "🔗"}
                      </button>
                    {/if}
                    <button
                      type="button"
                      class="action-btn copy-note-btn"
                      class:copied={copiedContentNoteId === memo.id}
                      title={copiedContentNoteId === memo.id ? "Note copied to clipboard!" : "Copy note"}
                      aria-label={copiedContentNoteId === memo.id ? "Note copied" : "Copy note"}
                      onclick={(e) => {
                        e.stopPropagation()
                        void copyNoteContent(memo.id, memo.content)
                      }}
                    >
                      {#if copiedContentNoteId === memo.id}
                        ✓
                      {:else}
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                      {/if}
                    </button>
                    <button
                      type="button"
                      class="action-btn"
                      title="Open note in right drawer"
                      aria-label="Open note in right drawer"
                      onclick={(e) => {
                        e.stopPropagation()
                        void openNoteRightDrawer(memo.id)
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="15 3 21 3 21 9"></polyline>
                        <polyline points="9 21 3 21 3 15"></polyline>
                        <line x1="21" y1="3" x2="14" y2="10"></line>
                        <line x1="3" y1="21" x2="10" y2="14"></line>
                      </svg>
                    </button>
                    <button
                      class="action-btn"
                      title="Edit Note"
                      aria-label="Edit note in dialog"
                      onclick={(e) => {
                        e.stopPropagation()
                        startEdit(memo)
                      }}
                    >
                      ✏️
                    </button>
                    <button
                      class="action-btn delete"
                      title="Delete Note"
                      aria-label="Delete note"
                      onclick={(e) => {
                        e.stopPropagation()
                        handleDelete(memo.id)
                      }}
                    >
                      🗑️
                    </button>
                  </div>

                  {#snippet extraMetaChips()}
                    {#if taskSummary.hasExplicitTaskMeta}
                      {@const dueBadge = formatDueBadgeLabel(taskSummary)}
                      <button
                        type="button"
                        class="memo-extra-chip task-chip"
                        class:done={taskSummary.isCompleted}
                        class:overdue={taskSummary.isOverdue}
                        title={taskSummary.isCompleted ? "Mark task as to do" : "Mark task done"}
                        onclick={(e) => {
                          e.stopPropagation()
                          void handleToggleTaskComplete(memo, !taskSummary.isCompleted)
                        }}
                      >
                        <span aria-hidden="true">{taskSummary.isCompleted ? "✅" : taskSummary.isOverdue ? "🔥" : "☑️"}</span>
                        <span>
                          {taskSummary.isCompleted
                            ? "Done"
                            : dueBadge
                              ? taskSummary.isOverdue
                                ? `Overdue · ${dueBadge}`
                                : dueBadge
                              : "Task"}
                        </span>
                      </button>
                    {/if}
                    {#if taskSummary.priority}
                      <span class="memo-extra-chip prio-chip prio-{taskSummary.priority}">
                        {TASK_PRIORITY_ICONS[taskSummary.priority]} {TASK_PRIORITY_LABELS[taskSummary.priority]}
                      </span>
                    {/if}
                    {#if cardGeoLabel}
                      {#if cardGeoUrl}
                        <a
                          href={cardGeoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="memo-extra-chip geo-chip"
                          onclick={(e) => e.stopPropagation()}
                        >
                          📍 {cardGeoLabel}
                        </a>
                      {:else}
                        <span class="memo-extra-chip geo-chip">📍 {cardGeoLabel}</span>
                      {/if}
                    {/if}
                    {#each cardCustomProps as prop (prop.key)}
                      <span class="memo-extra-chip custom-chip">
                        <strong>{prop.key}:</strong> {String(prop.value)}
                      </span>
                    {/each}
                  {/snippet}

                  <!-- Header: Relative timestamp and badges -->
                  <div class="memo-header">
                    <div class="memo-meta">
                      <button
                        type="button"
                        class="memo-time-btn"
                        title="Open note in right drawer"
                        aria-label="Open note in right drawer ({formatRelativeDate(memo.createdAt)})"
                        onclick={(e) => {
                          e.stopPropagation()
                          void openNoteRightDrawer(memo.id)
                        }}
                      >
                        {formatRelativeDate(memo.createdAt)}
                      </button>
                      {#if memo.space}
                        <span class="space-badge">{memo.space}</span>
                      {/if}
                      {#if memo.isPinned}
                        <span class="pin-badge" title="Pinned note">📌</span>
                      {/if}
                      {#if memo.visibility === 'public' || memo.visibility === 'protected'}
                        {@const isPub = memo.visibility === 'public'}
                        <div class="note-link-group">
                          <button
                            type="button"
                            class="vis-pill vis-{memo.visibility} copy-link-pill"
                            class:copied={copiedNoteId === memo.id}
                            title={copiedNoteId === memo.id ? "Link copied to clipboard!" : `Click to copy ${isPub ? 'public' : 'protected'} link`}
                            aria-label={`Copy ${isPub ? 'public' : 'protected'} link to clipboard`}
                            onclick={(e) => {
                              e.stopPropagation()
                              copyPublicLink(memo.id)
                            }}
                          >
                            <span class="vis-icon" aria-hidden="true">{isPub ? '🌐' : '🛡️'}</span>
                            <span class="vis-text">{isPub ? 'Public' : 'Protected'}</span>
                            <span class="vis-action-hint" aria-hidden="true">
                              {copiedNoteId === memo.id ? "✓" : "🔗"}
                            </span>
                          </button>
                          <a
                            href="/notes/{memo.id}"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="vis-open-link"
                            title="Open note in new tab"
                            aria-label="Open note in new tab"
                            onclick={(e) => e.stopPropagation()}
                          >
                            ↗
                          </a>
                        </div>
                      {/if}
                      {#if taskSummary.hasExplicitTaskMeta || cardGeoLabel || cardCustomProps.length > 0}
                        <div class="memo-extra-meta memo-extra-meta-mobile">
                          {@render extraMetaChips()}
                        </div>
                      {/if}
                    </div>
                    <div class="mobile-card-actions">
                      <button
                        type="button"
                        class="mobile-card-copy-btn"
                        class:copied={copiedContentNoteId === memo.id}
                        title={copiedContentNoteId === memo.id ? "Note copied to clipboard!" : "Copy note"}
                        aria-label={copiedContentNoteId === memo.id ? "Note copied" : "Copy note"}
                        onclick={(e) => {
                          e.stopPropagation()
                          void copyNoteContent(memo.id, memo.content)
                        }}
                      >
                        {#if copiedContentNoteId === memo.id}
                          <span aria-hidden="true">✓</span>
                          <span>Copied</span>
                        {:else}
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                          </svg>
                          <span>Copy</span>
                        {/if}
                      </button>
                      <button
                        type="button"
                        class="mobile-card-more-btn"
                        aria-label="Open note actions menu"
                        aria-haspopup="menu"
                        aria-expanded={activeCardMenuId === memo.id}
                        onclick={(e) => openCardContextMenu(e, memo.id)}
                      >
                        <span aria-hidden="true">⋯</span>
                        <span>More</span>
                      </button>
                    </div>
                  </div>

                  {#if taskSummary.hasExplicitTaskMeta || cardGeoLabel || cardCustomProps.length > 0}
                    <div class="memo-extra-meta memo-extra-meta-desktop">
                      {@render extraMetaChips()}
                    </div>
                  {/if}

                  <!-- Body / Content (Full Markdown Rendering, tags rendered naturally in-place) -->
                  <div
                    class="memo-content-clip"
                    data-overflowing={isNoteTruncated ? "true" : undefined}
                    {@attach observeMemoCardOverflow(memo.id)}
                  >
                    <!-- svelte-ignore a11y_click_events_have_key_events -->
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                      class="memo-html-content"
                      data-memo-id={memo.id}
                      {@attach timelineTaskReorderAttachment}
                      onclick={(e) => handleContentClick(e, memo)}
                    >
                      {@html renderMemoHtml(memo.content)}
                    </div>
                  </div>
                  {#if isNoteTruncated}
                    <div class="memo-full-note-row">
                      <button
                        type="button"
                        class="memo-full-note-btn"
                        title="Open full note in drawer"
                        aria-label="Open full note"
                        onclick={(e) => {
                          e.stopPropagation()
                          void openNoteRightDrawer(memo.id)
                        }}
                      >
                        <span>Full note</span>
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.1"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="15 3 21 3 21 9"></polyline>
                          <polyline points="9 21 3 21 3 15"></polyline>
                          <line x1="21" y1="3" x2="14" y2="10"></line>
                          <line x1="3" y1="21" x2="10" y2="14"></line>
                        </svg>
                      </button>
                    </div>
                  {/if}
                </article>
          {/snippet}

          <VirtualWindow
            items={mobilePinnedPartition.feedMemos}
            getKey={(memo) => memo.id}
            layout="masonry"
            {columnCount}
            scrollRoot={feedScrollEl}
            estimateSize={260}
            gap={16}
            class={viewMode === "single" ? "masonry-grid view-single" : "masonry-grid"}
            columnClass="masonry-col"
            attachRoot={timelineHoverController.attachContainer}
          >
            {#snippet item(memo)}
              {@render timelineMemoCard(memo)}
            {/snippet}
          </VirtualWindow>
        {/if}
        {#if hasMoreMemos}
          <div class="load-more-sentinel" bind:this={loadMoreSentinelEl} aria-hidden="true"></div>
          <div class="load-more-row" aria-live="polite">
            {#if isLoadingMore}
              <div class="load-more-status">
                <span class="load-more-spinner" aria-hidden="true"></span>
                <span>Loading older notes ({filteredMemos.length} / {filteredTotal})...</span>
              </div>
            {:else if loadMoreError}
              <button
                type="button"
                class="load-more-btn"
                onclick={() => void loadMoreMemos({ manual: true })}
              >
                Retry loading older notes ({filteredMemos.length} / {filteredTotal})
              </button>
            {:else}
              <button
                type="button"
                class="load-more-quiet"
                onclick={() => void loadMoreMemos({ manual: true })}
              >
                Load older notes ({filteredMemos.length} / {filteredTotal})
              </button>
            {/if}
          </div>
        {:else if !isLoading && !isFiltering && mobilePinnedPartition.feedMemos.length > 0}
          <div class="end-marker meta" role="status">{messages["feed.endMarker"]}</div>
        {/if}
      {/if}
      {/if}
    </main>
  </div>

  <!-- Mobile Note Card Context Menu -->
  {#if activeContextMemo && cardMenuPos}
    {@const ctxMemo = activeContextMemo}
    <div
      class="card-context-backdrop"
      role="presentation"
      onclick={closeCardContextMenu}
    >
      <div
        class="card-context-menu"
        role="menu"
        aria-label="Note actions"
        style:top={cardMenuPos.top !== null ? `${cardMenuPos.top}px` : undefined}
        style:bottom={cardMenuPos.bottom !== null ? `${cardMenuPos.bottom}px` : undefined}
        style:right={`${cardMenuPos.right}px`}
        style:max-height={`${cardMenuPos.maxHeight}px`}
        onclick={(e) => e.stopPropagation()}
        onkeydown={(e) => {
          if (e.key === "Escape") closeCardContextMenu()
        }}
        tabindex="-1"
      >
        <button
          type="button"
          class="card-context-item"
          role="menuitem"
          onclick={() => runContextMenuAction((m) => void openNoteRightDrawer(m.id))}
        >
          <span class="card-context-icon" aria-hidden="true">📖</span>
          <span class="card-context-text">
            <span class="card-context-title">View note</span>
            <span class="card-context-desc">
              Open full note in right drawer
            </span>
          </span>
        </button>

        <button
          type="button"
          class="card-context-item"
          role="menuitem"
          onclick={() => runContextMenuAction((m) => void copyNoteContent(m.id, m.content))}
        >
          <span class="card-context-icon" aria-hidden="true">
            {copiedContentNoteId === ctxMemo.id ? "✓" : "📋"}
          </span>
          <span class="card-context-text">
            <span class="card-context-title">
              {copiedContentNoteId === ctxMemo.id ? "Note copied" : "Copy note"}
            </span>
            <span class="card-context-desc">
              Copy note content to clipboard
            </span>
          </span>
        </button>

        <button
          type="button"
          class="card-context-item"
          class:active={ctxMemo.isPinned}
          role="menuitem"
          onclick={() => runContextMenuAction(handleTogglePin)}
        >
          <span class="card-context-icon" aria-hidden="true">📌</span>
          <span class="card-context-text">
            <span class="card-context-title">
              {ctxMemo.isPinned ? "Unpin note" : "Pin to top"}
            </span>
            <span class="card-context-desc">
              {ctxMemo.isPinned
                ? "Return note to chronological order"
                : "Keep this note pinned at the top"}
            </span>
          </span>
        </button>

        <button
          type="button"
          class="card-context-item"
          role="menuitem"
          onclick={() => runContextMenuAction(triggerDraftWithLily)}
        >
          <span class="card-context-icon" aria-hidden="true">🌸</span>
          <span class="card-context-text">
            <span class="card-context-title">Draft article with Lily</span>
            <span class="card-context-desc">
              Turn this note into a blog post draft with AI
            </span>
          </span>
        </button>

        {#if ctxMemo.visibility === "public" || ctxMemo.visibility === "protected"}
          <button
            type="button"
            class="card-context-item"
            role="menuitem"
            onclick={() => runContextMenuAction((m) => copyPublicLink(m.id))}
          >
            <span class="card-context-icon" aria-hidden="true">
              {copiedNoteId === ctxMemo.id ? "✓" : "🔗"}
            </span>
            <span class="card-context-text">
              <span class="card-context-title">
                {copiedNoteId === ctxMemo.id ? "Link copied" : "Copy share link"}
              </span>
              <span class="card-context-desc">
                {ctxMemo.visibility === "public"
                  ? "Copy public link URL to clipboard"
                  : "Copy protected note link URL"}
              </span>
            </span>
          </button>
        {/if}

        <button
          type="button"
          class="card-context-item"
          role="menuitem"
          onclick={() => runContextMenuAction((m) => startEdit(m))}
        >
          <span class="card-context-icon" aria-hidden="true">✏️</span>
          <span class="card-context-text">
            <span class="card-context-title">Edit note</span>
            <span class="card-context-desc">
              Open editor, space, and visibility settings
            </span>
          </span>
        </button>

        <button
          type="button"
          class="card-context-item danger"
          role="menuitem"
          onclick={() => runContextMenuAction((m) => handleDelete(m.id))}
        >
          <span class="card-context-icon" aria-hidden="true">🗑️</span>
          <span class="card-context-text">
            <span class="card-context-title">Delete note</span>
            <span class="card-context-desc">Permanently remove this note</span>
          </span>
        </button>
      </div>
    </div>
  {/if}

  <!-- New Note & Edit Note Modal Dialog -->
  {#if isNoteModalOpen}
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-dialog-title"
      tabindex="-1"
      onkeydown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault()
          e.stopPropagation()
          closeNoteModal()
        }
      }}
    >
      <div
        class="note-dialog"
        data-full={dialogFull}
        data-resizing={dialogResizing}
        style:--dialog-w="{dialogW}px"
        style:--dialog-h={dialogH ? `${dialogH}px` : "auto"}
        ondrop={handleModalDrop}
        ondragover={(e) => e.preventDefault()}
      >
        <div class="dialog-header" ondblclick={(e) => {
          if ((e.target as HTMLElement).closest("button, select, input")) return
          toggleDialogFull()
        }}>
          <div class="dialog-title-group">
            <button
              type="button"
              class="dialog-icon-close-btn"
              title="Close dialog (Esc)"
              aria-label="Close dialog"
              onclick={() => closeNoteModal()}
            >
              <span class="mode-icon" aria-hidden="true">{modalMode === "create" ? "📝" : "✏️"}</span>
              <span class="close-hover-icon" aria-hidden="true">✕</span>
            </button>
            <h2 id="modal-dialog-title" class="dialog-title">
              {modalMode === "create" ? "New Note" : "Edit Note"}
            </h2>
          </div>

          <div class="dialog-header-actions">
            {#if modalContent.trim()}
              {@const modalCopyKey = modalMemoId ?? "__draft__"}
              <button
                type="button"
                class="dialog-copy-note-btn"
                class:copied={copiedContentNoteId === modalCopyKey}
                title={copiedContentNoteId === modalCopyKey
                  ? "Note copied to clipboard!"
                  : "Copy note content to clipboard"}
                aria-label={copiedContentNoteId === modalCopyKey ? "Note copied" : "Copy note"}
                onclick={() => void copyNoteContent(modalCopyKey, modalContent)}
              >
                {#if copiedContentNoteId === modalCopyKey}
                  <span aria-hidden="true">✓</span>
                {:else}
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                {/if}
                <span class="dialog-copy-note-label">
                  {copiedContentNoteId === modalCopyKey ? "Copied" : "Copy"}
                </span>
              </button>
            {/if}
            {#if modalMode === "edit" && modalMemoId && (modalVisibility === "PUBLIC" || modalVisibility === "PROTECTED")}
              <button
                type="button"
                class="dialog-copy-link-btn"
                class:copied={copiedNoteId === modalMemoId}
                title="Copy note's link to clipboard"
                onclick={() => copyPublicLink(modalMemoId!)}
              >
                {copiedNoteId === modalMemoId ? "✓ Copied" : "🔗 Copy Link"}
              </button>
            {/if}
            <button
              type="button"
              class="dialog-clipboard-btn"
              disabled={isReadingClipboard || isUploadingImage || isSaving}
              title="Append text or image from clipboard"
              aria-label="Paste from clipboard"
              onclick={() => void pasteClipboardIntoModal()}
            >
              📋 <span class="dialog-clipboard-label">{isReadingClipboard ? "Reading..." : "Clipboard"}</span>
            </button>
            <span class="hint">⌘+Enter to save</span>
            <button
              type="button"
              class="dialog-size-btn"
              title={dialogFull ? "Exit full page (restore size)" : "Full page"}
              aria-label={dialogFull ? "Exit full page" : "Full page"}
              aria-pressed={dialogFull}
              onclick={toggleDialogFull}
            >
              {#if dialogFull}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"></path></svg>
              {:else}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
              {/if}
            </button>
            <button
              type="button"
              class="dialog-cancel-btn"
              onclick={() => closeNoteModal()}
            >
              Cancel
            </button>
            <button
              type="button"
              class="dialog-save-btn"
              disabled={!modalContent.trim() || isSaving || isUploadingImage}
              onclick={handleModalSave}
            >
              {#if isSaving}
                Saving...
              {:else if isUploadingImage && clipboardUploadProgress}
                {clipboardUploadProgress.total <= 1
                  ? `Uploading (${clipboardUploadProgress.percent}%)...`
                  : `Uploading (${clipboardUploadProgress.completed}/${clipboardUploadProgress.total})...`}
              {:else}
                {modalMode === "create" ? "Save Note" : "Update Note"}
              {/if}
            </button>
          </div>
        </div>

        {#if clipboardUploadProgress}
          <div class="dialog-upload-progress" role="region" aria-label="Clipboard upload progress">
            <div class="dialog-upload-progress-row">
              <span class="dialog-upload-progress-text">
                {formatClipboardProgressLabel(clipboardUploadProgress)}
              </span>
              <div class="dialog-upload-progress-meta">
                <span class="dialog-upload-progress-pct">{clipboardUploadProgress.percent}%</span>
                <button
                  type="button"
                  class="dialog-upload-cancel-btn"
                  onclick={cancelClipboardUpload}
                >
                  Cancel
                </button>
              </div>
            </div>
            <div
              class="dialog-upload-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={clipboardUploadProgress.percent}
            >
              <div
                class="dialog-upload-fill"
                style:width={`${clipboardUploadProgress.percent}%`}
              ></div>
            </div>
          </div>
        {/if}

        {#if showManualPasteFallback}
          <div class="dialog-manual-paste" role="region" aria-label="Manual paste box">
            <div class="dialog-manual-paste-header">
              <span class="dialog-manual-paste-hint">
                Tap inside the box below and choose <strong>Paste</strong>
              </span>
              <button
                type="button"
                class="dialog-manual-paste-close"
                aria-label="Dismiss paste box"
                onclick={() => {
                  showManualPasteFallback = false
                  focusModalEditor()
                }}
              >
                ✕
              </button>
            </div>
            <textarea
              bind:this={manualPasteEl}
              class="dialog-manual-paste-input"
              rows="2"
              placeholder="Tap and hold here → Paste (text or image)..."
              onpaste={handleManualPasteEvent}
              oninput={handleManualPasteInput}
            ></textarea>
          </div>
        {/if}

        <div class="dialog-body" bind:this={modalEditorHost}>
          {#if EditorComponent}
            <EditorComponent
              bind:this={modalEditor}
              bind:value={modalContent}
              placeholder="What's on your mind? (Markdown, lists, tables, paste screenshots...)"
              minHeight="280px"
              features={FULL_EDITOR_FEATURES}
              adapter={editorAttachmentAdapter}
              render={memoEditorPreviewRenderer}
              sanitize={fullEditorSanitizer}
              embedProviders={SITE_EMBED_PROVIDERS}
              onNotice={notifyEditorNotice}
              deferCleanup={true}
              people={peopleList}
            />
            <KnowledgeRefEditorOverlay
              container={modalEditorHost}
              value={modalContent}
              {locale}
              onChange={(next) => (modalContent = next)}
              onRequestReplace={(ref) => {
                knowledgePickerReplaceRef = ref
                knowledgePickerOpen = true
              }}
              onNotice={notifyEditorNotice}
            />
          {:else}
            <div style="min-height: 280px"></div>
          {/if}
        </div>

        <NoteMetadataPanel
          bind:value={modalMetaState}
          initialSection={modalMetaInitialSection}
        />

        {#if !dialogFull}
          <div
            class="dialog-resize-handle"
            data-axis="x"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize dialog width"
            onpointerdown={(e) => startDialogResize(e, "x")}
            ondblclick={resetDialogSize}
          ></div>
          <div
            class="dialog-resize-handle"
            data-axis="y"
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize dialog height"
            onpointerdown={(e) => startDialogResize(e, "y")}
            ondblclick={resetDialogSize}
          ></div>
          <div
            class="dialog-resize-handle"
            data-axis="xy"
            role="separator"
            aria-label="Resize dialog"
            onpointerdown={(e) => startDialogResize(e, "xy")}
            ondblclick={resetDialogSize}
          ></div>
        {/if}

        <div class="dialog-footer">
          <div class="dialog-toolbar">
            <!-- Space Selector -->
            <select
              class="visibility-select modal-space-select"
              aria-label="Note Space"
              value={modalSpace}
              onchange={async (e) => {
                const val = (e.target as HTMLSelectElement).value
                if (val === "__NEW_SPACE__") {
                  const input = prompt("Enter new space name:")?.trim()
                  if (input) {
                    const created = await handleQuickCreateSpace(input)
                    modalSpace = created ? input : ""
                  } else {
                    modalSpace = ""
                  }
                } else {
                  modalSpace = val
                }
              }}
            >
              <option value="">📂 No Space</option>
              {#each stats.spaces as sp}
                <option value={sp.name}>{sp.locked ? "🔒" : "📂"} {sp.name}</option>
              {/each}
              <option value="__NEW_SPACE__">➕ New Space...</option>
            </select>

            <!-- Visibility Segmented Control: 1 click to choose note mode -->
            <div class="vis-segmented-control" role="radiogroup" aria-label="Note Visibility">
              <button
                type="button"
                class="vis-seg-btn"
                class:active={modalVisibility === "PRIVATE"}
                aria-pressed={modalVisibility === "PRIVATE"}
                title="Private: Only visible to you in Notes"
                onclick={() => (modalVisibility = "PRIVATE")}
              >
                🔒 Private
              </button>
              <button
                type="button"
                class="vis-seg-btn"
                class:active={modalVisibility === "PROTECTED"}
                aria-pressed={modalVisibility === "PROTECTED"}
                title="Protected: Requires password to view"
                onclick={() => {
                  modalVisibility = "PROTECTED"
                  flushSync()
                  document.querySelector<HTMLInputElement>(".modal-password-input")?.focus()
                }}
              >
                🛡️ Protected
              </button>
              <button
                type="button"
                class="vis-seg-btn"
                class:active={modalVisibility === "PUBLIC"}
                aria-pressed={modalVisibility === "PUBLIC"}
                title="Public: Accessible to anyone with the link"
                onclick={() => (modalVisibility = "PUBLIC")}
              >
                🌐 Public
              </button>
            </div>

            {#if modalVisibility === "PROTECTED"}
              <div class="modal-password-wrap">
                <input
                  type="password"
                  class="modal-password-input"
                  placeholder={modalMode === "edit" ? "Password (blank to keep)..." : "Password to protect..."}
                  bind:value={modalPassword}
                  autocomplete="new-password"
                  aria-label="Protection password"
                />
              </div>
            {/if}

            <!-- Maturity Stage -->
            <div class="vis-segmented" role="group" aria-label="Note maturity stage">
              {#each MEMO_MATURITY_LIST as mat (mat.value)}
                <button
                  type="button"
                  class="vis-seg-btn"
                  class:active={modalMaturity === mat.value}
                  aria-pressed={modalMaturity === mat.value}
                  title={mat.description}
                  onclick={() => (modalMaturity = mat.value)}
                >
                  {mat.icon} {mat.label}
                </button>
              {/each}
            </div>

            <!-- Insert Knowledge Link -->
            <button
              type="button"
              class="tool-btn"
              aria-label="Link note or article"
              title="Insert stable ID link to another note or article"
              onclick={() => {
                knowledgePickerReplaceRef = null
                knowledgePickerOpen = true
              }}
            >
              🔗 Link
            </button>

            <!-- Pinned Toggle -->
            <button
              type="button"
              class="tool-btn modal-pin-btn"
              class:active={modalIsPinned}
              aria-label="Toggle pin"
              title="Pin note to top"
              onclick={() => (modalIsPinned = !modalIsPinned)}
            >
              📌 {modalIsPinned ? "Pinned" : "Pin"}
            </button>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- Knowledge Reference Picker Modal -->
  <KnowledgeRefPickerModal
    open={knowledgePickerOpen}
    excludeId={modalMemoId ?? undefined}
    mode={knowledgePickerReplaceRef ? "replace" : "insert"}
    onSelect={(token) => {
      if (knowledgePickerReplaceRef) {
        const updated = replaceKnowledgeRefAt(modalContent, knowledgePickerReplaceRef, token)
        knowledgePickerReplaceRef = null
        if (updated !== null) {
          modalContent = updated
          return
        }
      }
      if (modalEditor?.appendMarkdown) {
        modalEditor.appendMarkdown(token)
      } else {
        modalContent = modalContent ? `${modalContent}\n\n${token}` : token
      }
    }}
    onClose={() => {
      knowledgePickerOpen = false
      knowledgePickerReplaceRef = null
    }}
  />

  <!-- Spaces Manager Modal (Add, Rename, Merge, Delete) -->
  {#if isSpaceManagerOpen}
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="space-manager-title"
      tabindex="-1"
      onkeydown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault()
          e.stopPropagation()
          setSpaceManagerOpen(false)
        }
      }}
    >
      <div class="note-dialog space-manager-dialog">
        <div class="dialog-header">
          <h2 id="space-manager-title" class="dialog-title">
            <span>📂 Manage Spaces</span>
          </h2>
          <button
            type="button"
            class="dialog-close-btn"
            aria-label="Close dialog"
            onclick={() => setSpaceManagerOpen(false)}
          >
            ✕
          </button>
        </div>

        <div class="dialog-body space-manager-body">
          <!-- Soft Passcode Config & Unlock Bar -->
          <div class="space-passcode-panel">
            <div class="space-passcode-panel-header">
              <div class="space-passcode-panel-title">
                <span>🔐 Soft Passcode</span>
                {#if hasSpacePasscode}
                  <span
                    class="space-passcode-status"
                    data-unlocked={isSpacePasscodeUnlocked ? "true" : "false"}
                  >
                    {isSpacePasscodeUnlocked
                      ? `Unlocked (${spacePasscodeRemainingMin}m left)`
                      : "Locked"}
                  </span>
                {:else}
                  <span class="space-passcode-status" data-unlocked="none">Not set</span>
                {/if}
              </div>
              <div class="space-passcode-panel-actions">
                {#if hasSpacePasscode && isSpacePasscodeUnlocked}
                  <button
                    type="button"
                    class="space-action-small"
                    onclick={handleLockSpacePasscodeNow}
                  >
                    🔒 Lock Now
                  </button>
                  <button
                    type="button"
                    class="space-action-small"
                    onclick={() => {
                      isEditingSpacePasscode = !isEditingSpacePasscode
                      spaceManagerPasscodeInput = ""
                    }}
                  >
                    {isEditingSpacePasscode ? "Cancel" : "Change"}
                  </button>
                  <button
                    type="button"
                    class="space-action-small delete"
                    onclick={handleClearSpacePasscode}
                  >
                    Remove
                  </button>
                {:else if !hasSpacePasscode}
                  <button
                    type="button"
                    class="space-action-small"
                    onclick={() => {
                      isEditingSpacePasscode = !isEditingSpacePasscode
                      spaceManagerPasscodeInput = ""
                    }}
                  >
                    {isEditingSpacePasscode ? "Cancel" : "Set Passcode"}
                  </button>
                {/if}
              </div>
            </div>

            {#if hasSpacePasscode && !isSpacePasscodeUnlocked}
              <div class="space-passcode-panel-row space-passcode-panel-pin-row">
                <div class="space-passcode-panel-hint">
                  <span>Enter 4-digit passcode to unlock (15m, all tabs)</span>
                  {#if spaceManagerUnlockError}
                    <span class="space-passcode-inline-error" role="alert">
                      {spaceManagerUnlockError}
                    </span>
                  {/if}
                </div>
                <SpacePasscodeInput
                  bind:value={spaceManagerUnlockInput}
                  controller={managerUnlockController}
                  label="Unlock 4-digit passcode"
                  compact={true}
                  invalid={Boolean(spaceManagerUnlockError)}
                  shakeKey={spaceManagerUnlockShakeKey}
                  autoFocus={isSpaceManagerOpen}
                  focusKey={isSpaceManagerOpen ? "manager-unlock" : null}
                  onChange={() => {
                    if (spaceManagerUnlockError) spaceManagerUnlockError = ""
                  }}
                  onComplete={(code) => {
                    handleUnlockSpacePasscode(code, "manager")
                  }}
                />
              </div>
            {:else if isEditingSpacePasscode}
              <form
                class="space-passcode-panel-row space-passcode-panel-pin-row"
                onsubmit={(e) => {
                  e.preventDefault()
                  handleSaveSpacePasscode()
                }}
              >
                <div class="space-passcode-panel-hint">
                  <span>{hasSpacePasscode ? "New 4-digit passcode" : "Set 4-digit passcode"}</span>
                </div>
                <div class="space-passcode-panel-pin-controls">
                  <SpacePasscodeInput
                    bind:value={spaceManagerPasscodeInput}
                    controller={managerSetController}
                    label={hasSpacePasscode ? "New 4-digit passcode" : "Set 4-digit passcode"}
                    compact={true}
                    masked={!showManagerNewPasscode}
                    autoFocus={isSpaceManagerOpen && isEditingSpacePasscode}
                    focusKey={isEditingSpacePasscode ? "manager-set" : null}
                  />
                  <button
                    type="button"
                    class="space-action-small"
                    aria-label={showManagerNewPasscode ? "Hide passcode digits" : "Show passcode digits"}
                    onclick={() => {
                      showManagerNewPasscode = !showManagerNewPasscode
                    }}
                  >
                    {showManagerNewPasscode ? "Hide" : "Show"}
                  </button>
                  <button
                    type="submit"
                    class="space-add-btn"
                    disabled={!isValidSpacePasscode(spaceManagerPasscodeInput)}
                  >
                    Save
                  </button>
                </div>
              </form>
            {/if}
          </div>

          <!-- Create New Space Input Row -->
          <div class="create-space-row">
            <input
              type="text"
              class="space-name-input"
              placeholder="New space name (e.g. work, projects, travel)..."
              aria-label="New space name"
              bind:value={newSpaceInput}
              onkeydown={(e) => {
                if (e.key === "Enter") handleCreateSpace()
              }}
            />
            <button
              type="button"
              class="space-add-btn"
              disabled={!newSpaceInput.trim() || isSpaceActionLoading}
              onclick={handleCreateSpace}
            >
              ➕ Add Space
            </button>
          </div>

          <!-- Spaces List with Default Unspaced Space + Rename, Merge, Delete Actions -->
          <div class="spaces-list-manager">
            <div class="space-manager-item space-manager-item-default">
              {#if mergingSpaceName === DEFAULT_UNSPACED_SPACE_ID}
                <!-- Inline Merge Row for Default Space -->
                <div class="space-inline-merge">
                  <span class="merge-hint">Merge into:</span>
                  <select class="merge-select" bind:value={mergeTargetSpace}>
                    <option value="">Target space...</option>
                    {#each stats.spaces as targetSp (targetSp.name)}
                      <option value={targetSp.name}>{targetSp.name}</option>
                    {/each}
                  </select>
                  <button
                    type="button"
                    class="space-action-small save"
                    disabled={!mergeTargetSpace || isSpaceActionLoading}
                    onclick={() => handleMergeSpaces(DEFAULT_UNSPACED_SPACE_ID)}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    class="space-action-small cancel"
                    onclick={() => {
                      mergingSpaceName = null
                      mergeTargetSpace = ""
                    }}
                  >
                    Cancel
                  </button>
                </div>
              {:else}
                <div class="space-info" title="Default space representing unspaced notes">
                  <span class="space-name-text">📂 {DEFAULT_UNSPACED_SPACE_LABEL}</span>
                  <span class="space-default-badge">Default</span>
                  <span class="space-note-count">{unspacedCount} note{unspacedCount === 1 ? "" : "s"}</span>
                </div>

                <div class="space-actions-group">
                  <button
                    type="button"
                    class="space-btn-action"
                    title={stats.spaces.length === 0
                      ? "Create a space first to merge unspaced notes into it"
                      : unspacedCount === 0
                        ? "No unspaced notes to merge"
                        : "Merge unspaced notes into another space"}
                    aria-label="Merge unspaced notes into another space"
                    disabled={stats.spaces.length === 0 || unspacedCount === 0 || isSpaceActionLoading}
                    onclick={() => {
                      mergingSpaceName = DEFAULT_UNSPACED_SPACE_ID
                      mergeTargetSpace = ""
                      editingSpaceName = null
                    }}
                  >
                    🔀 Merge
                  </button>
                </div>
              {/if}
            </div>

            {#if stats.spaces.length === 0}
              <div class="empty-spaces-state">
                No custom spaces created yet. Type a name above to create your first space!
              </div>
            {:else}
              {#each stats.spaces as sp (sp.name)}
                <div class="space-manager-item">
                  {#if editingSpaceName === sp.name}
                    <!-- Inline Rename Row -->
                    <div class="space-inline-edit">
                      <input
                        type="text"
                        class="space-rename-input"
                        bind:value={renameSpaceInput}
                        aria-label="Rename space"
                        onkeydown={(e) => {
                          if (e.key === "Enter") handleRenameSpace(sp.name)
                          if (e.key === "Escape") editingSpaceName = null
                        }}
                      />
                      <button
                        type="button"
                        class="space-action-small save"
                        disabled={isSpaceActionLoading}
                        onclick={() => handleRenameSpace(sp.name)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        class="space-action-small cancel"
                        onclick={() => (editingSpaceName = null)}
                      >
                        Cancel
                      </button>
                    </div>
                  {:else if mergingSpaceName === sp.name}
                    <!-- Inline Merge Row -->
                    <div class="space-inline-merge">
                      <span class="merge-hint">Merge into:</span>
                      <select class="merge-select" bind:value={mergeTargetSpace}>
                        <option value="">Target space...</option>
                        <option value={DEFAULT_UNSPACED_SPACE_ID}>
                          📂 {DEFAULT_UNSPACED_SPACE_LABEL} (Default)
                        </option>
                        {#each stats.spaces.filter((s) => s.name !== sp.name) as targetSp (targetSp.name)}
                          <option value={targetSp.name}>{targetSp.name}</option>
                        {/each}
                      </select>
                      <button
                        type="button"
                        class="space-action-small save"
                        disabled={!mergeTargetSpace || isSpaceActionLoading}
                        onclick={() => handleMergeSpaces(sp.name)}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        class="space-action-small cancel"
                        onclick={() => {
                          mergingSpaceName = null
                          mergeTargetSpace = ""
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  {:else}
                    <!-- Normal Space Item Row -->
                    <div class="space-info">
                      <span class="space-name-text">{sp.locked ? "🔒" : "📂"} {sp.name}</span>
                      {#if sp.locked}
                        <span class="space-locked-badge" title="Excluded from All Spaces">Locked</span>
                      {/if}
                      <span class="space-note-count">{sp.count} note{sp.count === 1 ? "" : "s"}</span>
                    </div>

                    <label class="space-template-assign">
                      Template
                      <select
                        value={sp.defaultTemplateId ?? ""}
                        disabled={isSpaceActionLoading}
                        onchange={(event) =>
                          handleSetSpaceTemplate(
                            sp.name,
                            (event.currentTarget as HTMLSelectElement).value,
                          )}
                      >
                        <option value="">None</option>
                        {#each noteTemplates as template (template.id)}
                          <option value={template.id}>{template.name}</option>
                        {/each}
                      </select>
                    </label>

                    <div class="space-actions-group">
                      <button
                        type="button"
                        class="space-btn-action"
                        class:is-locked={sp.locked}
                        title={sp.locked
                          ? "Unlock space (include in All Spaces)"
                          : "Lock space (exclude from All Spaces)"}
                        aria-label={sp.locked ? `Unlock space ${sp.name}` : `Lock space ${sp.name}`}
                        aria-pressed={sp.locked}
                        disabled={isSpaceActionLoading || (sp.locked && hasSpacePasscode && !isSpacePasscodeUnlocked)}
                        onclick={() => handleToggleSpaceLock(sp.name, !sp.locked)}
                      >
                        {sp.locked ? "🔓 Unlock" : "🔒 Lock"}
                      </button>
                      <button
                        type="button"
                        class="space-btn-action"
                        title="Rename space"
                        aria-label="Rename space"
                        disabled={isSpaceActionLoading || (sp.locked && hasSpacePasscode && !isSpacePasscodeUnlocked)}
                        onclick={() => {
                          editingSpaceName = sp.name
                          renameSpaceInput = sp.name
                          mergingSpaceName = null
                        }}
                      >
                        ✏️ Rename
                      </button>
                      <button
                        type="button"
                        class="space-btn-action"
                        title="Merge notes into another space"
                        aria-label="Merge space"
                        disabled={isSpaceActionLoading || (sp.locked && hasSpacePasscode && !isSpacePasscodeUnlocked)}
                        onclick={() => {
                          mergingSpaceName = sp.name
                          mergeTargetSpace = ""
                          editingSpaceName = null
                        }}
                      >
                        🔀 Merge
                      </button>
                      <button
                        type="button"
                        class="space-btn-action delete"
                        title="Remove space"
                        aria-label="Remove space"
                        disabled={isSpaceActionLoading || (sp.locked && hasSpacePasscode && !isSpacePasscodeUnlocked)}
                        onclick={() => handleDeleteSpace(sp.name, sp.count)}
                      >
                        🗑️ Remove
                      </button>
                    </div>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        </div>

        <div class="dialog-footer space-manager-footer">
          <span class="hint">
            Locked spaces are excluded from All Spaces. Removing a space preserves all notes safely in {DEFAULT_UNSPACED_SPACE_LABEL}.
          </span>
          <button
            type="button"
            class="dialog-cancel-btn"
            onclick={() => setSpaceManagerOpen(false)}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  {/if}

  <GoalEditorModal
    bind:this={goalModalRef}
    open={isGoalModalOpen}
    allGoals={goalsList}
    {todayDateStr}
    onClose={() => (isGoalModalOpen = false)}
    onSaved={handleGoalSaved}
  />

  <PersonEditorModal
    bind:this={personModalRef}
    open={isPersonModalOpen}
    allPeople={peopleList}
    onClose={() => (isPersonModalOpen = false)}
    onSaved={handlePersonSaved}
  />

  <PersonDossierDrawer
    bind:this={personDossierRef}
    person={selectedPerson}
    allPeople={peopleList}
    scheduleItems={scheduleItemsList}
    {todayDateStr}
    hasUpperModalOpen={isPersonModalOpen || isScheduleModalOpen || isLunarModalOpen || isQuickDashboardOpen || isNoteModalOpen || drawerOpen || lightboxOpenIndex !== null}
    onClose={() => setSelectedPersonId(null)}
    onSelectPerson={(id) => void openPersonFromAnywhere(id)}
    onPersonUpdated={(updated) => {
      peopleList = peopleList.map((p) => (p.id === updated.id ? updated : p))
    }}
    onEditPerson={openEditPersonModal}
    onDeletePerson={handleDeletePerson}
    onTouchContact={handleTouchPersonContact}
    onCreateMr={(defaults) => openCreateScheduleModal({ kind: "mr", ...defaults })}
    onCreateEvent={(defaults) => openCreateScheduleModal({ kind: "event", ...defaults })}
    onEditScheduleItem={openEditScheduleModal}
    onOpenMemo={(id) => void openNoteRightDrawer(id)}
    onOpenJournal={(horizon, periodKey) => {
      setSelectedPersonId(null)
      activeView = "journal"
      journalHorizon = horizon
      journalPeriodKey = periodKey
      syncUrl("push")
      void journalViewRef?.navigateTo(horizon, periodKey, { skipParentNotify: true })
    }}
    onOpenScopedSearch={(p) => openScopedSearchForPerson(p)}
    onOpenImageLightbox={openAttachmentLightbox}
  />

  <PersonMentionHoverCard
    people={peopleList}
    {todayDateStr}
    onOpenPerson={(id) => void openPersonFromAnywhere(id)}
    onCreateMr={(personId) => openCreateScheduleModal({ kind: "mr", personIds: [personId] })}
    onOpenScopedSearch={(p) => openScopedSearchForPerson(p)}
    onPersonCreated={(newPerson) => {
      peopleList = [newPerson, ...peopleList]
      hasLoadedRelationships = true
    }}
    onOpenCreatePersonModal={(prefillName) => openCreatePersonModal(prefillName)}
  />

  <ScheduleItemModal
    bind:this={scheduleModalRef}
    open={isScheduleModalOpen}
    allPeople={peopleList}
    {todayDateStr}
    onClose={() => (isScheduleModalOpen = false)}
    onSaved={handleScheduleSaved}
    onDeleted={handleScheduleDeleted}
  />

  <QuickDashboardModal
    open={isQuickDashboardOpen}
    locale={resolvedLocale}
    {stats}
    upcoming={upcoming7DayOccurrences}
    relationshipsReady={hasLoadedRelationships}
    onOpened={loadQuickDashboardData}
    onClose={closeQuickDashboard}
    onOpenLunar={() => openLunarLookup()}
    {todayDateStr}
    goals={goalsList}
    goalsReady={hasLoadedGoals}
    onOpenOccurrence={(occ) => {
      closeQuickDashboard()
      openScheduleOccurrence(occ)
    }}
    onOpenView={(view) => {
      closeQuickDashboard()
      void switchPrimaryView(view)
    }}
    onOpenPinned={() => {
      closeQuickDashboard()
      filterOnlyPinned = true
      void switchPrimaryView("timeline")
    }}
    onOpenSpace={(name) => {
      closeQuickDashboard()
      activeSpace = name
      void switchPrimaryView("timeline")
    }}
    onOpenNote={(id) => {
      closeQuickDashboard()
      void openNoteRightDrawer(id)
    }}
    onNoteCaptured={() => applyFilterChange({ skipUrlSync: true })}
  />

  <NoteTemplatesModal
    open={isTemplatesModalOpen}
    templates={noteTemplates}
    onClose={() => (isTemplatesModalOpen = false)}
    onChanged={(templates) => {
      noteTemplates = templates
    }}
  />

  <LunarLookupModal
    bind:this={lunarModalRef}
    open={isLunarModalOpen}
    initialDateStr={calendarSelectedDate ?? activeDate}
    todayDateStr={formatDateKey(calendarNow)}
    locale={resolvedLocale}
    onClose={closeLunarLookup}
    onOpenInCalendar={jumpToDateInCalendar}
    onOpenInTimeline={(d) => {
      isLunarModalOpen = false
      openDateInTimeline(d)
    }}
    onCreateNoteForDate={createNoteForCalendarDate}
  />

  <DeleteNoteDialog
    open={deleteChoiceTarget !== null}
    attachmentCount={deleteChoiceTarget?.attachmentCount ?? 0}
    isTask={deleteChoiceTarget?.isTask ?? false}
    onChoose={handleDeleteChoice}
    onCancel={() => (deleteChoiceTarget = null)}
  />

  <NoteDetailDrawer
    open={drawerOpen}
    loading={drawerLoading}
    error={drawerError}
    memo={drawerMemo}
    {copiedContentNoteId}
    {renderMemoHtml}
    onClose={() => closeNoteRightDrawer()}
    onEdit={(m) => startEdit(m)}
    onTogglePin={handleTogglePin}
    onCopyNote={(m) => copyNoteContent(m.id, m.content)}
    onDelete={(m) => handleDelete(m.id)}
    onContentClick={handleContentClick}
    onReorderTask={(m, from, target, pos) => handleReorderTask(m.id, from, target, pos)}
    onSelectDate={openDateInTimeline}
  />

  <PinnedNotesSheet
    open={isPinnedSheetOpen && activeView === "timeline" && mobilePinnedPartition.isGrouped}
    memos={mobilePinnedPartition.pinnedMemos}
    {copiedNoteId}
    {copiedContentNoteId}
    hasMorePinned={hasMorePinnedOnServer}
    {isLoadingMore}
    {renderMemoHtml}
    {formatRelativeDate}
    onClose={() => (isPinnedSheetOpen = false)}
    onTogglePin={handleTogglePin}
    onView={(m) => void openNoteRightDrawer(m.id)}
    onEdit={(m) => startEdit(m)}
    onDelete={(id) => void handleDelete(id)}
    onCopyLink={copyPublicLink}
    onCopyNote={(m) => copyNoteContent(m.id, m.content)}
    onContentClick={handleContentClick}
    onReorderTask={(m, from, target, pos) => handleReorderTask(m.id, from, target, pos)}
    onLoadMore={() => void loadMoreMemos({ manual: true })}
  />

  <LinkContextMenu target={activeLinkMenu} onClose={closeLinkContextMenu} />

  <LinkHoverCard
    target={timelineHoverTarget}
    onPointerEnter={() => timelineHoverController.handleCardEnter()}
    onPointerLeave={() => timelineHoverController.handleCardLeave()}
    onDismiss={() => timelineHoverController.dismiss()}
  />

  <ImageLightbox images={lightboxImages} bind:openIndex={lightboxOpenIndex} />
</div>

<style>
  .notes-container {
    width: 100%;
    max-width: none;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    margin: 0;
    padding: 0;
    background: var(--color-neutral);
    font-family: var(--font-sans, system-ui, sans-serif);
    color: var(--color-primary, #0f172a);
    box-sizing: border-box;
  }

  /* Header: Sleek standalone app bar fixed at top of the notes workspace */
  .notes-header {
    position: sticky;
    top: 0;
    flex-shrink: 0;
    background: var(--color-surface);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    border-bottom: 1px solid var(--color-border);
    padding: max(0.5rem, env(safe-area-inset-top, 0px)) 1rem 0.5rem;
    margin-bottom: 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: nowrap;
    gap: 0.75rem;
    z-index: 30;
  }
  :global(html[data-theme="dark"]) .notes-header,
  :global(html.dark) .notes-header {
    background: var(--color-surface);
    border-bottom-color: var(--color-border);
  }

  .header-left {
    display: flex;
    align-items: center;
    flex: 1 1 auto;
    flex-wrap: nowrap;
    gap: 0.5rem;
    min-width: 0;
  }

  .header-brand {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex-shrink: 0;
    user-select: none;
  }

  .header-divider {
    width: 1px;
    height: 20px;
    background: color-mix(in srgb, var(--color-border) 90%, transparent);
    flex-shrink: 0;
  }

  .header-pc-filters {
    display: flex;
    align-items: center;
    flex: 1 1 auto;
    gap: 0.5rem;
    min-width: 0;
  }

  .header-pc-filters :global(.primary-view-tabs) {
    width: 100%;
    max-width: 100%;
    height: auto;
    min-height: 38px;
    min-width: 0;
    flex: 1 1 auto;
    box-sizing: border-box;
  }

  .mobile-sidebar-toggle {
    display: none;
  }

  .header-title {
    font-size: 1.05rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    color: var(--color-primary);
    white-space: nowrap;
  }

  .private-badge {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.2rem 0.55rem;
    background: rgba(16, 185, 129, 0.15);
    color: #047857;
    border-radius: 4px;
    border: 1px solid rgba(16, 185, 129, 0.3);
    white-space: nowrap;
  }

  /* Column View Switcher in Sidebar: Same height (36px) as segmented controls */
  .view-switcher-section {
    flex-shrink: 0;
  }

  .view-switcher {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 3px;
    height: 36px;
    box-sizing: border-box;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    padding: 3px;
    border-radius: 6px;
  }

  :global(html[data-theme="dark"]) .view-switcher,
  :global(html.dark) .view-switcher {
    background: rgba(255, 255, 255, 0.08);
  }

  .view-btn,
  button.view-btn {
    position: relative !important;
    flex: 1 1 0 !important;
    min-width: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.35rem !important;
    height: 100% !important;
    padding: 0 0.4rem !important;
    font-size: 0.8rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    line-height: 1 !important;
    border: none !important;
    border-radius: 6px !important;
    background: transparent !important;
    color: var(--color-secondary, #475569) !important;
    cursor: pointer !important;
    transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease !important;
    white-space: nowrap !important;
    box-sizing: border-box !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  /* Seamless hit area: eliminate 3px gap and 3px track padding */
  .view-btn::before,
  button.view-btn::before {
    content: "";
    position: absolute;
    inset: -3px -1.5px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .view-btn:first-child::before,
  button.view-btn:first-child::before {
    left: -3px;
  }
  .view-btn:last-child::before,
  button.view-btn:last-child::before {
    right: -3px;
  }

  .view-btn:hover,
  button.view-btn:hover,
  .view-btn:active,
  button.view-btn:active,
  .view-btn.is-pressed,
  button.view-btn.is-pressed {
    color: var(--color-primary, #0f172a) !important;
    background: rgba(0, 0, 0, 0.05) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .view-btn.active,
  button.view-btn.active {
    background: var(--color-surface) !important;
    color: var(--color-tertiary) !important;
    box-shadow: var(--shadow-card) !important;
  }

  :global(html[data-theme="dark"]) .view-btn.active,
  :global(html[data-theme="dark"]) button.view-btn.active,
  :global(html.dark) .view-btn.active,
  :global(html.dark) button.view-btn.active {
    background: var(--color-surface-active) !important;
    color: var(--color-tertiary) !important;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-shrink: 0;
    min-width: 0;
  }

  /* Transparent on wide screens: its children sit directly in the header row. */
  .header-actions {
    display: contents;
  }

  .header-quick-tools {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .header-utilities {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
  }

  .header-new-group {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .new-note-btn,
  button.new-note-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.3rem !important;
    height: 34px !important;
    box-sizing: border-box !important;
    padding: 0 0.85rem !important;
    background: var(--color-tertiary) !important;
    color: var(--color-on-primary) !important;
    font-size: 0.82rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    border-radius: 6px !important;
    border: none !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      box-shadow 150ms ease,
      transform var(--duration-press) var(--ease-out) !important;
    white-space: nowrap !important;
    box-shadow: 0 1px 2px color-mix(in oklab, var(--color-tertiary) 30%, transparent) !important;
  }
  @media (hover: hover) and (pointer: fine) {
    .new-note-btn:hover,
    button.new-note-btn:hover {
      background: var(--color-tertiary-hover) !important;
      box-shadow: 0 3px 8px color-mix(in oklab, var(--color-tertiary) 36%, transparent) !important;
    }
  }
  .new-note-btn:active,
  button.new-note-btn:active,
  .new-note-btn.is-pressed,
  button.new-note-btn.is-pressed {
    transform: scale(0.97) !important;
  }
  .refresh-header-btn,
  button.refresh-header-btn,
  .lunar-header-btn,
  button.lunar-header-btn,
  .clipboard-note-btn,
  button.clipboard-note-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.35rem !important;
    height: 34px !important;
    box-sizing: border-box !important;
    padding: 0 0.65rem !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 8%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    font-size: 0.8rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    border-radius: 6px !important;
    border: 1px solid color-mix(in srgb, var(--color-border, #cbd5e1) 85%, transparent) !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease,
      transform var(--duration-press) var(--ease-out) !important;
    white-space: nowrap !important;
  }
  .refresh-header-btn:hover:not(:disabled),
  button.refresh-header-btn:hover:not(:disabled),
  .lunar-header-btn:hover:not(:disabled),
  button.lunar-header-btn:hover:not(:disabled),
  .clipboard-note-btn:hover:not(:disabled),
  button.clipboard-note-btn:hover:not(:disabled) {
    background: var(--color-tertiary-soft) !important;
    border-color: var(--color-tertiary) !important;
    color: var(--color-tertiary) !important;
  }
  .refresh-header-btn:disabled,
  button.refresh-header-btn:disabled,
  .clipboard-note-btn:disabled,
  button.clipboard-note-btn:disabled {
    opacity: 0.55 !important;
    cursor: not-allowed !important;
  }
  .refresh-header-btn.is-refreshing .refresh-header-icon {
    animation: notes-refresh-spin 0.8s linear infinite;
  }
  @keyframes notes-refresh-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
  :global(html[data-theme="dark"]) .refresh-header-btn,
  :global(html.dark) .refresh-header-btn,
  :global(html[data-theme="dark"]) button.refresh-header-btn,
  :global(html.dark) button.refresh-header-btn,
  :global(html[data-theme="dark"]) .lunar-header-btn,
  :global(html.dark) .lunar-header-btn,
  :global(html[data-theme="dark"]) button.lunar-header-btn,
  :global(html.dark) button.lunar-header-btn,
  :global(html[data-theme="dark"]) .clipboard-note-btn,
  :global(html.dark) .clipboard-note-btn,
  :global(html[data-theme="dark"]) button.clipboard-note-btn,
  :global(html.dark) button.clipboard-note-btn {
    background: var(--color-surface-subtle) !important;
    color: var(--color-primary) !important;
    border-color: var(--color-border-strong) !important;
  }
  :global(html[data-theme="dark"]) .refresh-header-btn:hover:not(:disabled),
  :global(html.dark) .refresh-header-btn:hover:not(:disabled),
  :global(html[data-theme="dark"]) .lunar-header-btn:hover:not(:disabled),
  :global(html.dark) .lunar-header-btn:hover:not(:disabled),
  :global(html[data-theme="dark"]) .clipboard-note-btn:hover:not(:disabled),
  :global(html.dark) .clipboard-note-btn:hover:not(:disabled) {
    background: var(--color-tertiary-soft) !important;
    border-color: var(--color-tertiary) !important;
    color: var(--color-tertiary) !important;
  }
  .timeline-pulse-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: 0.65rem;
    padding: 0.55rem 1rem;
    margin: calc(var(--notes-listing-gap) * -1) calc(var(--notes-listing-gap) * -1) 0;
    width: calc(100% + var(--notes-listing-gap) * 2);
    box-sizing: border-box;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  :global(html[data-theme="dark"]) .timeline-pulse-strip,
  :global(html.dark) .timeline-pulse-strip {
    background: #18181b;
    border-bottom-color: rgba(255, 255, 255, 0.09);
  }

  .timeline-pulse-left {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .timeline-pulse-label {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-tertiary);
    white-space: nowrap;
  }

  .timeline-pulse-chips {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .timeline-pulse-chip,
  .timeline-pulse-more {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.22rem 0.55rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary);
    font-size: 0.75rem;
    cursor: pointer;
    max-width: 240px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .timeline-pulse-chip:hover,
  .timeline-pulse-more:hover {
    border-color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .timeline-pulse-chip,
  :global(html[data-theme="dark"]) .timeline-pulse-more,
  :global(html.dark) .timeline-pulse-chip,
  :global(html.dark) .timeline-pulse-more {
    background: #222226;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.1);
  }

  .timeline-pulse-close {
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    font-size: 0.78rem;
    flex-shrink: 0;
  }

  .plus-icon {
    font-size: 1.1rem;
    font-weight: 700;
    line-height: 1;
  }

  .install-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 36px;
    box-sizing: border-box;
    padding: 0 0.75rem;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    font-size: 0.8rem;
    font-weight: 600;
    border-radius: 6px;
    border: none;
    cursor: pointer;
    transition: opacity 0.2s;
    white-space: nowrap;
  }
  .install-btn:hover {
    opacity: 0.9;
  }

  .update-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 36px;
    box-sizing: border-box;
    padding: 0 0.75rem;
    background: #16a34a;
    color: #ffffff;
    font-size: 0.8rem;
    font-weight: 600;
    border-radius: 6px;
    border: none;
    cursor: pointer;
    transition:
      opacity 150ms ease,
      transform var(--duration-press) var(--ease-out);
    white-space: nowrap;
    box-shadow: 0 1px 2px rgba(22, 163, 74, 0.28);
  }
  @media (hover: hover) and (pointer: fine) {
    .update-btn:hover:not(:disabled) {
      opacity: 0.92;
    }
  }
  .update-btn:active:not(:disabled),
  .update-btn.is-pressed:not(:disabled) {
    transform: scale(0.97);
  }
  .update-btn:disabled {
    opacity: 0.65;
    cursor: wait;
  }

  .search-box {
    position: relative;
    display: flex;
    align-items: center;
    flex-shrink: 1;
    min-width: 0;
  }

  .search-box__icon {
    position: absolute;
    left: 10px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--color-secondary, #64748b);
    pointer-events: none;
    opacity: 0.75;
  }

  .search-box input {
    height: 34px;
    box-sizing: border-box;
    padding: 0 1.85rem 0 1.95rem;
    font-size: 0.82rem;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--color-border, #cbd5e1) 85%, transparent);
    background: var(--color-surface-subtle, #f8fafc);
    color: inherit;
    outline: none;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      box-shadow 150ms ease,
      width 200ms var(--ease-out, ease-out);
    width: clamp(148px, 13.5vw, 200px);
    max-width: 100%;
    min-width: 0;
  }

  .search-box input:focus {
    background: var(--color-surface, #ffffff);
    border-color: var(--color-tertiary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-tertiary) 16%, transparent);
  }

  .search-box__kbd {
    position: absolute;
    right: 7px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 0.68rem;
    font-weight: 600;
    font-family: var(--font-mono, ui-monospace, monospace);
    line-height: 1;
    padding: 0.16rem 0.34rem;
    border-radius: 5px;
    background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    color: var(--color-secondary);
    pointer-events: none;
  }

  .search-box input:focus ~ .search-box__kbd {
    opacity: 0;
  }

  .clear-search {
    position: absolute;
    right: 6px;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    cursor: pointer;
    color: var(--color-secondary, #64748b);
  }

  @media (max-width: 1360px) and (min-width: 900px) {
    .refresh-header-btn,
    button.refresh-header-btn,
    .lunar-header-btn,
    button.lunar-header-btn,
    .clipboard-note-btn,
    button.clipboard-note-btn {
      width: 34px !important;
      padding: 0 !important;
    }

    .refresh-btn-label,
    .lunar-btn-label,
    .clipboard-note-label {
      display: none;
    }
  }

  /* Layout: Left Sidebar + Main Content Feed */
  .notes-layout {
    display: flex;
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow: hidden;
    position: relative;
  }

  /* Sidebar Toggle Button (Visible on both desktop & mobile) */
  .sidebar-toggle-btn,
  button.sidebar-toggle-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: 34px !important;
    height: 34px !important;
    background: transparent !important;
    border: 1px solid transparent !important;
    border-radius: 6px !important;
    padding: 0 !important;
    color: var(--color-secondary, #64748b) !important;
    cursor: pointer !important;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
    flex-shrink: 0 !important;
  }

  .sidebar-toggle-btn:hover,
  button.sidebar-toggle-btn:hover,
  .sidebar-toggle-btn:active,
  button.sidebar-toggle-btn:active,
  .sidebar-toggle-btn.is-pressed,
  button.sidebar-toggle-btn.is-pressed {
    color: var(--color-primary, #0f172a) !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .sidebar-toggle-btn.active,
  button.sidebar-toggle-btn.active {
    color: var(--color-tertiary) !important;
    border-color: color-mix(in oklab, var(--color-tertiary) 30%, transparent) !important;
    background: var(--color-tertiary-soft) !important;
  }

  :global(html[data-theme="dark"]) .sidebar-toggle-btn,
  :global(html.dark) .sidebar-toggle-btn {
    border-color: transparent !important;
    color: var(--color-secondary) !important;
  }

  :global(html[data-theme="dark"]) .sidebar-toggle-btn.active,
  :global(html.dark) .sidebar-toggle-btn.active {
    color: var(--color-tertiary) !important;
    border-color: color-mix(in oklab, var(--color-tertiary) 35%, transparent) !important;
    background: var(--color-tertiary-soft) !important;
  }

  /* Left Sidebar: Sleek desktop dock (304px) with dynamic tags and no outer scrollbar */
  .sidebar-column {
    width: 304px;
    flex-shrink: 0;
    height: 100%;
    overflow: hidden;
    padding: 0.95rem 0.9rem;
    border-right: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
    box-sizing: border-box;
    z-index: 20;
    transition: width 0.25s cubic-bezier(0.16, 1, 0.3, 1),
                padding 0.25s cubic-bezier(0.16, 1, 0.3, 1),
                opacity 0.2s ease,
                transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }

  /* Desktop Collapsed State */
  .sidebar-column.collapsed {
    width: 0 !important;
    min-width: 0 !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
    border-right: none !important;
    overflow: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
    visibility: hidden !important;
  }

  :global(html[data-theme="dark"]) .sidebar-column,
  :global(html.dark) .sidebar-column {
    background: var(--color-surface-subtle);
    border-right-color: var(--color-border);
  }

  .sidebar-version-footer {
    flex-shrink: 0;
    margin-top: auto;
    padding-top: 0.65rem;
    border-top: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 75%, transparent);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .sidebar-site-link {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-secondary);
    text-decoration: none;
    padding: 0.2rem 0.4rem;
    border-radius: 6px;
    transition:
      color 150ms ease,
      background-color 150ms ease;
  }

  .sidebar-site-link:hover {
    color: var(--color-tertiary);
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
  }

  .sidebar-version-btn,
  button.sidebar-version-btn {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.4rem !important;
    min-width: 0;
    padding: 0.2rem 0.35rem !important;
    margin: 0 !important;
    border: none !important;
    border-radius: 6px !important;
    background: transparent !important;
    color: var(--color-secondary, #64748b) !important;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace !important;
    font-size: 0.72rem !important;
    line-height: 1.2 !important;
    cursor: pointer !important;
    transition: color 0.15s ease, background-color 0.15s ease !important;
  }

  .sidebar-version-btn:hover:not(:disabled),
  button.sidebar-version-btn:hover:not(:disabled) {
    color: var(--color-primary, #0f172a) !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
  }

  .sidebar-version-btn:disabled,
  button.sidebar-version-btn:disabled {
    opacity: 0.7;
    cursor: wait !important;
  }

  .sidebar-version-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sidebar-version-dot {
    width: 6px;
    height: 6px;
    border-radius: 9999px;
    flex-shrink: 0;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 45%, transparent);
  }

  .sidebar-version-dot[data-update="true"] {
    background: #16a34a;
    box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.18);
  }

  .sidebar-version-update,
  button.sidebar-version-update {
    flex-shrink: 0;
    padding: 0.2rem 0.55rem !important;
    border: none !important;
    border-radius: 6px !important;
    background: #16a34a !important;
    color: #ffffff !important;
    font-size: 0.7rem !important;
    font-weight: 600 !important;
    line-height: 1.3 !important;
    cursor: pointer !important;
    transition: opacity 0.15s ease !important;
  }

  .sidebar-version-update:hover:not(:disabled),
  button.sidebar-version-update:hover:not(:disabled) {
    opacity: 0.9;
  }

  .sidebar-version-update:disabled,
  button.sidebar-version-update:disabled {
    opacity: 0.65;
    cursor: wait !important;
  }

  :global(html[data-theme="dark"]) .sidebar-version-footer,
  :global(html.dark) .sidebar-version-footer {
    border-top-color: rgba(255, 255, 255, 0.08);
  }

  :global(html[data-theme="dark"]) .sidebar-version-btn,
  :global(html.dark) .sidebar-version-btn,
  :global(html[data-theme="dark"]) button.sidebar-version-btn,
  :global(html.dark) button.sidebar-version-btn {
    color: #94a3b8 !important;
  }

  :global(html[data-theme="dark"]) .sidebar-version-btn:hover:not(:disabled),
  :global(html.dark) .sidebar-version-btn:hover:not(:disabled),
  :global(html[data-theme="dark"]) button.sidebar-version-btn:hover:not(:disabled),
  :global(html.dark) button.sidebar-version-btn:hover:not(:disabled) {
    color: #f1f5f9 !important;
    background: rgba(255, 255, 255, 0.06) !important;
  }

  /* Main Feed Column (Content Block): The ONLY element that scrolls! */
  .feed-column {
    --notes-listing-gap: 1rem;
    flex: 1;
    min-width: 0;
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    padding: var(--notes-listing-gap) var(--notes-listing-gap) 4rem;
    display: flex;
    flex-direction: column;
    gap: var(--notes-listing-gap);
    box-sizing: border-box;
    background: color-mix(in srgb, var(--color-neutral, #f8fafc) 60%, transparent);
    transition: padding 0.2s ease;
  }
  :global(html[data-theme="dark"]) .feed-column,
  :global(html.dark) .feed-column {
    background: transparent;
  }

  .feed-column.view-calendar,
  .feed-column.view-life {
    padding: var(--notes-listing-gap) var(--notes-listing-gap) 1.25rem;
    gap: 0.9rem;
  }

  .feed-column.view-journal {
    padding: 0;
    overflow: hidden;
    gap: 0;
  }

  .feed-column.view-goals,
  .feed-column.view-people,
  .feed-column.view-tasks,
  .feed-column.view-trash,
  .feed-column.view-module {
    padding: 0;
    gap: 0;
    overflow: hidden;
  }

  .feed-column > .feed-active-filters {
    flex-shrink: 0;
    padding: 0.55rem 1rem;
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-border);
    box-sizing: border-box;
  }

  .feed-column:not(.view-journal):not(.view-goals):not(.view-people):not(.view-tasks):not(.view-trash):not(.view-module) > .feed-active-filters {
    margin: calc(var(--notes-listing-gap) * -1) calc(var(--notes-listing-gap) * -1) 0;
    width: calc(100% + var(--notes-listing-gap) * 2);
  }

  .feed-column > .feed-active-filters .active-filters {
    padding: 0;
    background: transparent;
    border: none;
    border-radius: 0;
  }

  :global(html[data-theme="dark"]) .feed-column > .feed-active-filters,
  :global(html.dark) .feed-column > .feed-active-filters {
    background: #18181b;
    border-bottom-color: rgba(255, 255, 255, 0.09);
  }

  .feed-column.view-single .composer-card,
  .feed-column.view-single .active-filters,
  .feed-column.view-single :global(.masonry-grid) {
    width: 100%;
    max-width: none;
  }

  .sidebar-filter-dot {
    display: none;
  }

  .feed-active-filters {
    flex-shrink: 0;
  }

  .mobile-sidebar-filters {
    display: none;
  }

  .mobile-card-actions,
  .mobile-card-more-btn {
    display: none;
  }

  @media (min-width: 900px) {
    .sidebar-section.primary-views-section {
      display: none;
    }
  }

  @media (min-width: 900px) and (max-width: 1099px) {
    .notes-header :global(.rate-instrument__readout) {
      display: none;
    }
  }

  @media (max-width: 899px) {
    .notes-header {
      padding: max(0.5rem, env(safe-area-inset-top, 0px)) 0.75rem 0.5rem;
      gap: 0.5rem;
    }

    .header-pc-filters,
    .header-divider--brand {
      display: none;
    }

    .sidebar-toggle-btn,
    button.sidebar-toggle-btn {
      position: relative !important;
    }

    .sidebar-filter-dot {
      display: block;
      position: absolute;
      top: -3px;
      right: -3px;
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: #0284c7;
      border: 1.5px solid var(--color-surface, #ffffff);
    }

    .feed-active-filters {
      display: none;
    }

    .mobile-sidebar-filters {
      display: block;
      flex-shrink: 0;
    }

    .mobile-sidebar-filters .active-filters {
      margin-bottom: 0;
      padding: 0.5rem 0.6rem;
      gap: 0.4rem;
    }

    .mobile-sidebar-filters .filter-label {
      font-size: 0.76rem;
    }

    .mobile-sidebar-filters .filter-chip,
    .mobile-sidebar-filters button.filter-chip {
      font-size: 0.76rem !important;
      padding: 0.2rem 0.55rem !important;
    }

    .mobile-sidebar-filters .clear-all-btn,
    .mobile-sidebar-filters button.clear-all-btn {
      font-size: 0.76rem !important;
      padding: 0.2rem 0.35rem !important;
    }

    .sidebar-column {
      position: absolute;
      top: 0;
      left: 0;
      bottom: 0;
      width: min(320px, 86vw);
      z-index: 50;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.85rem 0.85rem max(1.25rem, env(safe-area-inset-bottom, 0px));
      gap: 0.9rem;
      transform: translateX(-100%);
      transition: transform 280ms var(--ease-drawer);
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.2);
    }

    .tags-section {
      min-height: 180px;
      flex: 1 0 auto;
    }

    .sidebar-column.mobile-open {
      transform: translateX(0);
      opacity: 1 !important;
      visibility: visible !important;
      pointer-events: auto !important;
    }

    .mobile-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      z-index: 45;
      backdrop-filter: blur(2px);
      border: none;
      cursor: pointer;
    }

    .feed-column {
      --notes-listing-gap: 0.75rem;
      padding: var(--notes-listing-gap) var(--notes-listing-gap)
        max(3rem, env(safe-area-inset-bottom, 0px));
      gap: var(--notes-listing-gap);
      overscroll-behavior: contain;
    }

    .feed-column.view-calendar {
      overflow: hidden;
      padding: 0.5rem var(--notes-listing-gap) max(0.65rem, env(safe-area-inset-bottom, 0px));
      gap: 0.5rem;
    }

    .feed-column.view-journal {
      overflow: hidden;
      padding: 0;
      gap: 0;
    }
  }

  /*
   * Phones and small tablets: two rows, never three.
   *   row 1  [sidebar] [search ................] [profile]
   *   row 2  [Refresh] [Âm lịch] [Clipboard] [+ New]
   * The profile menu is pinned to the top-right corner; the action buttons get
   * the second row because they do not fit beside the search field.
   */
  @media (max-width: 899px) {
    .notes-header {
      --header-btn-half-gap: 0.2rem;
      display: grid;
      /* sidebar toggle | search | notification bell | app menu */
      grid-template-columns: auto minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 0.45rem 0.4rem;
      padding: max(0.5rem, env(safe-area-inset-top, 0px)) 0.65rem 0.5rem;
    }

    .header-left {
      grid-column: 1;
      grid-row: 1;
      gap: 0.4rem;
    }

    .header-title {
      font-size: 1rem;
    }

    .header-divider--utilities {
      display: none;
    }

    .view-switcher-section,
    .view-switcher {
      display: none;
    }

    .header-right,
    .header-quick-tools,
    .header-new-group,
    .header-utilities,
    .notes-header :global(.notes-app-utilities) {
      display: contents;
    }

    .search-box {
      grid-column: 2;
      grid-row: 1;
      min-inline-size: 0;
      min-width: 0;
      width: auto;
    }

    .search-box input {
      inline-size: 100%;
      width: 100%;
      min-inline-size: 0;
      min-width: 0;
      height: 36px;
      padding: 0 1.85rem 0 1.95rem;
      font-size: 16px;
    }

    .search-box__kbd {
      display: none;
    }

    .notes-header :global(.notification-bell__trigger) {
      grid-column: 3;
      grid-row: 1;
      margin-right: 0;
    }

    .notes-header :global(.notes-app-menu__trigger) {
      grid-column: 4;
      grid-row: 1;
      justify-self: end;
      position: relative;
      flex-shrink: 0;
    }

    .header-actions {
      grid-column: 1 / -1;
      grid-row: 2;
      display: flex;
      align-items: center;
      gap: 0.4rem;
      min-width: 0;
    }

    .refresh-header-btn,
    button.refresh-header-btn,
    .lunar-header-btn,
    button.lunar-header-btn,
    .clipboard-note-btn,
    button.clipboard-note-btn,
    .new-note-btn,
    button.new-note-btn {
      position: relative !important;
      /* Share the row, but let a longer label ("Clipboard") keep the room it needs. */
      flex: 1 1 auto;
      min-width: 0;
      height: 36px !important;
      padding: 0 0.45rem !important;
      gap: 0.25rem !important;
      font-size: 0.76rem !important;
    }

    .refresh-header-btn svg,
    .lunar-header-btn svg,
    .clipboard-note-btn svg {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }

    /* Seamless hit areas: each control's tap target reaches halfway into the gap around it. */
    .sidebar-toggle-btn::before,
    button.sidebar-toggle-btn::before,
    .refresh-header-btn::before,
    button.refresh-header-btn::before,
    .lunar-header-btn::before,
    button.lunar-header-btn::before,
    .clipboard-note-btn::before,
    button.clipboard-note-btn::before,
    .new-note-btn::before,
    button.new-note-btn::before,
    .notes-header :global(.notes-app-menu__trigger)::before {
      content: "";
      position: absolute;
      inset-block: -5px;
      inset-inline: calc(-1 * var(--header-btn-half-gap) - 1px);
      pointer-events: inherit;
    }

    .sidebar-toggle-btn::before,
    button.sidebar-toggle-btn::before {
      left: calc(-0.65rem - 1px);
      top: -9px;
    }

    .notes-header :global(.notes-app-menu__trigger)::before {
      right: calc(-0.65rem - 1px);
      top: -9px;
    }

    /* Rare extras (app update, install prompt) take a row of their own below. */
    .install-btn,
    .update-btn {
      grid-column: 1 / -1;
      height: 34px;
      padding: 0 0.75rem;
    }
  }

  @media (max-width: 479px) {
    .header-title {
      display: none;
    }
  }

  @media (max-width: 359px) {
    .refresh-header-btn,
    button.refresh-header-btn,
    .lunar-header-btn,
    button.lunar-header-btn,
    .clipboard-note-btn,
    button.clipboard-note-btn {
      width: 34px !important;
      padding: 0 !important;
    }

    .refresh-btn-label,
    .lunar-btn-label,
    .clipboard-note-label {
      display: none;
    }
  }

  /* Segmented Navigation Control in Sidebar */
  .segmented-control {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
    box-sizing: border-box;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    border-radius: 6px;
    padding: 3px;
    gap: 3px;
  }
  :global(html[data-theme="dark"]) .segmented-control,
  :global(html.dark) .segmented-control {
    background: rgba(255, 255, 255, 0.08);
  }
  .segmented-btn,
  button.segmented-btn {
    position: relative !important;
    min-width: 0 !important;
    width: 100% !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.3rem !important;
    padding: 0.42rem 0.35rem !important;
    font-size: 0.78rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    border-radius: 6px !important;
    border: none !important;
    background: transparent !important;
    color: var(--color-secondary, #64748b) !important;
    cursor: pointer !important;
    transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  /* Seamless hit area: eliminate 3px gap and 3px track padding */
  .segmented-btn::before,
  button.segmented-btn::before {
    content: "";
    position: absolute;
    inset: -1.5px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .segmented-btn:hover,
  button.segmented-btn:hover,
  .segmented-btn:active,
  button.segmented-btn:active,
  .segmented-btn.is-pressed,
  button.segmented-btn.is-pressed {
    color: var(--color-primary, #0f172a) !important;
    background: rgba(0, 0, 0, 0.04) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }
  .segmented-btn.active,
  button.segmented-btn.active {
    background: var(--color-surface) !important;
    color: var(--color-tertiary) !important;
    box-shadow: var(--shadow-card) !important;
  }
  :global(html[data-theme="dark"]) .segmented-btn.active,
  :global(html[data-theme="dark"]) button.segmented-btn.active,
  :global(html.dark) .segmented-btn.active,
  :global(html.dark) button.segmented-btn.active {
    background: var(--color-surface-active) !important;
    color: var(--color-tertiary) !important;
  }
  .seg-icon {
    font-size: 0.85rem;
  }
  .seg-label {
    font-weight: 600;
  }
  .seg-badge {
    font-size: 0.7rem;
    padding: 0.05rem 0.35rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: inherit;
    line-height: 1.2;
  }
  .segmented-btn.active .seg-badge {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  /* Calendar Widget in Sidebar */
  .calendar-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.65rem;
    transition: margin-bottom 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .calendar-header.collapsed {
    margin-bottom: 0;
  }

  .cal-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .cal-heading {
    margin: 0;
    display: flex;
    align-items: center;
    font-size: 0.875rem;
    font-weight: 700;
    line-height: 1.25;
    color: var(--color-primary, #0f172a);
  }

  :global(html[data-theme="dark"]) .cal-heading,
  :global(html.dark) .cal-heading {
    color: #f1f5f9;
  }

  .cal-month-name {
    font-size: 0.875rem;
    font-weight: 700;
    color: inherit;
  }

  .cal-today-pill,
  button.cal-today-pill {
    display: inline-flex !important;
    align-items: center !important;
    padding: 0.1rem 0.4rem !important;
    font-size: 0.68rem !important;
    font-weight: 600 !important;
    border-radius: 6px !important;
    background: var(--color-tertiary-soft) !important;
    color: var(--color-tertiary) !important;
    border: 1px solid color-mix(in oklab, var(--color-tertiary) 38%, transparent) !important;
    cursor: pointer !important;
  }

  .cal-nav-group {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 0.35rem;
    margin-block: -3px;
  }

  .cal-nav-btn,
  button.cal-nav-btn {
    position: relative !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    min-inline-size: 40px !important;
    min-block-size: 28px !important;
    padding: 0 0.5rem !important;
    border-radius: 5px !important;
    background: transparent !important;
    border: 1px solid var(--color-border, #e2e8f0) !important;
    color: var(--color-secondary, #64748b) !important;
    cursor: pointer !important;
    line-height: 1 !important;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }
  .cal-nav-btn:hover,
  button.cal-nav-btn:hover,
  .cal-nav-btn:active,
  button.cal-nav-btn:active,
  .cal-nav-btn.is-pressed,
  button.cal-nav-btn.is-pressed {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
    border-color: color-mix(in srgb, var(--color-secondary, #64748b) 35%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }
  /* Seamless hit area: extends half the 0.35rem gap beyond the 1px border box */
  .cal-nav-btn::before,
  button.cal-nav-btn::before {
    content: "";
    position: absolute;
    inset: calc(-0.175rem - 1px);
    border-radius: 0;
    pointer-events: inherit;
  }
  @media (pointer: coarse) {
    .cal-nav-btn::after,
    button.cal-nav-btn::after {
      content: "";
      position: absolute;
      inset-block: -8px;
      inset-inline: calc(-0.175rem - 1px);
    }
  }

  .calendar-table {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 2px;
  }

  .cal-weekdays {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    text-align: center;
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-secondary, #64748b);
    padding-bottom: 0.15rem;
  }

  .cal-days-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 3px;
  }

  .cal-day-cell,
  button.cal-day-cell {
    position: relative !important;
    aspect-ratio: 1 !important;
    padding: 0 !important;
    border-radius: 5px !important;
    border: 1px solid transparent !important;
    background: transparent !important;
    color: var(--color-primary, #0f172a) !important;
    font-family: inherit !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease !important;
    min-width: 0 !important;
    box-sizing: border-box !important;
    transform: none !important;
  }

  /* Seamless hit area: extends half the 3px grid gap beyond the 1px border box */
  .cal-day-cell::before,
  button.cal-day-cell::before {
    content: "";
    position: absolute;
    inset: calc(-1.5px - 1px);
    border-radius: 0;
    pointer-events: inherit;
  }

  .cal-day-cell .cal-num,
  .cal-day-cell .cal-counter,
  .cal-day-cell .cal-day-part,
  .cal-day-cell .cal-counter-part {
    pointer-events: none;
  }

  .cal-day-cell:not(.has-notes) {
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
  }

  .cal-day-cell:not(.has-notes) .cal-num {
    font-size: 0.76rem;
    font-weight: 500;
    color: var(--color-primary, #0f172a);
    line-height: 1;
  }

  .cal-day-cell.other-month {
    opacity: 0.3;
  }

  .cal-day-cell.today {
    font-weight: 700 !important;
    box-shadow: inset 0 0 0 2px #0284c7 !important;
  }

  /* Redesigned Day Block: Diagonal split from top-left to bottom-right (45deg gradient) */
  .cal-day-cell.has-notes,
  button.cal-day-cell.has-notes {
    background: linear-gradient(
      45deg,
      var(--cal-day-bg) 0%,
      var(--cal-day-bg) calc(50% - 0.75px),
      var(--cal-divider) calc(50% - 0.75px),
      var(--cal-divider) calc(50% + 0.75px),
      var(--cal-counter-bg) calc(50% + 0.75px),
      var(--cal-counter-bg) 100%
    ) !important;
    border-color: var(--cal-border, rgba(2, 132, 199, 0.2)) !important;
  }

  .cal-day-cell.has-notes .cal-day-part {
    position: absolute;
    left: 33%;
    top: 67%;
    transform: translate(-50%, -50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    z-index: 1;
  }

  .cal-day-cell.has-notes .cal-day-part .cal-num {
    font-size: 0.76rem;
    font-weight: 700;
    color: var(--cal-day-color);
    line-height: 1;
  }

  .cal-day-cell.has-notes .cal-counter-part {
    position: absolute;
    left: 67%;
    top: 33%;
    transform: translate(-50%, -50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    z-index: 1;
  }

  .cal-day-cell.has-notes .cal-counter-part .cal-counter {
    font-size: 0.7rem;
    font-weight: 800;
    color: var(--cal-counter-color);
    line-height: 1;
  }

  /* Contrast heat-level palettes (Light Mode — Warm Terracotta) */
  .cal-day-cell.has-notes[data-level="1"],
  button.cal-day-cell.has-notes[data-level="1"] {
    --cal-day-bg: #fdf3ef;
    --cal-day-color: #9a3412;
    --cal-counter-bg: #fed7aa;
    --cal-counter-color: #7c2d12;
    --cal-divider: #fdba74;
    --cal-border: #fed7aa;
  }
  .cal-day-cell.has-notes[data-level="2"],
  button.cal-day-cell.has-notes[data-level="2"] {
    --cal-day-bg: #fde4da;
    --cal-day-color: #9a3412;
    --cal-counter-bg: #fb923c;
    --cal-counter-color: #431407;
    --cal-divider: #ea580c;
    --cal-border: #fdba74;
  }
  .cal-day-cell.has-notes[data-level="3"],
  button.cal-day-cell.has-notes[data-level="3"] {
    --cal-day-bg: #fbcbb9;
    --cal-day-color: #7c2d12;
    --cal-counter-bg: #c84b31;
    --cal-counter-color: #ffffff;
    --cal-divider: #9a3412;
    --cal-border: #f97316;
  }
  .cal-day-cell.has-notes[data-level="4"],
  button.cal-day-cell.has-notes[data-level="4"] {
    --cal-day-bg: #f6a98e;
    --cal-day-color: #431407;
    --cal-counter-bg: #9a3412;
    --cal-counter-color: #ffffff;
    --cal-divider: #7c2d12;
    --cal-border: #c84b31;
  }

  /* Dark mode overrides for calendar */
  :global(html[data-theme="dark"]) .cal-day-cell.has-notes[data-level="1"],
  :global(html.dark) .cal-day-cell.has-notes[data-level="1"] {
    --cal-day-bg: #2c1d19;
    --cal-day-color: #fed7aa;
    --cal-counter-bg: #9a3412;
    --cal-counter-color: #fff7ed;
    --cal-divider: #c84b31;
    --cal-border: #4a2c24;
  }
  :global(html[data-theme="dark"]) .cal-day-cell.has-notes[data-level="2"],
  :global(html.dark) .cal-day-cell.has-notes[data-level="2"] {
    --cal-day-bg: #43261f;
    --cal-day-color: #ffedd5;
    --cal-counter-bg: #c84b31;
    --cal-counter-color: #ffffff;
    --cal-divider: #e66a50;
    --cal-border: #68382c;
  }
  :global(html[data-theme="dark"]) .cal-day-cell.has-notes[data-level="3"],
  :global(html.dark) .cal-day-cell.has-notes[data-level="3"] {
    --cal-day-bg: #68382c;
    --cal-day-color: #ffffff;
    --cal-counter-bg: #e66a50;
    --cal-counter-color: #1c1917;
    --cal-divider: #fdba74;
    --cal-border: #c84b31;
  }
  :global(html[data-theme="dark"]) .cal-day-cell.has-notes[data-level="4"],
  :global(html.dark) .cal-day-cell.has-notes[data-level="4"] {
    --cal-day-bg: #9a3412;
    --cal-day-color: #ffffff;
    --cal-counter-bg: #fdba74;
    --cal-counter-color: #1c1917;
    --cal-divider: #fed7aa;
    --cal-border: #e66a50;
  }

  /* Selected day state */
  .cal-day-cell.selected,
  button.cal-day-cell.selected {
    outline: 2px solid var(--color-tertiary) !important;
    outline-offset: -1px !important;
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-tertiary) 35%, transparent) !important;
    z-index: 3;
    transform: none !important;
  }

  .cal-day-cell:hover,
  button.cal-day-cell:hover,
  .cal-day-cell:active,
  button.cal-day-cell:active {
    filter: brightness(0.95);
    z-index: 2;
    transform: none !important;
  }
  :global(html[data-theme="dark"]) .cal-day-cell:hover,
  :global(html.dark) .cal-day-cell:hover,
  :global(html[data-theme="dark"]) .cal-day-cell:active,
  :global(html.dark) .cal-day-cell:active {
    filter: brightness(1.15);
  }

  /* Keyword Search Highlighting */
  :global(.memo-html-content mark.search-highlight) {
    background: #fef08a !important;
    color: #854d0e !important;
    padding: 0.05rem 0.25rem !important;
    border-radius: 3px !important;
    font-weight: 600 !important;
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content mark.search-highlight),
  :global(html.dark) :global(.memo-html-content mark.search-highlight) {
    background: #ca8a04 !important;
    color: #fef9c3 !important;
  }

  /* Composer */
  .composer-card {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 8px;
    padding: 1rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    margin-bottom: 1.5rem;
  }

  .composer-input {
    width: 100%;
    border: none;
    outline: none;
    resize: vertical;
    font-size: 0.95rem;
    font-family: inherit;
    color: inherit;
    background: transparent;
    min-height: 80px;
  }

  .composer-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-top: 1px solid var(--color-border, #f1f5f9);
    padding-top: 0.75rem;
    margin-top: 0.5rem;
  }

  .composer-toolbar {
    display: flex;
    gap: 0.4rem;
  }

  .tool-btn {
    padding: 0.3rem 0.6rem;
    font-size: 0.8rem;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 8%, transparent);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 6px;
    color: var(--color-primary, #1e293b);
    cursor: pointer;
  }

  .composer-actions {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .hint {
    font-size: 0.75rem;
    color: var(--color-secondary, #64748b);
  }

  .submit-btn {
    padding: 0.45rem 1rem;
    font-size: 0.875rem;
    font-weight: 600;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    border: none;
    border-radius: 6px;
    cursor: pointer;
  }
  .submit-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Active Filters Bar (High Contrast Accessible) */
  .active-filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0;
    padding: 0.55rem 0.9rem;
    background: var(--color-surface);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 6px;
  }

  :global(html[data-theme="dark"]) .active-filters,
  :global(html.dark) .active-filters {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .filter-label {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-primary, #0f172a);
    margin-right: 0.25rem;
  }

  .filter-chip,
  button.filter-chip {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.4rem !important;
    padding: 0.25rem 0.75rem !important;
    font-size: 0.85rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    line-height: 1.4 !important;
    border-radius: 6px !important;
    border: 1px solid color-mix(in oklab, var(--color-tertiary) 55%, transparent) !important;
    background: var(--color-tertiary-soft) !important;
    color: var(--color-tertiary) !important;
    cursor: pointer !important;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease !important;
    white-space: nowrap !important;
    transform: none !important;
  }

  .filter-chip:hover,
  button.filter-chip:hover,
  .filter-chip:active,
  button.filter-chip:active {
    background: color-mix(in oklab, var(--color-tertiary) 20%, var(--color-surface)) !important;
    color: var(--color-tertiary-hover) !important;
    border-color: var(--color-tertiary) !important;
    transform: none !important;
  }

  .filter-chip .chip-text,
  .filter-chip .chip-remove,
  button.filter-chip .chip-text,
  button.filter-chip .chip-remove {
    color: var(--color-tertiary) !important;
    font-weight: 600 !important;
  }

  .filter-chip:hover .chip-text,
  .filter-chip:hover .chip-remove,
  button.filter-chip:hover .chip-text,
  button.filter-chip:hover .chip-remove {
    color: var(--color-tertiary-hover) !important;
  }

  .chip-remove {
    font-size: 0.8rem !important;
    font-weight: 700 !important;
    opacity: 0.9 !important;
  }

  .clear-all-btn,
  button.clear-all-btn {
    display: inline-flex !important;
    align-items: center !important;
    background: transparent !important;
    border: none !important;
    padding: 0.25rem 0.5rem !important;
    color: #dc2626 !important;
    font-weight: 600 !important;
    font-size: 0.85rem !important;
    cursor: pointer !important;
    text-decoration: underline !important;
    transition: color 0.15s ease !important;
  }

  .clear-all-btn:hover,
  button.clear-all-btn:hover {
    color: #991b1b !important;
    background: transparent !important;
  }

  /* Dark mode overrides for filter chip */
  :global(html[data-theme="dark"]) .filter-chip,
  :global(html[data-theme="dark"]) button.filter-chip,
  :global(html.dark) .filter-chip,
  :global(html.dark) button.filter-chip {
    background: var(--color-tertiary-soft) !important;
    color: var(--color-tertiary) !important;
    border-color: color-mix(in oklab, var(--color-tertiary) 60%, transparent) !important;
  }

  :global(html[data-theme="dark"]) .filter-chip .chip-text,
  :global(html[data-theme="dark"]) .filter-chip .chip-remove,
  :global(html.dark) .filter-chip .chip-text,
  :global(html.dark) .filter-chip .chip-remove {
    color: var(--color-tertiary) !important;
  }

  :global(html[data-theme="dark"]) .filter-chip:hover,
  :global(html[data-theme="dark"]) button.filter-chip:hover,
  :global(html.dark) .filter-chip:hover,
  :global(html.dark) button.filter-chip:hover {
    background: color-mix(in oklab, var(--color-tertiary) 24%, var(--color-surface)) !important;
    color: var(--color-primary) !important;
  }

  :global(html[data-theme="dark"]) .clear-all-btn,
  :global(html[data-theme="dark"]) button.clear-all-btn,
  :global(html.dark) .clear-all-btn,
  :global(html.dark) button.clear-all-btn {
    color: var(--color-accent-rose) !important;
  }
  :global(html[data-theme="dark"]) .clear-all-btn:hover,
  :global(html[data-theme="dark"]) button.clear-all-btn:hover,
  :global(html.dark) .clear-all-btn:hover,
  :global(html.dark) button.clear-all-btn:hover {
    color: #fca5a5 !important;
  }

  /* Hidden file input for image uploads */
  .hidden-file-input {
    display: none;
  }

  /* Visibility selector */
  .visibility-select {
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
    font-weight: 500;
    font-family: inherit;
    border-radius: 6px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #475569);
    cursor: pointer;
    outline: none;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease;
  }
  :global(html[data-theme="dark"]) .visibility-select,
  :global(html.dark) .visibility-select {
    background: #1e293b;
    border-color: #334155;
    color: #e2e8f0;
  }

  /* Visibility Segmented Control: 1-click mode switcher */
  .vis-segmented-control {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 32px;
    box-sizing: border-box;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    padding: 2px;
    border-radius: 6px;
  }
  :global(html[data-theme="dark"]) .vis-segmented-control,
  :global(html.dark) .vis-segmented-control {
    background: rgba(255, 255, 255, 0.08);
  }

  .vis-seg-btn,
  button.vis-seg-btn {
    position: relative !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.25rem !important;
    height: 100% !important;
    padding: 0 0.65rem !important;
    font-size: 0.78rem !important;
    font-weight: 500 !important;
    font-family: inherit !important;
    line-height: 1 !important;
    border: none !important;
    border-radius: 6px !important;
    background: transparent !important;
    color: var(--color-secondary, #475569) !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      color 150ms ease,
      box-shadow 150ms ease !important;
    white-space: nowrap !important;
    box-sizing: border-box !important;
  }

  /* Seamless hit area: eliminate 2px gap and 2px track padding */
  .vis-seg-btn::before,
  button.vis-seg-btn::before {
    content: "";
    position: absolute;
    inset: -2px -1px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .vis-seg-btn:first-child::before,
  button.vis-seg-btn:first-child::before {
    left: -2px;
  }
  .vis-seg-btn:last-child::before,
  button.vis-seg-btn:last-child::before {
    right: -2px;
  }

  .vis-seg-btn:hover,
  button.vis-seg-btn:hover {
    color: var(--color-primary, #0f172a) !important;
    background: rgba(0, 0, 0, 0.04) !important;
  }
  :global(html[data-theme="dark"]) .vis-seg-btn:hover,
  :global(html.dark) .vis-seg-btn:hover {
    color: #f8fafc !important;
    background: rgba(255, 255, 255, 0.05) !important;
  }

  .vis-seg-btn.active,
  button.vis-seg-btn.active {
    background: var(--color-surface, #ffffff) !important;
    color: var(--color-primary, #0f172a) !important;
    font-weight: 600 !important;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12) !important;
  }

  :global(html[data-theme="dark"]) .vis-seg-btn.active,
  :global(html[data-theme="dark"]) button.vis-seg-btn.active,
  :global(html.dark) .vis-seg-btn.active,
  :global(html.dark) button.vis-seg-btn.active {
    background: #1e293b !important;
    color: #f8fafc !important;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4) !important;
  }

  .modal-password-wrap {
    display: inline-flex;
    align-items: center;
  }
  .modal-password-input {
    height: 32px;
    padding: 0 0.6rem;
    font-size: 0.8rem;
    font-family: inherit;
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 6px;
    background: var(--color-surface, #ffffff);
    color: inherit;
    outline: none;
    width: 180px;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .modal-password-input:focus {
    border-color: #0284c7;
    box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.2);
  }
  :global(html[data-theme="dark"]) .modal-password-input,
  :global(html.dark) .modal-password-input {
    background: #1e293b;
    border-color: #334155;
    color: #f8fafc;
  }

  /* Feed Layouts: True Left-to-Right Fluid Masonry Grid */
  :global(.masonry-grid) {
    display: flex;
    gap: var(--notes-listing-gap, 1rem);
    align-items: flex-start;
    width: 100%;
  }

  :global(.masonry-grid.view-single) {
    width: 100%;
    max-width: none;
  }

  :global(.masonry-col) {
    display: flex;
    flex-direction: column;
    gap: var(--notes-listing-gap, 1rem);
    flex: 1;
    min-width: 0;
  }

  @media (max-width: 679px) {
    :global(.masonry-grid) {
      flex-direction: column;
    }

    :global(.masonry-col) {
      width: 100%;
    }
  }

  /* Memo Card */
  .memo-card {
    --memo-card-px: 1.1rem;
    --memo-card-pb: 1.1rem;
    position: relative;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 8px;
    padding: 0.9rem var(--memo-card-px) var(--memo-card-pb);
    transition: box-shadow 0.2s, transform 0.15s, border-color 0.15s;
    display: flex;
    flex-direction: column;
    width: 100%;
    box-sizing: border-box;
  }
  .memo-card:hover {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
  }
  .memo-card.pinned {
    border: 2px solid #0284c7;
    background: color-mix(in srgb, #0284c7 12%, var(--color-surface, #ffffff));
  }

  .memo-header {
    display: flex;
    align-items: center;
    margin-bottom: 0.4rem;
    padding-right: 10.8rem; /* Reserve room so timestamp/badges never collide with floating actions */
    min-height: 1.4rem;
  }

  .memo-time-btn,
  button.memo-time-btn {
    display: inline-flex !important;
    align-items: center !important;
    padding: 0 !important;
    margin: 0 !important;
    border: none !important;
    background: transparent !important;
    color: inherit !important;
    font: inherit !important;
    line-height: inherit !important;
    cursor: pointer !important;
    border-radius: 4px !important;
    text-decoration: none !important;
    transform: none !important;
  }

  .memo-time-btn:hover,
  button.memo-time-btn:hover {
    color: var(--color-primary, #0f172a) !important;
    text-decoration: underline !important;
    text-underline-offset: 2px !important;
  }

  :global(html[data-theme="dark"]) .memo-time-btn:hover,
  :global(html.dark) .memo-time-btn:hover {
    color: #f8fafc !important;
  }

  .memo-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.8rem;
    color: var(--color-secondary, #64748b);
  }

  .space-badge {
    background: #e0f2fe;
    color: #0369a1;
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
    font-weight: 600;
    font-size: 0.75rem;
  }

  /* Note Link Group & Interactive Copy Pill */
  .note-link-group {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    vertical-align: middle;
  }

  .vis-pill,
  button.vis-pill {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.25rem !important;
    padding: 0.1rem 0.45rem !important;
    border-radius: 4px !important;
    font-size: 0.72rem !important;
    font-weight: 600 !important;
    text-decoration: none !important;
    cursor: pointer !important;
    border: 1px solid transparent !important;
    line-height: 1.25 !important;
    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease !important;
    transform: none !important;
  }

  .vis-pill.vis-public {
    background: #ecfdf5 !important;
    color: #047857 !important;
    border-color: #a7f3d0 !important;
  }
  .vis-pill.vis-public:hover {
    background: #d1fae5 !important;
    border-color: #6ee7b7 !important;
  }

  .vis-pill.vis-protected {
    background: #fffbeb !important;
    color: #b45309 !important;
    border-color: #fde68a !important;
  }
  .vis-pill.vis-protected:hover {
    background: #fef3c7 !important;
    border-color: #fcd34d !important;
  }

  .vis-pill.copy-link-pill.copied {
    background: #10b981 !important;
    color: #ffffff !important;
    border-color: #059669 !important;
  }

  :global(html[data-theme="dark"]) .vis-pill.vis-public,
  :global(html.dark) .vis-pill.vis-public {
    background: rgba(6, 78, 59, 0.4) !important;
    color: #6ee7b7 !important;
    border-color: rgba(5, 150, 105, 0.45) !important;
  }
  :global(html[data-theme="dark"]) .vis-pill.vis-public:hover,
  :global(html.dark) .vis-pill.vis-public:hover {
    background: rgba(6, 78, 59, 0.7) !important;
    border-color: #10b981 !important;
  }

  :global(html[data-theme="dark"]) .vis-pill.vis-protected,
  :global(html.dark) .vis-pill.vis-protected {
    background: rgba(120, 53, 15, 0.4) !important;
    color: #fde68a !important;
    border-color: rgba(180, 83, 9, 0.45) !important;
  }
  :global(html[data-theme="dark"]) .vis-pill.vis-protected:hover,
  :global(html.dark) .vis-pill.vis-protected:hover {
    background: rgba(120, 53, 15, 0.7) !important;
    border-color: #f59e0b !important;
  }

  :global(html[data-theme="dark"]) .vis-pill.copy-link-pill.copied,
  :global(html.dark) .vis-pill.copy-link-pill.copied {
    background: #059669 !important;
    color: #ffffff !important;
    border-color: #10b981 !important;
  }

  .vis-action-hint {
    font-size: 0.7rem;
    opacity: 0.8;
    margin-left: 0.1rem;
  }

  .vis-open-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 18px;
    border-radius: 4px;
    font-size: 0.72rem;
    color: var(--color-secondary, #64748b);
    text-decoration: none;
    background: transparent;
    border: 1px solid transparent;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease;
    line-height: 1;
  }
  .vis-open-link:hover {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    border-color: var(--color-border, #cbd5e1);
    color: var(--color-primary, #0f172a);
  }
  :global(html[data-theme="dark"]) .vis-open-link:hover,
  :global(html.dark) .vis-open-link:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.15);
    color: #f8fafc;
  }

  .action-btn.link-btn.copied,
  .action-btn.copy-note-btn.copied {
    color: #10b981 !important;
    font-weight: 700 !important;
  }

  .pin-badge {
    color: #0284c7;
    font-weight: 700;
  }

  /* Floating Action Toolbar - Does NOT occupy cell layout spacing */
  .memo-menu {
    position: absolute;
    top: 0;
    right: 0;
    display: inline-flex;
    align-items: stretch;
    gap: 0;
    padding: 0;
    border-left: 1px solid var(--color-border, #e2e8f0);
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    border-radius: 0 7px 0 6px;
    overflow: hidden;
    background: color-mix(in srgb, var(--color-surface, #ffffff) 96%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    box-shadow: -2px 2px 8px rgba(0, 0, 0, 0.06);
    z-index: 10;
    opacity: 0;
    pointer-events: none;
    transform: translateY(-2px);
    transition: opacity 0.15s ease, transform 0.15s ease;
  }

  :global(html[data-theme="dark"]) .memo-menu,
  :global(html.dark) .memo-menu {
    background: color-mix(in srgb, #1e293b 96%, transparent);
    border-color: rgba(255, 255, 255, 0.12);
    box-shadow: -2px 2px 10px rgba(0, 0, 0, 0.35);
  }

  /* Desktop hover / keyboard focus, and mobile tap/show-actions */
  @media (hover: hover) and (pointer: fine) {
    .memo-card:hover .memo-menu {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }
  }
  .memo-card:focus-within .memo-menu,
  .memo-card.show-actions .memo-menu {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(0);
  }

  .action-btn,
  button.action-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    min-height: 34px !important;
    min-width: 36px !important;
    background: transparent !important;
    border: none !important;
    border-radius: 0 !important;
    cursor: pointer !important;
    padding: 0.45rem 0.65rem !important;
    font-size: 0.9rem !important;
    line-height: 1.2 !important;
    color: inherit !important;
    transition: background-color 0.15s ease, color 0.15s ease !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }
  .memo-menu > .action-btn + .action-btn,
  .memo-menu > button.action-btn + button.action-btn {
    border-left: 1px solid var(--color-border, #e2e8f0) !important;
  }
  :global(html[data-theme="dark"]) .memo-menu > .action-btn + .action-btn,
  :global(html[data-theme="dark"]) .memo-menu > button.action-btn + button.action-btn,
  :global(html.dark) .memo-menu > .action-btn + .action-btn,
  :global(html.dark) .memo-menu > button.action-btn + button.action-btn {
    border-left-color: rgba(255, 255, 255, 0.12) !important;
  }
  .action-btn:focus-visible,
  button.action-btn:focus-visible {
    outline: 2px solid var(--color-primary, #3b82f6) !important;
    outline-offset: -2px !important;
  }
  .action-btn:hover,
  button.action-btn:hover,
  .action-btn:active,
  button.action-btn:active,
  .action-btn.is-pressed,
  button.action-btn.is-pressed {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .article-btn,
  button.article-btn {
    font-size: 0.78rem !important;
    font-weight: 600 !important;
    color: #be185d !important;
    background: #fdf2f8 !important;
    border-radius: 0 !important;
    padding: 0.45rem 0.75rem !important;
  }
  .article-btn:hover,
  button.article-btn:hover {
    background: #fce7f3 !important;
  }

  /* Full Markdown HTML Content Styling */
  .memo-content-clip {
    display: flow-root;
    max-block-size: 34rem;
    overflow: clip;
    font-size: 0.95rem;
    line-height: 1.65;
  }

  .memo-content-clip[data-overflowing="true"] {
    mask-image: linear-gradient(to top, transparent, black 3lh);
  }

  .memo-card:has(:global(li[data-dragging="true"])) {
    z-index: 10;
  }

  .memo-content-clip:not([data-overflowing="true"]):has(:global(li[data-dragging="true"])) {
    overflow: visible;
  }

  .memo-full-note-row {
    display: flex;
    align-items: stretch;
    margin: 0.45rem calc(-1 * var(--memo-card-px)) calc(-1 * var(--memo-card-pb));
    border-top: 1px solid var(--color-border, #e2e8f0);
    border-radius: 0 0 7px 7px;
    overflow: hidden;
  }

  .memo-card.pinned .memo-full-note-row {
    border-top-color: color-mix(in srgb, #0284c7 35%, var(--color-border, #e2e8f0));
    border-radius: 0 0 6px 6px;
  }

  .memo-full-note-btn,
  button.memo-full-note-btn {
    width: 100% !important;
    min-height: 40px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.45rem !important;
    padding: 0.5rem 0.9rem !important;
    border: none !important;
    border-radius: 0 !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent) !important;
    color: var(--color-secondary, #475569) !important;
    font-size: 0.84rem !important;
    font-weight: 600 !important;
    line-height: 1.25 !important;
    cursor: pointer !important;
    touch-action: manipulation !important;
    user-select: none !important;
    -webkit-user-select: none !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
    transition: background-color 0.14s ease, color 0.14s ease !important;
  }

  @media (hover: hover) and (pointer: fine) {
    .memo-full-note-btn:hover,
    button.memo-full-note-btn:hover {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
      color: var(--color-primary, #0f172a) !important;
    }

    .memo-card.pinned .memo-full-note-btn:hover,
    .memo-card.pinned button.memo-full-note-btn:hover {
      background: color-mix(in srgb, #0284c7 12%, transparent) !important;
    }

    :global(html[data-theme="dark"]) .memo-full-note-btn:hover,
    :global(html[data-theme="dark"]) button.memo-full-note-btn:hover,
    :global(html.dark) .memo-full-note-btn:hover,
    :global(html.dark) button.memo-full-note-btn:hover {
      background: rgba(255, 255, 255, 0.08) !important;
      color: #f8fafc !important;
    }

    :global(html[data-theme="dark"]) .memo-card.pinned .memo-full-note-btn:hover,
    :global(html[data-theme="dark"]) .memo-card.pinned button.memo-full-note-btn:hover,
    :global(html.dark) .memo-card.pinned .memo-full-note-btn:hover,
    :global(html.dark) .memo-card.pinned button.memo-full-note-btn:hover {
      background: rgba(56, 189, 248, 0.14) !important;
    }
  }

  .memo-full-note-btn:active,
  button.memo-full-note-btn:active {
    transform: none !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
  }

  .memo-card.pinned .memo-full-note-btn,
  .memo-card.pinned button.memo-full-note-btn {
    background: color-mix(in srgb, #0284c7 6%, transparent) !important;
    color: #0369a1 !important;
  }

  .memo-card.pinned .memo-full-note-btn:active,
  .memo-card.pinned button.memo-full-note-btn:active {
    background: color-mix(in srgb, #0284c7 14%, transparent) !important;
  }

  :global(html[data-theme="dark"]) .memo-full-note-row,
  :global(html.dark) .memo-full-note-row {
    border-top-color: rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) .memo-card.pinned .memo-full-note-row,
  :global(html.dark) .memo-card.pinned .memo-full-note-row {
    border-top-color: rgba(56, 189, 248, 0.35);
  }

  :global(html[data-theme="dark"]) .memo-full-note-btn,
  :global(html[data-theme="dark"]) button.memo-full-note-btn,
  :global(html.dark) .memo-full-note-btn,
  :global(html.dark) button.memo-full-note-btn {
    background: rgba(255, 255, 255, 0.03) !important;
    color: #cbd5e1 !important;
  }

  :global(html[data-theme="dark"]) .memo-full-note-btn:active,
  :global(html[data-theme="dark"]) button.memo-full-note-btn:active,
  :global(html.dark) .memo-full-note-btn:active,
  :global(html.dark) button.memo-full-note-btn:active {
    background: rgba(255, 255, 255, 0.09) !important;
    color: #f8fafc !important;
  }

  :global(html[data-theme="dark"]) .memo-card.pinned .memo-full-note-btn,
  :global(html[data-theme="dark"]) .memo-card.pinned button.memo-full-note-btn,
  :global(html.dark) .memo-card.pinned .memo-full-note-btn,
  :global(html.dark) .memo-card.pinned button.memo-full-note-btn {
    background: rgba(56, 189, 248, 0.08) !important;
    color: #7dd3fc !important;
  }

  :global(html[data-theme="dark"]) .memo-card.pinned .memo-full-note-btn:active,
  :global(html[data-theme="dark"]) .memo-card.pinned button.memo-full-note-btn:active,
  :global(html.dark) .memo-card.pinned .memo-full-note-btn:active,
  :global(html.dark) .memo-card.pinned button.memo-full-note-btn:active {
    background: rgba(56, 189, 248, 0.16) !important;
  }

  .memo-html-content {
    font-size: 0.95rem;
    line-height: 1.65;
    color: var(--color-primary, #0f172a);
    word-break: break-word;
  }

  :global(.memo-html-content h1),
  :global(.memo-html-content h2),
  :global(.memo-html-content h3),
  :global(.memo-html-content h4) {
    margin: 0.6rem 0 0.4rem;
    font-weight: 700;
    color: inherit;
    line-height: 1.3;
  }
  :global(.memo-html-content h1) { font-size: 1.25rem; }
  :global(.memo-html-content h2) { font-size: 1.15rem; }
  :global(.memo-html-content h3) { font-size: 1.05rem; }

  :global(.memo-html-content p) {
    margin: 0.4rem 0;
  }

  :global(.memo-html-content ul),
  :global(.memo-html-content ol) {
    margin: 0.4rem 0;
    padding-left: 1.35rem;
  }

  :global(.memo-html-content ul) {
    list-style-type: disc;
  }

  :global(.memo-html-content ol) {
    list-style-type: decimal;
  }

  :global(.memo-html-content ul ul) {
    list-style-type: circle;
  }

  :global(.memo-html-content ul ul ul) {
    list-style-type: square;
  }

  :global(.memo-html-content ol ol) {
    list-style-type: lower-alpha;
  }

  :global(.memo-html-content li) {
    margin: 0.2rem 0;
  }

  :global(.memo-html-content li > p) {
    margin: 0;
  }

  :global(.memo-html-content li > p + p) {
    margin-top: 0.35rem;
  }

  :global(.memo-html-content li::marker) {
    color: var(--color-secondary, #64748b);
  }

  /* GFM Tables */
  :global(.memo-html-content table) {
    width: 100%;
    border-collapse: collapse;
    margin: 0.75rem 0;
    font-size: 0.875rem;
    display: block;
    overflow-x: auto;
  }
  :global(.memo-html-content th),
  :global(.memo-html-content td) {
    border: 1px solid var(--color-border, #cbd5e1);
    padding: 0.45rem 0.75rem;
    text-align: left;
  }
  :global(.memo-html-content th) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    font-weight: 600;
  }
  :global(.memo-html-content tr:nth-child(even)) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent);
  }

  /* Interactive Task Checkboxes & Lists (TodoRow full-row background + reorder handle) */
  :global(.memo-html-content :is(ul, ol):has(> li > input.task-checkbox, > li > p > input.task-checkbox)) {
    padding-left: 0;
  }
  /* Keep outside markers of non-task items inside mixed task/bullet lists */
  :global(.memo-html-content :is(ul, ol):has(> li > input.task-checkbox, > li > p > input.task-checkbox) > li:not(:has(> input.task-checkbox, > p > input.task-checkbox))) {
    margin-left: 1.35rem;
  }
  :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox) > :is(ul, ol):has(> li > input.task-checkbox, > li > p > input.task-checkbox)) {
    margin-top: 0.45rem;
    padding-left: 0.35rem;
  }
  :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox) > :is(ul, ol):not(:has(> li > input.task-checkbox, > li > p > input.task-checkbox))) {
    margin-top: 0.35rem;
    padding-left: 1.25rem;
  }
  :global(.memo-html-content :is(ul, ol)[data-drop-container="true"]) {
    position: relative;
  }
  :global(.memo-html-content :is(ul, ol)[data-drop-container="true"] > li:not([data-dragging="true"])) {
    transition:
      translate 160ms cubic-bezier(0.2, 0, 0, 1),
      background-color 0.14s ease,
      border-color 0.14s ease,
      box-shadow 0.16s ease,
      opacity 0.14s ease;
  }
  :global(.memo-html-content :is(ul, ol)[data-drop="true"]::after) {
    content: "";
    position: absolute;
    left: var(--drop-left, 0px);
    right: 0;
    top: var(--drop-top, 0px);
    height: var(--drop-height, 36px);
    box-sizing: border-box;
    border-radius: 6px;
    border: 1.5px dashed rgba(2, 132, 199, 0.58);
    background: rgba(2, 132, 199, 0.08);
    pointer-events: none;
    z-index: 1;
    transition:
      top 140ms cubic-bezier(0.2, 0, 0, 1),
      height 140ms cubic-bezier(0.2, 0, 0, 1);
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content :is(ul, ol)[data-drop="true"]::after),
  :global(html.dark) :global(.memo-html-content :is(ul, ol)[data-drop="true"]::after) {
    border-color: rgba(56, 189, 248, 0.55);
    background: rgba(56, 189, 248, 0.11);
  }
  @media (prefers-reduced-motion: reduce) {
    :global(.memo-html-content :is(ul, ol)[data-drop-container="true"] > li:not([data-dragging="true"])),
    :global(.memo-html-content :is(ul, ol)[data-drop="true"]::after) {
      transition: none;
    }
  }
  :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox)) {
    list-style: none !important;
    position: relative;
    width: 100%;
    box-sizing: border-box;
    margin: 0.28rem 0;
    padding: 0.44rem 0.7rem 0.44rem 1.9rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    cursor: pointer;
    transition:
      background-color 0.14s ease,
      border-color 0.14s ease,
      box-shadow 0.16s ease,
      opacity 0.14s ease;
  }
  :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol)[data-task-reorder-list="true"] > li:has(> input.task-checkbox, > p > input.task-checkbox)) {
    padding-right: 2.35rem;
  }
  @media (hover: hover) and (pointer: fine) {
    :global(html:not(.task-reordering-active)) :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox):hover) {
      background: var(--color-surface-hover);
      border-color: color-mix(in oklab, var(--color-tertiary) 35%, var(--color-border));
    }
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox)),
  :global(html.dark) :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox)) {
    background: var(--color-surface-subtle);
    border-color: var(--color-border);
  }
  @media (hover: hover) and (pointer: fine) {
    :global(html[data-theme="dark"]:not(.task-reordering-active)) :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox):hover),
    :global(html.dark:not(.task-reordering-active)) :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox):hover) {
      background: var(--color-surface-hover);
      border-color: color-mix(in oklab, var(--color-tertiary) 40%, var(--color-border));
    }
  }
  :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox) :is(li:not(:has(> input.task-checkbox, > p > input.task-checkbox)), pre, ul, ol)) {
    cursor: auto;
  }
  :global(.memo-html-content li:not(:has(> input.task-checkbox, > p > input.task-checkbox)) + li:has(> input.task-checkbox, > p > input.task-checkbox)),
  :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox) + li:not(:has(> input.task-checkbox, > p > input.task-checkbox))) {
    margin-top: 0.75rem;
  }
  :global(.memo-html-content li:has(> input.task-checkbox:checked, > p > input.task-checkbox:checked)) {
    text-decoration: line-through;
    opacity: 0.72;
    background: var(--color-accent-emerald-soft);
    border-color: color-mix(in oklab, var(--color-accent-emerald) 28%, var(--color-border));
  }
  :global(.memo-html-content li[data-long-press-pending="true"]) {
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    transition:
      background-color 0.16s ease 0.09s,
      border-color 0.16s ease 0.09s,
      transform 0.16s ease 0.09s;
    transform: scale(0.992);
  }
  :global(.memo-html-content li[data-long-press-activated="true"]) {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content li[data-long-press-activated="true"]),
  :global(html.dark) :global(.memo-html-content li[data-long-press-activated="true"]) {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }
  :global(.memo-html-content :is(ul, ol)[data-task-handles-source="touch"] > li:has(> input.task-checkbox, > p > input.task-checkbox)) {
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  :global(.memo-html-content li[data-dragging="true"]) {
    position: relative;
    z-index: 6;
    scale: 1.015;
    opacity: 0.96;
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.16);
    border-color: rgba(2, 132, 199, 0.48);
    background: var(--color-surface, #ffffff);
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content li[data-dragging="true"]),
  :global(html.dark) :global(.memo-html-content li[data-dragging="true"]) {
    background: #27272a;
    border-color: rgba(56, 189, 248, 0.55);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
  }
  :global(.memo-html-content li[data-grabbed="true"]) {
    border-color: #0284c7;
    box-shadow: 0 0 0 2px color-mix(in srgb, #0284c7 28%, transparent);
  }
  :global(.memo-html-content input.task-checkbox) {
    width: 15px;
    height: 15px;
    cursor: pointer;
    vertical-align: -0.18em;
    margin: 0 0.42rem 0 -1.25rem;
    accent-color: #0284c7;
  }
  :global(.memo-html-content input.task-checkbox:focus-visible) {
    outline: 2px solid #0284c7;
    outline-offset: 2px;
  }
  :global(.memo-html-content .task-drag-handle) {
    display: none;
    position: absolute;
    z-index: 1;
    top: 0.32rem;
    right: 0.3rem;
    width: 28px;
    height: 28px;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--color-secondary, #64748b);
    align-items: center;
    justify-content: center;
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    opacity: 0.45;
    pointer-events: auto;
    transform: none;
    filter: none;
    transition:
      background-color 0.14s ease,
      color 0.14s ease,
      opacity 0.16s ease;
  }
  :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol)[data-task-reorder-list="true"] > li:has(> input.task-checkbox, > p > input.task-checkbox) > .task-drag-handle) {
    display: inline-flex;
  }
  @media (hover: hover) and (pointer: fine) {
    :global(html:not(.task-reordering-active)) :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol):hover > li:has(> input.task-checkbox, > p > input.task-checkbox) > .task-drag-handle) {
      opacity: 0.72;
    }
    :global(html:not(.task-reordering-active)) :global(.memo-html-content[data-task-reorder="true"] li:has(> input.task-checkbox, > p > input.task-checkbox):hover > .task-drag-handle) {
      opacity: 0.9;
    }
  }
  :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol)[data-task-handles="true"] > li:has(> input.task-checkbox, > p > input.task-checkbox) > .task-drag-handle),
  :global(.memo-html-content[data-task-reorder="true"] li[data-grabbed="true"] > .task-drag-handle) {
    opacity: 0.72;
  }
  :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol)[data-task-handles="true"][data-task-handles-source="touch"] > li:has(> input.task-checkbox, > p > input.task-checkbox) > .task-drag-handle) {
    opacity: 0.92;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }
  :global(.memo-html-content[data-task-reorder="true"] li > .task-drag-handle:hover),
  :global(.memo-html-content[data-task-reorder="true"] li > .task-drag-handle:focus-visible),
  :global(.memo-html-content[data-task-reorder="true"] li[data-dragging="true"] > .task-drag-handle),
  :global(.memo-html-content[data-task-reorder="true"] li > .task-drag-handle[aria-pressed="true"]),
  :global(.memo-html-content .task-drag-handle:hover),
  :global(.memo-html-content .task-drag-handle:focus-visible),
  :global(.memo-html-content li[data-dragging="true"] > .task-drag-handle),
  :global(.memo-html-content .task-drag-handle[aria-pressed="true"]) {
    opacity: 1;
    color: var(--color-primary, #0f172a);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent);
    transform: none;
    filter: none;
  }
  :global(.memo-html-content .task-drag-handle:active),
  :global(.memo-html-content .task-drag-handle.is-pressed) {
    transform: none;
    filter: none;
  }
  :global(.memo-html-content li[data-dragging="true"] > .task-drag-handle),
  :global(.memo-html-content .task-drag-handle[aria-pressed="true"]) {
    cursor: grabbing;
    color: #0284c7;
    background: rgba(2, 132, 199, 0.14);
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content .task-drag-handle),
  :global(html.dark) :global(.memo-html-content .task-drag-handle) {
    color: #94a3b8;
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol)[data-task-handles="true"][data-task-handles-source="touch"] > li:has(> input.task-checkbox, > p > input.task-checkbox) > .task-drag-handle),
  :global(html.dark) :global(.memo-html-content[data-task-reorder="true"] :is(ul, ol)[data-task-handles="true"][data-task-handles-source="touch"] > li:has(> input.task-checkbox, > p > input.task-checkbox) > .task-drag-handle) {
    background: rgba(255, 255, 255, 0.08);
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content .task-drag-handle:hover),
  :global(html[data-theme="dark"]) :global(.memo-html-content .task-drag-handle:focus-visible),
  :global(html[data-theme="dark"]) :global(.memo-html-content li[data-dragging="true"] > .task-drag-handle),
  :global(html.dark) :global(.memo-html-content .task-drag-handle:hover),
  :global(html.dark) :global(.memo-html-content .task-drag-handle:focus-visible),
  :global(html.dark) :global(.memo-html-content li[data-dragging="true"] > .task-drag-handle) {
    color: #f8fafc;
    background: rgba(255, 255, 255, 0.12);
  }
  :global(html.task-reordering-active),
  :global(html.task-reordering-active *) {
    cursor: grabbing !important;
  }
  @media (pointer: coarse) {
    :global(.memo-html-content li:has(> input.task-checkbox, > p > input.task-checkbox)) {
      padding-block: 0.5rem;
    }
    :global(.memo-html-content .task-drag-handle) {
      opacity: 0.72;
    }
    :global(.memo-html-content .task-drag-handle::before) {
      content: "";
      position: absolute;
      inset: -8px;
    }
  }

  /* Blockquotes */
  :global(.memo-html-content blockquote) {
    margin: 0.6rem 0;
    padding: 0.4rem 0.85rem;
    border-left: 4px solid #0284c7;
    background: color-mix(in srgb, #0284c7 6%, transparent);
    border-radius: 0 6px 6px 0;
    color: var(--color-secondary, #475569);
    font-style: italic;
  }

  /* Code block & Inline code */
  :global(.memo-html-content code:not(.code-block-wrapper code)) {
    font-family: var(--font-mono, "SFMono-Regular", Consolas, monospace);
    font-size: 0.85em;
    padding: 0.15rem 0.4rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
  }

  /* Code block wrapper with copy button */
  :global(.memo-html-content .code-block-wrapper) {
    position: relative;
    margin: 0.65rem 0;
    border-radius: 6px;
    overflow: hidden;
    background: #0f172a;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) :global(.memo-html-content .code-block-wrapper),
  :global(html.dark) :global(.memo-html-content .code-block-wrapper) {
    background: #020617;
    border-color: #1e293b;
  }

  :global(.memo-html-content .code-header) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.35rem 0.65rem;
    background: rgba(255, 255, 255, 0.05);
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    user-select: none;
    font-size: 0.72rem;
  }

  :global(.memo-html-content .code-lang) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-weight: 600;
    text-transform: lowercase;
    color: #94a3b8;
    letter-spacing: 0.03em;
  }

  :global(.memo-html-content .copy-code-btn),
  :global(.memo-html-content button.copy-code-btn) {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.3rem !important;
    padding: 0.2rem 0.5rem !important;
    font-size: 0.7rem !important;
    font-weight: 500 !important;
    font-family: inherit !important;
    line-height: 1 !important;
    color: #cbd5e1 !important;
    background: rgba(255, 255, 255, 0.08) !important;
    border: 1px solid rgba(255, 255, 255, 0.15) !important;
    border-radius: 4px !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease !important;
    margin-left: auto !important;
  }

  :global(.memo-html-content .copy-code-btn:hover),
  :global(.memo-html-content button.copy-code-btn:hover) {
    background: rgba(255, 255, 255, 0.18) !important;
    color: #ffffff !important;
    border-color: rgba(255, 255, 255, 0.3) !important;
  }

  :global(.memo-html-content .copy-code-btn.copied),
  :global(.memo-html-content button.copy-code-btn.copied) {
    background: #059669 !important;
    color: #ffffff !important;
    border-color: #10b981 !important;
  }

  :global(.memo-html-content .copy-icon) {
    flex-shrink: 0;
  }

  :global(.memo-html-content .code-block-wrapper pre) {
    margin: 0 !important;
    padding: 0.75rem 1rem !important;
    border-radius: 0 !important;
    background: transparent !important;
    border: none !important;
    overflow-x: auto;
    font-size: 0.85rem;
    line-height: 1.55;
  }

  :global(.memo-html-content .code-block-wrapper pre code) {
    background: transparent !important;
    padding: 0 !important;
    color: #e1e4e8;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: inherit;
    line-height: inherit;
    display: block;
  }

  :global(.memo-html-content .code-block-wrapper pre:not(.shiki) code) {
    color: #f8fafc;
  }

  :global(.memo-html-content pre:not(.code-block-wrapper pre)) {
    margin: 0.6rem 0;
    padding: 0.85rem 1rem;
    border-radius: 6px;
    background: #0f172a;
    color: #f8fafc;
    overflow-x: auto;
    font-size: 0.85rem;
    line-height: 1.5;
  }
  :global(.memo-html-content pre:not(.code-block-wrapper pre) code) {
    background: transparent;
    padding: 0;
    color: inherit;
    font-size: inherit;
  }

  :global(.memo-html-content .mermaid-diagram pre.mermaid-source) {
    margin: 0;
    padding: 0;
    border-radius: 0;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.8125rem;
  }

  :global(.memo-html-content .mermaid-diagram pre.mermaid-source code) {
    color: inherit;
    font-size: inherit;
  }

  /* Strikethrough */
  :global(.memo-html-content del),
  :global(.memo-html-content s) {
    text-decoration: line-through;
    opacity: 0.7;
  }

  /* Images */
  :global(.memo-html-content img) {
    max-width: 100%;
    height: auto;
    border-radius: 6px;
    margin: 0.5rem 0;
    border: 1px solid var(--color-border, #e2e8f0);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    cursor: zoom-in;
    transition: filter 0.15s ease;
  }
  :global(.memo-html-content img:hover) {
    filter: brightness(0.97);
  }
  :global(.memo-html-content a img) {
    cursor: pointer;
  }

  /* Horizontal Rules */
  :global(.memo-html-content hr) {
    border: none;
    border-top: 1px solid var(--color-border, #e2e8f0);
    margin: 1rem 0;
  }

  /* Links */
  :global(.memo-html-content a.memo-link) {
    color: #0284c7;
    text-decoration: underline;
    text-underline-offset: 2px;
    font-weight: 500;
    word-break: break-all;
  }
  :global(.memo-html-content a.memo-link:hover) {
    color: #0369a1;
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content a.memo-link),
  :global(html.dark) :global(.memo-html-content a.memo-link) {
    color: #38bdf8;
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content a.memo-link:hover),
  :global(html.dark) :global(.memo-html-content a.memo-link:hover) {
    color: #7dd3fc;
  }

  /* Inline Hashtag Pills */
  :global(.memo-html-content button.inline-tag-pill) {
    position: relative !important;
    display: inline-flex !important;
    align-items: center !important;
    padding: 0.1rem 0.45rem !important;
    font-size: 0.8rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    border-radius: 4px !important;
    border: 1px solid #cbd5e1 !important;
    background: #f1f5f9 !important;
    color: #0369a1 !important;
    cursor: pointer !important;
    vertical-align: middle !important;
    margin: 0 0.15rem !important;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease !important;
    line-height: 1.3 !important;
    transform: none !important;
  }

  :global(.memo-html-content button.inline-tag-pill::before) {
    content: "";
    position: absolute;
    inset: calc(-0.15rem - 1px);
    border-radius: 4px;
    pointer-events: inherit;
  }

  :global(.memo-html-content button.inline-tag-pill:hover),
  :global(.memo-html-content button.inline-tag-pill:active) {
    background: #e0f2fe !important;
    border-color: #0284c7 !important;
    color: #0c4a6e !important;
    transform: none !important;
  }

  :global(html[data-theme="dark"]) :global(.memo-html-content button.inline-tag-pill),
  :global(html.dark) :global(.memo-html-content button.inline-tag-pill) {
    background: #1e293b !important;
    border-color: #334155 !important;
    color: #38bdf8 !important;
  }

  /* Edit Area */
  .edit-area textarea {
    width: 100%;
    padding: 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, #cbd5e1);
    font-family: inherit;
    font-size: 0.95rem;
    color: inherit;
    background: var(--color-surface, #ffffff);
  }
  .edit-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .cancel-btn,
  button.cancel-btn,
  .save-btn,
  button.save-btn {
    padding: 0.35rem 0.75rem !important;
    font-size: 0.8rem !important;
    border-radius: 6px !important;
    cursor: pointer !important;
  }
  .cancel-btn,
  button.cancel-btn {
    background: #f1f5f9 !important;
    border: 1px solid #cbd5e1 !important;
    color: #334155 !important;
  }
  .save-btn,
  button.save-btn {
    background: #0284c7 !important;
    color: #ffffff !important;
    border: none !important;
    font-weight: 600 !important;
  }

  /* Sidebar Sections (Clean, borderless, seamless — wrappers removed) */
  .sidebar-section {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex-shrink: 0;
  }

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.45rem;
  }

  .section-title {
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-secondary, #64748b);
    margin: 0;
  }

  /* Spaces Section */
  .manage-spaces-btn,
  button.manage-spaces-btn {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.2rem !important;
    background: transparent !important;
    border: none !important;
    padding: 0.15rem 0.4rem !important;
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    color: #0284c7 !important;
    cursor: pointer !important;
    border-radius: 4px !important;
    transition: background-color 0.15s ease, color 0.15s ease !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }
  .manage-spaces-btn:hover,
  button.manage-spaces-btn:hover,
  .manage-spaces-btn:active,
  button.manage-spaces-btn:active,
  .manage-spaces-btn.is-pressed,
  button.manage-spaces-btn.is-pressed {
    background: #e0f2fe !important;
    color: #0369a1 !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }
  :global(html[data-theme="dark"]) .manage-spaces-btn,
  :global(html[data-theme="dark"]) button.manage-spaces-btn,
  :global(html.dark) .manage-spaces-btn,
  :global(html.dark) button.manage-spaces-btn {
    color: #38bdf8 !important;
  }
  :global(html[data-theme="dark"]) .manage-spaces-btn:hover,
  :global(html[data-theme="dark"]) button.manage-spaces-btn:hover,
  :global(html.dark) .manage-spaces-btn:hover,
  :global(html.dark) button.manage-spaces-btn:hover {
    background: #0c4a6e !important;
  }

  .space-select-wrapper {
    position: relative;
    width: 100%;
  }
  .space-dropdown {
    width: 100%;
    padding: 0.45rem 0.65rem;
    font-size: 0.85rem;
    font-weight: 500;
    font-family: inherit;
    color: var(--color-primary, #0f172a);
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 6px;
    outline: none;
    cursor: pointer;
    transition: border-color 0.15s ease;
  }
  .space-dropdown:focus {
    border-color: #0284c7;
  }
  .space-dropdown option:disabled {
    color: var(--color-muted, #94a3b8);
  }
  :global(html[data-theme="dark"]) .space-dropdown,
  :global(html.dark) .space-dropdown {
    background: #18181b;
    color: #f1f5f9;
    border-color: rgba(255, 255, 255, 0.12);
  }
  :global(html[data-theme="dark"]) .space-dropdown option:disabled,
  :global(html.dark) .space-dropdown option:disabled {
    color: #64748b;
  }

  /* Space Manager Dialog & Components */
  .space-manager-dialog {
    max-width: 720px !important;
  }
  .space-manager-body {
    gap: 1rem;
    padding: 1rem 1.25rem !important;
  }
  .create-space-row {
    display: flex;
    gap: 0.5rem;
  }
  .space-name-input {
    flex: 1;
    padding: 0.45rem 0.75rem;
    font-size: 0.85rem;
    font-family: inherit;
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 6px;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    outline: none;
  }
  .space-name-input:focus {
    border-color: #0284c7;
    box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.15);
  }
  :global(html[data-theme="dark"]) .space-name-input,
  :global(html.dark) .space-name-input {
    background: #09090b;
    color: #f1f5f9;
    border-color: rgba(255, 255, 255, 0.12);
  }
  .space-add-btn,
  button.space-add-btn {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.25rem !important;
    padding: 0.45rem 0.85rem !important;
    font-size: 0.82rem !important;
    font-weight: 600 !important;
    background: #0284c7 !important;
    color: #ffffff !important;
    border: none !important;
    border-radius: 6px !important;
    cursor: pointer !important;
    white-space: nowrap !important;
    transition:
      background-color 150ms ease,
      transform var(--duration-press) var(--ease-out) !important;
  }
  .space-add-btn:hover,
  button.space-add-btn:hover {
    background: #0369a1 !important;
  }
  .space-add-btn:disabled,
  button.space-add-btn:disabled {
    opacity: 0.5 !important;
    cursor: not-allowed !important;
  }

  .spaces-list-manager {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    max-height: 320px;
    overflow-y: auto;
    scrollbar-width: thin;
    padding-right: 2px;
  }
  .empty-spaces-state {
    padding: 1.5rem 1rem;
    text-align: center;
    font-size: 0.85rem;
    color: var(--color-secondary, #64748b);
    border: 1px dashed var(--color-border, #cbd5e1);
    border-radius: 6px;
  }
  .space-manager-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    padding: 0.5rem 0.75rem;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 6%, transparent);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 6px;
    gap: 0.5rem;
  }
  .space-template-assign {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.75rem;
    color: var(--color-secondary, #655d53);
  }
  .space-template-assign select {
    max-width: 11rem;
    color: var(--color-primary, #1c1917);
    background: var(--color-surface, #fff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 6px;
    padding: 0.2rem 0.4rem;
  }
  :global(html[data-theme="dark"]) .space-manager-item,
  :global(html.dark) .space-manager-item {
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(255, 255, 255, 0.08);
  }
  .space-manager-item-default {
    border-color: color-mix(in srgb, #0284c7 28%, var(--color-border, #e2e8f0));
  }
  :global(html[data-theme="dark"]) .space-manager-item-default,
  :global(html.dark) .space-manager-item-default {
    border-color: rgba(56, 189, 248, 0.25);
  }
  .space-default-badge {
    font-size: 0.68rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #0369a1;
    background: #e0f2fe;
    padding: 0.1rem 0.4rem;
    border-radius: 4px;
    white-space: nowrap;
  }
  :global(html[data-theme="dark"]) .space-default-badge,
  :global(html.dark) .space-default-badge {
    color: #38bdf8;
    background: rgba(56, 189, 248, 0.15);
  }
  .space-locked-badge {
    font-size: 0.68rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #b45309;
    background: #fef3c7;
    padding: 0.1rem 0.4rem;
    border-radius: 4px;
    white-space: nowrap;
  }
  :global(html[data-theme="dark"]) .space-locked-badge,
  :global(html.dark) .space-locked-badge {
    color: #fbbf24;
    background: rgba(251, 191, 36, 0.15);
  }
  .space-info {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .space-name-text {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-primary, #0f172a);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 12rem;
  }
  :global(html[data-theme="dark"]) .space-name-text,
  :global(html.dark) .space-name-text {
    color: #f1f5f9;
  }
  .space-note-count {
    font-size: 0.75rem;
    color: var(--color-secondary, #64748b);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    padding: 0.1rem 0.4rem;
    border-radius: 9999px;
    white-space: nowrap;
  }
  .space-actions-group {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
  }
  .space-btn-action,
  button.space-btn-action {
    display: inline-flex !important;
    align-items: center !important;
    padding: 0.25rem 0.45rem !important;
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    border-radius: 6px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: var(--color-surface, #ffffff) !important;
    color: var(--color-primary, #1e293b) !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease !important;
  }
  .space-btn-action:hover:not(:disabled),
  button.space-btn-action:hover:not(:disabled) {
    background: #e0f2fe !important;
    color: #0369a1 !important;
    border-color: #0284c7 !important;
  }
  .space-btn-action.is-locked,
  button.space-btn-action.is-locked {
    background: #fef3c7 !important;
    color: #b45309 !important;
    border-color: #f59e0b !important;
  }
  .space-btn-action.is-locked:hover:not(:disabled),
  button.space-btn-action.is-locked:hover:not(:disabled) {
    background: #fde68a !important;
    color: #92400e !important;
    border-color: #d97706 !important;
  }
  .space-btn-action.delete:hover:not(:disabled),
  button.space-btn-action.delete:hover:not(:disabled) {
    background: #fee2e2 !important;
    color: #b91c1c !important;
    border-color: #ef4444 !important;
  }
  .space-btn-action:disabled,
  button.space-btn-action:disabled,
  .space-action-small:disabled,
  button.space-action-small:disabled {
    opacity: 0.45 !important;
    cursor: not-allowed !important;
  }
  :global(html[data-theme="dark"]) .space-btn-action,
  :global(html.dark) .space-btn-action {
    background: #1e293b !important;
    border-color: #334155 !important;
    color: #e2e8f0 !important;
  }
  :global(html[data-theme="dark"]) .space-btn-action.is-locked,
  :global(html.dark) .space-btn-action.is-locked {
    background: rgba(251, 191, 36, 0.15) !important;
    border-color: rgba(251, 191, 36, 0.4) !important;
    color: #fbbf24 !important;
  }

  .space-inline-edit,
  .space-inline-merge {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    width: 100%;
  }

  .filter-chip-relock {
    background: #fef3c7 !important;
    color: #92400e !important;
    border-color: #f59e0b !important;
  }
  .filter-chip-relock:hover {
    background: #fde68a !important;
  }
  :global(html[data-theme="dark"]) .filter-chip-relock,
  :global(html.dark) .filter-chip-relock {
    background: rgba(251, 191, 36, 0.16) !important;
    color: #fbbf24 !important;
    border-color: rgba(251, 191, 36, 0.4) !important;
  }

  .space-passcode-gate {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 56vh;
    padding: 2rem 1rem;
  }
  .space-passcode-card {
    width: 100%;
    max-width: 420px;
    padding: 1.75rem 1.75rem 1.5rem;
    border-radius: 10px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    box-shadow: 0 12px 36px rgba(28, 25, 23, 0.07);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.25rem;
  }
  :global(html[data-theme="dark"]) .space-passcode-card,
  :global(html.dark) .space-passcode-card {
    background: #0f172a;
    border-color: #1e293b;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.42);
  }
  .space-passcode-header {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    text-align: left;
  }
  .space-passcode-header-top {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }
  .space-passcode-badge {
    width: 44px;
    height: 44px;
    flex-shrink: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--color-surface-subtle, #faf8f4);
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.2));
    color: var(--color-tertiary, #c84b31);
  }
  :global(html[data-theme="dark"]) .space-passcode-badge,
  :global(html.dark) .space-passcode-badge {
    background: #1e293b;
    border-color: #334155;
    color: #e06b50;
  }
  .space-passcode-heading {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    min-width: 0;
  }
  .space-passcode-eyebrow {
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-secondary, #655d53);
  }
  :global(html[data-theme="dark"]) .space-passcode-eyebrow,
  :global(html.dark) .space-passcode-eyebrow {
    color: #94a3b8;
  }
  .space-passcode-title {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .space-passcode-desc {
    margin: 0;
    font-size: 0.84rem;
    color: var(--color-text-muted, #64748b);
    line-height: 1.45;
  }
  .space-passcode-error {
    margin: -0.5rem 0 0;
    min-height: 1.15rem;
    font-size: 0.8rem;
    font-weight: 500;
    color: #dc2626;
    text-align: center;
  }
  :global(html[data-theme="dark"]) .space-passcode-error,
  :global(html.dark) .space-passcode-error {
    color: #f87171;
  }
  .space-passcode-back {
    background: transparent;
    border: none;
    color: var(--color-text-muted, #64748b);
    font-size: 0.82rem;
    font-weight: 500;
    cursor: pointer;
    padding: 0.25rem 0.5rem;
    border-radius: 6px;
    transition: color 120ms ease;
  }
  .space-passcode-back:hover {
    color: var(--color-primary, #1c1917);
  }
  :global(html[data-theme="dark"]) .space-passcode-back:hover,
  :global(html.dark) .space-passcode-back:hover {
    color: #f8fafc;
  }

  .space-passcode-panel {
    padding: 0.75rem 0.85rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-bg, #f8fafc);
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-bottom: 0.75rem;
  }
  :global(html[data-theme="dark"]) .space-passcode-panel,
  :global(html.dark) .space-passcode-panel {
    background: #0f172a;
    border-color: #1e293b;
  }
  .space-passcode-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .space-passcode-panel-title {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.85rem;
    font-weight: 600;
  }
  .space-passcode-status {
    font-size: 0.72rem;
    font-weight: 500;
    padding: 0.12rem 0.45rem;
    border-radius: 4px;
    background: #e2e8f0;
    color: #475569;
  }
  .space-passcode-status[data-unlocked="true"] {
    background: #dcfce7;
    color: #166534;
  }
  .space-passcode-status[data-unlocked="false"] {
    background: #fef3c7;
    color: #92400e;
  }
  :global(html[data-theme="dark"]) .space-passcode-status,
  :global(html.dark) .space-passcode-status {
    background: #1e293b;
    color: #94a3b8;
  }
  :global(html[data-theme="dark"]) .space-passcode-status[data-unlocked="true"],
  :global(html.dark) .space-passcode-status[data-unlocked="true"] {
    background: rgba(34, 197, 94, 0.18);
    color: #86efac;
  }
  :global(html[data-theme="dark"]) .space-passcode-status[data-unlocked="false"],
  :global(html.dark) .space-passcode-status[data-unlocked="false"] {
    background: rgba(251, 191, 36, 0.18);
    color: #fbbf24;
  }
  .space-passcode-panel-actions {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .space-passcode-panel-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .space-passcode-panel-pin-row {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.65rem;
    padding-top: 0.2rem;
  }
  .space-passcode-panel-hint {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-size: 0.78rem;
    color: var(--color-text-muted, #64748b);
  }
  .space-passcode-inline-error {
    color: #dc2626;
    font-weight: 500;
  }
  :global(html[data-theme="dark"]) .space-passcode-inline-error,
  :global(html.dark) .space-passcode-inline-error {
    color: #f87171;
  }
  .space-passcode-panel-pin-controls {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .space-rename-input,
  .merge-select {
    flex: 1;
    padding: 0.3rem 0.5rem;
    font-size: 0.8rem;
    border: 1px solid #0284c7;
    border-radius: 6px;
    background: var(--color-surface, #ffffff);
    color: inherit;
    outline: none;
  }
  :global(html[data-theme="dark"]) .space-rename-input,
  :global(html.dark) .space-rename-input,
  :global(html[data-theme="dark"]) .merge-select,
  :global(html.dark) .merge-select {
    background: #09090b;
    color: #f1f5f9;
  }
  .merge-hint {
    font-size: 0.75rem;
    color: var(--color-secondary, #64748b);
    white-space: nowrap;
  }
  .space-action-small,
  button.space-action-small {
    padding: 0.25rem 0.5rem !important;
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    border-radius: 6px !important;
    cursor: pointer !important;
    border: none !important;
    white-space: nowrap !important;
  }
  .space-action-small.save {
    background: #0284c7 !important;
    color: #ffffff !important;
  }
  .space-action-small.save:hover {
    background: #0369a1 !important;
  }
  .space-action-small.cancel {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
    color: var(--color-secondary, #475569) !important;
  }

  /* Dynamic Remaining Height Tags Cloud */
  .tags-section {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .tags-cloud {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0.4rem;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    padding: 0.2rem 6px 0.4rem 0.2rem;
  }
  .tags-cloud::-webkit-scrollbar {
    width: 4px;
  }
  .tags-cloud::-webkit-scrollbar-thumb {
    background: rgba(100, 116, 139, 0.25);
    border-radius: 4px;
  }
  .tags-cloud::-webkit-scrollbar-thumb:hover {
    background: rgba(100, 116, 139, 0.45);
  }

  .tag-badge,
  button.tag-badge {
    position: relative !important;
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.25rem !important;
    font-size: 0.8rem !important;
    font-weight: 500 !important;
    font-family: inherit !important;
    padding: 0.2rem 0.5rem !important;
    border-radius: 6px !important;
    border: 1px solid var(--color-border, #e2e8f0) !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 6%, transparent) !important;
    cursor: pointer !important;
    color: var(--color-primary, #0f172a) !important;
    line-height: 1.3 !important;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease !important;
    transform: none !important;
  }

  /* Seamless hit area: extends half the 0.4rem gap beyond the 1px border box */
  .tag-badge::before,
  button.tag-badge::before {
    content: "";
    position: absolute;
    inset: calc(-0.2rem - 1px);
    border-radius: 0;
    pointer-events: inherit;
  }

  .tag-badge:hover,
  button.tag-badge:hover,
  .tag-badge:active,
  button.tag-badge:active {
    background: #e0f2fe !important;
    color: #0369a1 !important;
    border-color: #0284c7 !important;
    transform: none !important;
    z-index: 2;
  }
  .tag-badge.active,
  button.tag-badge.active {
    background: #0284c7 !important;
    color: #ffffff !important;
    border-color: #0284c7 !important;
    font-weight: 500 !important;
    transform: none !important;
    z-index: 1;
  }
  :global(html[data-theme="dark"]) .tag-badge.active,
  :global(html[data-theme="dark"]) button.tag-badge.active,
  :global(html.dark) .tag-badge.active,
  :global(html.dark) button.tag-badge.active {
    background: #0c4a6e !important;
    color: #38bdf8 !important;
    border-color: #38bdf8 !important;
  }
  .tag-hash {
    opacity: 0.7;
    font-weight: 600;
  }
  .tag-count {
    font-size: 0.7rem !important;
    opacity: 0.8 !important;
    color: inherit !important;
  }

  /* Note Dialog Modal (Create & Edit) */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.6);
    backdrop-filter: blur(4px);
    /* Above side drawers (dossier: 1180, goals: 1185); below hover cards (1200) and picker/secondary modals (1250+) */
    z-index: 1195;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.25rem;
    box-sizing: border-box;
    opacity: 1;
    transition: opacity 180ms var(--ease-out);

    @starting-style {
      opacity: 0;
    }
  }

  .note-dialog {
    position: relative;
    width: var(--dialog-w, 840px);
    max-width: calc(100vw - 16px);
    height: var(--dialog-h, auto);
    max-height: calc(100dvh - 16px);
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 10px;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.22);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    opacity: 1;
    transform: scale(1);
    transition:
      opacity 220ms var(--ease-out),
      transform 220ms var(--ease-out);

    @starting-style {
      opacity: 0;
      transform: scale(0.96);
    }
  }

  :global(html[data-theme="dark"]) .note-dialog,
  :global(html.dark) .note-dialog {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .note-dialog[data-full="true"] {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border-radius: 10px;
  }

  .note-dialog[data-resizing="true"] {
    transition: none;
    user-select: none;
  }

  .modal-backdrop:has(.note-dialog[data-full="true"]) {
    padding: 0.5rem;
  }

  /* Let the editor grow with the dialog instead of the fixed 36rem cap */
  .note-dialog .dialog-body :global(.markdown-editor),
  .note-dialog .dialog-body :global(.markdown-editor__shell),
  .note-dialog .dialog-body :global(.markdown-editor__carta-pane:not([hidden])),
  .note-dialog .dialog-body :global(.markdown-editor .carta-editor),
  .note-dialog .dialog-body :global(.markdown-editor .carta-wrapper),
  .note-dialog .dialog-body :global(.markdown-editor .carta-container) {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .note-dialog .dialog-body :global(.markdown-editor .carta-input),
  .note-dialog .dialog-body :global(.markdown-editor .carta-renderer),
  .note-dialog .dialog-body :global(.markdown-editor .markdown-editor__fallback),
  .note-dialog .dialog-body :global(.markdown-editor .markdown-editor__fallback-input) {
    flex: 1 1 auto;
    min-height: 280px;
    max-height: none !important;
    overflow: auto;
  }

  /* Prevent inline-block baseline descender gap under <textarea> from overflowing .carta-input */
  .note-dialog .dialog-body :global(.markdown-editor .carta-input textarea),
  .note-dialog .dialog-body :global(.markdown-editor textarea) {
    display: block;
    min-height: 280px !important;
  }

  .dialog-size-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-sizing: border-box;
    width: 32px;
    height: 32px;
    padding: 0 !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    border-radius: 6px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    cursor: pointer;
  }

  .dialog-size-btn svg {
    flex-shrink: 0;
    display: block;
  }

  .dialog-size-btn:hover {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 20%, transparent) !important;
  }

  .dialog-resize-handle {
    position: absolute;
    z-index: 5;
    touch-action: none;
  }

  .dialog-resize-handle[data-axis="x"] {
    top: 0;
    right: 0;
    bottom: 14px;
    width: 6px;
    cursor: ew-resize;
  }

  .dialog-resize-handle[data-axis="y"] {
    left: 0;
    right: 14px;
    bottom: 0;
    height: 6px;
    cursor: ns-resize;
  }

  .dialog-resize-handle[data-axis="xy"] {
    right: 0;
    bottom: 0;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    background:
      linear-gradient(135deg, transparent 50%, rgba(127, 127, 127, 0.55) 50% 58%, transparent 58% 72%, rgba(127, 127, 127, 0.55) 72% 80%, transparent 80%);
  }

  .dialog-resize-handle:hover:not([data-axis="xy"]) {
    background: color-mix(in srgb, #0284c7 35%, transparent);
  }

  .dialog-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.7rem 1.25rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    gap: 1rem;
  }

  :global(html[data-theme="dark"]) .dialog-header,
  :global(html.dark) .dialog-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .dialog-upload-progress {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.6rem 1.25rem;
    background: color-mix(in srgb, #0284c7 6%, var(--color-surface, #ffffff));
    border-bottom: 1px solid var(--color-border, #e2e8f0);
  }

  :global(html[data-theme="dark"]) .dialog-upload-progress,
  :global(html.dark) .dialog-upload-progress {
    background: rgba(2, 132, 199, 0.12);
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .dialog-upload-progress-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.78rem;
  }

  .dialog-upload-progress-text {
    color: var(--color-primary, #0f172a);
    font-weight: 600;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(html[data-theme="dark"]) .dialog-upload-progress-text,
  :global(html.dark) .dialog-upload-progress-text {
    color: #e2e8f0;
  }

  .dialog-upload-progress-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    flex-shrink: 0;
  }

  .dialog-upload-progress-pct {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    color: #0284c7;
  }

  :global(html[data-theme="dark"]) .dialog-upload-progress-pct,
  :global(html.dark) .dialog-upload-progress-pct {
    color: #38bdf8;
  }

  .dialog-upload-cancel-btn,
  button.dialog-upload-cancel-btn {
    padding: 0.15rem 0.55rem !important;
    font-size: 0.74rem !important;
    font-weight: 600 !important;
    border-radius: 5px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: var(--color-surface, #ffffff) !important;
    color: var(--color-secondary, #64748b) !important;
    cursor: pointer !important;
    transition:
      color 150ms ease,
      border-color 150ms ease,
      background-color 150ms ease !important;
  }

  .dialog-upload-cancel-btn:hover,
  button.dialog-upload-cancel-btn:hover {
    color: #dc2626 !important;
    border-color: #fca5a5 !important;
    background: rgba(220, 38, 38, 0.08) !important;
  }

  :global(html[data-theme="dark"]) .dialog-upload-cancel-btn,
  :global(html.dark) .dialog-upload-cancel-btn {
    background: rgba(255, 255, 255, 0.08) !important;
    border-color: rgba(255, 255, 255, 0.15) !important;
    color: #cbd5e1 !important;
  }

  .dialog-upload-track {
    width: 100%;
    height: 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 18%, transparent);
    overflow: hidden;
  }

  .dialog-upload-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #0284c7, #38bdf8);
    transition: width 0.2s ease-out;
  }

  .dialog-title-group {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  /* Left Icon that turns into Close Button on Hover */
  .dialog-icon-close-btn,
  button.dialog-icon-close-btn {
    position: relative !important;
    width: 32px !important;
    height: 32px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border: 1px solid transparent !important;
    background: transparent !important;
    border-radius: 6px !important;
    cursor: pointer !important;
    padding: 0 !important;
    line-height: 1 !important;
    transition: background 0.15s ease, border-color 0.15s ease !important;
    transform: none !important;
    flex-shrink: 0 !important;
  }

  .dialog-icon-close-btn .mode-icon {
    position: absolute;
    font-size: 1.15rem;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition:
      opacity 160ms var(--ease-out),
      transform 160ms var(--ease-out);
    opacity: 1;
    transform: scale(1);
    pointer-events: none;
  }

  .dialog-icon-close-btn .close-hover-icon {
    position: absolute;
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1;
    color: var(--color-secondary, #64748b);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition:
      opacity 160ms var(--ease-out),
      transform 160ms var(--ease-out);
    opacity: 0;
    transform: scale(0.85);
    pointer-events: none;
  }

  .dialog-icon-close-btn:hover,
  button.dialog-icon-close-btn:hover,
  .dialog-icon-close-btn:focus-visible,
  button.dialog-icon-close-btn:focus-visible {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent) !important;
    border-color: var(--color-border, #cbd5e1) !important;
  }

  .dialog-icon-close-btn:hover .mode-icon,
  .dialog-icon-close-btn:focus-visible .mode-icon {
    opacity: 0;
    transform: scale(0.85);
  }

  .dialog-icon-close-btn:hover .close-hover-icon,
  .dialog-icon-close-btn:focus-visible .close-hover-icon {
    opacity: 1;
    transform: scale(1);
    color: #dc2626 !important;
  }

  :global(html[data-theme="dark"]) .dialog-icon-close-btn:hover,
  :global(html.dark) .dialog-icon-close-btn:hover {
    background: rgba(255, 255, 255, 0.1) !important;
    border-color: rgba(255, 255, 255, 0.15) !important;
  }
  :global(html[data-theme="dark"]) .dialog-icon-close-btn:hover .close-hover-icon,
  :global(html.dark) .dialog-icon-close-btn:hover .close-hover-icon {
    color: #f87171 !important;
  }

  .dialog-title {
    font-size: 1.1rem;
    font-weight: 700;
    margin: 0;
    color: var(--color-primary, #0f172a);
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  :global(html[data-theme="dark"]) .dialog-title,
  :global(html.dark) .dialog-title {
    color: #f8fafc;
  }

  /* Header Actions on the Right of Title Row */
  .dialog-header-actions {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-shrink: 0;
  }

  .dialog-header-actions .hint {
    font-size: 0.75rem;
    color: var(--color-secondary, #94a3b8);
    font-weight: 500;
  }

  .dialog-copy-link-btn,
  button.dialog-copy-link-btn,
  .dialog-copy-note-btn,
  button.dialog-copy-note-btn,
  .dialog-clipboard-btn,
  button.dialog-clipboard-btn {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.25rem !important;
    font-size: 0.78rem !important;
    font-weight: 600 !important;
    padding: 0.3rem 0.65rem !important;
    border-radius: 6px !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease !important;
    transform: none !important;
  }
  .dialog-copy-link-btn:hover,
  button.dialog-copy-link-btn:hover,
  .dialog-copy-note-btn:hover,
  button.dialog-copy-note-btn:hover,
  .dialog-clipboard-btn:hover:not(:disabled),
  button.dialog-clipboard-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 18%, transparent) !important;
  }
  .dialog-clipboard-btn:disabled,
  button.dialog-clipboard-btn:disabled {
    opacity: 0.55 !important;
    cursor: not-allowed !important;
  }
  .dialog-copy-link-btn.copied,
  button.dialog-copy-link-btn.copied,
  .dialog-copy-note-btn.copied,
  button.dialog-copy-note-btn.copied {
    background: #10b981 !important;
    color: #ffffff !important;
    border-color: #059669 !important;
  }
  :global(html[data-theme="dark"]) .dialog-copy-link-btn,
  :global(html.dark) .dialog-copy-link-btn,
  :global(html[data-theme="dark"]) .dialog-copy-note-btn,
  :global(html.dark) .dialog-copy-note-btn,
  :global(html[data-theme="dark"]) .dialog-clipboard-btn,
  :global(html.dark) .dialog-clipboard-btn {
    background: rgba(255, 255, 255, 0.08) !important;
    color: #f1f5f9 !important;
    border-color: rgba(255, 255, 255, 0.15) !important;
  }

  .dialog-close-btn,
  button.dialog-close-btn {
    background: transparent !important;
    border: none !important;
    font-size: 1.1rem !important;
    cursor: pointer !important;
    color: var(--color-secondary, #64748b) !important;
    padding: 0.2rem 0.5rem !important;
    border-radius: 6px !important;
    line-height: 1 !important;
    transition:
      background-color 150ms ease,
      color 150ms ease !important;
  }

  .dialog-close-btn:hover,
  button.dialog-close-btn:hover {
    color: var(--color-primary, #0f172a) !important;
    background: rgba(0, 0, 0, 0.06) !important;
  }

  .dialog-manual-paste {
    margin: 0.65rem 1.25rem 0;
    padding: 0.65rem 0.75rem;
    border: 1px dashed var(--color-accent, #2563eb);
    border-radius: 8px;
    background: rgba(37, 99, 235, 0.05);
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .dialog-manual-paste-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .dialog-manual-paste-hint {
    font-size: 0.8rem;
    color: var(--color-secondary, #475569);
  }

  .dialog-manual-paste-close,
  button.dialog-manual-paste-close {
    background: transparent !important;
    border: none !important;
    color: var(--color-secondary, #64748b) !important;
    cursor: pointer !important;
    padding: 0.1rem 0.35rem !important;
    font-size: 0.9rem !important;
    line-height: 1 !important;
  }

  .dialog-manual-paste-input {
    width: 100%;
    box-sizing: border-box;
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 6px;
    padding: 0.55rem 0.7rem;
    font-size: 16px;
    line-height: 1.4;
    font-family: inherit;
    resize: none;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    -webkit-user-select: text;
    user-select: text;
  }

  :global(html[data-theme="dark"]) .dialog-manual-paste,
  :global(html.dark) .dialog-manual-paste {
    background: rgba(59, 130, 246, 0.12);
    border-color: rgba(96, 165, 250, 0.5);
  }

  :global(html[data-theme="dark"]) .dialog-manual-paste-input,
  :global(html.dark) .dialog-manual-paste-input {
    background: rgba(15, 23, 42, 0.7);
    color: #f1f5f9;
    border-color: rgba(148, 163, 184, 0.3);
  }

  .dialog-body {
    padding: 1rem 1.25rem;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .dialog-textarea {
    width: 100%;
    min-height: 220px;
    max-height: 480px;
    box-sizing: border-box;
    border: 1px solid var(--color-border, #cbd5e1);
    border-radius: 6px;
    padding: 0.85rem;
    font-size: 0.95rem;
    line-height: 1.6;
    font-family: inherit;
    resize: vertical;
    outline: none;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    transition: border-color 0.15s ease;
  }

  .dialog-textarea:focus {
    border-color: #0284c7;
    box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
  }

  :global(html[data-theme="dark"]) .dialog-textarea,
  :global(html.dark) .dialog-textarea {
    background: #09090b;
    color: #f1f5f9;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .dialog-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.75rem 1.25rem;
    border-top: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-neutral, #f8fafc) 60%, transparent);
  }

  :global(html[data-theme="dark"]) .dialog-footer,
  :global(html.dark) .dialog-footer {
    border-top-color: rgba(255, 255, 255, 0.08);
    background: rgba(0, 0, 0, 0.2);
  }

  .dialog-toolbar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .modal-pin-btn {
    border-radius: 6px;
    padding: 0.35rem 0.65rem;
    font-size: 0.85rem;
    cursor: pointer;
    background: transparent;
    border: 1px solid var(--color-border, #cbd5e1);
    color: var(--color-secondary, #64748b);
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease;
  }

  .modal-pin-btn:hover {
    background: rgba(0, 0, 0, 0.04);
    color: var(--color-primary, #0f172a);
  }

  .modal-pin-btn.active {
    background: #eff6ff;
    border-color: #3b82f6;
    color: #1d4ed8;
    font-weight: 600;
  }

  :global(html[data-theme="dark"]) .modal-pin-btn.active,
  :global(html.dark) .modal-pin-btn.active {
    background: rgba(59, 130, 246, 0.2);
    border-color: #3b82f6;
    color: #93c5fd;
  }

  .dialog-actions {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }

  .dialog-cancel-btn,
  button.dialog-cancel-btn {
    background: transparent !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    border-radius: 6px !important;
    padding: 0.4rem 0.85rem !important;
    font-size: 0.85rem !important;
    font-weight: 500 !important;
    color: var(--color-secondary, #475569) !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      color 150ms ease,
      transform var(--duration-press) var(--ease-out) !important;
  }

  .dialog-cancel-btn:hover,
  button.dialog-cancel-btn:hover {
    color: var(--color-primary, #0f172a) !important;
    background: rgba(0, 0, 0, 0.05) !important;
  }

  .dialog-save-btn,
  button.dialog-save-btn {
    background: #0284c7 !important;
    color: #ffffff !important;
    border: none !important;
    border-radius: 6px !important;
    padding: 0.45rem 1.15rem !important;
    font-size: 0.85rem !important;
    font-weight: 600 !important;
    cursor: pointer !important;
    transition:
      background-color 150ms ease,
      transform var(--duration-press) var(--ease-out) !important;
    box-shadow: 0 1px 2px rgba(2, 132, 199, 0.3) !important;
  }

  .dialog-save-btn:hover,
  button.dialog-save-btn:hover {
    background: #0369a1 !important;
  }

  .dialog-save-btn:disabled,
  button.dialog-save-btn:disabled {
    opacity: 0.5 !important;
    cursor: not-allowed !important;
  }

  .empty-state {
    padding: 3rem 1rem;
    text-align: center;
    color: var(--color-secondary, #64748b);
    font-size: 0.95rem;
    grid-column: 1 / -1;
  }

  .empty-state-filtered p {
    margin: 0 0 0.85rem;
  }

  .clear-filters-cta,
  button.clear-filters-cta {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 0.45rem 0.95rem !important;
    font-size: 0.85rem !important;
    font-weight: 600 !important;
    border-radius: 6px !important;
    border: 1px solid #bae6fd !important;
    background: #e0f2fe !important;
    color: #0369a1 !important;
    cursor: pointer !important;
    transition: background 0.15s ease, border-color 0.15s ease !important;
  }
  .clear-filters-cta:hover,
  button.clear-filters-cta:hover {
    background: #bae6fd !important;
    border-color: #0284c7 !important;
    color: #0c4a6e !important;
  }
  :global(html[data-theme="dark"]) .clear-filters-cta,
  :global(html[data-theme="dark"]) button.clear-filters-cta,
  :global(html.dark) .clear-filters-cta,
  :global(html.dark) button.clear-filters-cta {
    background: #0c4a6e !important;
    border-color: #38bdf8 !important;
    color: #e0f2fe !important;
  }

  .pin-action-btn.active,
  button.pin-action-btn.active {
    background: #e0f2fe !important;
  }
  :global(html[data-theme="dark"]) .pin-action-btn.active,
  :global(html[data-theme="dark"]) button.pin-action-btn.active,
  :global(html.dark) .pin-action-btn.active,
  :global(html.dark) button.pin-action-btn.active {
    background: rgba(2, 132, 199, 0.28) !important;
  }

  :global(html[data-theme="dark"]) .memo-card.pinned,
  :global(html.dark) .memo-card.pinned {
    border-color: #38bdf8;
    background: color-mix(in srgb, #0284c7 18%, var(--color-surface, #18181b));
  }

  .load-more-sentinel {
    width: 100%;
    height: 1px;
    pointer-events: none;
  }

  .load-more-row {
    display: flex;
    justify-content: center;
    padding: 0.75rem 0 0.25rem;
  }

  .load-more-status {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.45rem 0.95rem;
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--color-secondary, #64748b);
  }

  .load-more-spinner {
    width: 14px;
    height: 14px;
    border: 2px solid color-mix(in srgb, var(--color-secondary, #64748b) 30%, transparent);
    border-top-color: #0284c7;
    border-radius: 9999px;
    animation: loadMoreSpin 0.75s linear infinite;
  }

  @keyframes loadMoreSpin {
    to {
      transform: rotate(360deg);
    }
  }

  :global(html[data-theme="dark"]) .load-more-status,
  :global(html.dark) .load-more-status {
    color: #94a3b8;
  }

  :global(html[data-theme="dark"]) .load-more-spinner,
  :global(html.dark) .load-more-spinner {
    border-top-color: #38bdf8;
  }

  .load-more-btn,
  button.load-more-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 0.5rem 1.1rem !important;
    font-size: 0.85rem !important;
    font-weight: 600 !important;
    border-radius: 6px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: var(--color-surface, #ffffff) !important;
    color: var(--color-primary, #0f172a) !important;
    cursor: pointer !important;
    transition: background 0.15s ease, border-color 0.15s ease !important;
  }
  .load-more-btn:hover:not(:disabled),
  button.load-more-btn:hover:not(:disabled) {
    border-color: #0284c7 !important;
    color: #0369a1 !important;
    background: #f0f9ff !important;
  }
  .load-more-btn:disabled,
  button.load-more-btn:disabled {
    opacity: 0.6 !important;
    cursor: wait !important;
  }
  :global(html[data-theme="dark"]) .load-more-btn,
  :global(html[data-theme="dark"]) button.load-more-btn,
  :global(html.dark) .load-more-btn,
  :global(html.dark) button.load-more-btn {
    background: #18181b !important;
    border-color: rgba(255, 255, 255, 0.14) !important;
    color: #f1f5f9 !important;
  }

  .load-more-quiet,
  button.load-more-quiet {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    padding: 0.4rem 0.9rem !important;
    font-size: 0.82rem !important;
    font-weight: 500 !important;
    border-radius: 6px !important;
    border: none !important;
    background: transparent !important;
    color: var(--color-secondary, #64748b) !important;
    cursor: pointer !important;
    transition: background 0.15s ease, color 0.15s ease !important;
  }
  .load-more-quiet:hover,
  button.load-more-quiet:hover {
    color: var(--color-primary, #0f172a) !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
  }
  :global(html[data-theme="dark"]) .load-more-quiet,
  :global(html[data-theme="dark"]) button.load-more-quiet,
  :global(html.dark) .load-more-quiet,
  :global(html.dark) button.load-more-quiet {
    color: #94a3b8 !important;
  }
  :global(html[data-theme="dark"]) .load-more-quiet:hover,
  :global(html[data-theme="dark"]) button.load-more-quiet:hover,
  :global(html.dark) .load-more-quiet:hover,
  :global(html.dark) button.load-more-quiet:hover {
    color: #f1f5f9 !important;
    background: rgba(255, 255, 255, 0.08) !important;
  }

  .end-marker {
    text-align: center;
    padding: 1.25rem 0 0.5rem;
    font-size: 0.85rem;
    color: var(--color-secondary, #64748b);
  }
  :global(html[data-theme="dark"]) .end-marker,
  :global(html.dark) .end-marker {
    color: #94a3b8;
  }

  .mobile-pinned-strip {
    display: flex;
    align-items: center;
    padding: 0.05rem 0 0.15rem;
  }

  .mobile-pinned-pill,
  button.mobile-pinned-pill {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.35rem !important;
    width: fit-content !important;
    max-width: 100%;
    padding: 0.3rem 0.7rem !important;
    border-radius: 6px !important;
    border: 1px solid color-mix(in srgb, #0284c7 24%, var(--color-border, #cbd5e1)) !important;
    background: color-mix(in srgb, #0284c7 8%, var(--color-surface, #ffffff)) !important;
    color: #0369a1 !important;
    font-size: 0.79rem !important;
    font-weight: 600 !important;
    line-height: 1.25 !important;
    cursor: pointer !important;
    touch-action: manipulation;
    transition: transform 0.12s ease, background-color 0.15s ease, border-color 0.15s ease !important;
  }

  .mobile-pinned-pill:active,
  button.mobile-pinned-pill:active {
    transform: scale(0.97) !important;
    background: color-mix(in srgb, #0284c7 14%, var(--color-surface, #ffffff)) !important;
  }

  .mobile-pinned-count {
    font-variant-numeric: tabular-nums;
  }

  .mobile-pinned-sep {
    opacity: 0.55;
  }

  .mobile-pinned-action {
    font-weight: 500;
    opacity: 0.9;
  }

  :global(html[data-theme="dark"]) .mobile-pinned-pill,
  :global(html[data-theme="dark"]) button.mobile-pinned-pill,
  :global(html.dark) .mobile-pinned-pill,
  :global(html.dark) button.mobile-pinned-pill {
    background: rgba(56, 189, 248, 0.1) !important;
    border-color: rgba(56, 189, 248, 0.28) !important;
    color: #7dd3fc !important;
  }

  :global(html[data-theme="dark"]) .mobile-pinned-pill:active,
  :global(html[data-theme="dark"]) button.mobile-pinned-pill:active,
  :global(html.dark) .mobile-pinned-pill:active,
  :global(html.dark) button.mobile-pinned-pill:active {
    background: rgba(56, 189, 248, 0.18) !important;
  }

  .mobile-only-pinned-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
    padding: 2rem 1rem;
  }

  .mobile-only-pinned-empty p {
    margin: 0;
  }

  .mobile-only-pinned-btn,
  button.mobile-only-pinned-btn {
    padding: 0.35rem 0.85rem !important;
    border-radius: 6px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: transparent !important;
    color: var(--color-primary, #0f172a) !important;
    font-size: 0.82rem !important;
    font-weight: 600 !important;
    cursor: pointer !important;
  }

  :global(html[data-theme="dark"]) .mobile-only-pinned-btn,
  :global(html.dark) .mobile-only-pinned-btn {
    color: #f8fafc !important;
    border-color: rgba(255, 255, 255, 0.16) !important;
  }

  /* ── Mobile Full-Viewport Dialogs (placed after desktop base rules) ── */
  @media (max-width: 679px) {
    .memo-card {
      --memo-card-px: 0.9rem;
      --memo-card-pb: 0.9rem;
      padding: 0.8rem var(--memo-card-px) var(--memo-card-pb);
    }

    .memo-full-note-btn,
    button.memo-full-note-btn {
      min-height: 44px !important;
      padding: 0.55rem 0.9rem !important;
    }

    .memo-header {
      padding-right: 0;
      margin-bottom: 0.5rem;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.5rem;
    }

    .memo-meta {
      flex: 1 1 auto;
      min-width: 0;
      gap: 0.35rem;
    }

    .mobile-card-actions {
      display: inline-flex !important;
      align-items: stretch !important;
      gap: 0 !important;
      margin: -0.8rem calc(-1 * var(--memo-card-px)) 0 auto !important;
      flex-shrink: 0 !important;
      border-left: 1px solid var(--color-border, #e2e8f0) !important;
      border-bottom: 1px solid var(--color-border, #e2e8f0) !important;
      border-radius: 0 7px 0 6px !important;
      background: color-mix(in srgb, var(--color-neutral, #f8fafc) 55%, var(--color-surface, #ffffff)) !important;
      overflow: hidden !important;
    }

    :global(html[data-theme="dark"]) .mobile-card-actions,
    :global(html.dark) .mobile-card-actions {
      border-color: rgba(255, 255, 255, 0.12) !important;
      background: rgba(255, 255, 255, 0.04) !important;
    }

    .mobile-card-copy-btn,
    button.mobile-card-copy-btn,
    .mobile-card-more-btn,
    button.mobile-card-more-btn {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 0.35rem !important;
      min-height: 36px !important;
      padding: 0.45rem 0.78rem !important;
      border-radius: 0 !important;
      border: none !important;
      background: transparent !important;
      color: var(--color-secondary, #64748b) !important;
      font-size: 0.78rem !important;
      font-weight: 600 !important;
      line-height: 1.2 !important;
      white-space: nowrap !important;
      cursor: pointer !important;
      flex-shrink: 0 !important;
      transition: background-color 0.15s ease, color 0.15s ease !important;
    }

    .mobile-card-actions > button + button {
      border-left: 1px solid var(--color-border, #e2e8f0) !important;
    }

    :global(html[data-theme="dark"]) .mobile-card-actions > button + button,
    :global(html.dark) .mobile-card-actions > button + button {
      border-left-color: rgba(255, 255, 255, 0.12) !important;
    }

    .mobile-card-copy-btn:active,
    button.mobile-card-copy-btn:active,
    .mobile-card-more-btn:active,
    button.mobile-card-more-btn:active {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
    }

    .mobile-card-copy-btn:focus-visible,
    button.mobile-card-copy-btn:focus-visible,
    .mobile-card-more-btn:focus-visible,
    button.mobile-card-more-btn:focus-visible {
      outline: 2px solid var(--color-primary, #3b82f6) !important;
      outline-offset: -2px !important;
    }

    .mobile-card-copy-btn.copied,
    button.mobile-card-copy-btn.copied {
      background: rgba(16, 185, 129, 0.14) !important;
      color: #059669 !important;
      font-weight: 700 !important;
    }

    .memo-menu {
      display: none !important;
    }

    .card-context-backdrop {
      position: fixed;
      inset: 0;
      z-index: 950;
      background: rgba(15, 23, 42, 0.22);
    }

    .card-context-menu {
      position: fixed;
      width: min(300px, calc(100vw - 24px));
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.35rem;
      border-radius: 8px;
      border: 1px solid var(--color-border, #e2e8f0);
      background: var(--color-surface, #ffffff);
      box-shadow:
        0 12px 30px rgba(15, 23, 42, 0.16),
        0 2px 8px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
    }

    :global(html[data-theme="dark"]) .card-context-menu,
    :global(html.dark) .card-context-menu {
      background: #1e293b;
      border-color: rgba(255, 255, 255, 0.14);
      box-shadow: 0 14px 34px rgba(0, 0, 0, 0.48);
    }

    .card-context-item,
    button.card-context-item {
      width: 100% !important;
      display: flex !important;
      align-items: flex-start !important;
      gap: 0.65rem !important;
      padding: 0.55rem 0.65rem !important;
      border: none !important;
      border-radius: 6px !important;
      background: transparent !important;
      text-align: left !important;
      cursor: pointer !important;
      color: var(--color-primary, #0f172a) !important;
      transform: none !important;
      filter: none !important;
      opacity: 1 !important;
    }

    .card-context-item:active,
    button.card-context-item:active,
    .card-context-item.is-pressed,
    button.card-context-item.is-pressed {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
      transform: none !important;
      filter: none !important;
      opacity: 1 !important;
    }

    .card-context-item.active,
    button.card-context-item.active {
      background: color-mix(in srgb, #0284c7 10%, transparent) !important;
    }

    .card-context-icon {
      width: 1.75rem;
      height: 1.75rem;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 5px;
      font-size: 0.92rem;
      line-height: 1;
      background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
    }

    .card-context-text {
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      min-width: 0;
      flex: 1 1 auto;
    }

    .card-context-title {
      font-size: 0.875rem;
      font-weight: 600;
      line-height: 1.25;
      color: inherit;
    }

    .card-context-desc {
      font-size: 0.74rem;
      font-weight: 400;
      line-height: 1.3;
      color: var(--color-secondary, #64748b);
    }

    .card-context-item.danger .card-context-title,
    button.card-context-item.danger .card-context-title {
      color: #dc2626 !important;
    }

    .card-context-item.danger .card-context-icon {
      background: rgba(220, 38, 38, 0.1);
    }

    :global(html[data-theme="dark"]) .card-context-item.danger .card-context-title,
    :global(html.dark) .card-context-item.danger .card-context-title {
      color: #f87171 !important;
    }

    .modal-backdrop {
      padding: 0;
      align-items: stretch;
      justify-content: stretch;
    }

    .dialog-resize-handle,
    .dialog-size-btn {
      display: none;
    }

    .note-dialog,
    .space-manager-dialog {
      width: 100%;
      max-width: 100% !important;
      height: 100%;
      max-height: 100dvh;
      border-radius: 0;
      border: none;
      overscroll-behavior: contain;
    }

    .dialog-header {
      padding: max(0.65rem, env(safe-area-inset-top, 0px)) 0.85rem 0.65rem;
      gap: 0.5rem;
      flex-wrap: nowrap;
      flex-shrink: 0;
    }

    .dialog-title {
      font-size: 0.98rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    .dialog-header-actions {
      gap: 0.45rem;
      flex-shrink: 0;
    }

    .dialog-header-actions .hint,
    .dialog-copy-note-label,
    .dialog-clipboard-label {
      display: none;
    }

    .dialog-manual-paste {
      margin: 0.5rem 0.85rem 0;
    }

    .dialog-body {
      padding: 0.75rem 0.85rem;
      overscroll-behavior: contain;
    }

    .dialog-body :global(.markdown-editor),
    .dialog-body :global(.markdown-editor__shell),
    .dialog-body :global(.markdown-editor__carta-pane:not([hidden])),
    .dialog-body :global(.markdown-editor .carta-editor),
    .dialog-body :global(.markdown-editor .carta-wrapper),
    .dialog-body :global(.markdown-editor .carta-container) {
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .dialog-body :global(.markdown-editor .carta-input),
    .dialog-body :global(.markdown-editor .carta-renderer),
    .dialog-body :global(.markdown-editor .markdown-editor__fallback),
    .dialog-body :global(.markdown-editor .markdown-editor__fallback-input) {
      flex: 1 1 auto;
      min-height: 220px;
      max-height: none;
      height: 100%;
      overflow: auto;
    }

    .dialog-body :global(.markdown-editor textarea) {
      min-height: 220px !important;
    }

    .dialog-footer {
      padding: 0.65rem 0.85rem max(0.75rem, env(safe-area-inset-bottom, 0px));
      flex-shrink: 0;
    }

    .dialog-toolbar {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }

    .modal-space-select {
      flex: 1 1 0;
      min-width: 0;
      order: 1;
      font-size: 16px;
      height: 38px;
    }

    .modal-pin-btn,
    button.modal-pin-btn {
      order: 2;
      flex-shrink: 0;
      height: 38px !important;
    }

    .vis-segmented-control {
      width: 100%;
      order: 3;
    }

    .vis-seg-btn,
    button.vis-seg-btn {
      flex: 1 1 0 !important;
      padding: 0 0.35rem !important;
      font-size: 0.78rem !important;
      justify-content: center !important;
    }

    .modal-password-wrap {
      width: 100%;
      order: 4;
    }

    .modal-password-input {
      width: 100%;
      font-size: 16px;
      height: 38px;
    }

    .space-manager-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .create-space-row {
      flex-direction: column;
    }

    .space-name-input,
    .space-rename-input,
    .merge-select,
    .space-dropdown {
      font-size: 16px;
    }

    .space-manager-item {
      flex-direction: column;
      align-items: stretch;
    }

    .space-actions-group {
      justify-content: flex-end;
      flex-wrap: wrap;
    }

    .space-manager-footer {
      padding: 0.65rem 0.85rem max(0.75rem, env(safe-area-inset-bottom, 0px));
      flex-direction: column;
      align-items: stretch;
    }
  }

  /* Primary View Mode Switcher (Timeline | Journal | People | Goals | Tasks | Calendar | Attachments | Trash) */
  .primary-views-section {
    flex-shrink: 0;
  }

  .primary-views-section .primary-view-tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
  }

  .primary-views-section .primary-view-tab,
  .primary-views-section button.primary-view-tab {
    justify-content: flex-start !important;
    height: 36px !important;
    padding: 0 0.6rem !important;
  }

  .primary-views-section .primary-view-tab .primary-view-label {
    display: inline;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .primary-view-tabs {
    display: flex;
    align-items: stretch;
    width: 100%;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    border-radius: 6px;
    padding: 3px;
    gap: 3px;
    box-sizing: border-box;
  }

  :global(html[data-theme="dark"]) .primary-view-tabs,
  :global(html.dark) .primary-view-tabs {
    background: rgba(255, 255, 255, 0.08);
  }

  .primary-view-tab,
  button.primary-view-tab {
    position: relative !important;
    flex: 1 1 0 !important;
    min-width: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.35rem !important;
    height: 32px !important;
    padding: 0 0.45rem !important;
    border-radius: 6px !important;
    border: none !important;
    background: transparent !important;
    color: color-mix(in srgb, var(--pv-accent) 48%, var(--color-secondary, #64748b)) !important;
    font-size: 0.78rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    cursor: pointer !important;
    touch-action: manipulation !important;
    user-select: none !important;
    -webkit-user-select: none !important;
    transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease !important;
    white-space: nowrap !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
    --pv-accent: #0284c7;
    --pv-soft: color-mix(in srgb, var(--pv-accent) 12%, transparent);
    --pv-active-bg: color-mix(in srgb, var(--pv-accent) 13%, var(--color-surface, #fff));
  }

  .primary-view-tab[data-view="timeline"] {
    --pv-accent: #2563eb;
  }
  .primary-view-tab[data-view="journal"] {
    --pv-accent: #7c3aed;
  }
  .primary-view-tab[data-view="people"] {
    --pv-accent: #0f766e;
  }
  .primary-view-tab[data-view="goals"] {
    --pv-accent: #b45309;
  }
  .primary-view-tab[data-view="tasks"] {
    --pv-accent: #15803d;
  }
  .primary-view-tab[data-view="calendar"] {
    --pv-accent: #0891b2;
  }
  .primary-view-tab[data-view="attachments"] {
    --pv-accent: #4f46e5;
  }
  .primary-view-tab[data-view="trash"] {
    --pv-accent: #9f1239;
  }
  .primary-view-tab[data-view="assistant"] {
    --pv-accent: #be185d;
  }
  .primary-view-tab[data-view="inbox"] {
    --pv-accent: #0369a1;
  }
  .primary-view-tab[data-view="habits"] {
    --pv-accent: #4d7c0f;
  }
  .primary-view-tab[data-view="money"] {
    --pv-accent: #a16207;
  }

  /* Seamless hit area: eliminate 3px gap and 3px track padding */
  .primary-view-tab::before,
  button.primary-view-tab::before {
    content: "";
    position: absolute;
    inset: -3px -1.5px;
    border-radius: 0;
    pointer-events: inherit;
  }
  .primary-view-tab:first-child::before,
  button.primary-view-tab:first-child::before {
    left: -3px;
  }
  .primary-view-tab:last-child::before,
  button.primary-view-tab:last-child::before {
    right: -3px;
  }

  .primary-view-tab svg {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    padding: 3px;
    box-sizing: border-box;
    border-radius: 4px;
    background: var(--pv-soft);
    color: var(--pv-accent);
    transition:
      background-color 0.16s ease,
      color 0.16s ease;
  }

  .primary-view-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .primary-view-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.05rem;
    height: 1.05rem;
    margin-left: 0.28rem;
    padding: 0 0.24rem;
    border-radius: 9999px;
    background: color-mix(in srgb, #9f1239 16%, transparent);
    color: #9f1239;
    font-size: 0.64rem;
    font-weight: 800;
    line-height: 1;
    vertical-align: middle;
  }

  :global(html[data-theme="dark"]) .primary-view-count,
  :global(html.dark) .primary-view-count {
    background: color-mix(in srgb, #fb7185 20%, transparent);
    color: #fda4af;
  }

  .primary-view-tab:hover,
  button.primary-view-tab:hover,
  .primary-view-tab:active,
  button.primary-view-tab:active,
  .primary-view-tab.is-pressed,
  button.primary-view-tab.is-pressed {
    background: var(--pv-soft) !important;
    color: var(--pv-accent) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .primary-view-tab:hover svg,
  .primary-view-tab:active svg {
    transform: translateY(-1px) scale(1.06);
    background: color-mix(in srgb, var(--pv-accent) 18%, transparent);
  }

  .primary-view-tab.active,
  button.primary-view-tab.active {
    flex: 1.5 1 0 !important;
    background: var(--color-surface, #ffffff) !important;
    color: var(--pv-accent) !important;
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--pv-accent) 28%, transparent),
      0 1px 2px rgba(28, 25, 23, 0.08) !important;
    padding: 0 0.65rem !important;
  }

  .primary-view-tab.active svg {
    background: var(--pv-accent);
    color: #ffffff;
  }

  :global(html[data-theme="dark"]) .primary-view-tab[data-view="timeline"],
  :global(html.dark) .primary-view-tab[data-view="timeline"] {
    --pv-accent: #60a5fa;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="journal"],
  :global(html.dark) .primary-view-tab[data-view="journal"] {
    --pv-accent: #a78bfa;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="people"],
  :global(html.dark) .primary-view-tab[data-view="people"] {
    --pv-accent: #2dd4bf;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="goals"],
  :global(html.dark) .primary-view-tab[data-view="goals"] {
    --pv-accent: #fbbf24;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="tasks"],
  :global(html.dark) .primary-view-tab[data-view="tasks"] {
    --pv-accent: #4ade80;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="calendar"],
  :global(html.dark) .primary-view-tab[data-view="calendar"] {
    --pv-accent: #22d3ee;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="attachments"],
  :global(html.dark) .primary-view-tab[data-view="attachments"] {
    --pv-accent: #818cf8;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="trash"],
  :global(html.dark) .primary-view-tab[data-view="trash"] {
    --pv-accent: #fb7185;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="assistant"],
  :global(html.dark) .primary-view-tab[data-view="assistant"] {
    --pv-accent: #f472b6;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="inbox"],
  :global(html.dark) .primary-view-tab[data-view="inbox"] {
    --pv-accent: #38bdf8;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="habits"],
  :global(html.dark) .primary-view-tab[data-view="habits"] {
    --pv-accent: #a3e635;
  }
  :global(html[data-theme="dark"]) .primary-view-tab[data-view="money"],
  :global(html.dark) .primary-view-tab[data-view="money"] {
    --pv-accent: #facc15;
  }

  :global(html[data-theme="dark"]) .primary-view-tab:hover,
  :global(html.dark) .primary-view-tab:hover {
    color: var(--pv-accent) !important;
    background: var(--pv-soft) !important;
  }

  :global(html[data-theme="dark"]) .primary-view-tab.active,
  :global(html.dark) .primary-view-tab.active {
    background: linear-gradient(
      180deg,
      #1e293b,
      color-mix(in srgb, var(--pv-accent) 18%, #18181b)
    ) !important;
    color: var(--pv-accent) !important;
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--pv-accent) 45%, transparent),
      0 2px 10px color-mix(in srgb, var(--pv-accent) 30%, transparent) !important;
  }

  :global(html[data-theme="dark"]) .primary-view-tab.active svg,
  :global(html.dark) .primary-view-tab.active svg {
    color: #111827;
  }

  /* Attachments Sidebar Category List */
  .attachments-sidebar-section {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    transition: gap 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .attachments-sidebar-section.collapsed {
    gap: 0;
  }

  .attachments-sidebar-section .section-header {
    margin-bottom: 0;
  }

  .section-collapse-btn,
  button.section-collapse-btn {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.35rem !important;
    padding: 0.15rem 0.35rem 0.15rem 0.15rem !important;
    margin: -0.15rem 0 -0.15rem -0.15rem !important;
    border: none !important;
    border-radius: 6px !important;
    background: transparent !important;
    color: inherit !important;
    font: inherit !important;
    letter-spacing: inherit !important;
    text-transform: inherit !important;
    line-height: inherit !important;
    cursor: pointer !important;
    transition: background 0.15s ease, color 0.15s ease !important;
    user-select: none !important;
    -webkit-user-select: none !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .section-collapse-btn:hover,
  button.section-collapse-btn:hover,
  .section-collapse-btn:active,
  button.section-collapse-btn:active,
  .section-collapse-btn.is-pressed,
  button.section-collapse-btn.is-pressed {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  :global(html[data-theme="dark"]) .section-collapse-btn:hover,
  :global(html[data-theme="dark"]) button.section-collapse-btn:hover,
  :global(html.dark) .section-collapse-btn:hover,
  :global(html.dark) button.section-collapse-btn:hover {
    background: rgba(255, 255, 255, 0.08) !important;
    color: #f8fafc !important;
  }

  .section-collapse-btn:focus-visible,
  button.section-collapse-btn:focus-visible {
    outline: 2px solid #0284c7 !important;
    outline-offset: 2px !important;
  }

  .section-collapse-chevron {
    flex-shrink: 0;
    rotate: 0deg;
    transition: rotate 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .section-collapse-btn[aria-expanded="false"] .section-collapse-chevron {
    rotate: -90deg;
  }

  .section-collapsed-summary {
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--color-secondary, #64748b);
    white-space: nowrap;
  }

  .sidebar-collapsible {
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    visibility: visible;
    transition:
      grid-template-rows 0.22s cubic-bezier(0.16, 1, 0.3, 1),
      opacity 0.18s ease,
      visibility 0.22s allow-discrete;
  }

  .sidebar-collapsible.is-collapsed {
    grid-template-rows: 0fr;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .sidebar-collapsible-inner {
    min-height: 0;
    overflow: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .calendar-header,
    .attachments-sidebar-section,
    .sidebar-collapsible,
    .section-collapse-chevron,
    .sidebar-column {
      transition: none !important;
    }

    .modal-backdrop,
    .note-dialog {
      transition: opacity 120ms ease !important;
    }

    .note-dialog {
      @starting-style {
        opacity: 0;
        transform: none;
      }
    }

    .dialog-icon-close-btn .mode-icon,
    .dialog-icon-close-btn .close-hover-icon {
      transition: opacity 120ms ease;
      transform: none;
    }

    .new-note-btn:active,
    button.new-note-btn:active,
    .update-btn:active,
    .mobile-pinned-pill:active,
    button.mobile-pinned-pill:active {
      transform: none !important;
    }

    .load-more-spinner {
      animation: none !important;
    }
  }

  .attachments-nav-list {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 2px;
  }

  .att-nav-btn,
  button.att-nav-btn {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    width: 100% !important;
    padding: 0.45rem 0.65rem !important;
    border-radius: 6px !important;
    border: none !important;
    background: transparent !important;
    color: var(--color-secondary, #475569) !important;
    font-size: 0.84rem !important;
    font-weight: 500 !important;
    font-family: inherit !important;
    cursor: pointer !important;
    transition: background-color 0.15s ease, color 0.15s ease !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .att-nav-btn:hover,
  button.att-nav-btn:hover,
  .att-nav-btn:active,
  button.att-nav-btn:active,
  .att-nav-btn.is-pressed,
  button.att-nav-btn.is-pressed {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  .att-nav-btn.active,
  button.att-nav-btn.active,
  .att-nav-btn.active:hover,
  button.att-nav-btn.active:hover,
  .att-nav-btn.active:active,
  button.att-nav-btn.active:active,
  .att-nav-btn.active.is-pressed,
  button.att-nav-btn.active.is-pressed {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent) !important;
    color: var(--color-primary, #0f172a) !important;
    font-weight: 700 !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
  }

  :global(html[data-theme="dark"]) .att-nav-btn,
  :global(html.dark) .att-nav-btn {
    color: #94a3b8 !important;
  }

  :global(html[data-theme="dark"]) .att-nav-btn:hover,
  :global(html.dark) .att-nav-btn:hover,
  :global(html[data-theme="dark"]) .att-nav-btn:active,
  :global(html.dark) .att-nav-btn:active,
  :global(html[data-theme="dark"]) .att-nav-btn.is-pressed,
  :global(html.dark) .att-nav-btn.is-pressed {
    background: rgba(255, 255, 255, 0.06) !important;
    color: #f8fafc !important;
  }

  :global(html[data-theme="dark"]) .att-nav-btn.active,
  :global(html.dark) .att-nav-btn.active,
  :global(html[data-theme="dark"]) .att-nav-btn.active:hover,
  :global(html.dark) .att-nav-btn.active:hover,
  :global(html[data-theme="dark"]) .att-nav-btn.active:active,
  :global(html.dark) .att-nav-btn.active:active,
  :global(html[data-theme="dark"]) .att-nav-btn.active.is-pressed,
  :global(html.dark) .att-nav-btn.active.is-pressed {
    background: rgba(255, 255, 255, 0.1) !important;
    color: #f8fafc !important;
  }

  .att-nav-left {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }

  .att-nav-count {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary, #64748b);
  }

  .tags-empty {
    font-size: 0.8rem;
    color: var(--color-secondary, #64748b);
    padding: 0.35rem 0;
  }

  .memo-extra-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin-bottom: 0.55rem;
  }

  .memo-extra-meta-mobile {
    display: none;
  }

  @media (max-width: 679px) {
    .memo-extra-meta-desktop {
      display: none;
    }

    .memo-extra-meta-mobile {
      display: contents;
    }
  }

  .memo-extra-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.14rem 0.48rem;
    border-radius: 4px;
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.3;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 11%, transparent);
    color: var(--color-secondary, #475569);
    border: 1px solid transparent;
    text-decoration: none;
    transform: none !important;
  }

  .memo-extra-chip.task-chip {
    cursor: pointer;
    background: rgba(2, 132, 199, 0.1);
    color: #0369a1;
  }

  .memo-extra-chip.task-chip.overdue {
    background: rgba(220, 38, 38, 0.12);
    color: #b91c1c;
  }

  .memo-extra-chip.task-chip.done {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }

  .memo-extra-chip.prio-urgent {
    background: rgba(220, 38, 38, 0.14);
    color: #b91c1c;
  }

  .memo-extra-chip.prio-high {
    background: rgba(234, 88, 12, 0.14);
    color: #c2410c;
  }

  .memo-extra-chip.geo-chip {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }

  :global(html[data-theme="dark"]) .memo-extra-chip,
  :global(html.dark) .memo-extra-chip {
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .memo-extra-chip.task-chip,
  :global(html.dark) .memo-extra-chip.task-chip {
    background: rgba(56, 189, 248, 0.16);
    color: #7dd3fc;
  }

  :global(html[data-theme="dark"]) .memo-extra-chip.task-chip.overdue,
  :global(html.dark) .memo-extra-chip.task-chip.overdue {
    background: rgba(248, 113, 113, 0.18);
    color: #fca5a5;
  }

  :global(html[data-theme="dark"]) .memo-extra-chip.geo-chip,
  :global(html.dark) .memo-extra-chip.geo-chip {
    background: rgba(52, 211, 153, 0.16);
    color: #6ee7b7;
  }
</style>
