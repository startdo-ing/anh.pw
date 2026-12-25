import { describe, expect, test } from "bun:test"
import {
  addQuickWidget,
  collapseQuickOccurrences,
  defaultQuickLayout,
  defaultQuickWidgetSize,
  hiddenQuickWidgets,
  isQuickLifeWidget,
  moveQuickWidget,
  packQuickWidgets,
  parseQuickLayout,
  QUICK_WIDGET_SIZES,
  QUICK_WIDGET_TYPES,
  type QuickWidget,
  quickCountLabel,
  quickTaskTitle,
  removeQuickWidget,
  resizeQuickWidget,
  resolveQuickDropIndex,
} from "./quickWidgets"

describe("parseQuickLayout", () => {
  test("falls back to the default for missing or broken storage", () => {
    for (const raw of [null, "", "{oops", '{"a":1}', '[{"type":"nope"}]']) {
      expect(parseQuickLayout(raw)).toEqual(defaultQuickLayout())
    }
  })

  test("keeps an intentionally empty board", () => {
    expect(parseQuickLayout("[]")).toEqual([])
  })

  test("drops unknown and repeated widgets and repairs invalid sizes", () => {
    const raw = JSON.stringify([
      { type: "clock", size: "tall" },
      { type: "weather", size: "small" },
      { type: "clock", size: "large" },
      { type: "tasks", size: "wide" },
      null,
    ])
    expect(parseQuickLayout(raw)).toEqual([
      { type: "clock", size: "small" },
      { type: "tasks", size: "wide" },
    ])
  })

  test("round-trips the default layout, which only uses allowed sizes", () => {
    const layout = defaultQuickLayout()
    expect(parseQuickLayout(JSON.stringify(layout))).toEqual(layout)
  })
})

describe("widgets added later (today, habits, renewals)", () => {
  // What a browser saved before these widgets existed.
  const SAVED_BEFORE = JSON.stringify([
    { type: "clock", size: "small" },
    { type: "lunar", size: "small" },
    { type: "deepseek", size: "wide" },
    { type: "upcoming", size: "wide" },
    { type: "capture", size: "wide" },
    { type: "tasks", size: "wide" },
    { type: "pinned", size: "wide" },
    { type: "goals", size: "wide" },
    { type: "stats", size: "wide" },
  ])

  test("a saved layout is kept as it was; the new widgets are offered, not inserted", () => {
    const layout = parseQuickLayout(SAVED_BEFORE)
    expect(layout).toEqual(JSON.parse(SAVED_BEFORE))
    expect(hiddenQuickWidgets(layout)).toEqual(["spaces", "today", "habits", "renewals"])
  })

  test("Today is in the default layout, as a large widget", () => {
    const layout = defaultQuickLayout()
    expect(layout).toContainEqual({ type: "today", size: "large" })
    expect(hiddenQuickWidgets(layout)).toEqual(["spaces", "habits", "renewals"])
  })

  test("adding them uses a size they support, and they survive a round trip", () => {
    let layout = parseQuickLayout(SAVED_BEFORE)
    for (const type of ["today", "habits", "renewals"] as const) {
      layout = addQuickWidget(layout, type)
    }
    expect(layout.slice(-3)).toEqual([
      { type: "today", size: "large" },
      { type: "habits", size: "wide" },
      { type: "renewals", size: "wide" },
    ])
    expect(parseQuickLayout(JSON.stringify(layout))).toEqual(layout)
    expect(hiddenQuickWidgets(layout)).toEqual(["spaces"])
    // No overlaps on a phone or a desktop with everything on the board.
    for (const columns of [2, 4]) {
      const cells = new Set<string>()
      for (const spot of packQuickWidgets(addQuickWidget(layout, "spaces"), columns)) {
        for (let y = spot.row; y < spot.row + spot.rows; y += 1) {
          for (let x = spot.col; x < spot.col + spot.cols; x += 1) {
            expect(cells.has(`${x}:${y}`)).toBe(false)
            cells.add(`${x}:${y}`)
          }
        }
      }
    }
  })

  test("a size they do not support is repaired", () => {
    const raw = JSON.stringify([
      { type: "today", size: "small" },
      { type: "renewals", size: "huge" },
    ])
    expect(parseQuickLayout(raw)).toEqual([
      { type: "today", size: "large" },
      { type: "renewals", size: "wide" },
    ])
    expect(resizeQuickWidget([{ type: "habits", size: "wide" }], "habits", "small")).toEqual([
      { type: "habits", size: "wide" },
    ])
  })

  test("their names come from the life catalogue", () => {
    expect(QUICK_WIDGET_TYPES.filter(isQuickLifeWidget)).toEqual(["today", "habits", "renewals"])
    expect(isQuickLifeWidget("clock")).toBe(false)
  })
})

test("every widget has a default size it supports", () => {
  for (const type of QUICK_WIDGET_TYPES) {
    expect(QUICK_WIDGET_SIZES[type]).toContain(defaultQuickWidgetSize(type))
  }
})

describe("editing", () => {
  const layout = defaultQuickLayout()

  test("remove then add restores the widget at the end", () => {
    const without = removeQuickWidget(layout, "clock")
    expect(hiddenQuickWidgets(without)).toContain("clock")
    expect(addQuickWidget(without, "clock").at(-1)?.type).toBe("clock")
    expect(addQuickWidget(layout, "clock")).toEqual(layout)
  })

  test("resize ignores sizes the widget does not support", () => {
    expect(resizeQuickWidget(layout, "clock", "tall")).toEqual(layout)
    expect(resizeQuickWidget(layout, "clock", "large")[0]).toEqual({ type: "clock", size: "large" })
  })

  test("move clamps the index and leaves the input alone", () => {
    expect(moveQuickWidget(layout, "clock", 99).at(-1)?.type).toBe("clock")
    expect(moveQuickWidget(layout, "goals", -5)[0].type).toBe("goals")
    expect(layout).toEqual(defaultQuickLayout())
  })
})

describe("packQuickWidgets", () => {
  test("never overlaps or leaves the grid, at any column count", () => {
    const all: QuickWidget[] = QUICK_WIDGET_TYPES.map((type, index) => ({
      type,
      size: QUICK_WIDGET_SIZES[type][index % QUICK_WIDGET_SIZES[type].length],
    }))
    for (const columns of [1, 2, 4, 6]) {
      const cells = new Set<string>()
      let area = 0
      for (const spot of packQuickWidgets(all, columns)) {
        expect(spot.col + spot.cols).toBeLessThanOrEqual(columns)
        for (let x = spot.col; x < spot.col + spot.cols; x += 1) {
          for (let y = spot.row; y < spot.row + spot.rows; y += 1) cells.add(`${x}:${y}`)
        }
        area += spot.cols * spot.rows
      }
      expect(cells.size).toBe(area)
    }
  })

  test("the default layout fills a rectangle on desktop and phone", () => {
    for (const columns of [2, 4]) {
      const spots = packQuickWidgets(defaultQuickLayout(), columns)
      const area = spots.reduce((sum, spot) => sum + spot.cols * spot.rows, 0)
      const height = Math.max(...spots.map((spot) => spot.row + spot.rows))
      expect(area).toBe(height * columns)
    }
  })
})

describe("resolveQuickDropIndex", () => {
  const layout = defaultQuickLayout()

  test("holding a widget over its own slot keeps the order", () => {
    for (const columns of [2, 4]) {
      const spots = packQuickWidgets(layout, columns)
      for (const [index, widget] of layout.entries()) {
        const next = resolveQuickDropIndex(layout, widget.type, spots[index], columns)
        const moved = moveQuickWidget(layout, widget.type, next)
        expect(packQuickWidgets(moved, columns)[next]).toEqual(spots[index])
      }
    }
  })

  test("is stable: applying the result does not change the answer", () => {
    for (const { type } of layout) {
      for (let row = 0; row < 5; row += 0.7) {
        for (let col = 0; col < 4; col += 0.7) {
          const first = resolveQuickDropIndex(layout, type, { col, row }, 4)
          const moved = moveQuickWidget(layout, type, first)
          expect(resolveQuickDropIndex(moved, type, { col, row }, 4)).toBe(first)
        }
      }
    }
  })

  test("dragging to the far corner moves the first widget to the end region", () => {
    const next = resolveQuickDropIndex(layout, "clock", { col: 3, row: 9 }, 4)
    expect(next).toBeGreaterThan(layout.length / 2)
  })
})

test("collapseQuickOccurrences lists a multi-day event once", () => {
  const base = { scheduleItemId: "a", spanStartDateStr: "2026-12-24" }
  const list = [
    { ...base, occurrenceKey: "a:25" },
    { ...base, occurrenceKey: "a:26" },
    { occurrenceKey: "b:1", scheduleItemId: "b", spanStartDateStr: "2026-12-26" },
    { occurrenceKey: "p:1", scheduleItemId: null, spanStartDateStr: "2026-12-26" },
    { occurrenceKey: "p:2", scheduleItemId: null, spanStartDateStr: "2026-12-26" },
  ]
  expect(collapseQuickOccurrences(list).map((o) => o.occurrenceKey)).toEqual([
    "a:25",
    "b:1",
    "p:1",
    "p:2",
  ])
})

describe("quickTaskTitle", () => {
  test("drops trailing hashtags only", () => {
    expect(quickTaskTitle("Buy gifts #todo")).toBe("Buy gifts")
    expect(quickTaskTitle("Gọi ngân hàng #việc #gia-đình")).toBe("Gọi ngân hàng")
    expect(quickTaskTitle("Fix issue #12 in the parser")).toBe("Fix issue #12 in the parser")
    expect(quickTaskTitle("C# notes")).toBe("C# notes")
  })

  test("keeps a title that is nothing but a hashtag", () => {
    expect(quickTaskTitle("#todo")).toBe("#todo")
  })
})

describe("quickCountLabel", () => {
  test("is empty for nothing, exact below the limit, and open-ended at it", () => {
    expect(quickCountLabel(0)).toBe("")
    expect(quickCountLabel(7)).toBe("7")
    expect(quickCountLabel(7, 12)).toBe("7")
    expect(quickCountLabel(12, 12)).toBe("12+")
  })
})
