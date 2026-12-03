<script lang="ts">
  import { onMount } from "svelte"
  import { localeFlag, localeLabel, type Locale, type Messages } from "../lib/i18n"
  import ShareButton from "./ShareButton.svelte"

  export interface ArticleTranslationData {
    title: string
    summary: string | null
    bodyHtml: string
  }

  interface Props {
    articleId: string
    slug: string
    primaryLocale: string
    initialLocale: string
    availableLocales?: string[]
    translations?: Record<string, ArticleTranslationData>
    unlocked?: boolean
    shareUrl?: string
    showShareButton?: boolean
    messages?: Messages
  }

  const {
    articleId,
    slug,
    primaryLocale,
    initialLocale,
    availableLocales = [],
    translations = {},
    unlocked = true,
    shareUrl,
    showShareButton = true,
    messages,
  }: Props = $props()

  let selectedLocale = $state<string | null>(null)
  const currentLocale = $derived(selectedLocale ?? initialLocale)

  const activeContent = $derived<ArticleTranslationData>(
    translations[currentLocale] ??
      translations[primaryLocale] ?? { title: "", summary: null, bodyHtml: "" },
  )

  const shareLabel = $derived(
    messages?.["post.share"] ??
      (currentLocale === "vi"
        ? "Chia sẻ bài viết"
        : currentLocale === "zh"
          ? "分享文章"
          : "Share article"),
  )
  const copiedLabel = $derived(
    messages?.["toast.copiedSharedView"] ??
      (currentLocale === "vi"
        ? "Đã chép link SharedView!"
        : currentLocale === "zh"
          ? "已复制独立分享页链接！"
          : "Copied SharedView link!"),
  )
  const readInLabel = $derived(
    messages?.["post.readIn"] ??
      (currentLocale === "vi"
        ? "Đọc bằng:"
        : currentLocale === "zh"
          ? "阅读语言："
          : "Read in:"),
  )
  const articleLangLabel = $derived(
    messages?.["post.articleLanguage"] ??
      (currentLocale === "vi"
        ? "Ngôn ngữ bài viết"
        : currentLocale === "zh"
          ? "文章语言"
          : "Article Language"),
  )
  const effectiveShareUrl = $derived(
    shareUrl && currentLocale !== primaryLocale
      ? `${shareUrl}?lang=${encodeURIComponent(currentLocale)}`
      : shareUrl,
  )

  function trackArticleView(localeToTrack: string, titleToTrack: string) {
    const win = typeof window !== "undefined" ? (window as Window & { gtag?: (...args: unknown[]) => void }) : null
    if (win && typeof win.gtag === "function") {
      win.gtag("event", "article_view", {
        article_id: articleId,
        article_slug: slug,
        article_lang: localeToTrack,
        article_title: titleToTrack,
        page_location: window.location.href,
      })
    }
  }

  function updateEditLinks(targetLocale: string) {
    if (typeof document === "undefined") return
    const editLinks = document.querySelectorAll<HTMLAnchorElement>(".post-edit, .post-edit-link")
    for (const link of editLinks) {
      try {
        const u = new URL(link.href, window.location.origin)
        if (targetLocale && targetLocale !== primaryLocale) {
          u.searchParams.set("lang", targetLocale)
        } else {
          u.searchParams.delete("lang")
        }
        link.href = u.pathname + u.search
      } catch {
        // ignore invalid href
      }
    }
  }

  function switchLanguage(targetLocale: string) {
    if (targetLocale === currentLocale) return
    selectedLocale = targetLocale

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href)
      url.searchParams.set("lang", targetLocale)
      window.history.replaceState({}, "", url.toString())
    }

    updateEditLinks(targetLocale)
    trackArticleView(targetLocale, activeContent.title)
  }

  onMount(() => {
    trackArticleView(currentLocale, activeContent.title)
    updateEditLinks(currentLocale)
  })
</script>

<div class="article-multilingual-wrapper">
  {#if availableLocales.length > 1}
    <div class="article-lang-switcher" aria-label={articleLangLabel}>
      <span class="switcher-icon" aria-hidden="true">🌐</span>
      <span class="switcher-label">{readInLabel}</span>
      <div class="switcher-pills" role="tablist">
        {#each availableLocales as loc (loc)}
          <button
            type="button"
            role="tab"
            aria-selected={loc === currentLocale}
            class={["lang-pill", loc === currentLocale && "lang-pill--active"]}
            onclick={() => switchLanguage(loc)}
          >
            <span class="pill-flag" aria-hidden="true">{localeFlag(loc as Locale) || "🌐"}</span>
            <span class="pill-name">{localeLabel(loc as Locale) || loc.toUpperCase()}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <h1 class="article-heading">
    <span>{activeContent.title}</span>
    {#if showShareButton}
      <ShareButton
        title={activeContent.title}
        text={activeContent.summary || activeContent.title}
        url={effectiveShareUrl}
        {shareLabel}
        {copiedLabel}
      />
    {/if}
  </h1>

  {#if activeContent.summary}
    <p class="post-summary">{activeContent.summary}</p>
  {/if}

  {#if unlocked && activeContent.bodyHtml}
    <div class="prose" style="margin-top: var(--spacing-lg);">
      {@html activeContent.bodyHtml}
    </div>
  {/if}
</div>

<style>
  .article-multilingual-wrapper {
    width: 100%;
  }

  .article-lang-switcher {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    max-width: 100%;
    gap: 8px;
    margin-bottom: var(--spacing-md);
    padding: 4px 10px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full, 9999px);
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.04));
  }

  .switcher-icon {
    font-size: 0.95rem;
    line-height: 1;
  }

  .switcher-label {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .switcher-pills {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .lang-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    font-size: 0.82rem;
    font-weight: 500;
    border-radius: var(--radius-full, 9999px);
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    transition:
      background-color 150ms ease,
      color 150ms ease;
  }

  .lang-pill:hover {
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    color: var(--color-primary);
  }

  .lang-pill--active {
    background: var(--color-primary);
    color: var(--color-surface);
    font-weight: 600;
  }

  .lang-pill--active:hover {
    background: var(--color-primary);
    color: var(--color-surface);
  }

  .article-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .article-heading :global(.share-button) {
    margin-left: 10px;
  }
</style>
