/**
 * The private feed of the owner's own calendar, for Google, Apple or Outlook
 * to subscribe to.
 *
 * No session and no cookie: the address itself is the credential. The token is
 * 32 random bytes, stored hashed and compared in constant time. A wrong,
 * revoked or malformed address, or sync being switched off, all look the same
 * (404). Requests are rate-limited per client, and harder after wrong guesses.
 * Never cached, never indexed, not linked from the sitemap or robots.txt.
 */
import type { APIRoute } from "astro"
import { getClientIp, safeClientAddress } from "../../../lib/http/clientIp"
import { createRateLimiter, retryAfterSeconds } from "../../../lib/http/rateLimit"
import { createTranslator } from "../../../lib/i18n"
import { listPeople, listScheduleItemsWithPeople } from "../../../lib/models/relationships"
import { getNotesSettingsOrDefaults } from "../../../lib/notes/settings"
import { zonedNow } from "../../../lib/notes/zonedTime"
import { buildFeedCalendar } from "../../../lib/sync/feed"
import { isFeedTokenShaped, verifyFeedToken } from "../../../lib/sync/feedToken"
import { buildIcsCalendar } from "../../../lib/sync/ics/generate"

export const prerender = false

const requestLimiter = createRateLimiter({ max: 30, windowMs: 60_000, maxBuckets: 2_000 })
const wrongTokenLimiter = createRateLimiter({ max: 8, windowMs: 10 * 60_000, maxBuckets: 2_000 })

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
}

function notFound(): Response {
  return new Response("Not found.\n", {
    status: 404,
    headers: { ...PRIVATE_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  })
}

function tooMany(retryAfter: string): Response {
  return new Response("Too many requests.\n", {
    status: 429,
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      "Retry-After": retryAfter,
    },
  })
}

export const GET: APIRoute = async (context) => {
  const ip = getClientIp(
    context.request,
    safeClientAddress(() => context.clientAddress),
  )
  const guesses = wrongTokenLimiter.peek(ip)
  if (!guesses.allowed) return tooMany(retryAfterSeconds(guesses))
  const hit = requestLimiter.hit(ip)
  if (!hit.allowed) return tooMany(retryAfterSeconds(hit))

  const token = context.params.token ?? ""
  try {
    // The shape check costs nothing; everything after it does the same work for any token.
    const known = isFeedTokenShaped(token) && (await verifyFeedToken(token))
    const settings = await getNotesSettingsOrDefaults()
    if (!known || !settings.sync.enabled) {
      if (!known) wrongTokenLimiter.hit(ip)
      return notFound()
    }

    const [items, people] = await Promise.all([
      listScheduleItemsWithPeople(),
      settings.sync.feed.includeBirthdays ? listPeople({ includeArchived: false }) : [],
    ])
    const { t } = createTranslator(settings.brief.language)
    const body = buildIcsCalendar(
      buildFeedCalendar(
        { items, people },
        {
          feed: settings.sync.feed,
          todayStr: zonedNow(new Date()).dateKey,
          name: t("sync.feed.calendarName"),
          birthdayTitle: (name) => t("sync.feed.birthday", { name }),
          attendeesLabel: t("sync.feed.attendees"),
        },
      ),
    )
    return new Response(body, {
      status: 200,
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="calendar.ics"',
      },
    })
  } catch {
    // Never log the request: its path is the secret.
    console.error("[calendar feed] could not build the feed")
    return new Response("The calendar is not available right now.\n", {
      status: 503,
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": "300",
      },
    })
  }
}
