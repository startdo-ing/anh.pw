import { describe, expect, test } from "bun:test"
import { formatDateKey } from "../notes/metadata"
import { STARTER_TEMPLATE_RECIPES } from "../notes/templates"
import {
  collectRenewals,
  daysBetweenKeys,
  extractMoneyItem,
  extractMoneyItems,
  groupRenewals,
  groupSpend,
  type MoneyItem,
  moneyNoteTitle,
  nextRenewals,
  normaliseCost,
  oneOffByCurrency,
  parseBillingPeriod,
  parseCurrencyCode,
  parseMoneyGrouping,
  parseMoneyRange,
  parseMoneyState,
  projectMonthlySpend,
  renewalBucket,
  totalsByCurrency,
} from "./spend"

const TODAY = "2026-12-25"
const options = { defaultCurrency: "VND" }

function templateMetadata(name: string, custom: Record<string, unknown>, tags: string[] = []) {
  const template = STARTER_TEMPLATE_RECIPES.find((recipe) => recipe.name === name)
  if (!template) throw new Error(`No template ${name}`)
  return {
    tags: [...template.tags, ...tags],
    custom,
    customTypes: Object.fromEntries(template.properties.map((p) => [p.key, p.type])),
    customRoles: Object.fromEntries(
      template.properties.filter((p) => p.role).map((p) => [p.key, p.role]),
    ),
  }
}

function item(patch: Partial<MoneyItem> = {}): MoneyItem {
  return {
    memoId: crypto.randomUUID(),
    title: "Item",
    space: null,
    category: "",
    amount: 10,
    currency: "USD",
    period: "monthly",
    periodAssumed: false,
    state: "active",
    statusLabel: "",
    autoRenew: null,
    dates: [],
    ...patch,
  }
}

describe("normaliseCost", () => {
  test("monthly and yearly from each billing period", () => {
    expect(normaliseCost(10, "monthly")).toEqual({ monthly: 10, yearly: 120 })
    expect(normaliseCost(120, "yearly")).toEqual({ monthly: 10, yearly: 120 })
    expect(normaliseCost(30, "quarterly")).toEqual({ monthly: 10, yearly: 120 })
    expect(normaliseCost(3, "weekly")).toEqual({ monthly: 13, yearly: 156 })
  })

  test("a one-off purchase has no recurring cost", () => {
    expect(normaliseCost(500, "once")).toBeNull()
    expect(normaliseCost(Number.NaN, "monthly")).toBeNull()
  })
})

describe("parsers", () => {
  test("billing period words", () => {
    expect(parseBillingPeriod("Yearly")).toBe("yearly")
    expect(parseBillingPeriod("annual")).toBe("yearly")
    expect(parseBillingPeriod("one-time")).toBe("once")
    expect(parseBillingPeriod("Quarterly")).toBe("quarterly")
    expect(parseBillingPeriod("fortnightly")).toBeNull()
    expect(parseBillingPeriod(12)).toBeNull()
  })

  test("status words", () => {
    expect(parseMoneyState("Active")).toBe("active")
    expect(parseMoneyState("Trial")).toBe("active")
    expect(parseMoneyState("in_use")).toBe("active")
    expect(parseMoneyState("Paused")).toBe("paused")
    expect(parseMoneyState("Cancelled")).toBe("ended")
    expect(parseMoneyState("canceled")).toBe("ended")
    expect(parseMoneyState("retired")).toBe("ended")
    expect(parseMoneyState(null)).toBe("active")
  })

  test("currency codes fall back to the default", () => {
    expect(parseCurrencyCode("usd", "VND")).toBe("USD")
    expect(parseCurrencyCode("dollars", "VND")).toBe("VND")
    expect(parseCurrencyCode(undefined, "eur")).toBe("EUR")
    expect(parseCurrencyCode("", "nonsense")).toBe("VND")
  })

  test("range and grouping from the address", () => {
    expect(parseMoneyRange("30")).toBe("30")
    expect(parseMoneyRange("7")).toBe("90")
    expect(parseMoneyRange(null)).toBe("90")
    expect(parseMoneyGrouping("space")).toBe("space")
    expect(parseMoneyGrouping("vendor")).toBe("category")
  })

  test("note titles drop heading marks and trailing hashtags", () => {
    expect(moneyNoteTitle("# GitHub Copilot\n\nNotes #subscription")).toBe("GitHub Copilot")
    expect(moneyNoteTitle("\n\nĐiện thoại của mẹ #device #gia-đình")).toBe("Điện thoại của mẹ")
    expect(moneyNoteTitle("")).toBe("")
  })
})

describe("extractMoneyItem", () => {
  test("reads a Subscription template note by its roles", () => {
    const got = extractMoneyItem(
      {
        id: "a",
        content: "# Claude Max",
        space: "Subscriptions",
        metadata: templateMetadata("Subscription", {
          vendor: "Anthropic",
          status: "active",
          cost: 100,
          cycle: "yearly",
          renewsOn: "2027-01-02",
          currency: "USD",
          autoRenew: true,
        }),
      },
      options,
    )
    expect(got).toMatchObject({
      memoId: "a",
      title: "Claude Max",
      space: "Subscriptions",
      category: "subscription",
      amount: 100,
      currency: "USD",
      period: "yearly",
      periodAssumed: false,
      state: "active",
      autoRenew: true,
      dates: [{ key: "renewsOn", dateKey: "2027-01-02" }],
    })
  })

  test("a subscription without a cycle is assumed monthly, in the default currency", () => {
    const got = extractMoneyItem(
      {
        id: "b",
        content: "Spotify",
        metadata: templateMetadata("Subscription", { cost: 59000, cycle: null, renewsOn: null }),
      },
      options,
    )
    expect(got).toMatchObject({
      period: "monthly",
      periodAssumed: true,
      currency: "VND",
      autoRenew: null,
    })
  })

  test("a Software note without a cycle is a one-off purchase", () => {
    const got = extractMoneyItem(
      {
        id: "c",
        content: "Sublime Text",
        metadata: templateMetadata("Software", {
          cost: 99,
          purchasedOn: "2024-02-01",
          expiresOn: "2027-02-01",
          status: "active",
        }),
      },
      options,
    )
    expect(got).toMatchObject({ period: "once", periodAssumed: true })
    // purchasedOn has no lifecycle role, so only the expiry is a date here.
    expect(got?.dates).toEqual([{ key: "expiresOn", dateKey: "2027-02-01" }])
  })

  test("a Device note has a warranty date and no cost", () => {
    const got = extractMoneyItem(
      {
        id: "d",
        content: "# ThinkPad",
        metadata: templateMetadata("Device", {
          warrantyUntil: "2027-01-15",
          purchasedOn: "2024-01-15",
          status: "retired",
        }),
      },
      options,
    )
    expect(got).toMatchObject({ amount: null, state: "ended", statusLabel: "retired" })
    expect(got?.dates).toEqual([{ key: "warrantyUntil", dateKey: "2027-01-15" }])
  })

  test("notes without roles are read by property type and name", () => {
    const got = extractMoneyItem(
      {
        id: "e",
        content: "# Figma Professional\n\nDesign files #subscription",
        space: "Subscriptions",
        metadata: {
          tags: ["subscription"],
          custom: {
            Cost: 15,
            Renews: "2026-12-29",
            Bought: "2024-01-01",
            Status: "Paused",
            Category: "Design",
            "Auto-renew": false,
            Seats: 2,
          },
          customTypes: {
            Cost: "currency",
            Renews: "date",
            Bought: "date",
            Status: "select",
            "Auto-renew": "boolean",
            Seats: "number",
          },
        },
      },
      { defaultCurrency: "USD" },
    )
    expect(got).toMatchObject({
      amount: 15,
      currency: "USD",
      category: "Design",
      state: "paused",
      autoRenew: false,
      period: "monthly",
    })
    expect(got?.dates).toEqual([{ key: "Renews", dateKey: "2026-12-29" }])
  })

  test("ignores notes with neither a cost nor a date, and bad values", () => {
    expect(extractMoneyItem({ id: "f", content: "Plain note", metadata: null }, options)).toBeNull()
    expect(
      extractMoneyItem(
        {
          id: "g",
          content: "Empty template",
          metadata: templateMetadata("Subscription", { cost: null, renewsOn: null }),
        },
        options,
      ),
    ).toBeNull()
    const bad = extractMoneyItem(
      {
        id: "h",
        content: "Bad date",
        metadata: templateMetadata("Subscription", { cost: "12.50", renewsOn: "next week" }),
      },
      options,
    )
    expect(bad).toMatchObject({ amount: 12.5, dates: [] })
  })

  test("extractMoneyItems keeps only the notes that qualify", () => {
    const notes = [
      { id: "1", content: "Nothing here", metadata: {} },
      { id: "2", content: "Paid", metadata: templateMetadata("Subscription", { cost: 5 }) },
    ]
    expect(extractMoneyItems(notes, options).map((entry) => entry.memoId)).toEqual(["2"])
  })
})

describe("totals", () => {
  const items = [
    item({ amount: 10, currency: "USD", period: "monthly", category: "AI", space: "Subs" }),
    item({ amount: 120, currency: "USD", period: "yearly", category: "Cloud", space: "Subs" }),
    item({ amount: 59000, currency: "VND", period: "monthly", category: "AI", space: null }),
    item({ amount: 99, currency: "USD", period: "once", category: "Dev" }),
    item({ amount: 50, currency: "USD", state: "paused", category: "AI" }),
    item({ amount: 70, currency: "USD", state: "ended", category: "AI" }),
    item({ amount: 0, currency: "USD", category: "AI" }),
    item({ amount: null, currency: "EUR" }),
  ]

  test("one total per currency; currencies are never added together", () => {
    expect(totalsByCurrency(items)).toEqual([
      { currency: "USD", monthly: 20, yearly: 240, count: 2 },
      { currency: "VND", monthly: 59000, yearly: 708000, count: 1 },
    ])
  })

  test("paused, ended, free and one-off items are left out of recurring totals", () => {
    const usd = totalsByCurrency(items).find((total) => total.currency === "USD")
    expect(usd?.count).toBe(2)
    expect(oneOffByCurrency(items)).toEqual([{ currency: "USD", amount: 99, count: 1 }])
  })

  test("groups by category, ordered by cost in the primary currency", () => {
    const groups = groupSpend(items, "category", "USD")
    expect(groups.map((group) => group.key)).toEqual(["AI", "Cloud"])
    expect(groups[0].totals).toEqual([
      { currency: "USD", monthly: 10, yearly: 120, count: 1 },
      { currency: "VND", monthly: 59000, yearly: 708000, count: 1 },
    ])
  })

  test("groups by Space; notes without a Space share one group", () => {
    const groups = groupSpend(items, "space", "USD")
    expect(groups.map((group) => [group.key, group.items.length])).toEqual([
      ["Subs", 2],
      ["", 1],
    ])
  })

  test("no items gives empty totals", () => {
    expect(totalsByCurrency([])).toEqual([])
    expect(groupSpend([], "category", "USD")).toEqual([])
    expect(oneOffByCurrency([])).toEqual([])
  })
})

describe("renewals", () => {
  test("bucket boundaries", () => {
    expect(renewalBucket("2026-12-24", TODAY)).toBe("overdue")
    expect(renewalBucket(TODAY, TODAY)).toBe("week")
    expect(renewalBucket("2027-01-01", TODAY)).toBe("week") // 7 days
    expect(renewalBucket("2027-01-02", TODAY)).toBe("month") // 8 days
    expect(renewalBucket("2027-01-24", TODAY)).toBe("month") // 30 days
    expect(renewalBucket("2027-01-25", TODAY)).toBe("quarter") // 31 days
    expect(renewalBucket("2027-03-25", TODAY)).toBe("quarter") // 90 days
    expect(renewalBucket("2027-03-26", TODAY)).toBe("later") // 91 days
  })

  test("days are counted across months, years and leap days", () => {
    expect(daysBetweenKeys(TODAY, "2027-01-01")).toBe(7)
    expect(daysBetweenKeys("2028-02-28", "2028-03-01")).toBe(2)
    expect(daysBetweenKeys(TODAY, "2026-12-20")).toBe(-5)
  })

  test("today is decided in the notes timezone, not in UTC", () => {
    // 17:30 UTC on the 24th is already 00:30 on the 25th in Ho Chi Minh City.
    const lateEvening = new Date("2026-12-24T17:30:00Z")
    const todayKey = formatDateKey(lateEvening, "Asia/Ho_Chi_Minh")
    expect(todayKey).toBe("2026-12-25")
    expect(renewalBucket("2026-12-24", todayKey)).toBe("overdue")
    expect(renewalBucket("2026-12-25", todayKey)).toBe("week")
    // One minute before local midnight it is still the 24th.
    const beforeMidnight = formatDateKey(new Date("2026-12-24T16:59:00Z"), "Asia/Ho_Chi_Minh")
    expect(beforeMidnight).toBe("2026-12-24")
    expect(renewalBucket("2026-12-24", beforeMidnight)).toBe("week")
  })

  const items = [
    item({ title: "Overdue", dates: [{ key: "renewsOn", dateKey: "2026-12-20" }] }),
    item({ title: "Soon", dates: [{ key: "renewsOn", dateKey: "2026-12-27" }] }),
    item({ title: "Month", dates: [{ key: "renewsOn", dateKey: "2027-01-15" }] }),
    item({ title: "Quarter", dates: [{ key: "warrantyUntil", dateKey: "2027-03-01" }] }),
    item({ title: "Later", dates: [{ key: "renewsOn", dateKey: "2027-08-01" }] }),
    item({
      title: "Paused",
      state: "paused",
      dates: [{ key: "renewsOn", dateKey: "2026-12-26" }],
    }),
    item({
      title: "Two dates",
      dates: [
        { key: "renewsOn", dateKey: "2026-12-30" },
        { key: "warrantyUntil", dateKey: "2027-06-30" },
      ],
    }),
  ]

  test("lists active items soonest first; paused ones are left out", () => {
    const rows = collectRenewals(items, TODAY, "all")
    expect(rows.map((row) => row.item.title)).toEqual([
      "Overdue",
      "Soon",
      "Two dates",
      "Month",
      "Quarter",
      "Two dates",
      "Later",
    ])
    expect(rows[0]).toMatchObject({ days: -5, bucket: "overdue" })
  })

  test("a range keeps overdue dates and cuts the far future", () => {
    expect(collectRenewals(items, TODAY, "30").map((row) => row.item.title)).toEqual([
      "Overdue",
      "Soon",
      "Two dates",
      "Month",
    ])
    expect(collectRenewals(items, TODAY, "90")).toHaveLength(5)
    expect(collectRenewals(items, TODAY, "365")).toHaveLength(7)
  })

  test("groups in a fixed order and drops empty groups", () => {
    const groups = groupRenewals(collectRenewals(items, TODAY, "90"))
    expect(groups.map((group) => [group.bucket, group.rows.length])).toEqual([
      ["overdue", 1],
      ["week", 2],
      ["month", 1],
      ["quarter", 1],
    ])
  })

  test("the next renewals skip overdue dates", () => {
    expect(nextRenewals(items, TODAY, 3).map((row) => row.item.title)).toEqual([
      "Soon",
      "Two dates",
      "Month",
    ])
    expect(nextRenewals([], TODAY)).toEqual([])
  })
})

describe("projectMonthlySpend", () => {
  test("monthly items are charged every month", () => {
    const [usd] = projectMonthlySpend([item({ amount: 10 })], TODAY, 3)
    expect(usd.currency).toBe("USD")
    expect(usd.months).toEqual([
      { monthKey: "2026-12", total: 10 },
      { monthKey: "2027-01", total: 10 },
      { monthKey: "2027-02", total: 10 },
    ])
  })

  test("a yearly item lands in its renewal month, also when that date has passed", () => {
    const yearly = item({
      amount: 120,
      period: "yearly",
      dates: [{ key: "renewsOn", dateKey: "2026-02-10" }],
    })
    const [usd] = projectMonthlySpend([yearly], TODAY, 12)
    const charged = usd.months.filter((month) => month.total > 0)
    expect(charged).toEqual([{ monthKey: "2027-02", total: 120 }])
  })

  test("a quarterly item lands every third month from its date", () => {
    const quarterly = item({
      amount: 30,
      period: "quarterly",
      dates: [{ key: "renewsOn", dateKey: "2027-01-05" }],
    })
    const [usd] = projectMonthlySpend([quarterly], TODAY, 8)
    expect(usd.months.filter((month) => month.total > 0).map((month) => month.monthKey)).toEqual([
      "2027-01",
      "2027-04",
      "2027-07",
    ])
  })

  test("a yearly item without a date is spread evenly; currencies stay apart", () => {
    const projections = projectMonthlySpend(
      [
        item({ amount: 120, period: "yearly" }),
        item({ amount: 59000, currency: "VND" }),
        item({ amount: 99, period: "once" }),
        item({ amount: 20, state: "ended" }),
      ],
      TODAY,
      2,
    )
    expect(projections).toEqual([
      {
        currency: "USD",
        months: [
          { monthKey: "2026-12", total: 10 },
          { monthKey: "2027-01", total: 10 },
        ],
      },
      {
        currency: "VND",
        months: [
          { monthKey: "2026-12", total: 59000 },
          { monthKey: "2027-01", total: 59000 },
        ],
      },
    ])
  })
})
