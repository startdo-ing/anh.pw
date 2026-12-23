<script lang="ts">
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog"
  import { createTranslator, localeToDateLocale, type Locale } from "../lib/i18n"
  import type { MessageKey } from "../lib/i18n/messages"
  import {
    DEEPSEEK_MODEL_PRICES,
    DEEPSEEK_PRICING_URL,
    formatCountdown,
    formatUsdPerMillion,
    getDeepSeekPriceSnapshot,
    VIETNAM_TIME_ZONE,
  } from "../lib/deepseek/pricingSchedule"
  import { getDayLunarAlmanac } from "../lib/lunar/vietnameseLunar"
  import type { SidebarStats } from "../lib/notes/listing"
  import type { ProjectedScheduleOccurrence } from "../lib/relationships/scheduleResolver"

  interface Props {
    open: boolean
    locale: Locale
    stats: SidebarStats
    upcoming: ProjectedScheduleOccurrence[]
    relationshipsReady: boolean
    onClose: () => void
    onOpenLunar: () => void
    onOpenOccurrence: (occurrence: ProjectedScheduleOccurrence) => void
    onOpenView: (view: "people" | "tasks" | "timeline" | "trash") => void
  }

  const {
    open,
    locale,
    stats,
    upcoming,
    relationshipsReady,
    onClose,
    onOpenLunar,
    onOpenOccurrence,
    onOpenView,
  }: Props = $props()

  const translator = $derived(createTranslator(locale))
  const t = $derived(translator.t)
  const dateLocale = $derived(localeToDateLocale(locale))

  let nowMs = $state(Date.now())
  const now = $derived(new Date(nowMs))
  const snapshot = $derived(getDeepSeekPriceSnapshot(now))
  const almanac = $derived(getDayLunarAlmanac(snapshot.vietnam.dateStr))
  const remaining = $derived(formatCountdown(snapshot.msUntilChange))
  const weekdayLabel = $derived(
    new Intl.DateTimeFormat(dateLocale, {
      timeZone: VIETNAM_TIME_ZONE,
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(now),
  )
  const clockLabel = $derived(
    new Intl.DateTimeFormat(dateLocale, {
      timeZone: VIETNAM_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(now),
  )

  const holidayLabel = $derived.by(() => {
    if (!snapshot.holidayId) return null
    const key = `quick.holiday.${snapshot.holidayId}` as MessageKey
    return t(key)
  })

  const reasonLabel = $derived.by(() => {
    if (snapshot.reason === "peak-window") return t("quick.reasonPeak")
    if (snapshot.reason === "weekend") return t("quick.reasonWeekend")
    if (snapshot.reason === "holiday") {
      return holidayLabel
        ? t("quick.reasonHoliday", { holiday: holidayLabel })
        : t("quick.reasonHolidayGeneric")
    }
    return t("quick.reasonOutside")
  })

  $effect(() => {
    if (!open) return
    nowMs = Date.now()
    const timer = window.setInterval(() => {
      nowMs = Date.now()
    }, 1000)
    return () => window.clearInterval(timer)
  })

  function occurrenceGlyph(source: ProjectedScheduleOccurrence["source"]): string {
    if (source === "birthday") return "🎂"
    if (source === "mr") return "🤝"
    return "📅"
  }
</script>

<Dialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next) onClose()
  }}
>
  <DialogBackdrop class="quick-dash-backdrop" />
  <DialogContent class="quick-dash-card" initialFocus="content">
    <header class="quick-dash-header">
      <div>
        <DialogTitle class="quick-dash-title">{t("quick.title")}</DialogTitle>
        <DialogDescription class="quick-dash-desc">{t("quick.subtitle")}</DialogDescription>
      </div>
      <DialogClose class="quick-dash-close" aria-label={t("quick.closeAria")} title={t("quick.closeTitle")}>
        ✕
      </DialogClose>
    </header>

    <div class="quick-dash-body">
      <section class="quick-dash-now" aria-label={t("quick.now")}>
        <p class="quick-dash-kicker">{t("quick.now")}</p>
        <p class="quick-dash-clock">{clockLabel}</p>
        <p class="quick-dash-date">{weekdayLabel} · ICT</p>
        {#if almanac}
          <p class="quick-dash-lunar">
            🌙 {almanac.lunarShortLabel} ÂL · {almanac.lunarMonthLabel} · {almanac.canChiYear}
            {#if almanac.lunarHoliday}
              · {almanac.lunarHoliday}
            {/if}
          </p>
        {/if}
        <button type="button" class="quick-dash-text-btn" onclick={onOpenLunar}>
          {t("quick.openLunar")}
        </button>
      </section>

      <section class="quick-dash-rate" data-rate={snapshot.kind} aria-label={t("quick.deepseek")}>
        <div class="quick-dash-rate-top">
          <p class="quick-dash-kicker">{t("quick.deepseek")}</p>
          <span class="quick-dash-rate-pill">
            {snapshot.kind === "peak" ? t("quick.peak") : t("quick.offpeak")}
          </span>
        </div>
        <p class="quick-dash-rate-hero">
          {snapshot.kind === "peak" ? t("quick.peak") : t("quick.offpeak")}
        </p>
        <p class="quick-dash-rate-copy">
          {snapshot.kind === "peak"
            ? t("quick.endsIn", { remaining })
            : t("quick.startsIn", { remaining })}
        </p>
        <p class="quick-dash-reason">{reasonLabel}</p>
        {#if snapshot.todayPeakWindowsVietnam.length > 0}
          <p class="quick-dash-windows">
            {t("quick.todayWindows", {
              windows: snapshot.todayPeakWindowsVietnam
                .map((window) => `${window.start}–${window.end}`)
                .join(" · "),
            })}
          </p>
        {:else}
          <p class="quick-dash-windows">{t("quick.noPeakToday")}</p>
        {/if}
        <p class="quick-dash-beijing">
          {t("quick.beijingNow", { time: snapshot.beijing.timeStr })}
        </p>
        {#if !snapshot.scheduleVerified}
          <p class="quick-dash-warn">{t("quick.unverified")}</p>
        {/if}

        <div class="quick-dash-prices">
          {#snippet priceTable(model: "flash" | "pro", label: string)}
            <table>
              <caption>{label}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("quick.perMillion")}</th>
                  <th scope="col">{t("quick.offpeak")}</th>
                  <th scope="col">{t("quick.peak")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{t("quick.cacheHit")}</th>
                  <td>{formatUsdPerMillion(DEEPSEEK_MODEL_PRICES[model].cacheHit.offpeak)}</td>
                  <td>{formatUsdPerMillion(DEEPSEEK_MODEL_PRICES[model].cacheHit.peak)}</td>
                </tr>
                <tr>
                  <th scope="row">{t("quick.cacheMiss")}</th>
                  <td>{formatUsdPerMillion(DEEPSEEK_MODEL_PRICES[model].cacheMiss.offpeak)}</td>
                  <td>{formatUsdPerMillion(DEEPSEEK_MODEL_PRICES[model].cacheMiss.peak)}</td>
                </tr>
                <tr>
                  <th scope="row">{t("quick.output")}</th>
                  <td>{formatUsdPerMillion(DEEPSEEK_MODEL_PRICES[model].output.offpeak)}</td>
                  <td>{formatUsdPerMillion(DEEPSEEK_MODEL_PRICES[model].output.peak)}</td>
                </tr>
              </tbody>
            </table>
          {/snippet}
          {@render priceTable("flash", t("quick.flash"))}
          {@render priceTable("pro", t("quick.pro"))}
        </div>
        <a class="quick-dash-link" href={DEEPSEEK_PRICING_URL} target="_blank" rel="noreferrer">
          {t("quick.pricingLink")}
        </a>
      </section>

      <section class="quick-dash-coming" aria-label={t("quick.comingUp")}>
        <div class="quick-dash-section-head">
          <h3>{t("quick.comingUp")}</h3>
          <button type="button" class="quick-dash-text-btn" onclick={() => onOpenView("people")}>
            {t("quick.openPeople")}
          </button>
        </div>
        {#if !relationshipsReady}
          <p class="quick-dash-empty">{t("quick.comingUpLoading")}</p>
        {:else if upcoming.length === 0}
          <p class="quick-dash-empty">{t("quick.comingUpEmpty")}</p>
        {:else}
          <ul>
            {#each upcoming.slice(0, 6) as occ (occ.occurrenceKey)}
              <li>
                <button type="button" onclick={() => onOpenOccurrence(occ)}>
                  <span aria-hidden="true">{occurrenceGlyph(occ.source)}</span>
                  <span class="quick-dash-occ-date">
                    {occ.occurrenceDateStr.slice(5)}{occ.startTime ? ` ${occ.startTime}` : ""}
                  </span>
                  <strong>{occ.title}</strong>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      <section class="quick-dash-stats" aria-label={t("quick.notes")}>
        <h3>{t("quick.notes")}</h3>
        <div class="quick-dash-stat-grid">
          <button type="button" onclick={() => onOpenView("timeline")}>
            <strong>{stats.total}</strong>
            <span>{t("quick.notesTotal")}</span>
          </button>
          <button type="button" onclick={() => onOpenView("timeline")}>
            <strong>{stats.pinnedCount}</strong>
            <span>{t("quick.pinned")}</span>
          </button>
          <button type="button" onclick={() => onOpenView("tasks")}>
            <strong>{stats.tasksCount}</strong>
            <span>{t("quick.tasks")}</span>
          </button>
          <button type="button" onclick={() => onOpenView("trash")}>
            <strong>{stats.trashCount ?? 0}</strong>
            <span>{t("quick.trash")}</span>
          </button>
        </div>
      </section>
    </div>
  </DialogContent>
</Dialog>

<style>
  :global(.quick-dash-backdrop) {
    background: rgba(25, 25, 24, 0.48);
    backdrop-filter: blur(3px);
  }

  :global(.quick-dash-card) {
    width: min(760px, calc(100vw - 1.5rem));
    max-height: min(88vh, 860px);
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.3));
    border-radius: 14px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
    overflow: hidden;
    padding: 0;
  }

  .quick-dash-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 1.1rem 0.85rem;
    border-bottom: 1px solid var(--color-border, #e7e2d8);
  }

  .quick-dash-title {
    margin: 0;
    font-size: 1.15rem;
    letter-spacing: -0.02em;
  }

  .quick-dash-desc {
    margin: 0.2rem 0 0;
    color: var(--color-secondary, #706a60);
    font-size: 0.82rem;
  }

  .quick-dash-close {
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font-size: 1rem;
    line-height: 1;
    padding: 0.25rem;
  }

  .quick-dash-body {
    display: grid;
    grid-template-columns: 1.05fr 1.2fr;
    gap: 0.85rem;
    padding: 0.95rem 1.1rem 1.15rem;
    overflow: auto;
  }

  .quick-dash-now,
  .quick-dash-rate,
  .quick-dash-coming,
  .quick-dash-stats {
    border: 1px solid var(--color-border, #e7e2d8);
    border-radius: 12px;
    padding: 0.85rem 0.9rem;
    background: color-mix(in srgb, var(--color-neutral, #f7f6f3) 70%, white);
  }

  .quick-dash-coming,
  .quick-dash-stats {
    grid-column: 1 / -1;
  }

  .quick-dash-kicker,
  .quick-dash-section-head h3,
  .quick-dash-stats h3 {
    margin: 0;
    font-size: 0.72rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-secondary, #706a60);
  }

  .quick-dash-clock {
    margin: 0.35rem 0 0;
    font-size: 2rem;
    font-weight: 700;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }

  .quick-dash-date,
  .quick-dash-lunar,
  .quick-dash-reason,
  .quick-dash-windows,
  .quick-dash-beijing,
  .quick-dash-empty,
  .quick-dash-rate-copy {
    margin: 0.28rem 0 0;
    color: var(--color-secondary, #706a60);
    font-size: 0.86rem;
  }

  .quick-dash-rate-top,
  .quick-dash-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .quick-dash-rate-hero {
    margin: 0.4rem 0 0;
    font-size: 1.55rem;
    font-weight: 700;
    letter-spacing: -0.03em;
  }

  .quick-dash-rate[data-rate="peak"] .quick-dash-rate-hero,
  .quick-dash-rate[data-rate="peak"] .quick-dash-rate-pill {
    color: #9a3412;
  }

  .quick-dash-rate[data-rate="offpeak"] .quick-dash-rate-hero,
  .quick-dash-rate[data-rate="offpeak"] .quick-dash-rate-pill {
    color: #166534;
  }

  .quick-dash-rate-pill {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .quick-dash-warn {
    margin: 0.4rem 0 0;
    color: #9a3412;
    font-size: 0.8rem;
  }

  .quick-dash-prices {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.6rem;
    margin-top: 0.75rem;
  }

  .quick-dash-prices table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }

  .quick-dash-prices caption {
    text-align: left;
    font-weight: 700;
    margin-bottom: 0.3rem;
  }

  .quick-dash-prices th,
  .quick-dash-prices td {
    text-align: left;
    padding: 0.18rem 0.2rem;
    border-bottom: 1px solid color-mix(in srgb, var(--color-border, #e7e2d8) 80%, transparent);
  }

  .quick-dash-link,
  .quick-dash-text-btn {
    display: inline-flex;
    margin-top: 0.55rem;
    border: 0;
    background: transparent;
    color: var(--color-tertiary, #b55c4d);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
    text-decoration: none;
  }

  .quick-dash-coming ul {
    list-style: none;
    margin: 0.55rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }

  .quick-dash-coming li button {
    width: 100%;
    display: grid;
    grid-template-columns: auto auto 1fr;
    gap: 0.45rem;
    align-items: center;
    text-align: left;
    border: 1px solid var(--color-border, #e7e2d8);
    background: var(--color-surface, #fff);
    border-radius: 8px;
    padding: 0.45rem 0.55rem;
    cursor: pointer;
    font: inherit;
    color: inherit;
  }

  .quick-dash-occ-date {
    color: var(--color-secondary, #706a60);
    font-variant-numeric: tabular-nums;
    font-size: 0.78rem;
  }

  .quick-dash-stat-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
    margin-top: 0.6rem;
  }

  .quick-dash-stat-grid button {
    border: 1px solid var(--color-border, #e7e2d8);
    background: var(--color-surface, #fff);
    border-radius: 10px;
    padding: 0.65rem 0.5rem;
    cursor: pointer;
    font: inherit;
    color: inherit;
  }

  .quick-dash-stat-grid strong {
    display: block;
    font-size: 1.2rem;
    font-variant-numeric: tabular-nums;
  }

  .quick-dash-stat-grid span {
    color: var(--color-secondary, #706a60);
    font-size: 0.75rem;
  }

  :global(html[data-theme="dark"]) :global(.quick-dash-card),
  :global(html.dark) :global(.quick-dash-card) {
    background: #18181b;
    color: #f4f4f5;
  }

  :global(html[data-theme="dark"]) .quick-dash-now,
  :global(html.dark) .quick-dash-now,
  :global(html[data-theme="dark"]) .quick-dash-rate,
  :global(html.dark) .quick-dash-rate,
  :global(html[data-theme="dark"]) .quick-dash-coming,
  :global(html.dark) .quick-dash-coming,
  :global(html[data-theme="dark"]) .quick-dash-stats,
  :global(html.dark) .quick-dash-stats,
  :global(html[data-theme="dark"]) .quick-dash-coming li button,
  :global(html.dark) .quick-dash-coming li button,
  :global(html[data-theme="dark"]) .quick-dash-stat-grid button,
  :global(html.dark) .quick-dash-stat-grid button {
    background: #111113;
    border-color: #3f3f46;
  }

  @media (max-width: 720px) {
    .quick-dash-body,
    .quick-dash-prices,
    .quick-dash-stat-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
