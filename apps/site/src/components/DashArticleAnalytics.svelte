<script lang="ts">
  import { onMount } from "svelte"
  import { LOCALES, localeLabel } from "../lib/i18n"
  import DashIcon from "./dash/DashIcon.svelte"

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

  type RangeKey = "7d" | "30d" | "90d"

  interface Props {
    /** Google Analytics Data API credentials were found on the server. */
    configured?: boolean
    /** A tracking tag is installed on the public pages. */
    trackingOn?: boolean
    /** Initial values, read from the page address by the server. */
    initialRange?: string
    initialLanguage?: string
  }

  const {
    configured = true,
    trackingOn = true,
    initialRange = "30d",
    initialLanguage = "all",
  }: Props = $props()

  const RANGES: Array<{ key: RangeKey; api: string; label: string }> = [
    { key: "7d", api: "7daysAgo", label: "Last 7 days" },
    { key: "30d", api: "30daysAgo", label: "Last 30 days" },
    { key: "90d", api: "90daysAgo", label: "Last 90 days" },
  ]
  const TOP_LIMIT = 8

  let pickedRange = $state<RangeKey | null>(null)
  let pickedLanguage = $state<string | null>(null)
  const range = $derived<RangeKey>(
    pickedRange ?? (RANGES.some((r) => r.key === initialRange) ? (initialRange as RangeKey) : "30d"),
  )
  const languageFilter = $derived(
    pickedLanguage ??
      ((LOCALES as readonly string[]).includes(initialLanguage) ? initialLanguage : "all"),
  )

  let status = $state<"loading" | "ready" | "error">("loading")
  let showAll = $state(false)
  let stats = $state.raw<AggregatedArticleStats | null>(null)
  let requestId = 0

  async function loadAnalytics() {
    if (!configured) return
    const current = ++requestId
    status = "loading"
    const api = RANGES.find((r) => r.key === range)?.api ?? "30daysAgo"
    try {
      const res = await fetch(`/api/dash/analytics/articles?range=${api}`)
      const data = await res.json()
      if (current !== requestId) return
      if (res.ok && data.ok) {
        stats = data.stats
        status = "ready"
      } else {
        status = "error"
      }
    } catch {
      if (current === requestId) status = "error"
    }
  }

  // The selection lives in the address so a reload or a shared link keeps it.
  function syncAddress() {
    const url = new URL(window.location.href)
    if (range === "30d") url.searchParams.delete("views")
    else url.searchParams.set("views", range)
    if (languageFilter === "all") url.searchParams.delete("viewsLang")
    else url.searchParams.set("viewsLang", languageFilter)
    history.replaceState(history.state, "", url)
  }

  function onRangeChange(event: Event & { currentTarget: HTMLSelectElement }) {
    pickedRange = event.currentTarget.value as RangeKey
    syncAddress()
    loadAnalytics()
  }

  function onLanguageChange(event: Event & { currentTarget: HTMLSelectElement }) {
    pickedLanguage = event.currentTarget.value
    syncAddress()
  }

  onMount(() => {
    loadAnalytics()
  })

  const filteredArticles = $derived.by(() => {
    const all = stats?.topArticles ?? []
    if (languageFilter === "all") return all
    return all.filter((a) => (a.viewsByLanguage?.[languageFilter] ?? 0) > 0)
  })
  const visibleArticles = $derived(showAll ? filteredArticles : filteredArticles.slice(0, TOP_LIMIT))
  const languageEntries = $derived(
    Object.entries(stats?.viewsByLanguage ?? {}).filter(([, value]) => value > 0),
  )

  function formatTime(seconds: number): string {
    if (!seconds || seconds <= 0) return "0s"
    const m = Math.floor(seconds / 60)
    const s = Math.round(seconds % 60)
    return m > 0 ? `${m}m ${s}s` : `${s}s`
  }
</script>

<section class="dash-card analytics" aria-labelledby="dash-analytics-title">
  <div class="dash-card__head">
    <h2 class="dash-card__title" id="dash-analytics-title">
      <DashIcon name="chart" />
      Page views
    </h2>
    {#if configured}
      <div class="analytics__controls">
        <label class="dash-field dash-field--select">
          <span class="dash-sr-only">Period</span>
          <select value={range} onchange={onRangeChange}>
            {#each RANGES as option (option.key)}
              <option value={option.key}>{option.label}</option>
            {/each}
          </select>
          <DashIcon name="chevrons-up-down" size={13} />
        </label>
        <label class="dash-field dash-field--select">
          <span class="dash-sr-only">Language</span>
          <select value={languageFilter} onchange={onLanguageChange}>
            <option value="all">All languages</option>
            {#each LOCALES as loc (loc)}
              <option value={loc}>{localeLabel(loc)}</option>
            {/each}
          </select>
          <DashIcon name="chevrons-up-down" size={13} />
        </label>
      </div>
    {/if}
  </div>

  {#if !configured}
    <div class="dash-empty" data-size="sm">
      <span class="dash-empty__icon"><DashIcon name="chart" size={18} /></span>
      <p class="dash-empty__title">Page views are not connected</p>
      <p class="dash-empty__text">
        {#if trackingOn}
          The tracking tag is installed, but the console cannot read the numbers yet. Add Google
          Analytics Data API credentials on the server (<code>GA_CREDENTIALS_JSON</code> or
          <code>GA_KEY_FILE</code>) and views, readers and top articles appear here.
        {:else}
          Two steps: install a Google Analytics tag in settings, then add Data API credentials on
          the server (<code>GA_CREDENTIALS_JSON</code> or <code>GA_KEY_FILE</code>).
        {/if}
      </p>
      {#if !trackingOn}
        <div class="dash-empty__actions">
          <a class="dash-btn" data-variant="secondary" data-size="sm" href="/dash/settings">
            Install the tracking tag
          </a>
        </div>
      {/if}
    </div>
  {:else if status === "error"}
    <div class="dash-empty" data-size="sm">
      <span class="dash-empty__icon"><DashIcon name="alert" size={18} /></span>
      <p class="dash-empty__title">Could not load page views</p>
      <p class="dash-empty__text">Google Analytics did not answer. Nothing was changed.</p>
      <div class="dash-empty__actions">
        <button type="button" class="dash-btn" data-variant="secondary" data-size="sm" onclick={loadAnalytics}>
          <DashIcon name="refresh" size={14} />
          Try again
        </button>
      </div>
    </div>
  {:else}
    <div class="analytics__metrics" aria-busy={status === "loading"}>
      <div class="analytics__metric">
        <span class="analytics__label">Views</span>
        <span class="analytics__value" class:is-loading={status === "loading"}>
          {stats ? stats.totalViews.toLocaleString("en-US") : "–"}
        </span>
      </div>
      <div class="analytics__metric">
        <span class="analytics__label">Readers</span>
        <span class="analytics__value" class:is-loading={status === "loading"}>
          {stats ? stats.totalUniqueVisitors.toLocaleString("en-US") : "–"}
        </span>
      </div>
      <div class="analytics__metric">
        <span class="analytics__label">Average time on page</span>
        <span class="analytics__value" class:is-loading={status === "loading"}>
          {stats ? formatTime(stats.avgTimeSeconds) : "–"}
        </span>
      </div>
      <div class="analytics__metric">
        <span class="analytics__label">By language</span>
        <span class="analytics__langs" class:is-loading={status === "loading"}>
          {#if languageEntries.length === 0}
            <span class="analytics__lang-empty">{stats ? "No views yet" : "–"}</span>
          {:else}
            {#each languageEntries as [code, count] (code)}
              <span class="analytics__lang">
                <abbr title={LOCALES.includes(code as (typeof LOCALES)[number]) ? localeLabel(code as (typeof LOCALES)[number]) : code}>{code.toUpperCase()}</abbr>
                <strong>{count.toLocaleString("en-US")}</strong>
              </span>
            {/each}
          {/if}
        </span>
      </div>
    </div>

    {#if stats && filteredArticles.length === 0}
      <div class="dash-empty" data-size="sm">
        <p class="dash-empty__title">No article views in this period</p>
        <p class="dash-empty__text">
          {languageFilter === "all"
            ? "Try a longer period, or check that the tracking tag is installed."
            : "No views for this language. Switch back to all languages."}
        </p>
      </div>
    {:else if stats}
      <div class="dash-table-wrap">
        <table class="dash-table">
          <thead>
            <tr>
              <th scope="col">Top articles</th>
              <th scope="col" data-num>Views</th>
              <th scope="col" data-num class="dash-col-md">Readers</th>
              <th scope="col" data-num class="dash-col-md">Avg. time</th>
              <th scope="col" class="dash-col-lg">Languages</th>
            </tr>
          </thead>
          <tbody>
            {#each visibleArticles as art (art.slug)}
              <tr>
                <td class="dash-table__main">
                  <a
                    class="dash-table__title"
                    href={`/posts/${art.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {art.title || art.slug}
                  </a>
                </td>
                <td data-num><strong>{art.views.toLocaleString("en-US")}</strong></td>
                <td data-num class="dash-col-md">{art.uniqueVisitors.toLocaleString("en-US")}</td>
                <td data-num class="dash-col-md dash-table__muted">{formatTime(art.avgTimeSeconds)}</td>
                <td class="dash-col-lg dash-table__muted">
                  {Object.entries(art.viewsByLanguage)
                    .filter(([, v]) => v > 0)
                    .map(([loc, v]) => `${loc.toUpperCase()} ${v}`)
                    .join(" · ")}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if filteredArticles.length > TOP_LIMIT}
        <div class="dash-card__foot">
          <button type="button" class="dash-btn" data-variant="ghost" data-size="sm" onclick={() => (showAll = !showAll)}>
            {showAll ? "Show fewer" : `Show all ${filteredArticles.length}`}
          </button>
        </div>
      {/if}
    {:else}
      <p class="analytics__loading">Loading page views…</p>
    {/if}
  {/if}
</section>

<style>
  .analytics__controls {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .analytics__controls :global(select) {
    height: 30px;
    font-size: 0.75rem;
  }

  @media (pointer: coarse) {
    .analytics__controls :global(select) {
      height: 40px;
    }
  }

  .analytics__metrics {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1px;
    background: var(--color-border);
    border-bottom: 1px solid var(--color-border);
  }

  .analytics__metric {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 14px 16px;
    background: var(--color-surface);
  }

  .analytics__label {
    color: var(--color-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
  }

  .analytics__value {
    font-size: 1.5rem;
    font-weight: 650;
    line-height: 1.1;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    transition: opacity 160ms ease;
  }

  .is-loading {
    opacity: 0.4;
  }

  .analytics__langs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    min-height: 1.65rem;
    align-items: center;
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
    transition: opacity 160ms ease;
  }

  .analytics__lang abbr {
    color: var(--color-secondary);
    text-decoration: none;
    margin-right: 4px;
  }

  .analytics__lang-empty {
    color: var(--color-secondary);
  }

  .analytics__loading {
    margin: 0;
    padding: 28px 16px;
    color: var(--color-secondary);
    font-size: 0.8125rem;
    text-align: center;
  }

  .analytics :global(.dash-table-wrap) {
    border: none;
    border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  }

  @media (max-width: 720px) {
    .analytics__metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
