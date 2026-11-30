import { type ContentItem, claimDueScheduledContent } from "../models/content"
import { crossPost, formatPosseResults } from "../posse/index"

const WORKER_INTERVAL_MS = 30_000
const CHECK_COOLDOWN_MS = 5_000

const STATE_KEY = Symbol.for("anh.pw.scheduledPostsWorker")

interface SchedulerState {
  started: boolean
  timer: ReturnType<typeof setInterval> | null
  lastCheckAt: number
  inFlight: Promise<ContentItem[]> | null
}

function getState(): SchedulerState {
  const g = globalThis as Record<PropertyKey, unknown>
  const existing = g[STATE_KEY] as SchedulerState | undefined
  if (existing) return existing
  const created: SchedulerState = {
    started: false,
    timer: null,
    lastCheckAt: 0,
    inFlight: null,
  }
  g[STATE_KEY] = created
  return created
}

function hasAnyPosseChannel(channels: ContentItem["posseChannels"]): boolean {
  if (!channels) return false
  return Boolean(channels.x || channels.facebook || channels.zalo || channels.linkedin)
}

/**
 * Claim and publish all scheduled posts whose scheduledAt <= now,
 * and trigger POSSE cross-posting for any enabled channels.
 */
export async function publishDueScheduledPosts(now = new Date()): Promise<ContentItem[]> {
  const published = await claimDueScheduledContent(now)
  if (published.length === 0) return []

  for (const item of published) {
    console.log(`[scheduler] Published scheduled post "${item.title}" (${item.slug})`)
    if (item.posseChannels && hasAnyPosseChannel(item.posseChannels)) {
      try {
        const results = await crossPost(item, item.posseChannels)
        const summary = formatPosseResults(results)
        if (summary) {
          console.log(`[scheduler] POSSE for "${item.slug}": ${summary}`)
        }
      } catch (err) {
        console.error(`[scheduler] POSSE failed for "${item.slug}":`, err)
      }
    }
  }

  return published
}

async function runDeduplicatedCheck(): Promise<ContentItem[]> {
  const state = getState()
  if (state.inFlight) return state.inFlight

  state.lastCheckAt = Date.now()
  state.inFlight = publishDueScheduledPosts()
    .catch((err) => {
      console.error("[scheduler] Failed to publish due scheduled posts:", err)
      return [] as ContentItem[]
    })
    .finally(() => {
      state.inFlight = null
    })

  return state.inFlight
}

/** Start the background interval poller once per server process. */
export function startScheduledPostsWorker(): void {
  if (!process.env.DATABASE_URL?.trim()) return
  if (process.env.NODE_ENV === "test") return

  const state = getState()
  if (state.started) return
  state.started = true

  state.timer = setInterval(() => {
    void runDeduplicatedCheck()
  }, WORKER_INTERVAL_MS)

  if (typeof state.timer === "object" && state.timer !== null && "unref" in state.timer) {
    state.timer.unref()
  }
}

/**
 * Ensure any due scheduled posts are published before serving a request.
 * Throttled to run at most once every 5 seconds unless a check is already running.
 */
export async function ensureScheduledPostsPublished(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) return

  startScheduledPostsWorker()

  const state = getState()
  if (state.inFlight) {
    await state.inFlight
    return
  }

  if (Date.now() - state.lastCheckAt < CHECK_COOLDOWN_MS) {
    return
  }

  await runDeduplicatedCheck()
}
