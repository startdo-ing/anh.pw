import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test"
import { createECDH, randomBytes } from "node:crypto"
import { db } from "@anh-pw/db"
import { notifications, pushSubscriptions } from "@anh-pw/db/schema"
import { eq, like } from "drizzle-orm"
import {
  applyNotesSettingsPatch,
  DEFAULT_NOTES_SETTINGS,
  type NotesSettingsPatch,
} from "../notes/settings/schema"
import { buildPushPayload, isQuietHoursNow, notify, sanitizeNotifyUrl } from "./index"
import {
  countUnreadNotifications,
  listNotifications,
  markNotificationsRead,
  savePushSubscription,
  validatePushSubscription,
} from "./store"
import {
  base64UrlEncode,
  decryptPushPayload,
  generateVapidKeys,
  MAX_PUSH_PAYLOAD_BYTES,
} from "./webPush"

const RUN = `ntest${Date.now()}`
const ENDPOINT = `https://fcm.googleapis.com/fcm/send/${RUN}`
const realFetch = globalThis.fetch
const ENV_KEYS = [
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "APP_URL",
] as const
const savedEnv: Record<string, string | undefined> = {}

function settings(patch: NotesSettingsPatch = {}) {
  return applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, patch)
}

function receiver() {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  return {
    privateKey: base64UrlEncode(ecdh.getPrivateKey()),
    publicKey: base64UrlEncode(ecdh.getPublicKey()),
    auth: base64UrlEncode(randomBytes(16)),
  }
}

interface Sent {
  url: string
  init: RequestInit
}

/** Replaces fetch. Unknown hosts fail the test instead of reaching the network. */
function mockNetwork(handlers: {
  telegram?: () => Response
  push?: (sent: Sent) => Response
}): Sent[] {
  const sent: Sent[] = []
  globalThis.fetch = mock(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    sent.push({ url, init })
    if (url.startsWith("https://api.telegram.org/")) {
      return handlers.telegram?.() ?? Response.json({ ok: true })
    }
    // Only this run's subscription gets the scripted answer; any other stored device is left "delivered".
    if (url === ENDPOINT)
      return handlers.push?.({ url, init }) ?? new Response(null, { status: 201 })
    if (url.startsWith("https://")) return new Response(null, { status: 201 })
    throw new Error(`unexpected fetch to ${url}`)
  }) as unknown as typeof fetch
  return sent
}

async function stored(id: string | null) {
  if (!id) return null
  const [row] = await db.select().from(notifications).where(eq(notifications.id, id))
  return row ?? null
}

describe("notify (db)", () => {
  beforeEach(() => {
    // Failed sends are logged by design; keep the test output quiet.
    spyOn(console, "error").mockImplementation(() => {})
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key]
      delete process.env[key]
    }
  })
  afterEach(() => {
    mock.restore()
    globalThis.fetch = realFetch
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key]
      else process.env[key] = savedEnv[key]
    }
  })
  afterAll(async () => {
    await db.delete(notifications).where(like(notifications.title, `${RUN}%`))
    await db.delete(pushSubscriptions).where(like(pushSubscriptions.endpoint, `${ENDPOINT}%`))
  })

  test("by default it is stored for the in-app centre and nothing leaves the server", async () => {
    const sent = mockNetwork({})
    const result = await notify(
      { kind: "system", title: `${RUN} hello`, body: "Body text", url: "/notes?view=inbox" },
      { settings: settings() },
    )
    expect(result.id).not.toBeNull()
    expect(result.delivery).toEqual({ inapp: "sent", telegram: "skipped", webpush: "skipped" })
    expect(sent.length).toBe(0)

    const row = await stored(result.id)
    expect(row).toMatchObject({
      kind: "system",
      title: `${RUN} hello`,
      body: "Body text",
      url: "/notes?view=inbox",
      readAt: null,
    })
    expect(row?.delivery).toEqual({ inapp: "sent", telegram: "skipped", webpush: "skipped" })

    const unreadBefore = await countUnreadNotifications()
    const listed = await listNotifications({ unreadOnly: true, limit: 100 })
    expect(listed.some((item) => item.id === result.id)).toBe(true)
    expect(await markNotificationsRead({ ids: [result.id as string, "not-a-uuid"] })).toBe(1)
    expect(await countUnreadNotifications()).toBe(unreadBefore - 1)
    expect(await markNotificationsRead({ ids: [result.id as string] })).toBe(0)
    expect(
      (await listNotifications({ limit: 100 })).find((item) => item.id === result.id)?.readAt,
    ).toBeTruthy()
  })

  test("a dedupe key delivers once", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "t"
    process.env.TELEGRAM_CHAT_ID = "1"
    const sent = mockNetwork({})
    const on = settings({ notifications: { channels: { telegram: true } } })
    const input = {
      kind: "renewal",
      title: `${RUN} renews soon`,
      dedupeKey: `${RUN}:renewal:1`,
    } as const

    const first = await notify(input, { settings: on })
    expect(first.delivery).toEqual({ inapp: "sent", telegram: "sent", webpush: "skipped" })
    const second = await notify(input, { settings: on })
    expect(second).toEqual({
      id: null,
      delivery: { inapp: "skipped", telegram: "skipped", webpush: "skipped" },
    })
    expect(sent.length).toBe(1)
    // Without a key every call is its own notification.
    const a = await notify({ kind: "system", title: `${RUN} same` }, { settings: settings() })
    const b = await notify({ kind: "system", title: `${RUN} same` }, { settings: settings() })
    expect(a.id).not.toBe(b.id)
    expect(b.id).not.toBeNull()
  })

  test("Telegram: sent when on and configured, failed on an error, skipped otherwise", async () => {
    const on = settings({ notifications: { channels: { telegram: true } } })

    // Switched on but not configured on the server.
    let sent = mockNetwork({})
    expect(
      (await notify({ kind: "system", title: `${RUN} tg0` }, { settings: on })).delivery.telegram,
    ).toBe("skipped")
    expect(sent.length).toBe(0)

    process.env.TELEGRAM_BOT_TOKEN = "bot-token"
    process.env.TELEGRAM_CHAT_ID = "4242"
    process.env.APP_URL = "https://anh.example/"
    sent = mockNetwork({})
    const ok = await notify(
      { kind: "brief", title: `${RUN} tg1`, body: "Three things today", url: "/notes?view=tasks" },
      { settings: on },
    )
    expect(ok.delivery.telegram).toBe("sent")
    expect(sent[0].url).toBe("https://api.telegram.org/botbot-token/sendMessage")
    const payload = JSON.parse(String(sent[0].init.body))
    expect(payload.chat_id).toBe("4242")
    expect(payload.text).toBe(
      `${RUN} tg1\n\nThree things today\n\nhttps://anh.example/notes?view=tasks`,
    )
    expect(payload.parse_mode).toBeUndefined()

    mockNetwork({ telegram: () => new Response("nope", { status: 500 }) })
    const failed = await notify({ kind: "system", title: `${RUN} tg2` }, { settings: on })
    expect(failed.delivery).toEqual({ inapp: "sent", telegram: "failed", webpush: "skipped" })
    expect((await stored(failed.id))?.delivery).toEqual(failed.delivery)

    globalThis.fetch = mock(async () => {
      throw new TypeError("network down")
    }) as unknown as typeof fetch
    expect(
      (await notify({ kind: "system", title: `${RUN} tg3` }, { settings: on })).delivery.telegram,
    ).toBe("failed")

    // Switched off in settings: never sent, even when configured.
    sent = mockNetwork({})
    expect(
      (await notify({ kind: "system", title: `${RUN} tg4` }, { settings: settings() })).delivery
        .telegram,
    ).toBe("skipped")
    // Not requested by the caller.
    expect(
      (await notify({ kind: "system", title: `${RUN} tg5`, channels: ["inapp"] }, { settings: on }))
        .delivery.telegram,
    ).toBe("skipped")
    expect(sent.length).toBe(0)
  })

  test("quiet hours: still stored in-app, Telegram and push are skipped", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "t"
    process.env.TELEGRAM_CHAT_ID = "1"
    const sent = mockNetwork({})
    const quiet = settings({
      notifications: {
        channels: { telegram: true, webpush: true },
        quietHours: { enabled: true, start: "22:00", end: "07:00" },
      },
    })
    const night = new Date("2026-12-25T23:30:00+07:00")
    const morning = new Date("2026-12-25T07:00:00+07:00")
    expect(isQuietHoursNow(quiet, night)).toBe(true)
    expect(isQuietHoursNow(quiet, new Date("2026-12-25T03:00:00+07:00"))).toBe(true)
    expect(isQuietHoursNow(quiet, morning)).toBe(false)
    expect(isQuietHoursNow(settings(), night)).toBe(false)

    const during = await notify(
      { kind: "event", title: `${RUN} quiet` },
      { settings: quiet, now: night },
    )
    expect(during.id).not.toBeNull()
    expect(during.delivery).toEqual({ inapp: "sent", telegram: "skipped", webpush: "skipped" })
    expect(sent.length).toBe(0)

    const after = await notify(
      { kind: "event", title: `${RUN} awake` },
      { settings: quiet, now: morning },
    )
    expect(after.delivery.telegram).toBe("sent")
  })

  test("web push: encrypted for the device, and a gone subscription is deleted", async () => {
    const vapid = generateVapidKeys()
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey
    process.env.VAPID_SUBJECT = "mailto:owner@example.com"
    const device = receiver()
    const on = settings({ notifications: { channels: { webpush: true } } })
    const subscriptionId = await savePushSubscription({
      endpoint: ENDPOINT,
      p256dh: device.publicKey,
      auth: device.auth,
      label: "Test phone",
    })

    let sent = mockNetwork({})
    const ok = await notify(
      { kind: "inbox", title: `${RUN} push`, body: "Thư mới trong hộp", url: "/notes?view=inbox" },
      { settings: on },
    )
    expect(ok.delivery.webpush).toBe("sent")
    const request = sent.find((s) => s.url === ENDPOINT)
    expect(request).toBeDefined()
    const headers = request?.init.headers as Record<string, string>
    expect(headers["Content-Encoding"]).toBe("aes128gcm")
    expect(headers.Authorization).toContain(`k=${vapid.publicKey}`)
    const shown = JSON.parse(
      decryptPushPayload(request?.init.body as Uint8Array, device).toString("utf8"),
    )
    expect(shown).toEqual({
      id: ok.id,
      kind: "inbox",
      title: `${RUN} push`,
      body: "Thư mới trong hộp",
      url: "/notes?view=inbox",
    })
    let [subscription] = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.id, subscriptionId))
    expect(subscription.lastSuccessAt).toBeInstanceOf(Date)

    // A temporary failure is counted, the subscription stays.
    mockNetwork({ push: () => new Response(null, { status: 503 }) })
    await notify({ kind: "system", title: `${RUN} push 503` }, { settings: on })
    ;[subscription] = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.id, subscriptionId))
    expect(subscription.failureCount).toBe(1)

    // 410 Gone: the browser unsubscribed. The row is removed.
    sent = mockNetwork({ push: () => new Response(null, { status: 410 }) })
    await notify({ kind: "system", title: `${RUN} push gone` }, { settings: on })
    expect(sent.some((s) => s.url === ENDPOINT)).toBe(true)
    expect(
      (await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.id, subscriptionId)))
        .length,
    ).toBe(0)

    // Not configured: skipped, nothing is sent.
    delete process.env.VAPID_PRIVATE_KEY
    sent = mockNetwork({})
    expect(
      (await notify({ kind: "system", title: `${RUN} push off` }, { settings: on })).delivery
        .webpush,
    ).toBe("skipped")
    expect(sent.length).toBe(0)
  })

  test("with in-app switched off the delivery is recorded but not listed", async () => {
    mockNetwork({})
    const off = settings({ notifications: { channels: { inapp: false } } })
    const result = await notify({ kind: "system", title: `${RUN} hidden` }, { settings: off })
    expect(result.id).not.toBeNull()
    expect(result.delivery.inapp).toBe("skipped")
    expect((await listNotifications({ limit: 100 })).some((item) => item.id === result.id)).toBe(
      false,
    )
  })

  test("never throws, drops unsafe URLs and clamps long text", async () => {
    mockNetwork({})
    const empty = await notify({ kind: "system", title: "   " }, { settings: settings() })
    expect(empty.id).toBeNull()

    const result = await notify(
      {
        kind: "system",
        title: `${RUN} ${"t".repeat(500)}`,
        body: "b".repeat(10_000),
        url: "https://evil.example/phish",
      },
      { settings: settings() },
    )
    const row = await stored(result.id)
    expect(row?.url).toBeNull()
    expect(row?.title.length).toBe(200)
    expect(row?.body.length).toBe(4000)

    for (const bad of [
      "//evil.example",
      "javascript:alert(1)",
      "notes",
      "/a\\b",
      "",
      undefined,
      null,
    ]) {
      expect(sanitizeNotifyUrl(bad as string)).toBeNull()
    }
    expect(sanitizeNotifyUrl(" /notes/settings?section=brief ")).toBe(
      "/notes/settings?section=brief",
    )

    const payload = buildPushPayload({
      id: "x",
      kind: "brief",
      title: "Bản tin",
      body: "ă".repeat(9000),
      url: null,
    })
    expect(payload.length).toBeLessThanOrEqual(MAX_PUSH_PAYLOAD_BYTES)
    expect(JSON.parse(new TextDecoder().decode(payload)).url).toBe("/notes")
  })

  test("only real push subscriptions are accepted", () => {
    const device = receiver()
    const good = {
      endpoint: ENDPOINT,
      keys: { p256dh: device.publicKey, auth: device.auth },
      label: " Phone ",
    }
    expect(validatePushSubscription(good)).toEqual({
      endpoint: ENDPOINT,
      p256dh: device.publicKey,
      auth: device.auth,
      label: "Phone",
    })
    expect(
      validatePushSubscription({ ...good, endpoint: "https://internal.example/hook" }),
    ).toBeNull()
    expect(
      validatePushSubscription({ ...good, endpoint: "http://fcm.googleapis.com/x" }),
    ).toBeNull()
    expect(
      validatePushSubscription({ ...good, keys: { p256dh: "AAAA", auth: device.auth } }),
    ).toBeNull()
    expect(
      validatePushSubscription({ ...good, keys: { p256dh: device.publicKey, auth: "AAAA" } }),
    ).toBeNull()
    expect(validatePushSubscription(null)).toBeNull()
    expect(validatePushSubscription("x")).toBeNull()
  })
})
