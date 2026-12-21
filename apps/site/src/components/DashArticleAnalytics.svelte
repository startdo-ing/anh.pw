<script lang="ts">
  import { onMount } from "svelte"
  import { LOCALES, localeFlag, localeLabel, type Locale } from "../lib/i18n"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface ArticleStatItem {
    slug: string
    title?: string
    views: number
    uniqueVisitors: number
    avgTimeSeconds: number
    viewsByLanguage: Record<string, number>
  }

  interface AggregatedArticleStats {
    totalViews: number
    totalUniqueVisitors: number
    avgTimeSeconds: number
    viewsByLanguage: Record<string, number>
    topArticles: ArticleStatItem[]
    recentTrending: ArticleStatItem[]
  }

  let range = $state("30daysAgo")
  let languageFilter = $state("all")
  let loading = $state(true)
  let stats = $state<AggregatedArticleStats>({
    totalViews: 0,
    totalUniqueVisitors: 0,
    avgTimeSeconds: 0,
    viewsByLanguage: { vi: 0, en: 0, zh: 0 },
    topArticles: [],
    recentTrending: [],
  })

  async function loadAnalytics() {
    loading = true
    try {
      const res = await fetch(`/api/dash/analytics/articles?range=${range}`)
      const data = await res.json()
      if (res.ok && data.ok) {
        stats = data.stats
      }
    } catch {
      // ignore
    } finally {
      loading = false
    }
  }

  onMount(() => {
    loadAnalytics()
  })

  const filteredArticles = $derived.by(() => {
    if (languageFilter === "all") return stats.topArticles
    return stats.topArticles.filter(
      (a) => a.viewsByLanguage && (a.viewsByLanguage[languageFilter] || 0) > 0,
    )
  })

  function formatTime(seconds: number): string {
    if (!seconds || seconds <= 0) return "0s"
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return m > 0 ? `${m}m ${s}s` : `${s}s`
  }
</script>

<div class="analytics-widget">
  <div class="analytics-header">
    <div class="analytics-title-group">
      <h2 class="analytics-title">📊 Article Analytics & Performance</h2>
      <p class="analytics-subtitle">Audience engagement, total pageviews, and multilingual reach powered by GA4.</p>
    </div>

    <div class="analytics-controls">
      <select bind:value={range} onchange={loadAnalytics} class="control-select">
        <option value="7daysAgo">Last 7 Days</option>
        <option value="30daysAgo">Last 30 Days</option>
        <option value="90daysAgo">Last 90 Days</option>
      </select>

      <select bind:value={languageFilter} class="control-select">
        <option value="all">All Languages</option>
        {#each LOCALES as loc}
          <option value={loc}>{localeFlag(loc)} {localeLabel(loc)}</option>
        {/each}
      </select>
    </div>
  </div>

  {#if loading}
    <div class="loading-state">Loading Google Analytics statistics…</div>
  {:else}
    <!-- Summary Metrics Cards -->
    <div class="metrics-grid">
      <div class="metric-card">
        <span class="metric-value">{stats.totalViews.toLocaleString()}</span>
        <span class="metric-label">Total Article Views</span>
      </div>
      <div class="metric-card">
        <span class="metric-value">{stats.totalUniqueVisitors.toLocaleString()}</span>
        <span class="metric-label">Unique Readers</span>
      </div>
      <div class="metric-card">
        <span class="metric-value">{formatTime(stats.avgTimeSeconds)}</span>
        <span class="metric-label">Avg. Time on Page</span>
      </div>
      <div class="metric-card">
        <div class="lang-pills-row">
          {#each Object.entries(stats.viewsByLanguage) as [code, count]}
            <span class="lang-tag" title={`${count} views in ${code.toUpperCase()}`}>
              {localeFlag(code as Locale) || "🌐"} {code.toUpperCase()}: <strong>{count}</strong>
            </span>
          {/each}
        </div>
        <span class="metric-label" style="margin-top: 6px;">Views by Language</span>
      </div>
    </div>

    <!-- Top Articles Table -->
    <div class="articles-table-wrap">
      <div class="table-header-title">
        <h3>🏆 Top Performing Articles</h3>
      </div>
      <table class="table">
        <thead>
          <tr>
            <th>Article</th>
            <th style="text-align: right;">Total Views</th>
            <th style="text-align: right;">Unique Visitors</th>
            <th style="text-align: right;">Avg. Time</th>
            <th>Language Breakdown</th>
          </tr>
        </thead>
        {#if filteredArticles.length === 0}
          <tbody>
            <tr>
              <td colspan="5" style="text-align: center; color: var(--color-secondary); padding: var(--spacing-lg);">
                No article views recorded in this period yet.
              </td>
            </tr>
          </tbody>
        {:else}
          <VirtualWindow
            items={filteredArticles}
            getKey={(art) => art.slug}
            layout="table"
            estimateSize={56}
            gap={0}
            colSpan={5}
          >
            {#snippet item(art)}
              <tr>
                <td>
                  <a href={`/posts/${art.slug}`} target="_blank" class="article-title-link">
                    {art.title || art.slug} ↗
                  </a>
                </td>
                <td style="text-align: right; font-weight: 600;">{art.views.toLocaleString()}</td>
                <td style="text-align: right;">{art.uniqueVisitors.toLocaleString()}</td>
                <td style="text-align: right;" class="meta">{formatTime(art.avgTimeSeconds)}</td>
                <td>
                  <div class="table-lang-breakdown">
                    {#each Object.entries(art.viewsByLanguage) as [loc, v]}
                      <span class="breakdown-chip">
                        {localeFlag(loc as Locale) || "🌐"} {loc}: {v}
                      </span>
                    {/each}
                  </div>
                </td>
              </tr>
            {/snippet}
          </VirtualWindow>
        {/if}
      </table>
    </div>
  {/if}
</div>

<style>
  .analytics-widget {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--spacing-lg);
    margin-bottom: var(--spacing-xl);
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05));
  }

  .analytics-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--spacing-md);
    margin-bottom: var(--spacing-lg);
    flex-wrap: wrap;
  }

  .analytics-title {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
  }

  .analytics-subtitle {
    margin: 4px 0 0;
    font-size: 0.85rem;
    color: var(--color-secondary);
  }

  .analytics-controls {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
  }

  .control-select {
    padding: 6px 10px;
    font-size: 0.82rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg);
    color: var(--color-primary);
  }

  .loading-state {
    text-align: center;
    padding: var(--spacing-xl);
    color: var(--color-secondary);
    font-size: 0.9rem;
  }

  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: var(--spacing-md);
    margin-bottom: var(--spacing-lg);
  }

  .metric-card {
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  .metric-value {
    font-size: 1.75rem;
    font-weight: 700;
    color: var(--color-primary);
    line-height: 1;
  }

  .metric-label {
    font-size: 0.72rem;
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    font-weight: 600;
    margin-top: 6px;
  }

  .lang-pills-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .lang-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    font-size: 0.75rem;
    color: var(--color-primary);
  }

  .articles-table-wrap {
    margin-top: var(--spacing-md);
  }

  .table-header-title h3 {
    margin: 0 0 var(--spacing-sm) 0;
    font-size: 0.95rem;
    font-weight: 600;
  }

  .article-title-link {
    font-weight: 500;
    color: var(--color-primary);
    text-decoration: none;
  }

  .article-title-link:hover {
    color: var(--color-tertiary);
    text-decoration: underline;
  }

  .table-lang-breakdown {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .breakdown-chip {
    font-size: 0.72rem;
    padding: 2px 6px;
    background: var(--color-bg-subtle, rgba(0,0,0,0.03));
    border-radius: var(--radius-sm);
    color: var(--color-secondary);
  }
</style>
