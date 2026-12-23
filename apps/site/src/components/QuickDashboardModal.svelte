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
  import AnalogClock from "./AnalogClock.svelte"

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

  const visibleUpcoming = $derived(upcoming.slice(0, 4))
  const hiddenUpcoming = $derived(Math.max(0, upcoming.length - visibleUpcoming.length))

  const livePrices = $derived.by(() => {
    const kind = snapshot.kind
    return [
      {
        model: "flash" as const,
        label: t("quick.flash"),
        cacheHit: DEEPSEEK_MODEL_PRICES.flash.cacheHit[kind],
        cacheMiss: DEEPSEEK_MODEL_PRICES.flash.cacheMiss[kind],
        output: DEEPSEEK_MODEL_PRICES.flash.output[kind],
      },
      {
        model: "pro" as const,
        label: t("quick.pro"),
        cacheHit: DEEPSEEK_MODEL_PRICES.pro.cacheHit[kind],
        cacheMiss: DEEPSEEK_MODEL_PRICES.pro.cacheMiss[kind],
        output: DEEPSEEK_MODEL_PRICES.pro.output[kind],
      },
    ]
  })

  const dial = $derived.by(() => {
    const cx = 60
    const cy = 60
    const radius = 46
    const polar = (minutes: number) => {
      const angle = (minutes / (24 * 60)) * Math.PI * 2 - Math.PI / 2
      return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius] as const
    }
    const arcs = snapshot.todayPeakWindowsVietnam.map((window) => {
      const [startHour, startMinute] = window.start.split(":").map(Number)
      const [endHour, endMinute] = window.end.split(":").map(Number)
      const start = startHour * 60 + startMinute
      const end = endHour * 60 + endMinute
      const [x1, y1] = polar(start)
      const [x2, y2] = polar(end)
      return `M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`
    })
    const nowMinutes =
      snapshot.vietnam.hour * 60 + snapshot.vietnam.minute + snapshot.vietnam.second / 60
    const [nx, ny] = polar(nowMinutes)
    return { arcs, nx, ny }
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
      <section class="quick-block quick-block--clock" aria-label={t("quick.now")}>
        <p class="quick-kicker">{t("quick.now")}</p>
        <p class="quick-clock-sr">{clockLabel}</p>
        <AnalogClock
          hour={snapshot.vietnam.hour}
          minute={snapshot.vietnam.minute}
          second={snapshot.vietnam.second}
        />
        <p class="quick-date">{weekdayLabel} · ICT</p>
        {#if almanac}
          <button type="button" class="quick-lunar" onclick={onOpenLunar}>
            <span>{almanac.lunarShortLabel} ÂL</span>
            <span>{almanac.lunarMonthLabel}</span>
            <span>{almanac.canChiYear}</span>
            {#if almanac.lunarHoliday}
              <span>{almanac.lunarHoliday}</span>
            {/if}
          </button>
        {/if}
      </section>

      <section class="quick-block quick-block--rate" data-rate={snapshot.kind} aria-label={t("quick.deepseek")}>
        <div class="quick-rate-stage">
          <svg class="quick-rate-dial" viewBox="0 0 120 120" aria-hidden="true">
            <circle class="quick-rate-track" cx="60" cy="60" r="46" />
            {#each dial.arcs as arc (arc)}
              <path class="quick-rate-peak" d={arc} />
            {/each}
            <line class="quick-rate-needle" x1="60" y1="60" x2={dial.nx} y2={dial.ny} />
            <circle class="quick-rate-hub" cx="60" cy="60" r="4.5" />
          </svg>
          <div class="quick-rate-copy">
            <p class="quick-kicker">{t("quick.deepseek")}</p>
            <p class="quick-rate-status">
              {snapshot.kind === "peak" ? t("quick.peak") : t("quick.offpeak")}
            </p>
            <p class="quick-rate-remain">
              {snapshot.kind === "peak"
                ? t("quick.endsIn", { remaining })
                : t("quick.startsIn", { remaining })}
            </p>
            <p class="quick-muted quick-reason">{reasonLabel}</p>
            {#if snapshot.todayPeakWindowsVietnam.length > 0}
              <p class="quick-muted quick-windows">
                {t("quick.todayWindows", {
                  windows: snapshot.todayPeakWindowsVietnam
                    .map((window) => `${window.start}–${window.end}`)
                    .join(" · "),
                })}
              </p>
            {:else}
              <p class="quick-muted quick-windows">{t("quick.noPeakToday")}</p>
            {/if}
            <p class="quick-muted quick-beijing">{t("quick.beijingNow", { time: snapshot.beijing.timeStr })}</p>
            {#if !snapshot.scheduleVerified}
              <p class="quick-warn">{t("quick.unverified")}</p>
            {/if}
          </div>
        </div>

        <div class="quick-price-row">
          {#each livePrices as price (price.model)}
            <div class="quick-price">
              <strong>{price.label}</strong>
              <span>{t("quick.cacheHit")} {formatUsdPerMillion(price.cacheHit)}</span>
              <span>{t("quick.cacheMiss")} {formatUsdPerMillion(price.cacheMiss)}</span>
              <span>{t("quick.output")} {formatUsdPerMillion(price.output)}</span>
            </div>
          {/each}
        </div>
        <a class="quick-link" href={DEEPSEEK_PRICING_URL} target="_blank" rel="noreferrer">
          {t("quick.pricingLink")}
        </a>
      </section>

      <section class="quick-block quick-block--coming" aria-label={t("quick.comingUp")}>
        <div class="quick-block-head">
          <h3>{t("quick.comingUp")}</h3>
          <button type="button" class="quick-link" onclick={() => onOpenView("people")}>
            {t("quick.openPeople")}
          </button>
        </div>
        {#if !relationshipsReady}
          <p class="quick-muted">{t("quick.comingUpLoading")}</p>
        {:else if upcoming.length === 0}
          <p class="quick-muted">{t("quick.comingUpEmpty")}</p>
        {:else}
          <ul>
            {#each visibleUpcoming as occ (occ.occurrenceKey)}
              <li>
                <button type="button" onclick={() => onOpenOccurrence(occ)}>
                  <span aria-hidden="true">{occurrenceGlyph(occ.source)}</span>
                  <span class="quick-occ-date">
                    {occ.occurrenceDateStr.slice(5)}{occ.startTime ? ` ${occ.startTime}` : ""}
                  </span>
                  <strong>{occ.title}</strong>
                </button>
              </li>
            {/each}
          </ul>
          {#if hiddenUpcoming > 0}
            <p class="quick-muted">{t("quick.moreComing", { count: hiddenUpcoming })}</p>
          {/if}
        {/if}
      </section>

      <section class="quick-block quick-block--stats" aria-label={t("quick.notes")}>
        <h3>{t("quick.notes")}</h3>
        <div class="quick-stat-grid">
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
    background: color-mix(in srgb, #1c1917 62%, transparent);
  }

  :global(.quick-dash-card) {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background:
      radial-gradient(circle at 12% 0%, color-mix(in srgb, var(--color-tertiary, #c84b31) 10%, transparent), transparent 42%),
      var(--color-neutral, #f5f2eb);
    color: var(--color-primary, #1c1917);
    border: 0;
    border-radius: 0;
    box-shadow: none;
    overflow: hidden;
    padding: 0;
  }

  .quick-dash-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.85rem 1.1rem 0.35rem;
  }

  :global(.quick-dash-title) {
    margin: 0;
    font-size: 1.05rem;
    letter-spacing: -0.02em;
  }

  :global(.quick-dash-desc) {
    margin: 0.15rem 0 0;
    color: var(--color-secondary, #655d53);
    font-size: 0.78rem;
  }

  :global(.quick-dash-close) {
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-primary, #1c1917) 6%, transparent);
    color: inherit;
    cursor: pointer;
    font-size: 1rem;
  }

  .quick-dash-body {
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.18fr);
    grid-template-rows: minmax(0, 1.35fr) minmax(0, 0.9fr);
    gap: clamp(0.55rem, 1.4vh, 0.9rem);
    min-height: 0;
    padding: 0.4rem 1.1rem 1rem;
    overflow: hidden;
  }

  .quick-block {
    min-height: 0;
    overflow: hidden;
    border-radius: 18px;
    padding: clamp(0.7rem, 1.6vh, 1.05rem);
    background: var(--color-surface, #fff);
    box-shadow: 0 1px 0 color-mix(in srgb, #1c1917 6%, transparent);
  }

  .quick-block--clock {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.15rem;
    background:
      linear-gradient(180deg, #1c1917, #2a2420);
    color: #f5f2eb;
    --clock-ink: #f3d7b0;
  }

  .quick-block--clock .quick-kicker,
  .quick-block--clock .quick-date {
    color: color-mix(in srgb, #f5f2eb 72%, transparent);
  }

  .quick-kicker,
  .quick-block-head h3,
  .quick-block--stats h3 {
    margin: 0;
    font-size: 0.7rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-secondary, #655d53);
  }

  .quick-clock-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }

  .quick-date,
  .quick-muted,
  .quick-rate-remain {
    margin: 0.35rem 0 0;
    font-size: clamp(0.74rem, 1.5vh, 0.86rem);
  }

  .quick-lunar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 0.7rem;
    margin-top: 0.7rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: #f3d7b0;
    font: inherit;
    font-size: 0.86rem;
    text-align: left;
    cursor: pointer;
  }

  .quick-rate-stage {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.85rem;
    align-items: center;
    min-height: 0;
  }

  .quick-rate-dial {
    width: clamp(108px, 18vh, 168px);
    height: clamp(108px, 18vh, 168px);
  }

  .quick-rate-track,
  .quick-rate-peak {
    fill: none;
    stroke-width: 10;
  }

  .quick-rate-track {
    stroke: color-mix(in srgb, var(--color-secondary, #655d53) 28%, transparent);
  }

  .quick-rate-peak {
    stroke: var(--color-tertiary, #c84b31);
    stroke-linecap: butt;
  }

  .quick-rate-needle {
    stroke: var(--color-primary, #1c1917);
    stroke-width: 2.2;
    stroke-linecap: round;
  }

  .quick-rate-hub {
    fill: var(--color-accent-teal, #0f766e);
  }

  .quick-block--rate[data-rate="peak"] .quick-rate-hub {
    fill: var(--color-tertiary, #c84b31);
  }

  .quick-rate-status {
    margin: 0.2rem 0 0;
    font-size: clamp(1.35rem, 3.2vh, 1.9rem);
    font-weight: 700;
    letter-spacing: -0.03em;
  }

  .quick-block--rate[data-rate="peak"] .quick-rate-status {
    color: var(--color-tertiary, #c84b31);
  }

  .quick-block--rate[data-rate="offpeak"] .quick-rate-status {
    color: var(--color-accent-teal, #0f766e);
  }

  .quick-muted {
    color: var(--color-secondary, #655d53);
  }

  .quick-warn {
    margin: 0.3rem 0 0;
    color: var(--color-tertiary, #c84b31);
    font-size: 0.76rem;
  }

  .quick-price-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    margin-top: 0.7rem;
  }

  .quick-price {
    display: grid;
    gap: 0.12rem;
    padding: 0.45rem 0.55rem;
    border-radius: 12px;
    background: var(--color-surface-subtle, #faf8f4);
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-secondary, #655d53);
  }

  .quick-price strong {
    color: var(--color-primary, #1c1917);
    font-size: 0.76rem;
  }

  .quick-link {
    display: inline-flex;
    margin-top: 0.45rem;
    border: 0;
    background: transparent;
    color: var(--color-tertiary, #c84b31);
    font: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
    text-decoration: none;
  }

  .quick-block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .quick-block--coming ul {
    list-style: none;
    margin: 0.45rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.32rem;
  }

  .quick-block--coming li button {
    width: 100%;
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    gap: 0.45rem;
    align-items: center;
    text-align: left;
    border: 0;
    background: var(--color-surface-subtle, #faf8f4);
    border-radius: 10px;
    padding: 0.38rem 0.5rem;
    cursor: pointer;
    font: inherit;
    color: inherit;
  }

  .quick-block--coming strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .quick-occ-date {
    color: var(--color-secondary, #655d53);
    font-variant-numeric: tabular-nums;
    font-size: 0.76rem;
  }

  .quick-stat-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem;
    margin-top: 0.55rem;
  }

  .quick-stat-grid button {
    border: 0;
    background: var(--color-surface-subtle, #faf8f4);
    border-radius: 12px;
    padding: 0.55rem 0.5rem;
    cursor: pointer;
    font: inherit;
    color: inherit;
    text-align: left;
  }

  .quick-stat-grid strong {
    display: block;
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
  }

  .quick-stat-grid span {
    color: var(--color-secondary, #655d53);
    font-size: 0.74rem;
  }

  :global(html[data-theme="dark"]) :global(.quick-dash-card),
  :global(html.dark) :global(.quick-dash-card) {
    background: #141210;
    color: #f5f2eb;
  }

  :global(html[data-theme="dark"]) .quick-block,
  :global(html.dark) .quick-block {
    background: #1c1917;
  }

  :global(html[data-theme="dark"]) .quick-block--clock,
  :global(html.dark) .quick-block--clock {
    background: #0c0b0a;
  }

  :global(html[data-theme="dark"]) .quick-price,
  :global(html.dark) .quick-price,
  :global(html[data-theme="dark"]) .quick-block--coming li button,
  :global(html.dark) .quick-block--coming li button,
  :global(html[data-theme="dark"]) .quick-stat-grid button,
  :global(html.dark) .quick-stat-grid button {
    background: #26211c;
  }

  @media (max-width: 820px) {
    .quick-dash-body {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr) auto auto;
      padding: 0.25rem 0.7rem 0.7rem;
    }

    .quick-block--clock {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      column-gap: 0.85rem;
      row-gap: 0.2rem;
    }

    .quick-block--clock .quick-kicker {
      grid-column: 1 / -1;
    }

    .quick-block--clock :global(.analog-clock) {
      grid-column: 1;
      grid-row: 2 / span 2;
    }

    .quick-block--clock .quick-date,
    .quick-block--clock .quick-lunar {
      grid-column: 2;
      margin-top: 0;
    }

    .quick-rate-stage {
      grid-template-columns: auto minmax(0, 1fr);
      align-items: start;
    }

    .quick-rate-dial {
      width: 92px;
      height: 92px;
    }

    .quick-price-row {
      grid-template-columns: 1fr 1fr;
    }

    .quick-block--coming {
      min-height: 4.6rem;
    }

    .quick-block--coming .quick-muted {
      white-space: normal;
    }

    .quick-block--coming li:nth-child(n + 3) {
      display: none;
    }

    .quick-stat-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .quick-stat-grid button {
      padding: 0.4rem 0.3rem;
    }

    .quick-stat-grid strong {
      font-size: 1.05rem;
    }
  }

  @media (max-height: 720px) {
    :global(.quick-dash-desc),
    .quick-reason,
    .quick-beijing {
      display: none;
    }

    .quick-block--clock :global(.analog-clock) {
      width: 88px;
      height: 88px;
    }

    .quick-rate-dial {
      width: 76px;
      height: 76px;
    }

    .quick-price-row {
      margin-top: 0.4rem;
    }
  }
</style>
