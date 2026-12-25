import { describe, expect, it } from "bun:test"
import {
  type AttentionInput,
  buildAttentionItems,
  STALE_DRAFT_DAYS,
  summarizeAttention,
} from "./attention"
import type { IntegrationStatus } from "./integrations"

const NOW = new Date("2026-12-25T03:00:00Z")
const DAY = 86_400_000
const at = (days: number) => new Date(NOW.getTime() + days * DAY)

function input(overrides: Partial<AttentionInput> = {}): AttentionInput {
  return {
    now: NOW,
    pendingComments: 0,
    scheduled: [],
    drafts: [],
    tokens: [],
    integrations: [],
    ...overrides,
  }
}

function integration(overrides: Partial<IntegrationStatus>): IntegrationStatus {
  return {
    key: "ai",
    label: "AI provider",
    configured: false,
    level: "recommended",
    summary: "No API key on the server.",
    href: "/dash/prompts",
    ...overrides,
  }
}

const ids = (items: ReturnType<typeof buildAttentionItems>) => items.map((item) => item.id)

describe("buildAttentionItems", () => {
  it("returns nothing when everything is fine", () => {
    const items = buildAttentionItems(input())
    expect(items).toEqual([])
    expect(summarizeAttention(items).headline).toBe("Nothing needs your attention.")
  })

  it("lists pending comments and links to the filtered list", () => {
    const [item] = buildAttentionItems(
      input({ pendingComments: 2, oldestPendingCommentAt: at(-1) }),
    )
    expect(item?.id).toBe("pending-comments")
    expect(item?.severity).toBe("soon")
    expect(item?.title).toBe("2 comments waiting for review")
    expect(item?.href).toBe("/dash/comments?status=pending")
  })

  it("makes old pending comments urgent", () => {
    const [item] = buildAttentionItems(
      input({ pendingComments: 1, oldestPendingCommentAt: at(-5) }),
    )
    expect(item?.severity).toBe("urgent")
    expect(item?.title).toBe("1 comment waiting for review")
  })

  it("lists posts scheduled inside the next 7 days only", () => {
    const items = buildAttentionItems(
      input({
        scheduled: [
          { id: "a", title: "Soon", scheduledAt: at(2) },
          { id: "b", title: "Far away", scheduledAt: at(20) },
        ],
      }),
    )
    expect(ids(items)).toEqual(["scheduled-upcoming"])
    expect(items[0]?.title).toContain("“Soon” goes live")
    expect(items[0]?.href).toBe("/dash/posts/a/edit")
  })

  it("groups several upcoming posts and names the next one", () => {
    const [item] = buildAttentionItems(
      input({
        scheduled: [
          { id: "b", title: "Second", scheduledAt: at(4) },
          { id: "a", title: "First", scheduledAt: at(1.5) },
        ],
      }),
    )
    expect(item?.title).toBe("2 posts go live in the next 7 days")
    expect(item?.detail).toContain("“First”")
    expect(item?.href).toBe("/dash/posts?status=scheduled")
  })

  it("flags scheduled posts that missed their time or have no time", () => {
    const items = buildAttentionItems(
      input({
        scheduled: [
          { id: "late", title: "Late", scheduledAt: at(-1) },
          { id: "none", title: "No date", scheduledAt: null },
        ],
      }),
    )
    expect(ids(items)).toEqual(["scheduled-overdue", "scheduled-without-date"])
    expect(items.every((item) => item.severity === "urgent")).toBe(true)
  })

  it("counts only drafts untouched for 30 days or more", () => {
    const items = buildAttentionItems(
      input({
        drafts: [
          { id: "fresh", title: "Fresh", updatedAt: at(-STALE_DRAFT_DAYS + 1) },
          { id: "old", title: "Old", updatedAt: at(-45) },
          { id: "older", title: "Older", updatedAt: at(-90) },
        ],
      }),
    )
    expect(ids(items)).toEqual(["stale-drafts"])
    expect(items[0]?.title).toBe("2 drafts untouched for 30+ days")
    expect(items[0]?.detail).toContain("“Older”")
    expect(items[0]?.href).toBe("/dash/posts?status=draft&sort=oldest")
  })

  it("links straight to a single stale draft", () => {
    const [item] = buildAttentionItems(
      input({ drafts: [{ id: "old", title: "Old", updatedAt: at(-31) }] }),
    )
    expect(item?.href).toBe("/dash/posts/old/edit")
  })

  it("lists tokens that expire within 14 days and ignores revoked, expired and distant ones", () => {
    const items = buildAttentionItems(
      input({
        tokens: [
          { id: "1", name: "Soon", expiresAt: at(10).toISOString(), revokedAt: null },
          {
            id: "2",
            name: "Revoked",
            expiresAt: at(2).toISOString(),
            revokedAt: at(-1).toISOString(),
          },
          { id: "3", name: "Gone", expiresAt: at(-2).toISOString(), revokedAt: null },
          { id: "4", name: "Later", expiresAt: at(60).toISOString(), revokedAt: null },
          { id: "5", name: "Forever", expiresAt: null, revokedAt: null },
        ],
      }),
    )
    expect(ids(items)).toEqual(["tokens-expiring"])
    expect(items[0]?.severity).toBe("soon")
    expect(items[0]?.title).toContain("“Soon”")
  })

  it("makes a token expiring within 3 days urgent", () => {
    const [item] = buildAttentionItems(
      input({ tokens: [{ id: "1", name: "Bot", expiresAt: at(2), revokedAt: null }] }),
    )
    expect(item?.severity).toBe("urgent")
  })

  it("reports recommended configuration gaps as setup and skips optional ones", () => {
    const items = buildAttentionItems(
      input({
        integrations: [
          integration({ key: "ai" }),
          integration({ key: "telegram", label: "Telegram alerts", level: "optional" }),
          integration({ key: "storage", label: "Media storage", configured: true }),
          integration({ key: "auth", label: "Admin sign-in", level: "core", href: undefined }),
        ],
      }),
    )
    expect(ids(items)).toEqual(["setup-auth", "setup-ai"])
    expect(items[0]?.severity).toBe("urgent")
    expect(items[0]?.href).toBe("/dash/settings")
    expect(items[1]?.severity).toBe("setup")
    expect(items[1]?.href).toBe("/dash/prompts")
  })

  it("puts an unreachable database first", () => {
    const items = buildAttentionItems(input({ databaseReachable: false, pendingComments: 1 }))
    expect(items[0]?.id).toBe("database")
  })

  it("orders urgent before soon before setup", () => {
    const items = buildAttentionItems(
      input({
        pendingComments: 1,
        oldestPendingCommentAt: at(-0.1),
        scheduled: [{ id: "late", title: "Late", scheduledAt: at(-1) }],
        integrations: [integration({})],
      }),
    )
    expect(items.map((item) => item.severity)).toEqual(["urgent", "soon", "setup"])
  })

  it("shortens very long titles", () => {
    const [item] = buildAttentionItems(
      input({ scheduled: [{ id: "a", title: "x".repeat(200), scheduledAt: at(1.5) }] }),
    )
    expect(item?.title.length).toBeLessThan(110)
    expect(item?.title).toContain("…”")
  })
})

describe("summarizeAttention", () => {
  it("says all clear when only setup steps remain", () => {
    const summary = summarizeAttention(
      buildAttentionItems(input({ integrations: [integration({})] })),
    )
    expect(summary).toMatchObject({ total: 1, urgent: 0, soon: 0, setup: 1 })
    expect(summary.headline).toBe("All clear. 1 setup step left.")
  })

  it("counts urgent items in the headline", () => {
    const summary = summarizeAttention(
      buildAttentionItems(
        input({
          pendingComments: 3,
          oldestPendingCommentAt: at(-0.5),
          scheduled: [{ id: "late", title: "Late", scheduledAt: at(-1) }],
        }),
      ),
    )
    expect(summary.headline).toBe("2 things to look at, 1 of them urgent.")
  })
})
