<script lang="ts">
  import { onMount } from "svelte"
  import { LOCALES, localeFlag, localeLabel, type Locale } from "../lib/i18n"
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
    availableLocales: string[]
    translations: Record<string, ArticleTranslationData>
    unlocked?: boolean
  }

  const {
    articleId,
    slug,
    primaryLocale,
    initialLocale,
    availableLocales,
    translations,
    unlocked = true,
  }: Props = $props()

  let currentLocale = $state(initialLocale)

  const activeContent = $derived<ArticleTranslationData>(
    translations[currentLocale] ?? translations[primaryLocale] ?? { title: "", summary: null, bodyHtml: "" }
  )

  const shareLabel = $derived(
    currentLocale === "vi"
      ? "Chia sẻ bài viết"
      : currentLocale === "zh"
        ? "分享文章"
        : "Share article"
  )
  const copiedLabel = $derived(
    currentLocale === "vi"
      ? "Đã sao chép liên kết!"
      : currentLocale === "zh"
        ? "链接已复制！"
        : "Link copied!"
  )

  function trackArticleView(localeToTrack: string, titleToTrack: string) {
    if (typeof window !== "undefined" && typeof (window as any).gtag === "function") {
      (window as any).gtag("event", "article_view", {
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
        // ignore
      }
    }
  }

  function switchLanguage(targetLocale: string) {
    if (targetLocale === currentLocale) return
    currentLocale = targetLocale

    // Update query string without reloading page, preserving scroll position
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href)
      url.searchParams.set("lang", targetLocale)
      window.history.replaceState({}, "", url.toString())
    }

    updateEditLinks(targetLocale)
    trackArticleView(targetLocale, activeContent.title)
  }

  onMount(() => {
    // Initial page view event tracking in GA
    trackArticleView(currentLocale, activeContent.title)
    updateEditLinks(currentLocale)
  })
</script>

<div class="article-multilingual-wrapper">
  {#if availableLocales.length > 1}
    <div class="article-lang-switcher" aria-label="Article Language">
      <span class="switcher-icon" aria-hidden="true">🌐</span>
      <span class="switcher-label">Read in:</span>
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
    <ShareButton
      title={activeContent.title}
      text={activeContent.summary || activeContent.title}
      {shareLabel}
      {copiedLabel}
    />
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
    gap: 8px;
    margin-bottom: var(--spacing-md);
    padding: 4px 10px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full, 9999px);
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.04));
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
    gap: 5px;
    padding: 3px 8px;
    border-radius: var(--radius-full, 9999px);
    border: 1px solid transparent;
    background: transparent;
    font-size: 0.78rem;
    font-weight: 500;
    color: var(--color-secondary);
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .lang-pill:hover {
    color: var(--color-primary);
    background: var(--color-bg-subtle, rgba(0,0,0,0.04));
  }

  .lang-pill--active {
    color: var(--color-primary);
    background: var(--color-bg);
    border-color: var(--color-border);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0,0,0,0.06);
  }

  .pill-flag {
    font-size: 0.85rem;
    line-height: 1;
  }

  .article-heading {
    margin-top: var(--spacing-sm);
    margin-bottom: var(--spacing-sm);
    font-size: 2.25rem;
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: -0.02em;
  }

  @media (max-width: 640px) {
    .article-heading {
      font-size: 1.75rem;
    }
  }
</style>
