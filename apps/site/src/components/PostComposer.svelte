<script lang="ts">
  import { onMount, untrack } from "svelte"
  import type { ContentType } from "../lib/models/content"
  import { CONTENT_TYPE_META, getContentTypeMeta } from "../lib/contentTypes"
  import { getQuoteExcerpt } from "../lib/contentExcerpt"
  import { LOCALES, localeFlag, localeLabel, type Locale } from "../lib/i18n"
  import { toast, toastAction } from "../lib/toast"
  import { fetchAiAction, type AiStreamStage } from "../lib/ai/streamClient"
  import type { ImprovedArticleResult } from "../lib/ai/types"
  import AiDraftModal from "./AiDraftModal.svelte"
  import AiImproveModal from "./AiImproveModal.svelte"
  import CoverImageField from "./CoverImageField.svelte"
  import ImageGalleryField, { type GalleryItem } from "./ImageGalleryField.svelte"
  import KnowledgeRefEditorOverlay from "./KnowledgeRefEditorOverlay.svelte"
  import KnowledgeRefPickerModal from "./KnowledgeRefPickerModal.svelte"
  import { type ParsedKnowledgeRef, replaceKnowledgeRefAt } from "../lib/knowledge/refs"
  import { MarkdownEditor } from "@startdoing/markdown-editor"
  import {
    createSitePreviewRenderer,
    editorAttachmentAdapter,
    fullEditorSanitizer,
    notifyEditorNotice,
  } from "../lib/markdown/client"
  import { FULL_EDITOR_FEATURES, SITE_EMBED_PROVIDERS } from "../lib/markdown/config"
  import { hasArmedMediaPicker, isMediaPickPayload, markdownForMedia } from "../lib/media/picker"
  import SlugField from "./SlugField.svelte"

  interface SlugConflict {
    slug: string
    reason: "invalid" | "reserved" | "duplicate"
    conflictId?: string
    conflictTitle?: string
    conflictSlug?: string
  }

  interface SlugAlias {
    id: string
    slug: string
  }

  type PosseChannelKey = "x" | "facebook" | "zalo" | "linkedin"

  interface PosseChannelStatus {
    channel: PosseChannelKey
    label: string
    configured: boolean
  }

  interface PosseVerifyResult {
    channel: PosseChannelKey | string
    ok: boolean
    skipped?: boolean
    message: string
  }

  interface Props {
    mode: "create" | "edit"
    action: string
    initialType?: ContentType
    initialTitle?: string
    initialSlug?: string
    originalSlug?: string
    excludeId?: string
    initialBody?: string
    initialSummary?: string
    initialSeoTitle?: string
    initialSeoDescription?: string
    initialExternalUrl?: string
    initialTags?: string
    tagSuggestions?: string[]
    initialPosse?: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean }
    initialMedia?: GalleryItem[]
    initialCover?: GalleryItem | null
    slugConflict?: SlugConflict | null
    aliases?: SlugAlias[]
    /** Edit mode: show Publish when the post is still a draft. */
    showPublish?: boolean
    initialStatus?: "draft" | "scheduled" | "public" | "unlisted" | "protected" | "published"
    initialScheduledAt?: string | null
    hasPassword?: boolean
    initialTab?: string
    initialPrimaryLanguage?: string
    initialAllowedLanguages?: string[]
    initialLanguageFallbacks?: Record<string, string>
    initialTranslations?: Array<{
      locale: string
      title: string
      summary?: string | null
      body: string
      seoTitle?: string | null
      seoDescription?: string | null
    }>
    backHref?: string
    statusBadge?: string
    statusBadgeClass?: string
    viewUrl?: string
    isPublic?: boolean
    previewUrl?: string | null
    deleteAction?: string
    memoSource?: { id: string } | null
  }

  export interface TranslationItem {
    locale: string
    title: string
    summary: string
    body: string
    seoTitle: string
    seoDescription: string
  }

  const {
    mode,
    action,
    initialType = "post",
    initialTitle = "",
    initialSlug = "",
    originalSlug = "",
    excludeId = "",
    initialBody = "",
    initialSummary = "",
    initialSeoTitle = "",
    initialSeoDescription = "",
    initialExternalUrl = "",
    initialTags = "",
    tagSuggestions = [],
    initialPosse = {},
    initialMedia = [],
    initialCover = null,
    slugConflict = null,
    aliases = [],
    showPublish = true,
    initialStatus = "draft",
    initialScheduledAt = null,
    hasPassword = false,
    initialTab = "primary",
    initialPrimaryLanguage = "vi",
    initialAllowedLanguages = ["vi", "en", "zh"],
    initialLanguageFallbacks = {},
    initialTranslations = [],
    backHref,
    statusBadge,
    statusBadgeClass,
    viewUrl,
    isPublic = false,
    previewUrl = null,
    deleteAction,
    memoSource = null,
  }: Props = $props()

  const deleteFormId = "post-composer-delete-form"

  const primaryPreviewRenderer = createSitePreviewRenderer({ locale: () => primaryLanguage })
  const translationPreviewRenderer = createSitePreviewRenderer({
    locale: () => (activeTab === "primary" ? primaryLanguage : activeTab),
  })

  // Seed editable fields once from SSR props (not reactive mirrors).
  let type = $state<ContentType>(untrack(() => initialType))
  let status = $state<"draft" | "scheduled" | "public" | "unlisted" | "protected">(
    untrack(() => (initialStatus === "published" ? "public" : initialStatus) ?? "draft"),
  )
  let password = $state("")
  let scheduledLocal = $state("")
  let localTimeZone = $state("")

  function toLocalDateTimeInput(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
  }

  function defaultScheduleDate(): Date {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
    if (d.getTime() - Date.now() < 60 * 60 * 1000) {
      return new Date(Date.now() + 2 * 60 * 60 * 1000)
    }
    return d
  }

  function selectScheduledStatus() {
    status = "scheduled"
    if (!scheduledLocal) {
      scheduledLocal = toLocalDateTimeInput(defaultScheduleDate())
    }
  }

  function applySchedulePreset(kind: "1h" | "tomorrow" | "7d") {
    const now = new Date()
    let target: Date
    if (kind === "1h") {
      target = new Date(now.getTime() + 60 * 60 * 1000)
    } else if (kind === "tomorrow") {
      target = new Date(now)
      target.setDate(target.getDate() + 1)
      target.setHours(9, 0, 0, 0)
    } else {
      target = new Date(now)
      target.setDate(target.getDate() + 7)
      target.setHours(9, 0, 0, 0)
    }
    scheduledLocal = toLocalDateTimeInput(target)
  }

  const scheduledUtcIso = $derived.by(() => {
    if (status !== "scheduled" || !scheduledLocal) return ""
    const parsed = new Date(scheduledLocal)
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString()
  })

  const scheduledPreview = $derived.by(() => {
    if (!scheduledLocal) return ""
    const parsed = new Date(scheduledLocal)
    if (Number.isNaN(parsed.getTime())) return ""
    return parsed.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    })
  })
  let title = $state(untrack(() => initialTitle))
  let body = $state(untrack(() => initialBody))
  let summary = $state(untrack(() => initialSummary))
  let seoTitle = $state(untrack(() => initialSeoTitle))
  let seoDescription = $state(untrack(() => initialSeoDescription))
  let externalUrl = $state(untrack(() => initialExternalUrl))
  let tags = $state(untrack(() => initialTags))
  let mediaItems = $state<GalleryItem[]>(untrack(() => [...initialMedia]))
  let cover = $state<GalleryItem | null>(untrack(() => initialCover ?? null))
  let liveSlugConflict = $state<SlugConflict | null>(untrack(() => slugConflict))
  let galleryEmptyHint = $state(false)
  let saving = $state(false)
  let loadingUrl = $state(false)
  let posseDryRun = $state(false)
  let posseChannels = $state.raw<PosseChannelStatus[] | null>(null)
  let posseVerifying = $state(false)

  // Multilingual Article State
  let primaryLanguage = $state(untrack(() => initialPrimaryLanguage ?? "vi"))
  let allowedLanguages = $state<string[]>(
    untrack(() => (initialAllowedLanguages?.length ? initialAllowedLanguages : ["vi", "en", "zh"])),
  )
  let languageFallbacks = $state<Record<string, string>>(
    untrack(() => ({ ...(initialLanguageFallbacks ?? {}) })),
  )
  let translations = $state<TranslationItem[]>(
    untrack(() =>
      (initialTranslations ?? []).map((t) => ({
        locale: t.locale,
        title: t.title,
        summary: t.summary ?? "",
        body: t.body ?? "",
        seoTitle: t.seoTitle ?? "",
        seoDescription: t.seoDescription ?? "",
      })),
    ),
  )

  let activeTab = $state<string>(
    untrack(() => {
      const tab = initialTab?.trim()
      if (tab && tab !== "primary" && tab !== (initialPrimaryLanguage ?? "vi")) {
        if (initialTranslations?.some((t) => t.locale === tab)) {
          return tab
        }
      }
      return "primary"
    }),
  )
  let showAiDraftModal = $state(false)
  let showAiImproveModal = $state(false)
  let aiTranslating = $state(false)

  // Lily auto-draft state when coming from Notes ("Draft Article with Lily")
  let lilyDraftState = $state<"idle" | "loading" | "ready" | "pending_apply" | "error">("idle")
  let lilyDraftStage = $state<AiStreamStage>("starting")
  let lilyDraftError = $state<string | null>(null)
  let lilyDraftSummary = $state("")
  let lilyPendingDraft = $state<ImprovedArticleResult | null>(null)
  let lilyAbortController: AbortController | null = null
  const initialSnapshotTitle = untrack(() => initialTitle)
  const initialSnapshotBody = untrack(() => initialBody)

  function selectTab(tab: string) {
    activeTab = tab
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href)
      if (tab === "primary" || tab === primaryLanguage) {
        url.searchParams.delete("lang")
        url.searchParams.delete("tab")
      } else {
        url.searchParams.set("lang", tab)
      }
      window.history.replaceState({}, "", url.toString())
    }
  }

  function addTranslation(localeCode: string) {
    if (translations.some((t) => t.locale === localeCode)) {
      selectTab(localeCode)
      return
    }
    translations.push({
      locale: localeCode,
      title: "",
      summary: "",
      body: "",
      seoTitle: "",
      seoDescription: "",
    })
    if (!allowedLanguages.includes(localeCode)) {
      allowedLanguages = [...allowedLanguages, localeCode]
    }
    selectTab(localeCode)
  }

  function removeTranslation(localeCode: string) {
    translations = translations.filter((t) => t.locale !== localeCode)
    if (activeTab === localeCode) {
      selectTab("primary")
    }
    toast.success(`Removed ${localeCode.toUpperCase()} translation.`)
  }

  async function onAiTranslate(targetLocale: string) {
    if (!title.trim() && !body.trim()) {
      toast.error("Please enter a title or body in the primary language first.")
      return
    }

    aiTranslating = true
    try {
      const data = await fetchAiAction<{
        translation: {
          title: string
          summary?: string
          body: string
          seoTitle?: string
          seoDescription?: string
        }
      }>(
        "/api/dash/ai/translate",
        {
          sourceTitle: title,
          sourceSummary: summary,
          sourceBody: body,
          sourceLocale: primaryLanguage,
          targetLocale,
        },
        { fallbackErrorMessage: "Translation request failed." },
      )

      const idx = translations.findIndex((t) => t.locale === targetLocale)
      if (idx !== -1) {
        translations[idx].title = data.translation.title
        translations[idx].summary = data.translation.summary || ""
        translations[idx].body = data.translation.body
        if (data.translation.seoTitle) translations[idx].seoTitle = data.translation.seoTitle
        if (data.translation.seoDescription) {
          translations[idx].seoDescription = data.translation.seoDescription
        }
        toast.success(`Translated to ${targetLocale.toUpperCase()} with AI!`)
      }
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      aiTranslating = false
    }
  }

  // Locales that have native content (Primary tab or translation with a non-empty title)
  const contentLocales = $derived<string[]>(
    Array.from(
      new Set([
        primaryLanguage,
        ...translations.filter((t) => t.title?.trim()).map((t) => t.locale),
      ]),
    ),
  )

  // Locales supported on the site that do not have native content yet
  const missingLocales = $derived<string[]>(
    LOCALES.filter((loc) => !contentLocales.includes(loc)),
  )

  const allLocalesCovered = $derived(missingLocales.length === 0)

  function toggleMissingLangAllowed(loc: string) {
    if (contentLocales.includes(loc)) return
    if (allowedLanguages.includes(loc)) {
      allowedLanguages = allowedLanguages.filter((l) => l !== loc)
    } else {
      allowedLanguages = [...allowedLanguages, loc]
    }
  }

  function getEffectiveFallback(loc: string): string {
    const custom = languageFallbacks[loc]
    if (custom && contentLocales.includes(custom)) {
      return custom
    }
    if (contentLocales.includes("en") && loc !== "en") {
      return "en"
    }
    return primaryLanguage
  }

  function onFallbackChange(loc: string, fallbackTo: string) {
    languageFallbacks = {
      ...languageFallbacks,
      [loc]: fallbackTo,
    }
  }

  const effectiveAllowed = $derived<string[]>(
    Array.from(
      new Set([
        ...contentLocales,
        ...allowedLanguages.filter((l) => !contentLocales.includes(l)),
      ]),
    ),
  )

  $effect(() => {
    // Keep contentLocales always present in allowedLanguages
    for (const loc of contentLocales) {
      if (!allowedLanguages.includes(loc)) {
        allowedLanguages = [...allowedLanguages, loc]
      }
    }
  })

  function onApplyAiDraft(draft: { title: string; summary: string; body: string; tags: string[] }) {
    title = draft.title
    summary = draft.summary
    body = draft.body
    if (draft.tags?.length) {
      const existingTags = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
      const merged = [...new Set([...existingTags, ...draft.tags])]
      tags = merged.join(", ")
    }
    onTitleInput()
  }

  function applySmartResult(
    improved: ImprovedArticleResult,
    options?: { applyCover?: boolean; syncLanguage?: boolean },
  ) {
    if (improved.title?.trim()) {
      title = improved.title.trim()
      onTitleInput()
    }
    if (improved.summary?.trim()) {
      summary = improved.summary.trim()
    }
    if (improved.body?.trim()) {
      body = improved.body.trim()
    }
    if (improved.seoTitle?.trim()) {
      seoTitle = improved.seoTitle.trim()
    }
    if (improved.seoDescription?.trim()) {
      seoDescription = improved.seoDescription.trim()
    }
    if (improved.tags?.length) {
      const existingTags = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
      const merged = [...new Set([...existingTags, ...improved.tags])]
      tags = merged.join(", ")
    }
    if (options?.applyCover && improved.suggestedCover?.id && improved.suggestedCover.url) {
      const cov = improved.suggestedCover
      cover = {
        id: cov.id,
        filename: cov.filename || "cover",
        cdnUrl: cov.url,
        thumbnailUrl: cov.thumbnailUrl ?? null,
        previewUrl: cov.previewUrl || cov.thumbnailUrl || cov.url,
        width: cov.width ?? null,
        height: cov.height ?? null,
      }
    }
    if (options?.syncLanguage && improved.resolvedLanguage) {
      const langLower = improved.resolvedLanguage.toLowerCase()
      const nextCode =
        langLower === "vietnamese"
          ? "vi"
          : langLower === "english"
            ? "en"
            : langLower === "chinese"
              ? "zh"
              : null
      if (nextCode && nextCode !== primaryLanguage) {
        primaryLanguage = nextCode
      }
    }
  }

  function onApplyAiImprove(
    improved: ImprovedArticleResult,
    options?: { applyCover: boolean },
  ) {
    applySmartResult(improved, { applyCover: options?.applyCover ?? !cover })
    toast.success("Applied AI improvements & metadata to post!")
  }

  function summarizeLilyDraft(draft: ImprovedArticleResult): string {
    const parts: string[] = []
    const fetchedCount = draft.sources?.filter((s) => s.fetched).length ?? 0
    if (fetchedCount > 0) {
      parts.push(`Researched ${fetchedCount} ${fetchedCount === 1 ? "link" : "links"}`)
    }
    if (draft.suggestedCover) {
      parts.push(
        draft.sources?.some((s) => s.screenshotUsed)
          ? "Captured webpage screenshot as cover"
          : "Added cover image",
      )
    }
    const words = draft.body.trim().split(/\s+/).filter(Boolean).length
    if (words > 0) parts.push(`${words} words`)
    return parts.join(" · ")
  }

  async function runLilyDraftFromNote(memoId: string, forceOverwrite = false) {
    lilyAbortController?.abort()
    const controller = new AbortController()
    lilyAbortController = controller

    lilyDraftState = "loading"
    lilyDraftStage = "starting"
    lilyDraftError = null
    lilyPendingDraft = null
    lilyDraftSummary = ""

    try {
      const data = await fetchAiAction<{ draft: ImprovedArticleResult }>(
        "/api/dash/ai/draft-from-note",
        {
          memoId,
          postType: type,
          language: "auto",
          fallbackLanguage: primaryLanguage,
        },
        {
          signal: controller.signal,
          onStage: (stage) => {
            lilyDraftStage = stage
          },
          fallbackErrorMessage: "Failed to draft article from note.",
        },
      )

      if (!data.draft) {
        throw new Error("Failed to draft article from note.")
      }

      const draft = data.draft
      if (controller.signal.aborted) return

      const userEdited =
        !forceOverwrite &&
        (title !== initialSnapshotTitle || body !== initialSnapshotBody)

      lilyDraftSummary = summarizeLilyDraft(draft)

      if (userEdited) {
        lilyPendingDraft = draft
        lilyDraftState = "pending_apply"
      } else {
        applySmartResult(draft, { applyCover: !cover, syncLanguage: true })
        lilyDraftState = "ready"
        toast.success("Lily drafted your article!")
      }
    } catch (err: unknown) {
      if (controller.signal.aborted) return
      lilyDraftError = err instanceof Error ? err.message : String(err)
      lilyDraftState = "error"
    }
  }

  function cancelLilyDraft() {
    lilyAbortController?.abort()
    lilyAbortController = null
    lilyDraftState = "idle"
  }

  function applyLilyPendingDraft() {
    if (!lilyPendingDraft) return
    applySmartResult(lilyPendingDraft, { applyCover: !cover, syncLanguage: true })
    lilyPendingDraft = null
    lilyDraftState = "ready"
    toast.success("Applied Lily's article draft!")
  }

  const canLoadUrl = $derived(looksLikeHttpUrl(externalUrl.trim()))
  const posseConfigured = $derived.by(() => {
    const map: Partial<Record<PosseChannelKey, boolean>> = {}
    for (const channel of posseChannels ?? []) {
      map[channel.channel] = channel.configured
    }
    return map
  })

  const meta = $derived(getContentTypeMeta(type))
  const usesExternalUrl = $derived(meta.usesExternalUrl)
  const usesGallery = $derived(meta.usesGallery)
  const showSummary = $derived(type !== "quote")
  const summaryRequired = $derived(meta.requiresSummary)
  const titleLabel = $derived(type === "quote" ? "Quote author" : "Title")
  const urlLabel = $derived(type === "video" ? "Video URL" : "Link URL")
  const bodyMinHeight = $derived(
    usesGallery
      ? "160px"
      : type === "quote"
        ? "200px"
        : usesExternalUrl
          ? "180px"
          : type === "article" || type === "code"
            ? "360px"
            : "280px",
  )
  const bodyRequired = $derived(type === "quote" || (!usesGallery && !usesExternalUrl && meta.requiresBody))
  const bodyListenForMediaPick = $derived(!usesGallery)
  let primaryEditor = $state<MarkdownEditor | null>(null)
  let primaryEditorHost = $state<HTMLDivElement | null>(null)
  let primarySummaryEditorHost = $state<HTMLDivElement | null>(null)
  let translationEditors = $state<Record<string, MarkdownEditor | null>>({})
  let translationEditorHosts = $state<Record<string, HTMLDivElement | null>>({})
  let translationSummaryEditorHosts = $state<Record<string, HTMLDivElement | null>>({})
  let knowledgePickerOpen = $state(false)
  let knowledgePickerTarget = $state<"primary" | string>("primary")
  let knowledgePickerField = $state<"body" | "summary">("body")
  let knowledgePickerReplaceRef = $state<ParsedKnowledgeRef | null>(null)

  function openKnowledgePicker(
    target: "primary" | string,
    replaceRef: ParsedKnowledgeRef | null = null,
    field: "body" | "summary" = "body",
  ) {
    knowledgePickerTarget = target
    knowledgePickerField = field
    knowledgePickerReplaceRef = replaceRef
    knowledgePickerOpen = true
  }

  function handleInsertKnowledgeRef(token: string) {
    const replaceRef = knowledgePickerReplaceRef
    knowledgePickerReplaceRef = null

    if (replaceRef) {
      if (knowledgePickerTarget === "primary") {
        if (knowledgePickerField === "summary") {
          const updated = replaceKnowledgeRefAt(summary, replaceRef, token)
          if (updated !== null) summary = updated
        } else {
          const updated = replaceKnowledgeRefAt(body, replaceRef, token)
          if (updated !== null) body = updated
        }
        return
      }
      const idx = translations.findIndex((t) => t.locale === knowledgePickerTarget)
      if (idx !== -1) {
        if (knowledgePickerField === "summary") {
          const updated = replaceKnowledgeRefAt(translations[idx].summary, replaceRef, token)
          if (updated !== null) translations[idx].summary = updated
        } else {
          const updated = replaceKnowledgeRefAt(translations[idx].body, replaceRef, token)
          if (updated !== null) translations[idx].body = updated
        }
      }
      return
    }

    if (knowledgePickerTarget === "primary") {
      if (primaryEditor?.appendMarkdown) {
        primaryEditor.appendMarkdown(token)
      } else {
        body = body ? `${body}\n\n${token}` : token
      }
      return
    }
    const trEditor = translationEditors[knowledgePickerTarget]
    if (trEditor?.appendMarkdown) {
      trEditor.appendMarkdown(token)
    } else {
      const idx = translations.findIndex((t) => t.locale === knowledgePickerTarget)
      if (idx !== -1) {
        translations[idx].body = translations[idx].body
          ? `${translations[idx].body}\n\n${token}`
          : token
      }
    }
  }

  function handleWindowMediaPick(event: MessageEvent) {
    if (!bodyListenForMediaPick) return
    if (event.origin !== window.location.origin) return
    if (hasArmedMediaPicker()) return
    if (!isMediaPickPayload(event.data)) return
    const md = markdownForMedia(event.data.filename, event.data.url, event.data.mime)
    if (activeTab === "primary") {
      primaryEditor?.appendMarkdown(md)
    } else {
      translationEditors[activeTab]?.appendMarkdown(md)
    }
  }

  const RIGHT_SIDEBAR_STORAGE_KEY = "dash_right_sidebar_width"
  const RIGHT_SIDEBAR_DEFAULT = 300
  const RIGHT_SIDEBAR_MIN = 240
  const RIGHT_SIDEBAR_MAX = 520
  const COMPOSER_MIN_MAIN = 360

  let composerEl = $state<HTMLFormElement | null>(null)
  let rightSidebarEl = $state<HTMLElement | null>(null)
  let rightSidebarWidth = $state(RIGHT_SIDEBAR_DEFAULT)
  let rightResizing = $state(false)
  let rightDragState: { pointerId: number; startX: number; startWidth: number } | null = null

  function clampRightSidebarWidth(width: number): number {
    const containerWidth = composerEl?.getBoundingClientRect().width
    const maxAllowed =
      containerWidth && containerWidth > RIGHT_SIDEBAR_MIN + COMPOSER_MIN_MAIN
        ? Math.min(RIGHT_SIDEBAR_MAX, Math.round(containerWidth - COMPOSER_MIN_MAIN))
        : RIGHT_SIDEBAR_MAX
    return Math.min(maxAllowed, Math.max(RIGHT_SIDEBAR_MIN, Math.round(width)))
  }

  function readRightSidebarWidth(): number {
    if (typeof document !== "undefined") {
      const inlineVal = parseFloat(
        document.documentElement.style.getPropertyValue("--dash-right-sidebar-width"),
      )
      if (Number.isFinite(inlineVal)) return inlineVal
    }
    const measured = rightSidebarEl?.getBoundingClientRect().width
    return measured && measured > 0 ? measured : RIGHT_SIDEBAR_DEFAULT
  }

  function applyRightSidebarWidth(width: number, persist: boolean) {
    const next = clampRightSidebarWidth(width)
    rightSidebarWidth = next
    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty("--dash-right-sidebar-width", `${next}px`)
    }
    if (persist) {
      try {
        localStorage.setItem(RIGHT_SIDEBAR_STORAGE_KEY, String(next))
      } catch {}
    }
  }

  function onRightResizerPointerDown(e: PointerEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    const target = e.currentTarget as HTMLElement
    rightDragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startWidth: readRightSidebarWidth(),
    }
    rightResizing = true
    document.documentElement.setAttribute("data-sidebar-resizing", "true")
    target.setPointerCapture(e.pointerId)
  }

  function onRightResizerPointerMove(e: PointerEvent) {
    if (!rightDragState || e.pointerId !== rightDragState.pointerId) return
    const delta = rightDragState.startX - e.clientX
    applyRightSidebarWidth(rightDragState.startWidth + delta, false)
  }

  function stopRightResize(e?: PointerEvent) {
    if (!rightDragState) return
    if (e && e.pointerId !== rightDragState.pointerId) return
    const target = e?.currentTarget as HTMLElement | undefined
    if (e && target?.hasPointerCapture(e.pointerId)) {
      target.releasePointerCapture(e.pointerId)
    }
    rightDragState = null
    rightResizing = false
    document.documentElement.removeAttribute("data-sidebar-resizing")
    applyRightSidebarWidth(rightSidebarWidth, true)
  }

  function onRightResizerKeyDown(e: KeyboardEvent) {
    const step = e.shiftKey ? 40 : 16
    if (e.key === "ArrowLeft") {
      e.preventDefault()
      applyRightSidebarWidth(readRightSidebarWidth() + step, true)
    } else if (e.key === "ArrowRight") {
      e.preventDefault()
      applyRightSidebarWidth(readRightSidebarWidth() - step, true)
    } else if (e.key === "Home") {
      e.preventDefault()
      applyRightSidebarWidth(RIGHT_SIDEBAR_MIN, true)
    } else if (e.key === "End") {
      e.preventDefault()
      applyRightSidebarWidth(RIGHT_SIDEBAR_MAX, true)
    } else if (e.key === "Enter") {
      e.preventDefault()
      applyRightSidebarWidth(RIGHT_SIDEBAR_DEFAULT, true)
    }
  }

  onMount(() => {
    rightSidebarWidth = clampRightSidebarWidth(readRightSidebarWidth())
    localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""
    if (initialScheduledAt) {
      const parsed = new Date(initialScheduledAt)
      if (!Number.isNaN(parsed.getTime())) {
        scheduledLocal = toLocalDateTimeInput(parsed)
      }
    } else if (status === "scheduled" && !scheduledLocal) {
      scheduledLocal = toLocalDateTimeInput(defaultScheduleDate())
    }
    void loadPosseStatus()
    if (typeof window !== "undefined" && activeTab === "primary") {
      const params = new URLSearchParams(window.location.search)
      const tabParam = params.get("lang") || params.get("tab")
      if (tabParam && tabParam !== "primary" && tabParam !== primaryLanguage) {
        if (translations.some((t) => t.locale === tabParam)) {
          activeTab = tabParam
        }
      }
    }
    if (mode !== "create") return
    if (memoSource?.id) {
      void runLilyDraftFromNote(memoSource.id)
      return () => {
        lilyAbortController?.abort()
      }
    }
    const focusId = usesExternalUrl ? "external_url" : "title"
    document.getElementById(focusId)?.focus()
  })

  function setType(next: ContentType) {
    if (next === type) return
    type = next
  }

  async function loadPosseStatus() {
    try {
      const res = await fetch("/api/dash/posse/status.json", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        dryRun?: boolean
        channels?: PosseChannelStatus[]
      }
      if (!res.ok || data.ok === false || !Array.isArray(data.channels)) return
      posseDryRun = !!data.dryRun
      posseChannels = data.channels
    } catch {
      // Status badges stay hidden if the check fails.
    }
  }

  function summarizePosseVerify(results: PosseVerifyResult[]): string {
    const shortLabel: Record<string, string> = {
      x: "X",
      facebook: "Facebook",
      zalo: "Zalo",
      linkedin: "LinkedIn",
    }
    return results
      .map((result) => {
        const label = shortLabel[result.channel] ?? result.channel
        if (result.skipped || /not configured/i.test(result.message)) {
          return `${label} not configured`
        }
        return result.ok ? `${label} ok` : `${label} failed`
      })
      .join(" · ")
  }

  async function onTestPosseCredentials() {
    if (saving || posseVerifying) return
    posseVerifying = true
    try {
      await toastAction(
        (async () => {
          const res = await fetch("/api/dash/posse/verify.json", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ channel: "all", mode: "check" }),
          })
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            error?: string
            results?: PosseVerifyResult[]
          }
          if (!res.ok || data.ok === false) {
            throw new Error(
              typeof data.error === "string" ? data.error : "Credential check failed.",
            )
          }
          const summary = summarizePosseVerify(data.results ?? [])
          return { message: summary || "Credential check complete." }
        })(),
        { loading: "Testing credentials…" },
      )
    } catch {
      // toast.promise already surfaced the error
    } finally {
      posseVerifying = false
    }
  }

  function hostnameTitle(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, "")
    } catch {
      return ""
    }
  }

  function looksLikeHttpUrl(value: string): boolean {
    try {
      const u = new URL(value)
      return u.protocol === "http:" || u.protocol === "https:"
    } catch {
      return false
    }
  }

  function onTitleInput() {
    if (mode !== "create") return
    const slugSource =
      type === "quote" ? getQuoteExcerpt(body, 60, 1) || title : title
    document.dispatchEvent(new CustomEvent("slug-title-change", { detail: slugSource }))
  }

  $effect(() => {
    if (mode !== "create" || type !== "quote") return
    const slugSource = getQuoteExcerpt(body, 60, 1) || title
    document.dispatchEvent(new CustomEvent("slug-title-change", { detail: slugSource }))
  })

  function onUrlBlur() {
    if (type !== "link") return
    if (title.trim()) return
    const host = hostnameTitle(externalUrl.trim())
    if (host) {
      title = host
      onTitleInput()
    }
  }

  async function onLoadUrl() {
    const url = externalUrl.trim()
    if (!looksLikeHttpUrl(url) || saving || loadingUrl) return

    loadingUrl = true
    try {
      const res = await fetch("/api/dash/unfurl", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ url }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        error?: string
        message?: string
        title?: string
        description?: string
        imageAsset?: {
          id: string
          url: string
          thumbnailUrl?: string | null
          previewUrl?: string
          filename?: string
          width?: number | null
          height?: number | null
        }
      }

      if (!res.ok || data.ok === false) {
        toast.error(
          typeof data.error === "string"
            ? data.error
            : typeof data.message === "string"
              ? data.message
              : "Could not load URL metadata.",
        )
        return
      }

      let filled = false

      if (!title.trim() && data.title?.trim()) {
        title = data.title.trim()
        onTitleInput()
        filled = true
      }

      if (!summary.trim() && data.description?.trim()) {
        summary = data.description.trim()
        filled = true
      }

      if (!cover && data.imageAsset?.id && data.imageAsset.url) {
        const asset = data.imageAsset
        cover = {
          id: asset.id,
          filename: asset.filename || "cover",
          cdnUrl: asset.url,
          thumbnailUrl: asset.thumbnailUrl ?? null,
          previewUrl: asset.previewUrl || asset.thumbnailUrl || asset.url,
          width: asset.width ?? null,
          height: asset.height ?? null,
        }
        filled = true
      }

      toast.success(filled ? "Loaded metadata from URL." : "Nothing new to fill from URL.")
    } catch {
      toast.error("Could not load URL metadata.")
    } finally {
      loadingUrl = false
    }
  }

  function validateBeforeSubmit(): string | null {
    if (status === "protected" && !hasPassword && !password.trim()) {
      return "Password is required for protected posts."
    }

    if (status === "scheduled") {
      if (!scheduledLocal.trim()) {
        return "Please select a publish date and time."
      }
      const parsed = new Date(scheduledLocal)
      if (Number.isNaN(parsed.getTime())) {
        return "Enter a valid publish date and time."
      }
      if (parsed.getTime() <= Date.now()) {
        return "Scheduled publish time must be in the future."
      }
    }

    if (usesExternalUrl) {
      const url = externalUrl.trim()
      if (!url) {
        return type === "video" ? "Video URL is required." : "URL is required for links."
      }
      if (!looksLikeHttpUrl(url)) {
        return "Enter a valid http(s) URL."
      }
    }

    if (summaryRequired && !summary.trim()) {
      return "Summary is required."
    }

    if (usesGallery && mediaItems.length === 0) {
      galleryEmptyHint = true
      return "Add at least one image to the gallery."
    }

    if (meta.requiresBody && !body.trim()) {
      if (type === "quote") return "Quote text is required."
      if (type === "code") return "Code / notes are required."
      return "Article body is required."
    }

    if (!title.trim()) {
      if (type === "link" && externalUrl.trim()) {
        // Server will autofill from hostname; allow submit.
      } else if (type === "quote") {
        // Server defaults attribution.
      } else {
        return "Title is required."
      }
    }

    // Validate translations: if translation has any content, title is required,
    // and translation locale cannot match primaryLanguage.
    for (const tr of translations) {
      if (tr.locale === primaryLanguage) {
        return `Translation locale "${tr.locale.toUpperCase()}" cannot be the same as the primary language.`
      }
      const hasContent = Boolean(
        tr.title.trim() ||
          tr.body.trim() ||
          tr.summary?.trim() ||
          tr.seoTitle?.trim() ||
          tr.seoDescription?.trim(),
      )
      if (hasContent && type === "quote" && !tr.body.trim()) {
        return `Quote content is required for the ${tr.locale.toUpperCase()} translation.`
      }
      if (hasContent && type !== "quote" && !tr.title.trim()) {
        return `Title is required for the ${tr.locale.toUpperCase()} translation.`
      }
    }

    return null
  }

  function loadingMessage(actionValue: string): string {
    if (status === "public") return "Publishing…"
    if (status === "scheduled") return "Scheduling…"
    if (status === "draft") return "Saving draft…"
    return "Saving…"
  }

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()

    const error = validateBeforeSubmit()
    if (error) {
      toast.error(error)
      return
    }

    const form = event.currentTarget
    if (!(form instanceof HTMLFormElement)) return

    const formData = new FormData(form)
    const submitter = event.submitter
    if (submitter instanceof HTMLButtonElement && submitter.name) {
      formData.set(submitter.name, submitter.value)
    }

    // Explicitly sync all primary fields and metadata into formData so they are never lost
    // when switching tabs (since inactive tab DOM inputs are unmounted).
    formData.set("title", title)
    formData.set("body", body)
    formData.set("summary", summary)
    formData.set("external_url", externalUrl)
    formData.set("seo_title", seoTitle)
    formData.set("seo_description", seoDescription)
    formData.set("primary_language", primaryLanguage)
    formData.set("allowed_languages", JSON.stringify(effectiveAllowed))
    formData.set("language_fallbacks", JSON.stringify(languageFallbacks))
    formData.set("translations_json", JSON.stringify(translations))
    formData.set("scheduled_at", scheduledUtcIso)

    if (usesGallery) {
      formData.delete("media_ids")
      for (const item of mediaItems) {
        formData.append("media_ids", item.id)
      }
    }

    const actionValue =
      submitter instanceof HTMLButtonElement && submitter.name === "action"
        ? submitter.value
        : "save"

    saving = true
    try {
      const data = await toastAction(
        (async () => {
          const res = await fetch(action, {
            method: "POST",
            body: formData,
            headers: { Accept: "application/json" },
            credentials: "same-origin",
          })
          const payload = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            message?: string
            redirectTo?: string
            id?: string
            slugConflict?: SlugConflict
          }
          if (payload.slugConflict) {
            liveSlugConflict = payload.slugConflict
          }
          if (!res.ok || payload.ok === false) {
            throw new Error(payload.message || "Something went wrong.")
          }
          return payload as { ok: true; message: string; redirectTo?: string; id?: string }
        })(),
        { loading: loadingMessage(actionValue) },
      )

      if (data.redirectTo) {
        // Let the success toast paint before full navigation.
        await new Promise((resolve) => setTimeout(resolve, 500))
        window.location.assign(data.redirectTo)
      }
    } catch {
      // toast.promise already surfaced the error
    } finally {
      saving = false
    }
  }
</script>

<svelte:window onmessage={handleWindowMediaPick} />

<form method="post" {action} class="composer" onsubmit={onSubmit} bind:this={composerEl}>
  <input type="hidden" name="type" value={type} />
  <input type="hidden" name="primary_language" value={primaryLanguage} />
  <input type="hidden" name="allowed_languages" value={JSON.stringify(effectiveAllowed)} />
  <input type="hidden" name="language_fallbacks" value={JSON.stringify(languageFallbacks)} />
  <input type="hidden" name="translations_json" value={JSON.stringify(translations)} />
  <input type="hidden" name="seo_title" value={seoTitle} />
  <input type="hidden" name="seo_description" value={seoDescription} />
  <input type="hidden" name="scheduled_at" value={scheduledUtcIso} />

  {#snippet summaryField()}
    <div class="form-row">
      <label for="summary">{summaryRequired ? "Summary *" : "Summary (optional)"}</label>
      <input
        type="text"
        id="summary"
        name="summary"
        bind:value={summary}
        placeholder="Short description…"
        required={summaryRequired}
      />
    </div>
  {/snippet}

  <div class="composer__grid">
    <div class="composer__main">
      {#if mode === "edit" && (backHref || viewUrl || deleteAction)}
        <div class="composer__edit-bar row-actions">
          <div class="row-actions">
            {#if backHref}
              <a href={backHref} class="btn" data-variant="ghost" data-size="sm">← Posts</a>
            {/if}
            {#if statusBadge}
              <span class={["badge", statusBadgeClass]}>{statusBadge}</span>
            {/if}
          </div>
          <div class="row-actions">
            {#if viewUrl}
              <a href={viewUrl} class="btn" data-variant="ghost" data-size="sm" target="_blank" rel="noopener noreferrer">
                {isPublic ? "View ↗" : "Preview ↗"}
              </a>
            {/if}
            {#if deleteAction}
              <button
                type="submit"
                form={deleteFormId}
                data-variant="danger"
                data-size="sm"
                onclick={(e) => {
                  if (!confirm("Delete this post permanently?")) e.preventDefault()
                }}
              >
                🗑 Delete
              </button>
            {/if}
          </div>
        </div>
      {/if}

      {#if previewUrl}
        <div class="composer__preview-bar row-actions">
          <span class="composer__preview-label">Shareable Preview:</span>
          <input
            type="text"
            readonly
            value={previewUrl}
            onclick={(e) => e.currentTarget.select()}
            class="composer__preview-input"
          />
          <a href={previewUrl} target="_blank" rel="noopener noreferrer" class="btn" data-variant="secondary" data-size="sm">
            🔗 Open Preview
          </a>
        </div>
      {/if}

      {#if lilyDraftState !== "idle"}
        <div class="composer__lily-bar" data-state={lilyDraftState}>
          <div class="composer__lily-content">
            {#if lilyDraftState === "loading"}
              <span class="composer__lily-spinner" aria-hidden="true"></span>
              <span>
                <strong>🌸 Lily is drafting your article…</strong>
                <span class="meta">
                  {#if lilyDraftStage === "researching"}
                    Fetching linked pages, extracting context &amp; media…
                  {:else if lilyDraftStage === "generating"}
                    Writing title, summary, SEO metadata &amp; article body with AI…
                  {:else}
                    Reading note, fetching linked pages &amp; media, and generating title, summary &amp; content.
                  {/if}
                </span>
              </span>
            {:else if lilyDraftState === "ready"}
              <span>
                <strong>🌸 Lily drafted this article from your note.</strong>
                {#if lilyDraftSummary}
                  <span class="meta">{lilyDraftSummary}</span>
                {/if}
              </span>
            {:else if lilyDraftState === "pending_apply"}
              <span>
                <strong>🌸 Lily's draft is ready</strong>
                <span class="meta">You edited the fields while Lily was working. {lilyDraftSummary}</span>
              </span>
            {:else if lilyDraftState === "error"}
              <span>
                <strong>⚠️ Lily couldn't auto-draft:</strong>
                <span class="meta">{lilyDraftError}</span>
              </span>
            {/if}
          </div>
          <div class="composer__lily-actions">
            {#if lilyDraftState === "loading"}
              <button type="button" class="btn" data-variant="ghost" data-size="sm" onclick={cancelLilyDraft}>
                Cancel
              </button>
            {:else if lilyDraftState === "pending_apply"}
              <button type="button" class="btn" data-variant="primary" data-size="sm" onclick={applyLilyPendingDraft}>
                Apply Lily's Draft
              </button>
              <button type="button" class="btn" data-variant="ghost" data-size="sm" onclick={() => (lilyDraftState = "idle")}>
                Dismiss
              </button>
            {:else if lilyDraftState === "ready" || lilyDraftState === "error"}
              {#if memoSource?.id}
                <button
                  type="button"
                  class="btn"
                  data-variant="secondary"
                  data-size="sm"
                  onclick={() => memoSource && runLilyDraftFromNote(memoSource.id, true)}
                >
                  ↻ {lilyDraftState === "error" ? "Retry" : "Re-draft"}
                </button>
              {/if}
              <button type="button" class="btn" data-variant="ghost" data-size="sm" onclick={() => (lilyDraftState = "idle")}>
                Dismiss
              </button>
            {/if}
          </div>
        </div>
      {/if}

      <div class="composer__type">
        <div class="composer__type-chips" role="group" aria-label="Content type">
          {#each CONTENT_TYPE_META as ct (ct.value)}
            <button
              type="button"
              class={["composer__type-chip", type === ct.value && "composer__type-chip--active"]}
              aria-pressed={type === ct.value}
              title={ct.blurb}
              disabled={saving}
              onclick={() => setType(ct.value)}
            >
              <span aria-hidden="true">{ct.icon}</span>
              <span>{ct.label}</span>
            </button>
          {/each}
        </div>
        <p class="composer__type-hint meta">{meta.outcome}</p>
      </div>

      <!-- Translation / Language Tabs -->
      <div class="composer__trans-bar">
        <div class="trans-tabs-list" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "primary"}
            class={["trans-tab-btn", activeTab === "primary" && "trans-tab-btn--active"]}
            onclick={() => selectTab("primary")}
          >
            <span class="tab-flag">{localeFlag(primaryLanguage as Locale) || "🌐"}</span>
            <span class="tab-name">{localeLabel(primaryLanguage as Locale) || primaryLanguage.toUpperCase()} (Primary)</span>
          </button>

          {#each translations as tr (tr.locale)}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === tr.locale}
              class={["trans-tab-btn", activeTab === tr.locale && "trans-tab-btn--active"]}
              onclick={() => selectTab(tr.locale)}
            >
              <span class="tab-flag">{localeFlag(tr.locale as Locale) || "🌐"}</span>
              <span class="tab-name">{localeLabel(tr.locale as Locale) || tr.locale.toUpperCase()}</span>
              {#if tr.title}
                <span class="tab-dot" title="Has content"></span>
              {/if}
            </button>
          {/each}

          <div class="trans-add-dropdown">
            <select
              class="trans-add-select"
              value=""
              onchange={(e) => {
                const val = e.currentTarget.value
                if (val === "custom") {
                  const custom = prompt("Enter language code (e.g. ja, ko, fr, de):")?.trim().toLowerCase()
                  if (custom && /^[a-z]{2,5}$/.test(custom)) {
                    if (custom === primaryLanguage) {
                      selectTab("primary")
                    } else {
                      addTranslation(custom)
                    }
                  }
                } else if (val) {
                  addTranslation(val)
                }
                e.currentTarget.value = ""
              }}
            >
              <option value="" disabled selected>+ Add Translation…</option>
              {#each LOCALES as loc}
                {#if loc !== primaryLanguage && !translations.some((t) => t.locale === loc)}
                  <option value={loc}>{localeFlag(loc)} {localeLabel(loc)} ({loc})</option>
                {/if}
              {/each}
              <option value="custom">Other language…</option>
            </select>
          </div>
        </div>

        <div class="trans-bar-actions">
          {#if activeTab === "primary"}
            <button
              type="button"
              class="btn"
              data-variant="ghost"
              data-size="sm"
              onclick={() => (showAiDraftModal = true)}
              title="Use AI to generate draft title, summary, content, and tags"
            >
              ✨ AI Draft
            </button>
            <button
              type="button"
              class="btn"
              data-variant="secondary"
              data-size="sm"
              onclick={() => (showAiImproveModal = true)}
              disabled={!body.trim() && !title.trim() && !externalUrl.trim()}
              title="Fetch links/media, turn rough notes or URLs into a complete article, and auto-fill SEO & cover"
            >
              🪄 AI Improve
            </button>
          {:else}
            <button
              type="button"
              class="btn"
              data-variant="secondary"
              data-size="sm"
              disabled={aiTranslating}
              onclick={() => onAiTranslate(activeTab)}
              title="Translate title, summary, and body from primary language using AI"
            >
              {aiTranslating ? "Translating…" : "🌐 AI Translate"}
            </button>
            <button
              type="button"
              class="btn"
              data-variant="ghost"
              data-size="sm"
              onclick={() => removeTranslation(activeTab)}
              title="Remove this translation"
            >
              🗑 Remove
            </button>
          {/if}
        </div>
      </div>

      {#if activeTab === "primary"}
        {#if usesExternalUrl}
          <div class="form-row">
            <label for="external_url">{urlLabel} *</label>
            <div class="composer__url-row">
              <input
                type="url"
                id="external_url"
                name="external_url"
                bind:value={externalUrl}
                placeholder="https://..."
                required
                onblur={onUrlBlur}
              />
              <button
                type="button"
                data-variant="secondary"
                disabled={saving || loadingUrl || !canLoadUrl}
                onclick={onLoadUrl}
              >
                {loadingUrl ? "Loading…" : "Load"}
              </button>
            </div>
          </div>
        {/if}

        {#if type === "quote"}
          <div class="form-row" bind:this={primaryEditorHost}>
            <div style="display:flex; justify-content:flex-end; margin-bottom:6px;">
              <button
                type="button"
                class="btn"
                data-variant="secondary"
                data-size="sm"
                onclick={() => openKnowledgePicker("primary")}
                title="Insert a stable ID link to another note or article"
              >
                🔗 Link note / article
              </button>
            </div>
            <MarkdownEditor
              bind:this={primaryEditor}
              bind:value={body}
              name="body"
              label={meta.bodyLabel}
              placeholder={meta.bodyPlaceholder}
              minHeight="160px"
              required={bodyRequired}
              features={FULL_EDITOR_FEATURES}
              adapter={editorAttachmentAdapter}
              render={primaryPreviewRenderer}
              sanitize={fullEditorSanitizer}
              embedProviders={SITE_EMBED_PROVIDERS}
              onNotice={notifyEditorNotice}
            />
            <KnowledgeRefEditorOverlay
              container={primaryEditorHost}
              value={body}
              locale={primaryLanguage}
              onChange={(next) => (body = next)}
              onRequestReplace={(ref) => openKnowledgePicker("primary", ref, "body")}
              onNotice={notifyEditorNotice}
            />
          </div>

          <div class="form-row">
            <label for="title">{titleLabel} (optional)</label>
            <input
              type="text"
              id="title"
              name="title"
              bind:value={title}
              oninput={onTitleInput}
              placeholder="Author or speaker…"
            />
          </div>

          <div class="form-row" bind:this={primarySummaryEditorHost}>
            <MarkdownEditor
              bind:value={summary}
              name="summary"
              label="Quote description (optional, Markdown)"
              placeholder="Context, source/book, or your commentary in Markdown…"
              minHeight="150px"
              required={false}
              features={FULL_EDITOR_FEATURES}
              adapter={editorAttachmentAdapter}
              render={primaryPreviewRenderer}
              sanitize={fullEditorSanitizer}
              embedProviders={SITE_EMBED_PROVIDERS}
              onNotice={notifyEditorNotice}
            />
            <KnowledgeRefEditorOverlay
              container={primarySummaryEditorHost}
              value={summary}
              locale={primaryLanguage}
              onChange={(next) => (summary = next)}
              onRequestReplace={(ref) => openKnowledgePicker("primary", ref, "summary")}
              onNotice={notifyEditorNotice}
            />
          </div>
        {:else}
          <div class="form-row">
            <label for="title">{titleLabel}{type === "link" ? "" : " *"}</label>
            <input
              type="text"
              id="title"
              name="title"
              bind:value={title}
              oninput={onTitleInput}
              placeholder="Post title…"
              required={type !== "link"}
            />
          </div>

          {#if showSummary}
            {@render summaryField()}
          {/if}

          {#if usesGallery}
            <div class="form-row">
              <ImageGalleryField
                bind:items={mediaItems}
                forceEmptyHint={galleryEmptyHint && mediaItems.length === 0}
              />
            </div>
          {/if}

          <div class="form-row" bind:this={primaryEditorHost}>
            <div style="display:flex; justify-content:flex-end; margin-bottom:6px;">
              <button
                type="button"
                class="btn"
                data-variant="secondary"
                data-size="sm"
                onclick={() => openKnowledgePicker("primary")}
                title="Insert a stable ID link to another note or article"
              >
                🔗 Link note / article
              </button>
            </div>
            <MarkdownEditor
              bind:this={primaryEditor}
              bind:value={body}
              name="body"
              label={meta.bodyLabel}
              placeholder={meta.bodyPlaceholder}
              minHeight={bodyMinHeight}
              required={bodyRequired}
              features={FULL_EDITOR_FEATURES}
              adapter={editorAttachmentAdapter}
              render={primaryPreviewRenderer}
              sanitize={fullEditorSanitizer}
              embedProviders={SITE_EMBED_PROVIDERS}
              onNotice={notifyEditorNotice}
            />
            <KnowledgeRefEditorOverlay
              container={primaryEditorHost}
              value={body}
              locale={primaryLanguage}
              onChange={(next) => (body = next)}
              onRequestReplace={(ref) => openKnowledgePicker("primary", ref, "body")}
              onNotice={notifyEditorNotice}
            />
          </div>
        {/if}

        <details class="trans-seo-card">
          <summary class="trans-seo-heading">🔍 SEO Metadata ({primaryLanguage.toUpperCase()})</summary>
          <div class="trans-seo-body">
            <div class="form-row">
              <label for="primary_seo_title">SEO Title</label>
              <input
                type="text"
                id="primary_seo_title"
                bind:value={seoTitle}
                placeholder="Custom meta title for search engines (defaults to Post title)…"
              />
            </div>
            <div class="form-row">
              <label for="primary_seo_desc">SEO Description</label>
              <textarea
                id="primary_seo_desc"
                bind:value={seoDescription}
                rows="2"
                placeholder="Custom meta description snippet (defaults to Summary or body excerpt)…"
              ></textarea>
            </div>
          </div>
        </details>
      {:else}
        {#each translations as tr (tr.locale)}
          {#if tr.locale === activeTab}
            {#if type === "quote"}
              <div class="form-row" bind:this={translationEditorHosts[tr.locale]}>
                <div style="display:flex; justify-content:flex-end; margin-bottom:6px;">
                  <button
                    type="button"
                    class="btn"
                    data-variant="secondary"
                    data-size="sm"
                    onclick={() => openKnowledgePicker(tr.locale)}
                    title="Insert a stable ID link to another note or article"
                  >
                    🔗 Link note / article
                  </button>
                </div>
                <MarkdownEditor
                  bind:this={translationEditors[tr.locale]}
                  bind:value={tr.body}
                  name={`trans_body_${tr.locale}`}
                  label={`Quote content (${tr.locale.toUpperCase()}) *`}
                  placeholder={`Quoted text in ${tr.locale.toUpperCase()}…`}
                  minHeight="160px"
                  features={FULL_EDITOR_FEATURES}
                  adapter={editorAttachmentAdapter}
                  render={translationPreviewRenderer}
                  sanitize={fullEditorSanitizer}
                  embedProviders={SITE_EMBED_PROVIDERS}
                  onNotice={notifyEditorNotice}
                />
                <KnowledgeRefEditorOverlay
                  container={translationEditorHosts[tr.locale] ?? null}
                  value={tr.body}
                  locale={tr.locale}
                  onChange={(next) => (tr.body = next)}
                  onRequestReplace={(ref) => openKnowledgePicker(tr.locale, ref, "body")}
                  onNotice={notifyEditorNotice}
                />
              </div>

              <div class="form-row">
                <label for={`trans_title_${tr.locale}`}>Quote author ({tr.locale.toUpperCase()})</label>
                <input
                  type="text"
                  id={`trans_title_${tr.locale}`}
                  bind:value={tr.title}
                  placeholder={`Author in ${tr.locale.toUpperCase()} (optional)…`}
                />
              </div>

              <div class="form-row" bind:this={translationSummaryEditorHosts[tr.locale]}>
                <MarkdownEditor
                  bind:value={tr.summary}
                  name={`trans_summary_${tr.locale}`}
                  label={`Quote description (${tr.locale.toUpperCase()}, Markdown)`}
                  placeholder={`Context or commentary in ${tr.locale.toUpperCase()}…`}
                  minHeight="140px"
                  features={FULL_EDITOR_FEATURES}
                  adapter={editorAttachmentAdapter}
                  render={translationPreviewRenderer}
                  sanitize={fullEditorSanitizer}
                  embedProviders={SITE_EMBED_PROVIDERS}
                  onNotice={notifyEditorNotice}
                />
                <KnowledgeRefEditorOverlay
                  container={translationSummaryEditorHosts[tr.locale] ?? null}
                  value={tr.summary}
                  locale={tr.locale}
                  onChange={(next) => (tr.summary = next)}
                  onRequestReplace={(ref) => openKnowledgePicker(tr.locale, ref, "summary")}
                  onNotice={notifyEditorNotice}
                />
              </div>
            {:else}
              <div class="form-row">
                <label for={`trans_title_${tr.locale}`}>Title ({tr.locale.toUpperCase()}) *</label>
                <input
                  type="text"
                  id={`trans_title_${tr.locale}`}
                  bind:value={tr.title}
                  placeholder={`Title in ${tr.locale.toUpperCase()}…`}
                />
              </div>

              <div class="form-row">
                <label for={`trans_summary_${tr.locale}`}>Summary ({tr.locale.toUpperCase()})</label>
                <input
                  type="text"
                  id={`trans_summary_${tr.locale}`}
                  bind:value={tr.summary}
                  placeholder={`Short description in ${tr.locale.toUpperCase()}…`}
                />
              </div>

              <div class="form-row" bind:this={translationEditorHosts[tr.locale]}>
                <div style="display:flex; justify-content:flex-end; margin-bottom:6px;">
                  <button
                    type="button"
                    class="btn"
                    data-variant="secondary"
                    data-size="sm"
                    onclick={() => openKnowledgePicker(tr.locale)}
                    title="Insert a stable ID link to another note or article"
                  >
                    🔗 Link note / article
                  </button>
                </div>
                <MarkdownEditor
                  bind:this={translationEditors[tr.locale]}
                  bind:value={tr.body}
                  name={`trans_body_${tr.locale}`}
                  label={`Content (${tr.locale.toUpperCase()})`}
                  placeholder={`Markdown content in ${tr.locale.toUpperCase()}…`}
                  minHeight={bodyMinHeight}
                  features={FULL_EDITOR_FEATURES}
                  adapter={editorAttachmentAdapter}
                  render={translationPreviewRenderer}
                  sanitize={fullEditorSanitizer}
                  embedProviders={SITE_EMBED_PROVIDERS}
                  onNotice={notifyEditorNotice}
                />
                <KnowledgeRefEditorOverlay
                  container={translationEditorHosts[tr.locale] ?? null}
                  value={tr.body}
                  locale={tr.locale}
                  onChange={(next) => (tr.body = next)}
                  onRequestReplace={(ref) => openKnowledgePicker(tr.locale, ref, "body")}
                  onNotice={notifyEditorNotice}
                />
              </div>
            {/if}

            <details class="trans-seo-card">
              <summary class="trans-seo-heading">🔍 SEO Metadata ({tr.locale.toUpperCase()})</summary>
              <div class="trans-seo-body">
                <div class="form-row">
                  <label for={`trans_seo_title_${tr.locale}`}>SEO Title</label>
                  <input
                    type="text"
                    id={`trans_seo_title_${tr.locale}`}
                    bind:value={tr.seoTitle}
                    placeholder="Custom meta title for search engines…"
                  />
                </div>
                <div class="form-row">
                  <label for={`trans_seo_desc_${tr.locale}`}>SEO Description</label>
                  <textarea
                    id={`trans_seo_desc_${tr.locale}`}
                    bind:value={tr.seoDescription}
                    rows="2"
                    placeholder="Meta description snippet…"
                  ></textarea>
                </div>
              </div>
            </details>
          {/if}
        {/each}
      {/if}
    </div>

    <aside class="composer__meta" aria-label="Post settings" bind:this={rightSidebarEl}>
      <div
        class="composer__meta-resizer"
        data-resizing={rightResizing ? "true" : undefined}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize post settings sidebar"
        aria-valuemin={RIGHT_SIDEBAR_MIN}
        aria-valuemax={RIGHT_SIDEBAR_MAX}
        aria-valuenow={rightSidebarWidth}
        tabindex="0"
        title="Drag to resize sidebar (double-click to reset)"
        onpointerdown={onRightResizerPointerDown}
        onpointermove={onRightResizerPointerMove}
        onpointerup={stopRightResize}
        onpointercancel={stopRightResize}
        ondblclick={() => applyRightSidebarWidth(RIGHT_SIDEBAR_DEFAULT, true)}
        onkeydown={onRightResizerKeyDown}
      ></div>
      <div class="composer__meta-body">
        <div class="form-row">
        <CoverImageField bind:item={cover} />
      </div>

      <div class="form-row">
        <div class="composer__sidebar-label" id="visibility-heading">Visibility</div>
        <input type="hidden" name="status" value={status} />
        <div class="composer__status-group" role="radiogroup" aria-labelledby="visibility-heading">
          <button
            type="button"
            class="composer__status-option"
            data-active={status === "public" ? "true" : undefined}
            onclick={() => (status = "public")}
          >
            <span class="status-option__radio" data-checked={status === "public" ? "true" : undefined}></span>
            <span class="status-option__content">
              <span class="status-option__title">🌐 Public</span>
              <span class="status-option__desc">Visible in feeds & search</span>
            </span>
          </button>

          <button
            type="button"
            class="composer__status-option"
            data-active={status === "unlisted" ? "true" : undefined}
            onclick={() => (status = "unlisted")}
          >
            <span class="status-option__radio" data-checked={status === "unlisted" ? "true" : undefined}></span>
            <span class="status-option__content">
              <span class="status-option__title">🔗 Unlisted</span>
              <span class="status-option__desc">Only via direct link</span>
            </span>
          </button>

          <div
            class="composer__status-option composer__status-option--protected"
            data-active={status === "protected" ? "true" : undefined}
          >
            <button
              type="button"
              class="composer__status-option-btn"
              onclick={() => (status = "protected")}
            >
              <span class="status-option__radio" data-checked={status === "protected" ? "true" : undefined}></span>
              <span class="status-option__content">
                <span class="status-option__title">🔒 Protected</span>
                <span class="status-option__desc">Password required to view</span>
              </span>
            </button>

            {#if status === "protected"}
              <div class="status-option__password-box">
                <label for="post-password" class="status-option__password-label">
                  {hasPassword ? "Password (already set)" : "Password *"}
                </label>
                <input
                  type="password"
                  id="post-password"
                  name="password"
                  bind:value={password}
                  placeholder={hasPassword ? "Leave blank to keep password" : "Enter password for post…"}
                  autocomplete="new-password"
                  required={!hasPassword}
                  class="status-option__password-input"
                />
                {#if hasPassword}
                  <span class="meta" style="font-size:0.7rem;">Password set. Enter new one only to change.</span>
                {/if}
              </div>
            {/if}
          </div>

          <div
            class="composer__status-option composer__status-option--protected"
            data-active={status === "scheduled" ? "true" : undefined}
          >
            <button
              type="button"
              class="composer__status-option-btn"
              onclick={selectScheduledStatus}
            >
              <span class="status-option__radio" data-checked={status === "scheduled" ? "true" : undefined}></span>
              <span class="status-option__content">
                <span class="status-option__title">🗓️ Scheduled</span>
                <span class="status-option__desc">Publish automatically at a date & time</span>
              </span>
            </button>

            {#if status === "scheduled"}
              <div class="status-option__password-box status-option__schedule-box">
                <label for="post-scheduled-at" class="status-option__password-label">
                  Publish date & time *
                </label>
                <input
                  type="datetime-local"
                  id="post-scheduled-at"
                  bind:value={scheduledLocal}
                  required
                  class="status-option__password-input"
                />
                <div class="schedule-presets" role="group" aria-label="Quick schedule presets">
                  <button
                    type="button"
                    class="schedule-preset-btn"
                    onclick={() => applySchedulePreset("1h")}
                  >
                    +1 hour
                  </button>
                  <button
                    type="button"
                    class="schedule-preset-btn"
                    onclick={() => applySchedulePreset("tomorrow")}
                  >
                    Tomorrow 09:00
                  </button>
                  <button
                    type="button"
                    class="schedule-preset-btn"
                    onclick={() => applySchedulePreset("7d")}
                  >
                    +7 days
                  </button>
                </div>
                {#if scheduledPreview}
                  <span class="meta schedule-hint">
                    Publishes {scheduledPreview}{localTimeZone ? ` (${localTimeZone})` : ""}
                  </span>
                {/if}
              </div>
            {/if}
          </div>

          <button
            type="button"
            class="composer__status-option"
            data-active={status === "draft" ? "true" : undefined}
            onclick={() => (status = "draft")}
          >
            <span class="status-option__radio" data-checked={status === "draft" ? "true" : undefined}></span>
            <span class="status-option__content">
              <span class="status-option__title">📝 Draft</span>
              <span class="status-option__desc">Only you (previewable)</span>
            </span>
          </button>
        </div>
      </div>

      <div class="form-row">
        <div class="composer__sidebar-label">Language & Fallbacks</div>
        <div class="composer__lang-card">
          <label for="primary_lang_select" class="sidebar-sublabel">Primary Language</label>
          <select id="primary_lang_select" bind:value={primaryLanguage} class="lang-select">
            {#each LOCALES as loc}
              <option value={loc}>{localeFlag(loc)} {localeLabel(loc)} ({loc})</option>
            {/each}
          </select>

          <!-- Covered (Native) Languages -->
          <span class="sidebar-sublabel" style="margin-top: var(--spacing-sm); display: block;">Native Content</span>
          <div class="lang-status-list">
            {#each contentLocales as loc}
              <div class="lang-status-row lang-status-row--covered">
                <span class="lang-status-title">
                  <span class="lang-flag">{localeFlag(loc as Locale) || "🌐"}</span>
                  <span>{localeLabel(loc as Locale) || loc.toUpperCase()}</span>
                </span>
                <span class="lang-badge lang-badge--covered">
                  {loc === primaryLanguage ? "Primary" : "Native"}
                </span>
              </div>
            {/each}
          </div>

          <!-- Missing Translations & Fallback Setup -->
          {#if allLocalesCovered}
            <div class="lang-all-covered-box">
              <span aria-hidden="true">✨</span>
              <span>All website languages have native content. No fallbacks needed.</span>
            </div>
          {:else}
            <span class="sidebar-sublabel" style="margin-top: var(--spacing-sm); display: block;">Missing Translations</span>
            <div class="lang-missing-list">
              {#each missingLocales as loc}
                {@const isAllowed = allowedLanguages.includes(loc)}
                <div class="lang-missing-item" data-allowed={isAllowed ? "true" : "false"}>
                  <div class="lang-missing-header">
                    <label class="lang-missing-toggle">
                      <input
                        type="checkbox"
                        checked={isAllowed}
                        onchange={() => toggleMissingLangAllowed(loc)}
                      />
                      <span class="lang-status-title">
                        <span class="lang-flag">{localeFlag(loc as Locale) || "🌐"}</span>
                        <span>{localeLabel(loc as Locale) || loc.toUpperCase()}</span>
                      </span>
                    </label>
                    {#if !isAllowed}
                      <span class="lang-badge lang-badge--hidden">Hidden</span>
                    {/if}
                  </div>

                  {#if isAllowed}
                    <div class="lang-fallback-row">
                      <span class="lang-fallback-label">Fallback:</span>
                      <select
                        class="lang-fallback-select"
                        value={getEffectiveFallback(loc)}
                        onchange={(e) => onFallbackChange(loc, e.currentTarget.value)}
                      >
                        {#each contentLocales as cloc}
                          <option value={cloc}>
                            {localeFlag(cloc as Locale)} {localeLabel(cloc as Locale)} {cloc === primaryLanguage ? "(Primary)" : ""}
                          </option>
                        {/each}
                      </select>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <div class="form-row">
        <SlugField
          initialSlug={initialSlug}
          {originalSlug}
          {excludeId}
          title={mode === "create" ? title : undefined}
          initialConflict={liveSlugConflict}
          {aliases}
          autoFromTitle={mode === "create"}
        />
      </div>

      <div class="form-row">
        <label for="tags">Tags (comma-separated)</label>
        <input
          type="text"
          id="tags"
          name="tags"
          bind:value={tags}
          placeholder="astro, vietnam, life…"
          list="tag-suggestions"
        />
        <datalist id="tag-suggestions">
          {#each tagSuggestions as suggestion (suggestion)}
            <option value={suggestion}></option>
          {/each}
        </datalist>
      </div>

      <div class="form-row">
        <div class="composer__sidebar-label" id="posse-heading">POSSE — Cross-post to</div>
        <div class="posse-checks" role="group" aria-labelledby="posse-heading">
          <label class="check-label">
            <input type="checkbox" name="posse_x" value="1" checked={!!initialPosse.x} />
            <span>𝕏 (Twitter)</span>
            {#if posseConfigured.x != null}
              <span class="posse-status">{posseConfigured.x ? "ready" : "not configured"}</span>
            {/if}
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_facebook" value="1" checked={!!initialPosse.facebook} />
            <span>Facebook</span>
            {#if posseConfigured.facebook != null}
              <span class="posse-status">{posseConfigured.facebook ? "ready" : "not configured"}</span>
            {/if}
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_zalo" value="1" checked={!!initialPosse.zalo} />
            <span>Zalo OA</span>
            {#if posseConfigured.zalo != null}
              <span class="posse-status">{posseConfigured.zalo ? "ready" : "not configured"}</span>
            {/if}
          </label>
          <label class="check-label">
            <input type="checkbox" name="posse_linkedin" value="1" checked={!!initialPosse.linkedin} />
            <span>LinkedIn</span>
            {#if posseConfigured.linkedin != null}
              <span class="posse-status">{posseConfigured.linkedin ? "ready" : "not configured"}</span>
            {/if}
          </label>
        </div>
        {#if status === "scheduled"}
          <p class="posse-dry-run meta">
            Selected channels will cross-post automatically when scheduled time arrives.
          </p>
        {/if}
        {#if posseDryRun}
          <p class="posse-dry-run meta">
            POSSE dry-run is on — posts will not leave this server.
          </p>
        {/if}
        <div class="posse-test">
          <button
            type="button"
            data-variant="secondary"
            data-size="sm"
            disabled={saving || posseVerifying}
            onclick={onTestPosseCredentials}
          >
            {posseVerifying ? "Testing…" : "Test credentials"}
          </button>
        </div>
      </div>
      </div>

      <div class="composer__submit row-actions">
        {#if mode === "create"}
          <button type="submit" name="action" value="save" disabled={saving} style="width:100%;">
            {status === "draft"
              ? "📝 Save Draft"
              : status === "scheduled"
                ? "🗓️ Schedule Post"
                : status === "public"
                  ? "🚀 Save & Publish"
                  : "💾 Save Post"}
          </button>
        {:else}
          <button type="submit" name="action" value="save" disabled={saving} style="width:100%;">
            {status === "scheduled" ? "🗓️ Update Schedule" : "💾 Save Changes"}
          </button>
          {#if initialSlug}
            <a
              href={`/posts/${initialSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              class="btn"
              data-variant="ghost"
              data-size="sm"
              style="width:100%; text-align:center;"
            >
              👁️ Preview Post
            </a>
          {/if}
        {/if}
      </div>
    </aside>
  </div>
</form>

{#if deleteAction}
  <form id={deleteFormId} method="post" action={deleteAction} hidden></form>
{/if}

<KnowledgeRefPickerModal
  open={knowledgePickerOpen}
  excludeId={excludeId || undefined}
  mode={knowledgePickerReplaceRef ? "replace" : "insert"}
  onSelect={(token) => handleInsertKnowledgeRef(token)}
  onClose={() => {
    knowledgePickerOpen = false
    knowledgePickerReplaceRef = null
  }}
/>

<AiDraftModal
  open={showAiDraftModal}
  onclose={() => (showAiDraftModal = false)}
  onapply={onApplyAiDraft}
/>

<AiImproveModal
  open={showAiImproveModal}
  postType={type}
  currentTitle={title}
  currentSummary={summary}
  currentBody={body}
  currentExternalUrl={externalUrl}
  currentSeoTitle={seoTitle}
  currentSeoDescription={seoDescription}
  currentTags={tags}
  hasCover={Boolean(cover)}
  {primaryLanguage}
  onclose={() => (showAiImproveModal = false)}
  onapply={onApplyAiImprove}
/>

<style>
  .composer {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    container: composer / inline-size;
  }

  .composer__edit-bar {
    margin-bottom: var(--spacing-md);
    justify-content: space-between;
  }

  .composer__preview-bar {
    margin-bottom: var(--spacing-md);
    background: var(--color-surface);
    padding: var(--spacing-sm) var(--spacing-md);
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    align-items: center;
  }

  .composer__preview-label {
    font-size: 0.8rem;
    font-weight: 500;
    white-space: nowrap;
  }

  .composer__preview-input {
    flex: 1;
    min-width: 0;
    font-size: 0.8rem;
  }

  .composer__lily-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-md);
    flex-wrap: wrap;
    margin-bottom: var(--spacing-md);
    padding: var(--spacing-sm) var(--spacing-md);
    border-radius: var(--radius-md);
    border: 1px solid color-mix(in srgb, var(--color-tertiary) 35%, var(--color-border));
    background: color-mix(in srgb, var(--color-tertiary) 7%, var(--color-surface));
    font-size: 0.86rem;
  }

  .composer__lily-bar[data-state="error"] {
    border-color: color-mix(in srgb, #ef4444 45%, var(--color-border));
    background: color-mix(in srgb, #ef4444 7%, var(--color-surface));
  }

  .composer__lily-content {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    min-width: 0;
    flex: 1;
  }

  .composer__lily-content > span:last-child {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .composer__lily-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .composer__lily-spinner {
    width: 16px;
    height: 16px;
    border: 2px solid color-mix(in srgb, var(--color-tertiary) 25%, transparent);
    border-top-color: var(--color-tertiary);
    border-radius: 50%;
    animation: lily-spin 0.8s linear infinite;
    flex-shrink: 0;
  }

  @keyframes lily-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .composer__type {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: var(--spacing-sm);
  }

  .composer__type-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .composer__type-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--color-primary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .composer__type-chip:hover {
    border-color: color-mix(in srgb, var(--color-tertiary) 50%, var(--color-border));
  }

  .composer__type-chip--active {
    border-color: var(--color-tertiary);
    background: color-mix(in srgb, var(--color-tertiary) 14%, var(--color-surface));
  }

  .composer__type-hint {
    margin: 0;
  }

  .composer__url-row {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }

  .composer__url-row input {
    flex: 1;
    min-width: 0;
  }

  .composer__url-row button {
    flex-shrink: 0;
    white-space: nowrap;
  }

  .composer__grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--dash-right-sidebar-width, 300px);
    gap: 0;
    flex: 1;
    min-height: 0;
    align-items: stretch;
  }

  .composer__main {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: var(--spacing-lg);
  }

  .composer__meta {
    background: var(--color-surface);
    border-left: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    position: sticky;
    top: var(--dash-topbar-height, 52px);
    height: calc(100dvh - var(--dash-topbar-height, 52px));
    overflow: visible;
    min-width: 0;
  }

  .composer__meta-resizer {
    position: absolute;
    inset-block: 0;
    inset-inline-start: -4px;
    width: 8px;
    z-index: 30;
    cursor: col-resize;
    touch-action: none;
    display: flex;
    justify-content: center;
    outline: none;
  }

  .composer__meta-resizer::after {
    content: "";
    width: 2px;
    height: 100%;
    background: transparent;
    transition: background-color 0.15s ease;
  }

  .composer__meta-resizer:hover::after,
  .composer__meta-resizer:focus-visible::after,
  .composer__meta-resizer[data-resizing="true"]::after {
    background: var(--color-tertiary);
  }

  .composer__meta-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .composer__sidebar-label {
    font-size: var(--font-size-label, 0.75rem);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.04em);
    font-weight: 500;
    margin-bottom: 4px;
  }

  .composer__status-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .composer__status-option {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    cursor: pointer;
    background: var(--color-surface);
    transition:
      border-color var(--press-dur) var(--press-ease),
      background-color var(--press-dur) var(--press-ease);
    text-align: left;
    width: 100%;
    color: inherit;
    font-family: inherit;
  }

  .composer__status-option--protected {
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }

  .composer__status-option-btn {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border: none;
    background: transparent;
    cursor: pointer;
    text-align: left;
    width: 100%;
    color: inherit;
    font-family: inherit;
  }

  .status-option__radio {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid var(--color-border);
    margin-top: 2px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      box-shadow 150ms ease;
  }

  .status-option__radio[data-checked="true"] {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    box-shadow: inset 0 0 0 3px var(--color-surface);
  }

  .composer__status-option:hover,
  .composer__status-option-btn:hover {
    border-color: color-mix(in srgb, var(--color-tertiary) 40%, var(--color-border));
  }

  .composer__status-option[data-active="true"],
  .composer__status-option--protected[data-active="true"] {
    border-color: var(--color-tertiary);
    background: color-mix(in srgb, var(--color-tertiary) 8%, var(--color-surface));
  }

  .status-option__content {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
  }

  .status-option__title {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .status-option__desc {
    font-size: 0.72rem;
    color: var(--color-secondary);
    line-height: 1.25;
  }

  .status-option__password-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px 10px 10px;
    border-top: 1px dashed color-mix(in srgb, var(--color-tertiary) 40%, var(--color-border));
    background: color-mix(in srgb, var(--color-tertiary) 5%, var(--color-surface));
  }

  .status-option__password-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .status-option__password-input {
    width: 100%;
    font-size: 0.82rem;
    padding: 6px 8px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
  }

  .status-option__schedule-box {
    gap: 6px;
  }

  .schedule-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .schedule-preset-btn {
    padding: 2px 7px;
    font-size: 0.7rem;
    font-weight: 500;
    color: var(--color-secondary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .schedule-preset-btn:hover {
    color: var(--color-primary);
    border-color: var(--color-tertiary);
  }

  .schedule-hint {
    font-size: 0.7rem;
    line-height: 1.3;
  }

  .posse-checks {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .check-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.875rem;
    color: var(--color-primary);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
    cursor: pointer;
  }

  .check-label input[type="checkbox"] {
    width: auto;
    padding: 0;
    border: none;
    accent-color: var(--color-tertiary);
  }

  .posse-status {
    margin-left: auto;
    font-size: 0.75rem;
    color: var(--color-secondary);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
  }

  .posse-dry-run {
    margin: 8px 0 0;
    line-height: 1.35;
  }

  .posse-test {
    margin-top: 8px;
  }

  .composer__submit {
    flex-shrink: 0;
    padding: var(--spacing-sm) var(--spacing-md);
    border-top: 1px solid var(--color-border);
    background: var(--color-surface);
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .composer__trans-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
    padding: 6px 8px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    margin-bottom: var(--spacing-sm);
    flex-wrap: wrap;
  }

  .trans-tabs-list {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .trans-tab-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    background: transparent;
    font-size: 0.82rem;
    font-weight: 500;
    color: var(--color-secondary);
    cursor: pointer;
    transition:
      color 150ms ease,
      background-color 150ms ease;
  }

  .trans-tab-btn:hover {
    color: var(--color-primary);
    background: var(--color-bg-subtle, rgba(0,0,0,0.03));
  }

  .trans-tab-btn--active {
    color: var(--color-primary);
    background: var(--color-bg);
    border-color: var(--color-border);
    font-weight: 600;
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05));
  }

  .tab-flag {
    font-size: 0.95rem;
  }

  .tab-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #10b981;
    display: inline-block;
  }

  .trans-add-dropdown {
    position: relative;
    display: inline-block;
  }

  .trans-add-select {
    padding: 4px 8px;
    font-size: 0.78rem;
    color: var(--color-secondary);
    background: transparent;
    border: 1px dashed var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .trans-bar-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .composer__lang-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .sidebar-sublabel {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .lang-select {
    font-size: 0.85rem;
    padding: 6px 8px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    color: var(--color-primary);
  }

  .lang-status-list,
  .lang-missing-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .lang-status-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px;
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    font-size: 0.82rem;
  }

  .lang-status-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 500;
  }

  .lang-flag {
    font-size: 1rem;
    line-height: 1;
  }

  .lang-badge {
    font-size: 0.68rem;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .lang-badge--covered {
    background: rgba(16, 185, 129, 0.12);
    color: #10b981;
    border: 1px solid rgba(16, 185, 129, 0.25);
  }

  .lang-badge--hidden {
    font-size: 0.68rem;
    color: var(--color-secondary);
    background: var(--color-bg-subtle, rgba(0, 0, 0, 0.05));
    border: 1px solid var(--color-border);
  }

  .lang-all-covered-box {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    background: rgba(16, 185, 129, 0.08);
    border: 1px solid rgba(16, 185, 129, 0.2);
    border-radius: var(--radius-sm);
    font-size: 0.78rem;
    color: #059669;
    line-height: 1.35;
    margin-top: 4px;
  }

  .lang-missing-item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    transition: opacity 0.15s ease;
  }

  .lang-missing-item[data-allowed="false"] {
    opacity: 0.75;
  }

  .lang-missing-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .lang-missing-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    font-size: 0.82rem;
  }

  .lang-missing-toggle input {
    accent-color: var(--color-tertiary);
  }

  .lang-fallback-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: 20px;
    font-size: 0.78rem;
  }

  .lang-fallback-label {
    color: var(--color-secondary);
    white-space: nowrap;
    font-size: 0.74rem;
  }

  .lang-fallback-select {
    flex: 1;
    font-size: 0.78rem;
    padding: 3px 6px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    color: var(--color-primary);
    cursor: pointer;
  }

  .trans-seo-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    margin-top: var(--spacing-sm);
    overflow: hidden;
  }

  .trans-seo-heading {
    padding: 10px 14px;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
    background: var(--color-bg-subtle, transparent);
  }

  .trans-seo-body {
    padding: var(--spacing-sm) 14px 14px;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
  }

  @container composer (inline-size < 820px) {
    .composer__grid {
      grid-template-columns: 1fr;
    }

    .composer__main {
      padding: var(--spacing-md);
    }

    .composer__meta {
      position: static;
      height: auto;
      overflow: visible;
      border-left: none;
      border-top: 1px solid var(--color-border);
    }

    .composer__meta-resizer {
      display: none;
    }

    .composer__meta-body {
      overflow-y: visible;
    }
  }
</style>
