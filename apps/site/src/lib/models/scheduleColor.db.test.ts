import { afterAll, describe, expect, test } from "bun:test"
import { CALENDAR_EVENT_HUES } from "../notes/calendarLayout"
import { createScheduleItem, deleteScheduleItem, updateScheduleItem } from "./relationships"

const created: string[] = []
const RUN = Date.now()

async function make(
  title: string,
  dateStr: string,
  endDateStr: string | null,
  color?: number | null,
) {
  const item = await createScheduleItem({
    kind: "event",
    title: `${title} ${RUN}`,
    dateStr,
    endDateStr,
    color,
  })
  created.push(item.id)
  return item
}

function hueGap(a: number | null, b: number | null): number {
  const diff =
    Math.abs((CALENDAR_EVENT_HUES[a ?? 0] ?? 0) - (CALENDAR_EVENT_HUES[b ?? 0] ?? 0)) % 360
  return diff > 180 ? 360 - diff : diff
}

describe("schedule item colours (db)", () => {
  afterAll(async () => {
    for (const id of created) await deleteScheduleItem(id)
  })

  // Dates far in the future so nothing else in the database is nearby.
  test("a new event is stored with a colour that differs from the events it touches", async () => {
    const first = await make("Colour A", "2041-03-03", "2041-03-06", 4)
    expect(first.color).toBe(4)

    const overlapping = await make("Colour B", "2041-03-05", "2041-03-08")
    expect(overlapping.color).not.toBeNull()
    expect(overlapping.color).not.toBe(4)
    expect(hueGap(overlapping.color, 4)).toBeGreaterThanOrEqual(60)

    const backToBack = await make("Colour C", "2041-03-09", "2041-03-10")
    expect(backToBack.color).not.toBe(overlapping.color)

    const third = await make("Colour D", "2041-03-05", "2041-03-05")
    expect(new Set([first.color, overlapping.color, third.color]).size).toBe(3)
  })

  test("an out-of-range colour is replaced by an automatic one", async () => {
    const item = await make("Colour bogus", "2041-06-01", null, 99)
    expect(item.color).toBeGreaterThanOrEqual(0)
    expect(item.color).toBeLessThan(CALENDAR_EVENT_HUES.length)
  })

  test("moving or renaming an event keeps its colour; setting and resetting it work", async () => {
    const anchor = await make("Colour anchor", "2041-09-01", "2041-09-05", 1)
    const item = await make("Colour mover", "2041-09-20", "2041-09-21", 3)

    const moved = await updateScheduleItem(item.id, {
      dateStr: "2041-09-03",
      endDateStr: "2041-09-04",
      title: `Renamed ${RUN}`,
    })
    expect(moved?.color).toBe(3)

    const recoloured = await updateScheduleItem(item.id, { color: 6 })
    expect(recoloured?.color).toBe(6)

    // null = "pick for me": it now overlaps the anchor, so it must avoid colour 1.
    const sameAsAnchor = await updateScheduleItem(item.id, { color: 1 })
    expect(sameAsAnchor?.color).toBe(1)
    const auto = await updateScheduleItem(item.id, { color: null })
    expect(auto?.color).not.toBeNull()
    expect(auto?.color).not.toBe(anchor.color)
  })
})
