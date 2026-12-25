import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import {
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  deleteSpace,
  updateMemo,
} from "../models/memos"
import { STARTER_TEMPLATE_RECIPES } from "../notes/templates"
import { getMoneyOverview, listMoneyItems, listUpcomingRenewals } from "./model"

const RUN = `moneytest${Date.now()}`
const OPEN_SPACE = `${RUN}-open`
const LOCKED_SPACE = `${RUN}-locked`
const memoIds: string[] = []

function subscription(custom: Record<string, unknown>) {
  const template = STARTER_TEMPLATE_RECIPES.find((recipe) => recipe.name === "Subscription")
  if (!template) throw new Error("No Subscription template")
  return {
    tags: ["subscription"],
    custom,
    customTypes: Object.fromEntries(template.properties.map((p) => [p.key, p.type])),
    customRoles: Object.fromEntries(
      template.properties.filter((p) => p.role).map((p) => [p.key, p.role]),
    ),
  } as Parameters<typeof createMemo>[0]["metadata"]
}

async function note(title: string, options: Omit<Parameters<typeof createMemo>[0], "content">) {
  const memo = await createMemo({ content: `# ${title} ${RUN}`, ...options })
  memoIds.push(memo.id)
  return memo
}

function mine<T extends { title: string }>(items: readonly T[]): T[] {
  return items.filter((item) => item.title.includes(RUN))
}

beforeAll(async () => {
  await createSpace(OPEN_SPACE)
  await createSpace(LOCKED_SPACE, true)
})

afterAll(async () => {
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true })
  // Remove only the Spaces this test added; the rest of the registry is untouched.
  await deleteSpace(OPEN_SPACE)
  await deleteSpace(LOCKED_SPACE)
})

describe("money items from notes", () => {
  test("reads cost, period, currency and dates; skips locked Spaces, the trash and plain notes", async () => {
    const open = await note("Open", {
      space: OPEN_SPACE,
      metadata: subscription({
        cost: 120,
        cycle: "yearly",
        currency: "USD",
        renewsOn: "2031-02-03",
        status: "active",
        autoRenew: true,
      }),
    })
    const unspaced = await note("Unspaced", {
      metadata: subscription({ cost: 59000, renewsOn: "2031-01-10" }),
    })
    const locked = await note("Locked", {
      space: LOCKED_SPACE,
      metadata: subscription({ cost: 999, renewsOn: "2031-01-05" }),
    })
    const trashed = await note("Trashed", {
      space: OPEN_SPACE,
      metadata: subscription({ cost: 5, renewsOn: "2031-01-06" }),
    })
    await deleteMemoWithOutcome(trashed.id)
    const archived = await note("Archived", {
      metadata: subscription({ cost: 7, renewsOn: "2031-01-07" }),
    })
    await updateMemo(archived.id, { isArchived: true })
    await note("Plain", { space: OPEN_SPACE })

    const items = mine(await listMoneyItems("VND"))
    expect(items.map((item) => item.memoId).sort()).toEqual([open.id, unspaced.id].sort())
    expect(items.map((item) => item.memoId)).not.toContain(locked.id)

    expect(items.find((item) => item.memoId === open.id)).toMatchObject({
      space: OPEN_SPACE,
      amount: 120,
      currency: "USD",
      period: "yearly",
      periodAssumed: false,
      autoRenew: true,
      dates: [{ key: "renewsOn", dateKey: "2031-02-03" }],
    })
    expect(items.find((item) => item.memoId === unspaced.id)).toMatchObject({
      space: null,
      amount: 59000,
      currency: "VND",
      period: "monthly",
      periodAssumed: true,
    })
  })

  test("the overview carries today and the owner's default currency", async () => {
    const overview = await getMoneyOverview("2031-01-01")
    expect(overview.todayKey).toBe("2031-01-01")
    expect(overview.defaultCurrency).toMatch(/^[A-Z]{3}$/)
    expect(mine(overview.items)).toHaveLength(2)
  })

  test("upcoming renewals start today and never include a locked Space", async () => {
    const rows = await listUpcomingRenewals("2031-01-01", 500)
    const titles = rows.map((row) => row.item.title).filter((title) => title.includes(RUN))
    expect(titles).toEqual([`Unspaced ${RUN}`, `Open ${RUN}`])
    expect(rows.every((row) => row.days >= 0)).toBe(true)
    expect(rows.some((row) => row.item.title.startsWith("Locked"))).toBe(false)
  })
})
