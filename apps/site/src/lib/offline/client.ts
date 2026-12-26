/**
 * The page side of offline use. `offlineFetch` replaces `fetch` for the /notes
 * API: online it is a plain request; without a connection, reads are answered
 * from the copy on the device and the few writes that may wait are queued.
 *
 * Until `startOffline` runs (other pages, tests, switched off in settings) it
 * behaves exactly like `fetch`.
 */
import { todayKeyInNotesZone } from "../notes/pulse"
import { answerForQueued, answerFromCopy, applyOutbox } from "./localCopy"
import {
  classifyWrite,
  flushOutbox,
  isSessionLost,
  planQueuedWrite,
  type QueueRefusal,
  retried,
} from "./outbox"
import { createIndexedDbStore, OFFLINE_DB_NAME, type OfflineStore } from "./store"
import {
  IDEMPOTENCY_HEADER,
  OFFLINE_LIMITS,
  OFFLINE_SNAPSHOT_URL,
  type OfflineSnapshot,
  type OutboxItem,
  SNAPSHOT_VERSION,
  type SnapshotResponse,
} from "./types"
import { clearPrivateWebStorage } from "./webStorage"

/** Set on every answer that came from the device. */
export const FROM_COPY_HEADER = "X-Notes-Offline"
/** Dispatched on `window` after queued writes reached the server. */
export const OFFLINE_SYNCED_EVENT = "anh:offline-synced"
const CHANNEL = "anh-notes-offline"
const SYNC_TAG = "notes-outbox"

const WRITE_TIMEOUT_MS = 15_000
/** On a very slow connection a read falls back to the copy after this long. */
const SLOW_READ_MS = 8_000
const SNAPSHOT_MAX_AGE_MS = 5 * 60_000
const PROBE_MS = 15_000

export type BlockedReason = QueueRefusal | "queue_full"

export interface OfflineState {
  enabled: boolean
  offline: boolean
  /** When the copy on the device was made, or null when there is none. */
  asOf: string | null
  items: OutboxItem[]
  syncing: boolean
  /** The server said the session is over; everything on the device was deleted. */
  signedOut: boolean
}

let state: OfflineState = {
  enabled: false,
  offline: false,
  asOf: null,
  items: [],
  syncing: false,
  signedOut: false,
}
const listeners = new Set<(next: OfflineState) => void>()
let store: OfflineStore | null = null
let channel: BroadcastChannel | null = null
let onBlocked: (reason: BlockedReason) => void = () => {}
let snapshotTimer: ReturnType<typeof setTimeout> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let flushing: Promise<void> | null = null

export function getOfflineState(): OfflineState {
  return state
}

export function subscribeOffline(listener: (next: OfflineState) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setState(patch: Partial<OfflineState>) {
  state = { ...state, ...patch }
  for (const listener of listeners) listener(state)
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", [FROM_COPY_HEADER]: "1" },
  })
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
}

/** A proxy's error page, not an answer from the app: the server is not reachable. */
function isGatewayError(response: Response): boolean {
  return (
    [502, 503, 504].includes(response.status) &&
    !(response.headers.get("Content-Type") ?? "").includes("application/json")
  )
}

async function localCopy(): Promise<OfflineSnapshot | null> {
  if (!store) return null
  try {
    const [snapshot, items] = await Promise.all([store.readSnapshot(), store.listOutbox()])
    if (!snapshot || snapshot.version !== SNAPSHOT_VERSION) return null
    return applyOutbox(snapshot, items, todayKeyInNotesZone())
  } catch {
    return null
  }
}

function goOffline() {
  if (!state.offline) setState({ offline: true })
  scheduleRetry(PROBE_MS)
}

function goOnline() {
  if (!state.offline) return
  setState({ offline: false })
  void syncNow()
}

// ─── Requests ────────────────────────────────────────────────────────────────

export async function offlineFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!state.enabled || !store || typeof window === "undefined") return fetch(input, init)
  const url = new URL(input, window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/notes")) {
    return fetch(input, init)
  }
  const method = (init.method ?? "GET").toUpperCase()
  return method === "GET" ? read(url, init) : write(url, method, init)
}

async function read(url: URL, init: RequestInit): Promise<Response> {
  const fromCopy = async (): Promise<Response | null> => {
    const copy = await localCopy()
    const answer = copy ? answerFromCopy(url, copy) : null
    return answer ? json(answer) : null
  }

  if (!navigator.onLine) {
    goOffline()
    const local = await fromCopy()
    if (local) return local
    throw new TypeError("Offline, and not part of the offline copy.")
  }

  // Writes still on their way would be missing from the answer.
  if (flushing) await Promise.race([flushing, delay(4_000)])

  const request = fetch(url, { ...init, redirect: "manual" })
  let slow: ReturnType<typeof setTimeout> | undefined
  try {
    const response = await Promise.race([
      request,
      new Promise<"slow">((resolve) => {
        slow = setTimeout(() => resolve("slow"), state.offline ? 3_000 : SLOW_READ_MS)
      }),
    ])
    if (response === "slow") {
      const local = await fromCopy()
      if (local) {
        request.then(goOnline, () => {})
        goOffline()
        return local
      }
      return await finishRead(await request)
    }
    if (isGatewayError(response)) throw new TypeError("The server is not reachable.")
    return await finishRead(response)
  } catch (error) {
    if (isAbort(error)) throw error
    goOffline()
    const local = await fromCopy()
    if (local) return local
    throw error
  } finally {
    clearTimeout(slow)
  }
}

async function finishRead(response: Response): Promise<Response> {
  if (isSessionLost(response)) {
    await endSession()
    return json({ ok: false, message: "Signed out." }, 401)
  }
  goOnline()
  return response
}

function parseBody(body: BodyInit | null | undefined): Record<string, unknown> | null {
  if (typeof body !== "string") return null
  try {
    const parsed: unknown = JSON.parse(body)
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

async function write(url: URL, method: string, init: RequestInit): Promise<Response> {
  const body = parseBody(init.body)
  const canWait = body !== null && classifyWrite(method, url.pathname, body) !== null
  const id = crypto.randomUUID()
  const queue = () => enqueue({ id, method, pathname: url.pathname, body: body ?? {} })

  if (!navigator.onLine) {
    goOffline()
    return canWait ? queue() : blocked("unsupported")
  }
  // Keep the order: a new write may not overtake the ones still waiting.
  if (canWait && state.items.some((item) => item.state === "waiting")) {
    const answer = await queue()
    void syncNow()
    return answer
  }

  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      redirect: "manual",
      ...(canWait
        ? {
            headers: { ...plainHeaders(init.headers), [IDEMPOTENCY_HEADER]: id },
            // Safe to give up on: the queued copy carries the same key.
            signal: init.signal ?? AbortSignal.timeout(WRITE_TIMEOUT_MS),
          }
        : {}),
    })
    if (isGatewayError(response)) throw new TypeError("The server is not reachable.")
  } catch (error) {
    if (isAbort(error)) throw error
    goOffline()
    return canWait ? queue() : blocked("unsupported")
  }
  if (isSessionLost(response)) {
    await endSession()
    return json({ ok: false, message: "Signed out." }, 401)
  }
  goOnline()
  if (response.ok) await afterWrite(url, method, body)
  return response
}

function plainHeaders(headers: HeadersInit | undefined): Record<string, string> {
  return Object.fromEntries(new Headers(headers))
}

function blocked(reason: BlockedReason): Response {
  onBlocked(reason)
  return json({ ok: false, code: "offline", message: "" }, 503)
}

/**
 * A change on the server may have to disappear from the device at once: a Space
 * that was just locked, or a note moved into one.
 */
async function afterWrite(url: URL, method: string, body: Record<string, unknown> | null) {
  const spacesChanged = url.pathname === "/api/notes/spaces"
  const noteMoved = method === "PATCH" && body !== null && "space" in body
  if (spacesChanged || noteMoved) {
    await store?.dropSnapshot().catch(() => {})
    setState({ asOf: null })
    void refreshSnapshot()
    return
  }
  scheduleSnapshot(2_000)
}

async function enqueue(request: {
  id: string
  method: string
  pathname: string
  body: Record<string, unknown>
}): Promise<Response> {
  if (!store || state.signedOut) return blocked("unsupported")
  if (state.items.length >= OFFLINE_LIMITS.outboxItems) return blocked("queue_full")
  try {
    const epoch = await store.epoch()
    const decision = planQueuedWrite(request, await localCopy())
    if (!decision.ok) return blocked(decision.reason)
    const item = await store.addOutbox(decision.item, epoch)
    if (!item) return blocked("unsupported")
    await reloadItems()
    announce("outbox")
    void requestBackgroundSync()
    return json(answerForQueued(item, await localCopy()), item.kind === "note.create" ? 201 : 200)
  } catch {
    // Private browsing or a full disk: say that nothing was saved.
    return blocked("unsupported")
  }
}

// ─── Sending the queue ───────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function reloadItems() {
  if (store) setState({ items: await store.listOutbox().catch(() => []) })
}

/** One sender at a time across tabs and the service worker. */
export async function withOutboxLock<T>(run: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return (await navigator.locks.request("anh-notes-outbox", run)) as T
  }
  return run()
}

export function syncNow(options: { force?: boolean } = {}): Promise<void> {
  if (flushing) return flushing
  if (!store || !state.enabled || state.signedOut || !navigator.onLine) return Promise.resolve()
  const run = async () => {
    await reloadItems()
    if (!store || !state.items.some((item) => item.state === "waiting")) return
    setState({ syncing: true })
    const current = store
    const result = await withOutboxLock(() =>
      flushOutbox({ store: current, fetcher: (url, init) => fetch(url, init), ...options }),
    )
    await reloadItems()
    if (result.stopped === "session") {
      await endSession()
      return
    }
    if (result.stopped === "network") {
      setState({ offline: true })
      scheduleRetry(PROBE_MS)
    } else {
      setState({ offline: false })
    }
    if (result.stopped === "backoff") {
      const next = Math.min(...state.items.map((item) => item.nextAttemptAt || Infinity))
      scheduleRetry(Math.max(1_000, Math.min(next - Date.now(), PROBE_MS * 4)))
    }
    if (result.sent > 0) {
      announce("outbox")
      await refreshSnapshot()
      window.dispatchEvent(new CustomEvent(OFFLINE_SYNCED_EVENT))
    }
  }
  flushing = run()
    .catch(() => {})
    .finally(() => {
      flushing = null
      setState({ syncing: false })
    })
  return flushing
}

function scheduleRetry(ms: number) {
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = setTimeout(async () => {
    retryTimer = null
    if (!state.enabled || state.signedOut) return
    if (!navigator.onLine) return // The `online` event takes over.
    if (state.offline) {
      const up = await fetch("/health", { cache: "no-store", signal: AbortSignal.timeout(5_000) })
        .then((response) => response.ok)
        .catch(() => false)
      if (up) goOnline()
      else scheduleRetry(PROBE_MS)
    } else {
      void syncNow()
    }
  }, ms)
}

async function requestBackgroundSync() {
  try {
    const registration = (await navigator.serviceWorker?.getRegistration("/")) as
      | (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } })
      | undefined
    await registration?.sync?.register(SYNC_TAG)
  } catch {
    // Not available: the page sends the queue itself.
  }
}

export async function retryItem(id: string): Promise<void> {
  const item = state.items.find((entry) => entry.id === id)
  if (!store || !item) return
  await store.updateOutbox(retried(item))
  await reloadItems()
  await syncNow({ force: true })
}

export async function discardItem(id: string): Promise<void> {
  await store?.removeOutbox(id)
  await reloadItems()
  announce("outbox")
  window.dispatchEvent(new CustomEvent(OFFLINE_SYNCED_EVENT))
}

// ─── The copy ────────────────────────────────────────────────────────────────

function scheduleSnapshot(ms: number) {
  if (snapshotTimer) clearTimeout(snapshotTimer)
  snapshotTimer = setTimeout(() => {
    snapshotTimer = null
    void refreshSnapshot()
  }, ms)
}

/** Replaces the copy as a whole, so whatever the server no longer sends is gone from the device. */
export async function refreshSnapshot(): Promise<void> {
  if (!store || !state.enabled || state.signedOut || !navigator.onLine) return
  try {
    const epoch = await store.epoch()
    const response = await fetch(OFFLINE_SNAPSHOT_URL, { redirect: "manual", cache: "no-store" })
    if (isSessionLost(response)) return await endSession()
    if (!response.ok) return
    const data = (await response.json()) as SnapshotResponse
    if (!data.enabled) return await stopOffline()
    if (await store.writeSnapshot(data.snapshot, epoch)) setState({ asOf: data.snapshot.asOf })
  } catch {
    // Keep the copy there is.
  }
}

/** The latest brief on the device, for the reader in the offline panel. */
export async function readLocalBrief(): Promise<OfflineSnapshot["brief"]> {
  return (await localCopy())?.brief ?? null
}

/** Whether the copy can show a view at all. */
const VIEWS_IN_COPY = new Set(["timeline", "tasks", "calendar", "people", "inbox", "habits"])
export function isViewInCopy(view: string): boolean {
  return VIEWS_IN_COPY.has(view)
}

// ─── Deleting it ─────────────────────────────────────────────────────────────

/**
 * Deletes everything private from this device: the copy, the queue, the cached
 * page and drafts. Works from any page of the site.
 */
export async function purgeDevice(): Promise<void> {
  clearPrivateWebStorage()
  const known = await indexedDbExists()
  await Promise.allSettled([
    known ? (store ?? createIndexedDbStore()).purge() : null,
    purgeCachedShell(),
  ])
  announce("purged")
}

async function indexedDbExists(): Promise<boolean> {
  if (store) return true
  try {
    return (await indexedDB.databases()).some((entry) => entry.name === OFFLINE_DB_NAME)
  } catch {
    return true
  }
}

/** Asks the service worker, and waits for its answer (at most a second). */
async function purgeCachedShell(): Promise<void> {
  const worker = navigator.serviceWorker?.controller
  if (!worker) return
  await new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => resolve()
    setTimeout(resolve, 1_000)
    worker.postMessage({ type: "PURGE_PRIVATE_CACHE" }, [port2])
  })
}

async function endSession() {
  if (state.signedOut) return
  setState({ signedOut: true, items: [], asOf: null })
  await purgeDevice()
}

export interface DeviceStatus {
  notes: number
  asOf: string | null
  waiting: number
}

/** What is stored here now. Reads the device only, so any page of the site can ask. */
export async function readDeviceStatus(): Promise<DeviceStatus> {
  if (!(await indexedDbExists())) return { notes: 0, asOf: null, waiting: 0 }
  const device = store ?? createIndexedDbStore()
  const [snapshot, items] = await Promise.all([device.readSnapshot(), device.listOutbox()])
  return {
    notes: snapshot?.notes.length ?? 0,
    asOf: snapshot?.asOf ?? null,
    waiting: items.length,
  }
}

/** Empties the copy and the queue while staying signed in. */
export async function clearDeviceCopy(): Promise<void> {
  if (await indexedDbExists()) {
    const device = store ?? createIndexedDbStore()
    await device.purge()
    await device.takeDropped() // The owner asked for it: nothing to report later.
  }
  announce("cleared")
}

/** Offline use was switched off: forget the copy and the queue, keep the app. */
async function stopOffline() {
  await store?.purge().catch(() => {})
  setState({ enabled: false, items: [], asOf: null, offline: false })
}

function announce(kind: "outbox" | "purged" | "cleared") {
  try {
    const target = channel ?? new BroadcastChannel(CHANNEL)
    target.postMessage(kind)
    if (target !== channel) target.close()
  } catch {
    // Old browser: other tabs find out on their next request.
  }
}

// ─── Lifecycle ───────────────────────────────────────────────────────────────

export interface StartOfflineOptions {
  enabled: boolean
  onBlocked: (reason: BlockedReason) => void
  /** Writes that a purge had to delete before they were sent. */
  onDropped: (count: number) => void
}

/** Starts offline use on the /notes page. Returns the cleanup. */
export function startOffline(options: StartOfflineOptions): () => void {
  if (typeof indexedDB === "undefined") return () => {}
  onBlocked = options.onBlocked
  store = createIndexedDbStore()
  const current = store

  void current
    .takeDropped()
    .then((count) => {
      if (count > 0) options.onDropped(count)
    })
    .catch(() => {})

  if (!options.enabled) {
    void current.purge().catch(() => {})
    setState({ enabled: false, items: [], asOf: null })
    return () => {}
  }

  setState({ enabled: true, offline: !navigator.onLine, signedOut: false })
  void (async () => {
    await reloadItems()
    const snapshot = await current.readSnapshot().catch(() => null)
    setState({ asOf: snapshot?.version === SNAPSHOT_VERSION ? snapshot.asOf : null })
    await syncNow()
    scheduleSnapshot(1_000)
  })()

  try {
    channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = (event) => {
      if (event.data === "purged") setState({ signedOut: true, items: [], asOf: null })
      else if (event.data === "cleared") {
        setState({ items: [], asOf: null })
        void refreshSnapshot()
      } else void reloadItems()
    }
  } catch {
    channel = null
  }

  const handleOnline = () => {
    if (state.offline) goOnline()
    else void syncNow()
  }
  const handleOffline = () => goOffline()
  const handleVisible = () => {
    if (document.visibilityState !== "visible") return
    void syncNow()
    const age = state.asOf ? Date.now() - Date.parse(state.asOf) : Infinity
    if (age > SNAPSHOT_MAX_AGE_MS) scheduleSnapshot(1_500)
  }
  const handleWorkerMessage = (event: MessageEvent) => {
    if (event.data?.type === "OUTBOX_SENT") {
      void reloadItems()
        .then(refreshSnapshot)
        .then(() => window.dispatchEvent(new CustomEvent(OFFLINE_SYNCED_EVENT)))
    } else if (event.data?.type === "PRIVATE_PURGED") {
      setState({ signedOut: true, items: [], asOf: null })
    }
  }
  window.addEventListener("online", handleOnline)
  window.addEventListener("offline", handleOffline)
  document.addEventListener("visibilitychange", handleVisible)
  navigator.serviceWorker?.addEventListener("message", handleWorkerMessage)
  const interval = setInterval(() => {
    if (document.visibilityState === "visible") scheduleSnapshot(0)
  }, SNAPSHOT_MAX_AGE_MS)

  return () => {
    window.removeEventListener("online", handleOnline)
    window.removeEventListener("offline", handleOffline)
    document.removeEventListener("visibilitychange", handleVisible)
    navigator.serviceWorker?.removeEventListener("message", handleWorkerMessage)
    clearInterval(interval)
    if (snapshotTimer) clearTimeout(snapshotTimer)
    if (retryTimer) clearTimeout(retryTimer)
    channel?.close()
    channel = null
    setState({ enabled: false })
  }
}
