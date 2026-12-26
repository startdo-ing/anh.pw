<script lang="ts">
  import { onMount, tick, untrack } from "svelte"
  import type { ContentType } from "../lib/models/content"
  import { CONTENT_TYPE_META, getContentTypeMeta } from "../lib/contentTypes"
  import { getQuoteExcerpt } from "../lib/contentExcerpt"
  import { CONTENT_STATUS_LABEL, CONTENT_TYPE_ICON } from "../lib/dash/contentLabels"
  import { formatRelativeTime } from "../lib/dash/format"
  import type { DashIconName } from "../lib/dash/icons"
  import { LOCALES } from "../lib/i18n"
  import { toast, toastAction } from "../lib/toast"
  import { AiActionError, fetchAiAction, type AiStreamStage } from "../lib/ai/streamClient"
  import type { ImprovedArticleResult } from "../lib/ai/types"
  import AiDraftModal from "./AiDraftModal.svelte"
  import AiImproveModal from "./AiImproveModal.svelte"
  import CoverImageField from "./CoverImageField.svelte"
  import DashIcon from "./dash/DashIcon.svelte"
  import ImageGalleryField, { type GalleryItem } from "./ImageGalleryField.svelte"
  import KnowledgeRefEditorOverlay from "./KnowledgeRefEditorOverlay.svelte"
  import KnowledgeRefPickerModal from "./KnowledgeRefPickerModal.svelte"
  import { type ParsedKnowledgeRef, replaceKnowledgeRefAt } from "../lib/knowledge/refs"
  import MarkdownEditor from "./MarkdownEditor.svelte"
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
    viewUrl?: string
    previewUrl?: string | null
    /** Edit mode: when the post was last saved (ISO string). */
    savedAt?: string | null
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
    backHref = "/dash/posts",
    viewUrl,
    previewUrl = null,
    savedAt: initialSavedAt = null,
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
  /** The draft was refused because AI may not read private notes: offer the setting. */
  let lilyDraftNeedsConsent = $state(false)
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
    toast.success(`Removed the ${languageName(localeCode)} translation.`)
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
        toast.success(`Translated to ${languageName(targetLocale)}.`)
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
    toast.success("Applied the AI improvements and metadata.")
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
    lilyDraftNeedsConsent = false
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
        toast.success("Lily drafted your article.")
      }
    } catch (err: unknown) {
      if (controller.signal.aborted) return
      lilyDraftError = err instanceof Error ? err.message : String(err)
      lilyDraftNeedsConsent = err instanceof AiActionError && err.code === "ai_consent"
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
    toast.success("Applied Lily's draft.")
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

  // ── Language names (the site's three locales by name, any other code in capitals) ──
  const LANGUAGE_NAMES: Record<string, string> = { vi: "Tiếng Việt", en: "English", zh: "中文" }

  function languageName(code: string): string {
    return LANGUAGE_NAMES[code] ?? code.toUpperCase()
  }

  // ── Save state: saved / unsaved / saving / failed ──
  type SavedStatus = "draft" | "scheduled" | "public" | "unlisted" | "protected"

  /** Everything the form sends that this component holds in state. */
  const snapshot = $derived(
    JSON.stringify([
      type,
      status,
      password,
      scheduledLocal,
      title,
      body,
      summary,
      seoTitle,
      seoDescription,
      externalUrl,
      tags,
      mediaItems.map((item) => item.id),
      cover?.id ?? null,
      primaryLanguage,
      effectiveAllowed,
      languageFallbacks,
      translations,
    ]),
  )
  /** The snapshot at the last save (or at load). Null until the page has mounted. */
  let baseline = $state<string | null>(null)
  /** Fields owned by child components or plain inputs (slug, cross-post boxes). */
  let untrackedEdit = $state(false)
  let saveError = $state<{ message: string; at: string } | null>(null)
  let lastSavedAt = $state<Date | null>(
    untrack(() => {
      if (!initialSavedAt) return null
      const parsed = new Date(initialSavedAt)
      return Number.isNaN(parsed.getTime()) ? null : parsed
    }),
  )
  /** The status the server holds, which the badge and the View link describe. */
  let savedStatus = $state<SavedStatus>(
    untrack(() => (initialStatus === "published" ? "public" : initialStatus) ?? "draft"),
  )
  let clock = $state<number | null>(null)
  let leaving = false
  let saveButton = $state<HTMLButtonElement | null>(null)

  const dirty = $derived(baseline !== null && (untrackedEdit || snapshot !== baseline))
  /** A failure stays on screen until the content changes or the next attempt. */
  const failure = $derived(saveError && saveError.at === snapshot ? saveError.message : null)
  const saveState = $derived<"saving" | "failed" | "dirty" | "saved" | "new">(
    saving ? "saving" : failure ? "failed" : dirty ? "dirty" : lastSavedAt ? "saved" : "new",
  )
  const savedAgo = $derived(
    lastSavedAt && clock !== null ? formatRelativeTime(lastSavedAt, new Date(clock)) : "",
  )
  const savedIsPublic = $derived(savedStatus === "public")

  /** `short` is what fits next to the other bar controls on a phone. */
  const saveLabel = $derived.by((): { long: string; short: string } => {
    if (status === "scheduled") {
      return mode === "create"
        ? { long: "Schedule", short: "Schedule" }
        : { long: "Update schedule", short: "Update" }
    }
    if (status === "public" && (mode === "create" || !savedIsPublic)) {
      return { long: "Publish", short: "Publish" }
    }
    if (mode === "edit") return { long: "Save changes", short: "Save" }
    return status === "draft"
      ? { long: "Save draft", short: "Save" }
      : { long: "Save post", short: "Save" }
  })
  const saveIcon = $derived<DashIconName>(
    saveLabel.long === "Publish" ? "publish" : status === "scheduled" ? "calendar" : "check",
  )

  const POSSE_CHANNELS: Array<[PosseChannelKey, string]> = [
    ["x", "X (Twitter)"],
    ["facebook", "Facebook"],
    ["zalo", "Zalo OA"],
    ["linkedin", "LinkedIn"],
  ]

  function markSaved() {
    baseline = snapshot
    untrackedEdit = false
    saveError = null
    lastSavedAt = new Date()
    clock = Date.now()
    savedStatus = status
  }

  function onFormEdit(event: Event) {
    const target = event.target
    if (!(target instanceof HTMLInputElement)) return
    if (
      target.name === "slug" ||
      target.name === "keep_previous_slug" ||
      target.name.startsWith("posse_")
    ) {
      untrackedEdit = true
    }
  }

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (!dirty || leaving) return
    event.preventDefault()
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key.toLowerCase() !== "s" || !(event.metaKey || event.ctrlKey)) return
    if (event.altKey || event.shiftKey) return
    event.preventDefault()
    if (!saving && saveButton) composerEl?.requestSubmit(saveButton)
  }

  let previewCopied = $state(false)

  async function copyPreviewUrl() {
    if (!previewUrl) return
    try {
      await navigator.clipboard.writeText(previewUrl)
      previewCopied = true
      setTimeout(() => (previewCopied = false), 2000)
    } catch {
      toast.error("Could not copy the link. Select it and copy by hand.")
    }
  }

  async function addOtherLanguage() {
    const custom = prompt("Language code, for example ja, ko, fr or de:")?.trim().toLowerCase()
    if (!custom || !/^[a-z]{2,5}$/.test(custom)) return
    if (custom === primaryLanguage) selectTab("primary")
    else addTranslation(custom)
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
    clock = Date.now()
    const clockTimer = setInterval(() => (clock = Date.now()), 30_000)
    // Children have mounted and normalised their values: from here on a change is an edit.
    void tick().then(() => (baseline = snapshot))
    if (typeof window !== "undefined" && activeTab === "primary") {
      const params = new URLSearchParams(window.location.search)
      const tabParam = params.get("lang") || params.get("tab")
      if (tabParam && tabParam !== "primary" && tabParam !== primaryLanguage) {
        if (translations.some((t) => t.locale === tabParam)) {
          activeTab = tabParam
        }
      }
    }
    if (mode !== "create") return () => clearInterval(clockTimer)
    if (memoSource?.id) {
      void runLilyDraftFromNote(memoSource.id)
      return () => {
        clearInterval(clockTimer)
        lilyAbortController?.abort()
      }
    }
    const focusId = usesExternalUrl ? "external_url" : "title"
    document.getElementById(focusId)?.focus()
    return () => clearInterval(clockTimer)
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
      saveError = { message: error, at: snapshot }
      toast.error(error)
      return
    }
    saveError = null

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

      markSaved()
      if (data.redirectTo) {
        leaving = true
        // Let the success toast paint before full navigation.
        await new Promise((resolve) => setTimeout(resolve, 500))
        window.location.assign(data.redirectTo)
      }
    } catch (err) {
      // toast.promise already surfaced the error; the bar keeps it on screen.
      saveError = {
        message: err instanceof Error ? err.message : "Something went wrong.",
        at: snapshot,
      }
    } finally {
      saving = false
    }
  }
</script>

<svelte:window
  onmessage={handleWindowMediaPick}
  onbeforeunload={onBeforeUnload}
  onkeydown={onWindowKeydown}
/>

{#snippet optional()}
  <span class="composer__optional">Optional</span>
{/snippet}

{#snippet linkNoteButton(target: string)}
  <button
    type="button"
    class="dash-btn composer__editor-tool"
    data-variant="ghost"
    data-size="sm"
    onclick={() => openKnowledgePicker(target)}
    title="Insert a link to another note or article that survives renames"
  >
    <DashIcon name="link" size={15} />
    Link a note or article
  </button>
{/snippet}

{#snippet languageChip(code: string)}
  <span class="composer__lang-code" aria-hidden="true">{code}</span>
{/snippet}

{#snippet visibilityButton(
  value: SavedStatus,
  icon: DashIconName,
  label: string,
  description: string,
  onselect: () => void,
)}
  <button
    type="button"
    class="composer__vis-btn"
    aria-pressed={status === value}
    onclick={onselect}
  >
    <span class="composer__vis-icon"><DashIcon name={icon} size={16} /></span>
    <span class="composer__vis-text">
      <span class="composer__vis-title">{label}</span>
      <span class="composer__vis-desc">{description}</span>
    </span>
    <span class="composer__vis-mark" aria-hidden="true">
      {#if status === value}<DashIcon name="check" size={15} stroke={2} />{/if}
    </span>
  </button>
{/snippet}

{#snippet seoFields(
  idPrefix: string,
  code: string,
  titleValue: string,
  descriptionValue: string,
  setTitle: (value: string) => void,
  setDescription: (value: string) => void,
)}
  <details class="composer__seo">
    <summary class="composer__seo-summary">
      <DashIcon name="chevron-right" size={15} class="composer__seo-chevron" />
      <span>Search engine listing</span>
      {@render languageChip(code)}
      <span class="composer__seo-state">
        {titleValue.trim() || descriptionValue.trim() ? "Customised" : "Uses the title and summary"}
      </span>
    </summary>
    <div class="composer__seo-body">
      <div class="composer__field">
        <label for={`${idPrefix}_title`} class="composer__label">
          Search title {@render optional()}
        </label>
        <input
          type="text"
          id={`${idPrefix}_title`}
          value={titleValue}
          oninput={(e) => setTitle(e.currentTarget.value)}
          placeholder="Defaults to the post title"
        />
        <p class="composer__help">Shown as the headline in search results. About 60 characters fit.</p>
      </div>
      <div class="composer__field">
        <label for={`${idPrefix}_desc`} class="composer__label">
          Search description {@render optional()}
        </label>
        <textarea
          id={`${idPrefix}_desc`}
          rows="2"
          value={descriptionValue}
          oninput={(e) => setDescription(e.currentTarget.value)}
          placeholder="Defaults to the summary, then the first lines of the body"
        ></textarea>
        <p class="composer__help">The grey text under the headline. About 155 characters fit.</p>
      </div>
    </div>
  </details>
{/snippet}

<form
  method="post"
  {action}
  class="composer"
  onsubmit={onSubmit}
  oninput={onFormEdit}
  onchange={onFormEdit}
  bind:this={composerEl}
>
  <input type="hidden" name="type" value={type} />
  <input type="hidden" name="primary_language" value={primaryLanguage} />
  <input type="hidden" name="allowed_languages" value={JSON.stringify(effectiveAllowed)} />
  <input type="hidden" name="language_fallbacks" value={JSON.stringify(languageFallbacks)} />
  <input type="hidden" name="translations_json" value={JSON.stringify(translations)} />
  <input type="hidden" name="seo_title" value={seoTitle} />
  <input type="hidden" name="seo_description" value={seoDescription} />
  <input type="hidden" name="scheduled_at" value={scheduledUtcIso} />

  <div class="composer__bar">
    <div class="composer__bar-lead">
      <a
        href={backHref}
        class="dash-btn composer__back"
        data-variant="ghost"
        data-size="sm"
        aria-label="Back to posts"
      >
        <DashIcon name="arrow-left" />
        <span class="composer__bar-wide">Posts</span>
      </a>
      {#if mode === "edit"}
        <span class={["badge", `badge--${savedStatus}`, "composer__bar-badge"]}>
          {CONTENT_STATUS_LABEL[savedStatus]}
        </span>
      {:else}
        <span class="composer__bar-title">New {meta.label.toLowerCase()}</span>
      {/if}
      <span
        class="composer__state"
        data-state={saveState}
        data-composer-state
        role="status"
        aria-live="polite"
        title={failure ?? undefined}
      >
        {#if saveState === "saving"}
          <span class="composer__spinner" aria-hidden="true"></span>
          <span class="composer__state-text">Saving…</span>
        {:else if saveState === "failed"}
          <DashIcon name="alert" size={15} />
          <span class="composer__state-text">Not saved: {failure}</span>
        {:else if saveState === "dirty"}
          <span class="composer__dot" aria-hidden="true"></span>
          <span class="composer__state-text">Unsaved changes</span>
        {:else if saveState === "saved"}
          <DashIcon name="circle-check" size={15} />
          <span class="composer__state-text">Saved{savedAgo ? ` ${savedAgo}` : ""}</span>
        {:else}
          <span class="composer__state-text">Not saved yet</span>
        {/if}
      </span>
    </div>
    <div class="composer__bar-actions">
      {#if mode === "edit" && viewUrl}
        <a
          href={viewUrl}
          class="dash-btn composer__bar-link"
          data-variant="ghost"
          data-size="sm"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={savedIsPublic ? "View on the site, new tab" : "Preview, new tab"}
          title={savedIsPublic ? "View on the site" : "Preview as a reader"}
        >
          <DashIcon name="eye" />
          <span class="composer__bar-wide">{savedIsPublic ? "View" : "Preview"}</span>
        </a>
      {/if}
      {#if deleteAction}
        <button
          type="submit"
          form={deleteFormId}
          class="dash-btn"
          data-variant="ghost"
          data-size="sm"
          data-icon-only
          title="Delete this post"
          aria-label="Delete this post"
        >
          <DashIcon name="trash" />
        </button>
      {/if}
      <button
        type="submit"
        name="action"
        value="save"
        class="dash-btn composer__save"
        disabled={saving}
        title="Save (Ctrl+S or ⌘S)"
        aria-label={saveLabel.long}
        aria-keyshortcuts="Control+S Meta+S"
        bind:this={saveButton}
      >
        <DashIcon name={saveIcon} />
        <span class="composer__bar-wide">{saveLabel.long}</span>
        <span class="composer__bar-narrow" aria-hidden="true">{saveLabel.short}</span>
      </button>
    </div>
  </div>

  <div class="composer__grid">
    <div class="composer__main">
      <div class="composer__column">
        {#if previewUrl && !savedIsPublic}
          <div class="composer__notice">
            <span class="composer__notice-icon"><DashIcon name="eye" size={16} /></span>
            <div class="composer__notice-text">
              <label for="composer-preview-url" class="composer__notice-title">Private preview link</label>
              <span class="composer__notice-detail">Anyone with this link can read the post before it is public.</span>
            </div>
            <div class="composer__notice-link">
              <input
                type="text"
                id="composer-preview-url"
                readonly
                value={previewUrl}
                onclick={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                class="dash-btn"
                data-variant="secondary"
                data-size="sm"
                onclick={copyPreviewUrl}
              >
                <DashIcon name={previewCopied ? "check" : "copy"} size={15} />
                {previewCopied ? "Copied" : "Copy"}
              </button>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="dash-btn"
                data-variant="ghost"
                data-size="sm"
                data-icon-only
                title="Open the preview in a new tab"
                aria-label="Open the preview in a new tab"
              >
                <DashIcon name="external" />
              </a>
            </div>
          </div>
        {/if}

        {#if lilyDraftState !== "idle"}
          <div class="composer__notice" data-tone={lilyDraftState === "error" ? "error" : "ai"}>
            <span class="composer__notice-icon">
              {#if lilyDraftState === "loading"}
                <span class="composer__spinner" aria-hidden="true"></span>
              {:else}
                <DashIcon name={lilyDraftState === "error" ? "alert" : "ai"} size={16} />
              {/if}
            </span>
            <div class="composer__notice-text" role="status">
              {#if lilyDraftState === "loading"}
                <span class="composer__notice-title">Lily is drafting your article</span>
                <span class="composer__notice-detail">
                  {#if lilyDraftStage === "researching"}
                    Fetching the linked pages and their media.
                  {:else if lilyDraftStage === "generating"}
                    Writing the title, summary, search listing and body.
                  {:else}
                    Reading the note and what it links to.
                  {/if}
                </span>
              {:else if lilyDraftState === "ready"}
                <span class="composer__notice-title">Lily drafted this article from your note</span>
                {#if lilyDraftSummary}
                  <span class="composer__notice-detail">{lilyDraftSummary}</span>
                {/if}
              {:else if lilyDraftState === "pending_apply"}
                <span class="composer__notice-title">Lily's draft is ready</span>
                <span class="composer__notice-detail">
                  You edited the fields while Lily was working. Applying replaces them. {lilyDraftSummary}
                </span>
              {:else if lilyDraftState === "error"}
                <span class="composer__notice-title">Lily could not draft this article</span>
                <span class="composer__notice-detail">{lilyDraftError}</span>
              {/if}
            </div>
            <div class="composer__notice-actions">
              {#if lilyDraftState === "loading"}
                <button type="button" class="dash-btn" data-variant="ghost" data-size="sm" onclick={cancelLilyDraft}>
                  Cancel
                </button>
              {:else if lilyDraftState === "pending_apply"}
                <button type="button" class="dash-btn" data-size="sm" onclick={applyLilyPendingDraft}>
                  Apply the draft
                </button>
                <button type="button" class="dash-btn" data-variant="ghost" data-size="sm" onclick={() => (lilyDraftState = "idle")}>
                  Dismiss
                </button>
              {:else if lilyDraftState === "ready" || lilyDraftState === "error"}
                {#if lilyDraftState === "error" && lilyDraftNeedsConsent}
                  <a class="dash-btn" data-size="sm" href="/notes/settings?section=ai" target="_blank" rel="noopener">
                    Open AI settings
                  </a>
                {/if}
                {#if memoSource?.id}
                  <button
                    type="button"
                    class="dash-btn"
                    data-variant="secondary"
                    data-size="sm"
                    onclick={() => memoSource && runLilyDraftFromNote(memoSource.id, true)}
                  >
                    <DashIcon name="refresh" size={15} />
                    {lilyDraftState === "error" ? "Try again" : "Draft again"}
                  </button>
                {/if}
                <button type="button" class="dash-btn" data-variant="ghost" data-size="sm" onclick={() => (lilyDraftState = "idle")}>
                  Dismiss
                </button>
              {/if}
            </div>
          </div>
        {/if}

        <div class="composer__type">
          <div class="dash-seg composer__type-seg" role="group" aria-label="Content type">
            {#each CONTENT_TYPE_META as ct (ct.value)}
              <button
                type="button"
                aria-pressed={type === ct.value}
                data-active={type === ct.value ? "true" : undefined}
                title={ct.blurb}
                disabled={saving}
                onclick={() => setType(ct.value)}
              >
                <DashIcon name={CONTENT_TYPE_ICON[ct.value]} size={15} />
                {ct.label}
              </button>
            {/each}
          </div>
          <p class="composer__help">{meta.outcome}</p>
        </div>

        <section class="dash-card composer__card" aria-label="Content">
          <div class="composer__card-head">
            <div class="composer__tabs-wrap">
            <div class="composer__tabs" role="tablist" aria-label="Language versions">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "primary"}
                class="composer__tab"
                onclick={() => selectTab("primary")}
              >
                {@render languageChip(primaryLanguage)}
                <span>{languageName(primaryLanguage)}</span>
                <span class="composer__tab-note">Primary</span>
              </button>

              {#each translations as tr (tr.locale)}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tr.locale}
                  class="composer__tab"
                  onclick={() => selectTab(tr.locale)}
                >
                  {@render languageChip(tr.locale)}
                  <span>{languageName(tr.locale)}</span>
                  {#if !tr.title}
                    <span class="composer__tab-note">Empty</span>
                  {/if}
                </button>
              {/each}
            </div>

              <label class="composer__add-lang">
                <DashIcon name="plus" size={15} />
                <span class="dash-sr-only">Add a translation</span>
                <select
                  value=""
                  onchange={(e) => {
                    const val = e.currentTarget.value
                    e.currentTarget.value = ""
                    if (val === "custom") void addOtherLanguage()
                    else if (val) addTranslation(val)
                  }}
                >
                  <option value="" disabled selected>Add translation</option>
                  {#each LOCALES as loc}
                    {#if loc !== primaryLanguage && !translations.some((t) => t.locale === loc)}
                      <option value={loc}>{languageName(loc)} ({loc})</option>
                    {/if}
                  {/each}
                  <option value="custom">Other language…</option>
                </select>
              </label>
            </div>

            <div class="composer__card-actions">
              {#if activeTab === "primary"}
                <button
                  type="button"
                  class="dash-btn"
                  data-variant="ghost"
                  data-size="sm"
                  onclick={() => (showAiDraftModal = true)}
                  title="Describe a topic and let AI write the title, summary, body and tags"
                >
                  <DashIcon name="ai" size={15} />
                  Draft with AI
                </button>
                <button
                  type="button"
                  class="dash-btn"
                  data-variant="secondary"
                  data-size="sm"
                  onclick={() => (showAiImproveModal = true)}
                  disabled={!body.trim() && !title.trim() && !externalUrl.trim()}
                  title="Turn rough notes or links into a finished article and fill in the search listing and cover"
                >
                  <DashIcon name="wand" size={15} />
                  Improve
                </button>
              {:else}
                <button
                  type="button"
                  class="dash-btn"
                  data-variant="secondary"
                  data-size="sm"
                  disabled={aiTranslating}
                  onclick={() => onAiTranslate(activeTab)}
                  title="Translate the title, summary and body from the primary language"
                >
                  {#if aiTranslating}
                    <span class="composer__spinner" aria-hidden="true"></span>
                    Translating…
                  {:else}
                    <DashIcon name="languages" size={15} />
                    Translate with AI
                  {/if}
                </button>
                <button
                  type="button"
                  class="dash-btn"
                  data-variant="ghost"
                  data-size="sm"
                  onclick={() => removeTranslation(activeTab)}
                  title="Remove this translation"
                >
                  <DashIcon name="trash" size={15} />
                  Remove
                </button>
              {/if}
            </div>
          </div>

          {#if activeTab === "primary"}
            <div class="composer__fields">
              {#if usesExternalUrl}
                <div class="composer__field">
                  <label for="external_url" class="composer__label">{urlLabel}</label>
                  <div class="composer__url-row">
                    <input
                      type="url"
                      id="external_url"
                      name="external_url"
                      bind:value={externalUrl}
                      placeholder="https://"
                      required
                      onblur={onUrlBlur}
                    />
                    <button
                      type="button"
                      class="dash-btn"
                      data-variant="secondary"
                      disabled={saving || loadingUrl || !canLoadUrl}
                      onclick={onLoadUrl}
                    >
                      {#if loadingUrl}
                        <span class="composer__spinner" aria-hidden="true"></span>
                        Fetching…
                      {:else}
                        Fetch details
                      {/if}
                    </button>
                  </div>
                  <p class="composer__help">
                    Fetching fills in the title, summary and cover from the page where they are still empty.
                  </p>
                </div>
              {/if}

              {#if type === "quote"}
                <div class="composer__field composer__editor" bind:this={primaryEditorHost}>
                  {@render linkNoteButton("primary")}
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

                <div class="composer__field">
                  <label for="title" class="composer__label">{titleLabel} {@render optional()}</label>
                  <input
                    type="text"
                    id="title"
                    name="title"
                    bind:value={title}
                    oninput={onTitleInput}
                    placeholder="Who said or wrote it"
                  />
                </div>

                <div class="composer__field composer__editor" bind:this={primarySummaryEditorHost}>
                  <MarkdownEditor
                    bind:value={summary}
                    name="summary"
                    label="Context (optional)"
                    placeholder="Where it comes from, or what you make of it…"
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
                <div class="composer__field">
                  <label for="title" class="composer__label">
                    {titleLabel}
                    {#if type === "link"}{@render optional()}{/if}
                  </label>
                  <input
                    type="text"
                    id="title"
                    name="title"
                    class="composer__title-input"
                    bind:value={title}
                    oninput={onTitleInput}
                    placeholder={type === "link" ? "Defaults to the site's name" : "Give it a title"}
                    required={type !== "link"}
                  />
                </div>

                {#if showSummary}
                  <div class="composer__field">
                    <label for="summary" class="composer__label">
                      Summary
                      {#if !summaryRequired}{@render optional()}{/if}
                    </label>
                    <input
                      type="text"
                      id="summary"
                      name="summary"
                      bind:value={summary}
                      placeholder="One or two sentences"
                      required={summaryRequired}
                    />
                    <p class="composer__help">
                      {summaryRequired
                        ? "Links need one: it is what readers see on the card before they click through."
                        : "Shown on cards, in feeds and in search results."}
                    </p>
                  </div>
                {/if}

                {#if usesGallery}
                  <div class="composer__field">
                    <ImageGalleryField
                      bind:items={mediaItems}
                      forceEmptyHint={galleryEmptyHint && mediaItems.length === 0}
                    />
                  </div>
                {/if}

                <div class="composer__field composer__editor" bind:this={primaryEditorHost}>
                  {@render linkNoteButton("primary")}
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
            </div>

            {@render seoFields(
              "primary_seo",
              primaryLanguage,
              seoTitle,
              seoDescription,
              (value) => (seoTitle = value),
              (value) => (seoDescription = value),
            )}
          {:else}
            {#each translations as tr (tr.locale)}
              {#if tr.locale === activeTab}
                <div class="composer__fields">
                  {#if type === "quote"}
                    <div class="composer__field composer__editor" bind:this={translationEditorHosts[tr.locale]}>
                      {@render linkNoteButton(tr.locale)}
                      <MarkdownEditor
                        bind:this={translationEditors[tr.locale]}
                        bind:value={tr.body}
                        name={`trans_body_${tr.locale}`}
                        label={`Quote content in ${languageName(tr.locale)}`}
                        placeholder={`The quoted text in ${languageName(tr.locale)}…`}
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

                    <div class="composer__field">
                      <label for={`trans_title_${tr.locale}`} class="composer__label">
                        Quote author {@render optional()}
                      </label>
                      <input
                        type="text"
                        id={`trans_title_${tr.locale}`}
                        bind:value={tr.title}
                        placeholder={`The author's name in ${languageName(tr.locale)}`}
                      />
                    </div>

                    <div class="composer__field composer__editor" bind:this={translationSummaryEditorHosts[tr.locale]}>
                      <MarkdownEditor
                        bind:value={tr.summary}
                        name={`trans_summary_${tr.locale}`}
                        label="Context (optional)"
                        placeholder={`Context or commentary in ${languageName(tr.locale)}…`}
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
                    <div class="composer__field">
                      <label for={`trans_title_${tr.locale}`} class="composer__label">Title</label>
                      <input
                        type="text"
                        id={`trans_title_${tr.locale}`}
                        class="composer__title-input"
                        bind:value={tr.title}
                        placeholder={`The title in ${languageName(tr.locale)}`}
                      />
                      <p class="composer__help">A translation is saved once it has a title.</p>
                    </div>

                    <div class="composer__field">
                      <label for={`trans_summary_${tr.locale}`} class="composer__label">
                        Summary {@render optional()}
                      </label>
                      <input
                        type="text"
                        id={`trans_summary_${tr.locale}`}
                        bind:value={tr.summary}
                        placeholder="One or two sentences"
                      />
                    </div>

                    <div class="composer__field composer__editor" bind:this={translationEditorHosts[tr.locale]}>
                      {@render linkNoteButton(tr.locale)}
                      <MarkdownEditor
                        bind:this={translationEditors[tr.locale]}
                        bind:value={tr.body}
                        name={`trans_body_${tr.locale}`}
                        label={`${meta.bodyLabel.replace(/ \(optional\)$/, "")} in ${languageName(tr.locale)}`}
                        placeholder={`Markdown in ${languageName(tr.locale)}…`}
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
                </div>

                {@render seoFields(
                  `trans_seo_${tr.locale}`,
                  tr.locale,
                  tr.seoTitle,
                  tr.seoDescription,
                  (value) => (tr.seoTitle = value),
                  (value) => (tr.seoDescription = value),
                )}
              {/if}
            {/each}
          {/if}
        </section>
      </div>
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
        <section class="composer__section" aria-labelledby="visibility-heading">
          <h2 class="composer__section-title" id="visibility-heading">Visibility</h2>
          <input type="hidden" name="status" value={status} />
          <div class="composer__vis" role="group" aria-labelledby="visibility-heading">
            <div class="composer__vis-item" data-active={status === "public" ? "true" : undefined}>
              {@render visibilityButton("public", "globe", "Public", "On the site and in feeds.", () => (status = "public"))}
            </div>

            <div class="composer__vis-item" data-active={status === "unlisted" ? "true" : undefined}>
              {@render visibilityButton("unlisted", "link", "Unlisted", "Only people with the link.", () => (status = "unlisted"))}
            </div>

            <div class="composer__vis-item" data-active={status === "protected" ? "true" : undefined}>
              {@render visibilityButton("protected", "lock", "Protected", "Readers need a password.", () => (status = "protected"))}
              {#if status === "protected"}
                <div class="composer__vis-panel">
                  <label for="post-password" class="composer__label">
                    {hasPassword ? "New password" : "Password"}
                    {#if hasPassword}{@render optional()}{/if}
                  </label>
                  <input
                    type="password"
                    id="post-password"
                    name="password"
                    bind:value={password}
                    placeholder={hasPassword ? "Leave empty to keep the current one" : "Choose a password"}
                    autocomplete="new-password"
                    required={!hasPassword}
                  />
                  {#if hasPassword}
                    <p class="composer__help">A password is already set. Type a new one only to change it.</p>
                  {/if}
                </div>
              {/if}
            </div>

            <div class="composer__vis-item" data-active={status === "scheduled" ? "true" : undefined}>
              {@render visibilityButton("scheduled", "calendar", "Scheduled", "Goes public at a set time.", selectScheduledStatus)}
              {#if status === "scheduled"}
                <div class="composer__vis-panel">
                  <label for="post-scheduled-at" class="composer__label">Publish on</label>
                  <input
                    type="datetime-local"
                    id="post-scheduled-at"
                    bind:value={scheduledLocal}
                    required
                  />
                  <div class="composer__presets" role="group" aria-label="Quick times">
                    <button type="button" class="dash-btn" data-variant="secondary" data-size="sm" onclick={() => applySchedulePreset("1h")}>
                      In 1 hour
                    </button>
                    <button type="button" class="dash-btn" data-variant="secondary" data-size="sm" onclick={() => applySchedulePreset("tomorrow")}>
                      Tomorrow 09:00
                    </button>
                    <button type="button" class="dash-btn" data-variant="secondary" data-size="sm" onclick={() => applySchedulePreset("7d")}>
                      In a week
                    </button>
                  </div>
                  {#if scheduledPreview}
                    <p class="composer__help">
                      Goes public {scheduledPreview}{localTimeZone ? ` (${localTimeZone})` : ""}.
                    </p>
                  {/if}
                </div>
              {/if}
            </div>

            <div class="composer__vis-item" data-active={status === "draft" ? "true" : undefined}>
              {@render visibilityButton("draft", "edit", "Draft", "Only you can see it.", () => (status = "draft"))}
            </div>
          </div>
        </section>

        <section class="composer__section">
          <SlugField
            initialSlug={initialSlug}
            {originalSlug}
            {excludeId}
            title={mode === "create" ? title : undefined}
            initialConflict={liveSlugConflict}
            {aliases}
            autoFromTitle={mode === "create"}
          />
        </section>

        <section class="composer__section">
          <div class="composer__field">
            <label for="tags" class="composer__label">Tags {@render optional()}</label>
            <input
              type="text"
              id="tags"
              name="tags"
              bind:value={tags}
              placeholder="astro, vietnam, life"
              list="tag-suggestions"
              autocomplete="off"
            />
            <datalist id="tag-suggestions">
              {#each tagSuggestions as suggestion (suggestion)}
                <option value={suggestion}></option>
              {/each}
            </datalist>
            <p class="composer__help">Separate tags with commas.</p>
          </div>
        </section>

        <section class="composer__section">
          <CoverImageField bind:item={cover} />
        </section>

        <section class="composer__section" aria-labelledby="languages-heading">
          <h2 class="composer__section-title" id="languages-heading">Languages</h2>
          <div class="composer__field">
            <label for="primary_lang_select" class="composer__label">Written in</label>
            <span class="composer__select">
              <select id="primary_lang_select" bind:value={primaryLanguage}>
                {#each LOCALES as loc}
                  <option value={loc}>{languageName(loc)} ({loc})</option>
                {/each}
              </select>
              <DashIcon name="chevrons-up-down" size={14} />
            </span>
          </div>

          <div class="composer__lang-list" role="list" aria-label="Languages this post is written in">
            {#each contentLocales as loc}
              <div class="composer__lang-row" role="listitem">
                {@render languageChip(loc)}
                <span class="composer__lang-name">{languageName(loc)}</span>
                <span class="badge badge--public">{loc === primaryLanguage ? "Primary" : "Translated"}</span>
              </div>
            {/each}
          </div>

          {#if allLocalesCovered}
            <p class="composer__state composer__lang-done" data-state="saved">
              <DashIcon name="circle-check" size={15} />
              <span>Written in every site language. No fallbacks needed.</span>
            </p>
          {:else}
            <h3 class="composer__sub-title">Not translated yet</h3>
            <p class="composer__help composer__help--tight">
              Ticked languages show the post in a fallback language. Unticked ones hide it from readers in that language.
            </p>
            <div class="composer__lang-list">
              {#each missingLocales as loc}
                {@const isAllowed = allowedLanguages.includes(loc)}
                <div class="composer__lang-missing" data-allowed={isAllowed ? "true" : "false"}>
                  <label class="composer__check">
                    <input
                      type="checkbox"
                      checked={isAllowed}
                      onchange={() => toggleMissingLangAllowed(loc)}
                    />
                    {@render languageChip(loc)}
                    <span class="composer__lang-name">{languageName(loc)}</span>
                    {#if !isAllowed}
                      <span class="badge">Hidden</span>
                    {/if}
                  </label>

                  {#if isAllowed}
                    <label class="composer__fallback">
                      <span>Shows</span>
                      <span class="composer__select composer__select--sm">
                        <select
                          value={getEffectiveFallback(loc)}
                          onchange={(e) => onFallbackChange(loc, e.currentTarget.value)}
                        >
                          {#each contentLocales as cloc}
                            <option value={cloc}>
                              {languageName(cloc)}{cloc === primaryLanguage ? " (primary)" : ""}
                            </option>
                          {/each}
                        </select>
                        <DashIcon name="chevrons-up-down" size={14} />
                      </span>
                    </label>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        </section>

        <section class="composer__section" aria-labelledby="posse-heading">
          <h2 class="composer__section-title" id="posse-heading">Cross-post</h2>
          <p class="composer__help composer__help--tight">
            {status === "scheduled"
              ? "Ticked channels get the post when the scheduled time arrives."
              : "Ticked channels get the post when it becomes public."}
          </p>
          <div class="composer__checks" role="group" aria-labelledby="posse-heading">
            {#each POSSE_CHANNELS as [channel, channelLabel] (channel)}
              <label class="composer__check">
                <input type="checkbox" name={`posse_${channel}`} value="1" checked={!!initialPosse[channel]} />
                <span class="composer__check-label">{channelLabel}</span>
                {#if posseConfigured[channel] != null}
                  <span class="dash-state" data-state={posseConfigured[channel] ? "ok" : undefined}>
                    <DashIcon name={posseConfigured[channel] ? "circle-check" : "circle-minus"} size={14} />
                    {posseConfigured[channel] ? "Ready" : "Not set up"}
                  </span>
                {/if}
              </label>
            {/each}
          </div>
          {#if posseDryRun}
            <p class="composer__help">Dry run is on: nothing leaves this server.</p>
          {/if}
          <button
            type="button"
            class="dash-btn composer__posse-test"
            data-variant="secondary"
            data-size="sm"
            disabled={saving || posseVerifying}
            onclick={onTestPosseCredentials}
          >
            {#if posseVerifying}
              <span class="composer__spinner" aria-hidden="true"></span>
              Testing…
            {:else}
              <DashIcon name="plug" size={15} />
              Test connections
            {/if}
          </button>
        </section>
      </div>
    </aside>
  </div>
</form>

{#if deleteAction}
  <form
    id={deleteFormId}
    method="post"
    action={deleteAction}
    hidden
    data-confirm={`“${title || "Untitled"}” and its translations and comments are deleted for good. This cannot be undone.`}
    data-confirm-title="Delete this post?"
    data-confirm-label="Delete"
    data-confirm-tone="danger"
    onsubmit={(e) => {
      // Second pass, after the confirm dialog: the page is going away on purpose.
      if (e.currentTarget.dataset.confirmed === "true") leaving = true
    }}
  ></form>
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
  /*
   * Post editor. Built on the console tokens in styles/dash.css: selection is a fill and a
   * heavier weight (never a coloured edge), controls are 40px on touch, motion is short.
   */
  .composer {
    --composer-bar-h: 52px;
    --composer-tool-h: 30px;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    container: composer / inline-size;
    font-size: var(--dash-text);
  }

  @media (pointer: coarse) {
    .composer {
      --composer-bar-h: 56px;
      --composer-tool-h: 40px;
    }
  }

  /* ── Sticky save bar ── */
  .composer__bar {
    position: sticky;
    top: var(--dash-topbar-height, 56px);
    z-index: 15;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: var(--composer-bar-h);
    padding: 0 28px 0 20px;
    background: color-mix(in oklab, var(--color-surface) 92%, transparent);
    backdrop-filter: saturate(1.4) blur(10px);
    -webkit-backdrop-filter: saturate(1.4) blur(10px);
    border-bottom: 1px solid var(--color-border);
  }

  .composer__bar-lead,
  .composer__bar-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .composer__bar-lead {
    flex: 1;
    min-width: 0;
    gap: 10px;
  }

  .composer__bar-actions {
    flex-shrink: 0;
  }

  .composer__bar-title {
    flex-shrink: 0;
    color: var(--color-primary);
    font-size: var(--dash-text);
    font-weight: 600;
    white-space: nowrap;
  }

  .composer__bar-narrow {
    display: none;
  }

  .composer__save {
    min-width: 96px;
    margin-left: 4px;
  }

  .composer__state {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    margin: 0;
    color: var(--color-secondary);
    font-size: var(--dash-text-sm);
    font-weight: 500;
    line-height: 1.4;
  }

  .composer__state-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .composer__state[data-state="saved"] :global(.dash-icon) {
    color: var(--dash-good);
  }

  .composer__state[data-state="dirty"] {
    color: var(--color-primary);
  }

  .composer__state[data-state="failed"] {
    padding: 4px 10px 4px 8px;
    border-radius: 999px;
    background: var(--dash-urgent-soft);
    color: var(--dash-urgent);
    font-weight: 550;
  }

  .composer__dot {
    width: 8px;
    height: 8px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--dash-soon);
  }

  .composer__spinner {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    border: 2px solid color-mix(in oklab, currentColor 25%, transparent);
    border-top-color: currentColor;
    border-radius: 50%;
    animation: composer-spin 0.8s linear infinite;
  }

  @keyframes composer-spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* ── Layout ── */
  .composer__grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--dash-right-sidebar-width, 300px);
    gap: 0;
    flex: 1;
    min-height: 0;
    align-items: stretch;
  }

  .composer__main {
    min-width: 0;
    padding: 24px 28px 64px;
  }

  .composer__column {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
    max-width: 920px;
    margin: 0 auto;
  }

  /* ── Labels, help text and inputs ── */
  .composer :global(label),
  .composer :global(.cover-field__label) {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    color: var(--color-primary);
    font-size: var(--dash-text-sm);
    font-weight: 550;
    letter-spacing: 0;
    line-height: 1.4;
    text-transform: none;
  }

  .composer__optional {
    color: var(--color-secondary);
    font-size: var(--dash-text-xs);
    font-weight: 450;
  }

  .composer__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .composer__help {
    max-width: 68ch;
    margin: 0;
    color: var(--color-secondary);
    font-size: var(--dash-text-xs);
    line-height: 1.5;
    letter-spacing: 0;
    text-wrap: pretty;
  }

  .composer__help--tight {
    margin-top: -4px;
  }

  .composer__field > input,
  .composer__field > textarea,
  .composer__url-row > input,
  .composer__vis-panel > input,
  .composer__select > select,
  .composer :global(.slug-field__input-wrap input) {
    min-height: 40px;
    padding: 8px 12px;
    border-color: var(--color-border-strong);
    font-size: 0.9375rem;
  }

  .composer__field > textarea {
    min-height: 4.5rem;
    line-height: 1.5;
  }

  .composer__vis-panel > input[type="datetime-local"] {
    width: 100%;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-primary);
    font-family: inherit;
  }

  .composer .composer__title-input {
    padding: 10px 12px;
    font-size: 1.1875rem;
    font-weight: 650;
    letter-spacing: -0.012em;
  }

  .composer__title-input::placeholder {
    font-weight: 500;
  }

  @media (pointer: coarse) {
    .composer__field > input,
    .composer__field > textarea,
    .composer__url-row > input,
    .composer__vis-panel > input,
    .composer__select > select,
    .composer :global(.slug-field__input-wrap input) {
      font-size: 16px;
    }

    .composer .composer__title-input {
      font-size: 1.1875rem;
    }
  }

  .composer__url-row {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }

  .composer__url-row > input {
    flex: 1;
    min-width: 0;
  }

  .composer__url-row > :global(.dash-btn) {
    height: auto;
    min-height: 40px;
    flex-shrink: 0;
  }

  .composer__select {
    position: relative;
    display: flex;
    align-items: center;
  }

  .composer__select > select {
    padding-right: 32px;
    appearance: none;
    -webkit-appearance: none;
    cursor: pointer;
  }

  .composer__select > :global(.dash-icon) {
    position: absolute;
    right: 10px;
    color: var(--color-secondary);
    pointer-events: none;
  }

  .composer__select--sm {
    flex: 1;
    min-width: 0;
  }

  .composer__select--sm > select {
    min-height: 32px;
    padding-top: 4px;
    padding-bottom: 4px;
    font-size: var(--dash-text-sm);
  }

  @media (pointer: coarse) {
    .composer__select--sm > select {
      min-height: 40px;
      font-size: 16px;
    }
  }

  /* ── Notices (preview link, Lily) ── */
  .composer__notice {
    display: flex;
    align-items: center;
    gap: 10px 12px;
    flex-wrap: wrap;
    padding: 10px 12px 10px 14px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .composer__notice-icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    border-radius: var(--radius-md);
    background: var(--dash-setup-soft);
    color: var(--dash-setup);
  }

  .composer__notice[data-tone="ai"] .composer__notice-icon {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .composer__notice[data-tone="error"] .composer__notice-icon {
    background: var(--dash-urgent-soft);
    color: var(--dash-urgent);
  }

  .composer__notice-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1 1 220px;
    min-width: 0;
  }

  .composer .composer__notice-title {
    color: var(--color-primary);
    font-size: var(--dash-text-sm);
    font-weight: 600;
  }

  .composer__notice-detail {
    color: var(--color-secondary);
    font-size: var(--dash-text-xs);
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .composer__notice-link,
  .composer__notice-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .composer__notice-link {
    flex: 1 1 300px;
    min-width: 0;
  }

  .composer__notice-link > input {
    flex: 1;
    min-width: 0;
    height: var(--dash-control-h);
    padding: 0 10px;
    border-color: var(--color-border-strong);
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: var(--dash-text-xs);
    text-overflow: ellipsis;
  }

  /* ── Type picker ── */
  .composer__type {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .composer__type-seg {
    width: fit-content;
  }

  /* ── Content card ── */
  .composer__card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    flex-wrap: wrap;
    padding: 8px 10px;
    border-bottom: 1px solid var(--color-border);
  }

  .composer__tabs-wrap,
  .composer__tabs,
  .composer__card-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .composer__card-actions {
    gap: 6px;
  }

  .composer__tab {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 10px 0 8px;
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-secondary);
    font-size: var(--dash-text-sm);
    font-weight: 500;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .composer__tab:hover {
    opacity: 1;
    background: var(--dash-fill-hover);
    color: var(--color-primary);
  }

  .composer__tab:active {
    transform: none;
    filter: none;
  }

  .composer__tab[aria-selected="true"] {
    background: var(--dash-fill-active);
    color: var(--color-primary);
    font-weight: 650;
  }

  .composer__tab-note {
    color: var(--color-secondary);
    font-size: 0.6875rem;
    font-weight: 500;
  }

  .composer__lang-code {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 18px;
    padding: 0 4px;
    flex-shrink: 0;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-size: 0.625rem;
    font-weight: 650;
    letter-spacing: 0.04em;
    line-height: 1;
    text-transform: uppercase;
  }

  .composer .composer__add-lang {
    position: relative;
    gap: 4px;
    height: 32px;
    padding-left: 8px;
    border-radius: var(--radius-md);
    color: var(--color-secondary);
    font-weight: 500;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .composer .composer__add-lang:hover,
  .composer .composer__add-lang:focus-within {
    background: var(--dash-fill-hover);
    color: var(--color-primary);
  }

  .composer__add-lang > select {
    width: auto;
    height: 100%;
    padding: 0 10px 0 0;
    border: none;
    background: transparent;
    color: inherit;
    font-size: var(--dash-text-sm);
    font-weight: 500;
    appearance: none;
    -webkit-appearance: none;
    cursor: pointer;
  }

  @media (pointer: coarse) {
    .composer__tab,
    .composer .composer__add-lang {
      height: 40px;
    }

    .composer__add-lang > select {
      font-size: 16px;
    }
  }

  .composer__fields {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 18px 16px 20px;
  }

  /* The "link a note" tool shares a line with the editor's own label. */
  .composer__editor {
    position: relative;
  }

  .composer__editor-tool {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 1;
  }

  .composer__editor :global(.markdown-editor__label) {
    min-height: var(--composer-tool-h);
  }

  /* The editor's selected tab is the lighter, heavier one: no accent line on top of it. */
  .composer :global(.markdown-editor__tab[aria-selected="true"]::after) {
    display: none;
  }

  /* On touch screens the editor's own toolbar gets 40px targets too. */
  @media (pointer: coarse) {
    .composer :global(.markdown-editor .carta-theme__github .carta-toolbar) {
      height: 44px !important;
      min-height: 44px !important;
      max-height: 44px !important;
    }

    .composer :global(.markdown-editor .carta-theme__github button.carta-icon) {
      width: 40px;
      min-width: 40px;
      height: 40px;
      margin-left: 0;
    }
  }

  /* ── Search engine listing ── */
  .composer__seo {
    border-top: 1px solid var(--color-border);
  }

  .composer__seo-summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 46px;
    padding: 0 16px 0 12px;
    border-radius: 0 0 var(--radius-lg) var(--radius-lg);
    color: var(--color-primary);
    font-size: var(--dash-text-sm);
    font-weight: 600;
    cursor: pointer;
    list-style: none;
    user-select: none;
  }

  .composer__seo-summary::-webkit-details-marker {
    display: none;
  }

  .composer__seo[open] > .composer__seo-summary {
    border-radius: 0;
  }

  .composer__seo-summary :global(.composer__seo-chevron) {
    color: var(--color-secondary);
    transition: transform 160ms var(--ease-out);
  }

  .composer__seo[open] > .composer__seo-summary :global(.composer__seo-chevron) {
    transform: rotate(90deg);
  }

  .composer__seo-state {
    margin-left: auto;
    overflow: hidden;
    color: var(--color-secondary);
    font-size: var(--dash-text-xs);
    font-weight: 450;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .composer__seo-body {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 6px 16px 20px;
  }

  @media (hover: hover) and (pointer: fine) {
    .composer__seo-summary:hover {
      background: var(--color-surface-subtle);
    }
  }

  /* ── Settings sidebar ── */
  .composer__meta {
    position: sticky;
    top: calc(var(--dash-topbar-height, 56px) + var(--composer-bar-h));
    display: flex;
    flex-direction: column;
    height: calc(100dvh - var(--dash-topbar-height, 56px) - var(--composer-bar-h));
    min-width: 0;
    overflow: visible;
    border-left: 1px solid var(--color-border);
    background: var(--color-surface);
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

  @media (hover: hover) and (pointer: fine) {
    .composer__meta-resizer:hover::after {
      background: var(--color-border-strong);
    }
  }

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
  }

  .composer__section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    border-top: 1px solid var(--color-border);
  }

  .composer__section:first-child {
    border-top: none;
  }

  .composer__section-title,
  .composer__sub-title {
    margin: 0;
    color: var(--color-primary);
    font-size: var(--dash-text-sm);
    font-weight: 600;
    letter-spacing: 0;
    line-height: 1.4;
  }

  .composer__sub-title {
    margin-top: 6px;
    font-weight: 550;
  }

  /* Visibility: one list, the chosen row is filled and heavier. */
  .composer__vis {
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .composer__vis-item + .composer__vis-item {
    border-top: 1px solid var(--color-border);
  }

  .composer__vis-item[data-active="true"] {
    background: var(--dash-fill-hover);
  }

  .composer__vis-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 52px;
    padding: 8px 10px;
    border: none;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font-size: inherit;
    font-weight: inherit;
    text-align: left;
    white-space: normal;
    transition: background-color 120ms ease;
  }

  .composer__vis-btn:hover {
    opacity: 1;
  }

  .composer__vis-btn:active {
    transform: none;
    filter: none;
    background: var(--dash-fill-active);
  }

  .composer__vis-btn:focus-visible {
    outline-offset: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .composer__vis-btn:hover {
      background: var(--dash-fill-hover);
    }
  }

  .composer__vis-icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    border-radius: var(--radius-md);
    background: var(--dash-fill-hover);
    color: var(--color-secondary);
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .composer__vis-btn[aria-pressed="true"] .composer__vis-icon {
    background: var(--color-primary);
    color: var(--color-surface);
  }

  .composer__vis-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
    min-width: 0;
  }

  .composer__vis-title {
    color: var(--color-primary);
    font-size: var(--dash-text-sm);
    font-weight: 500;
    line-height: 1.35;
  }

  .composer__vis-btn[aria-pressed="true"] .composer__vis-title {
    font-weight: 650;
  }

  .composer__vis-desc {
    color: var(--color-secondary);
    font-size: var(--dash-text-xs);
    line-height: 1.35;
  }

  .composer__vis-mark {
    display: grid;
    place-items: center;
    width: 18px;
    flex-shrink: 0;
    color: var(--color-tertiary);
  }

  .composer__vis-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 10px 12px 50px;
  }

  .composer__presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Languages */
  .composer__lang-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .composer__lang-row,
  .composer__lang-missing {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 6px 10px;
  }

  .composer__lang-row + .composer__lang-row,
  .composer__lang-missing + .composer__lang-missing {
    border-top: 1px solid var(--color-border);
  }

  .composer__lang-missing {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }

  .composer__lang-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--color-primary);
    font-size: var(--dash-text-sm);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .composer__lang-missing[data-allowed="false"] .composer__lang-name {
    color: var(--color-secondary);
  }

  .composer__lang-done {
    align-items: flex-start;
    line-height: 1.45;
  }

  .composer__lang-done :global(.dash-icon) {
    margin-top: 2px;
  }

  .composer .composer__fallback {
    gap: 8px;
    padding-left: 24px;
    color: var(--color-secondary);
    font-size: var(--dash-text-xs);
    font-weight: 450;
  }

  /* Checkbox rows */
  .composer__checks {
    display: flex;
    flex-direction: column;
  }

  .composer .composer__check {
    gap: 8px;
    min-height: 32px;
    font-weight: 450;
    cursor: pointer;
  }

  .composer__check input[type="checkbox"] {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    margin: 0;
    accent-color: var(--color-tertiary);
  }

  .composer__check-label {
    flex: 1;
    min-width: 0;
  }

  @media (pointer: coarse) {
    .composer .composer__check {
      min-height: 40px;
    }

    .composer__check input[type="checkbox"] {
      width: 20px;
      height: 20px;
    }

    .composer .composer__fallback {
      padding-left: 28px;
    }
  }

  .composer__posse-test {
    align-self: flex-start;
  }

  /* Child fields (slug, cover) follow the same field rhythm. */
  .composer :global(.slug-field__prefix) {
    padding: 8px 10px;
    border-color: var(--color-border-strong);
    background: var(--color-surface-subtle);
    font-size: var(--dash-text-sm);
  }

  .composer :global(.slug-field .meta),
  .composer :global(.cover-field .meta) {
    font-size: var(--dash-text-xs);
    letter-spacing: 0;
  }

  /* ── Narrow: one column, settings under the content ── */
  @container composer (inline-size < 820px) {
    .composer__grid {
      grid-template-columns: 1fr;
    }

    .composer__main {
      padding: 16px 12px 24px;
    }

    .composer__meta {
      position: static;
      height: auto;
      border-left: none;
      border-top: 1px solid var(--color-border);
    }

    .composer__meta-resizer {
      display: none;
    }

    .composer__meta-body {
      overflow-y: visible;
      padding-bottom: 32px;
    }

    .composer__type-seg {
      width: auto;
    }
  }

  @container composer (inline-size < 620px) {
    .composer__bar {
      gap: 6px;
      padding: 0 8px 0 4px;
    }

    .composer__bar-lead {
      gap: 6px;
    }

    .composer__bar-wide,
    .composer__bar-badge {
      display: none;
    }

    .composer__bar-narrow {
      display: inline;
    }

    .composer__back,
    .composer__bar-link {
      width: var(--dash-control-h);
      padding: 0;
    }

    .composer__save {
      min-width: 0;
    }

    .composer__fields {
      padding: 14px 12px 16px;
    }

    .composer__seo-state {
      display: none;
    }

    .composer__editor-tool {
      padding: 0 8px;
    }

    .composer__vis-panel {
      padding-left: 10px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .composer__spinner {
      animation: none;
    }
  }
</style>
