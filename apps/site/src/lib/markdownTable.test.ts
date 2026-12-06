import { describe, expect, test } from "bun:test"
import {
  commitTable,
  createTableText,
  deleteColumn,
  deleteRow,
  findTableAt,
  fixTable,
  formatCompactTable,
  formatTable,
  insertColumn,
  insertRow,
  moveColumn,
  moveRow,
  nextCell,
  removeTable,
  setColumnAlign,
  sortByColumn,
  splitRowRanges,
  textToTableText,
} from "./markdownTable"

const SAMPLE = "intro\n\n| a | b |\n|---|:-:|\n| 1 | 2 |\n| 3 | 4 |\n\noutro"

function at(text: string, needle: string) {
  const idx = text.indexOf(needle)
  const m = findTableAt(text, idx)
  if (!m) throw new Error("no table")
  return m
}

describe("markdownTable", () => {
  test("splits rows with escaped pipes and code", () => {
    expect(splitRowRanges("| a \\| b | `c|d` | e |").map((c) => c.text)).toEqual([
      "a \\| b",
      "`c|d`",
      "e",
    ])
    expect(splitRowRanges("a | b").map((c) => c.text)).toEqual(["a", "b"])
  })

  test("splits rows without breaking markdown images with size config", () => {
    expect(
      splitRowRanges(
        '| ![photo|small](https://example.com/a.png) | ![|200](b.png) | ![a \\] b|medium](c.png "t") |',
      ).map((c) => c.text),
    ).toEqual([
      "![photo|small](https://example.com/a.png)",
      "![|200](b.png)",
      '![a \\] b|medium](c.png "t")',
    ])
    expect(splitRowRanges("| ![not an image | still a pipe |").map((c) => c.text)).toEqual([
      "![not an image",
      "still a pipe",
    ])
  })

  test("finds table and cursor cell", () => {
    const m = at(SAMPLE, "4 |")
    expect(m.model.header).toEqual(["a", "b"])
    expect(m.model.aligns).toEqual(["none", "center"])
    expect(m.model.rows).toEqual([
      ["1", "2"],
      ["3", "4"],
    ])
    expect(m.cursor).toEqual({ row: 2, col: 1 })
    expect(findTableAt(SAMPLE, 0)).toBeNull()
  })

  test("ignores tables in fenced code", () => {
    expect(findTableAt("```\n| a |\n|---|\n| 1 |\n```", 8)).toBeNull()
  })

  test("formats and aligns", () => {
    const m = at(SAMPLE, "1 |")
    expect(formatTable(m.model)).toBe("| a   |  b  |\n| --- | :-: |\n| 1   |  2  |\n| 3   |  4  |")
  })

  test("row operations", () => {
    const m = at(SAMPLE, "1 |")
    const added = insertRow(m.model, m.cursor, "below")
    expect(added.model.rows.length).toBe(3)
    expect(added.target.row).toBe(2)
    expect(deleteRow(m.model, m.cursor).model.rows).toEqual([["3", "4"]])
    expect(moveRow(m.model, m.cursor, "down").model.rows[1]).toEqual(["1", "2"])
    const head = { row: 0, col: 0 }
    expect(deleteRow(m.model, head).model.rows.length).toBe(2)
  })

  test("column operations", () => {
    const m = at(SAMPLE, "1 |")
    const cur = { row: 1, col: 0 }
    expect(insertColumn(m.model, cur, "right").model.header.length).toBe(3)
    expect(deleteColumn(m.model, cur).model.header).toEqual(["b"])
    expect(moveColumn(m.model, cur, "right").model.header).toEqual(["b", "a"])
    expect(moveColumn(m.model, cur, "right").model.aligns).toEqual(["center", "none"])
    const single = deleteColumn(deleteColumn(m.model, cur).model, cur)
    expect(single.model.header.length).toBe(1)
    expect(setColumnAlign(m.model, cur, "right").model.aligns[0]).toBe("right")
  })

  test("sort numeric", () => {
    const model = { header: ["n"], aligns: ["none" as const], rows: [["10"], ["9"], ["100"]] }
    expect(sortByColumn(model, { row: 1, col: 0 }, "asc").model.rows).toEqual([
      ["9"],
      ["10"],
      ["100"],
    ])
    expect(sortByColumn(model, { row: 1, col: 0 }, "desc").model.rows[0]).toEqual(["100"])
  })

  test("fixes ragged tables", () => {
    const text = "a | b | c\n--|--\n1 |\n2 | 3 | 4 | 5"
    const m = findTableAt(text, 0)
    if (!m) throw new Error("no table")
    const fixed = fixTable(m.model, m.cursor)
    const out = commitTable(text, m, fixed.model, fixed.target).text
    const lines = out.split("\n")
    expect(new Set(lines.map((l) => l.length)).size).toBe(1)
    expect(lines[0]?.split("|").length).toBe(lines[3]?.split("|").length)
  })

  test("fixes and compacts tables containing images with size config", () => {
    const text =
      "| Image | Notes |\n|---|---|\n| ![photo|small](https://example.com/a.png) | hello |\n| ![|200](b.png) | world |"
    const m = at(text, "hello")
    expect(m.model.header).toEqual(["Image", "Notes"])
    expect(m.model.rows).toEqual([
      ["![photo|small](https://example.com/a.png)", "hello"],
      ["![|200](b.png)", "world"],
    ])
    expect(m.cursor).toEqual({ row: 1, col: 1 })

    const fixed = fixTable(m.model, m.cursor)
    const padded = commitTable(text, m, fixed.model, fixed.target)
    expect(padded.text).toBe(
      "| Image                                     | Notes |\n" +
        "| ----------------------------------------- | ----- |\n" +
        "| ![photo|small](https://example.com/a.png) | hello |\n" +
        "| ![|200](b.png)                            | world |",
    )

    const compacted = commitTable(text, m, fixed.model, fixed.target, { compact: true })
    expect(compacted.text).toBe(
      "|Image|Notes|\n" +
        "|-|-|\n" +
        "|![photo|small](https://example.com/a.png)|hello|\n" +
        "|![|200](b.png)|world|",
    )
  })

  test("supports all table actions when cells contain images with size config", () => {
    const text =
      "| Image | Notes |\n| --- | --- |\n| ![photo|small](a.png) | alpha |\n| ![|200](b.png) | beta |"
    // Caret placed directly on the size pipe inside ![photo|small]
    const m = at(text, "|small")
    expect(m.cursor).toEqual({ row: 1, col: 0 })

    // Column operations
    const insCol = insertColumn(m.model, m.cursor, "right")
    expect(commitTable(text, m, insCol.model, insCol.target, { compact: true }).text).toBe(
      "|Image|Column 3|Notes|\n" +
        "|-|-|-|\n" +
        "|![photo|small](a.png)||alpha|\n" +
        "|![|200](b.png)||beta|",
    )

    const movCol = moveColumn(m.model, m.cursor, "right")
    expect(commitTable(text, m, movCol.model, movCol.target, { compact: true }).text).toBe(
      "|Notes|Image|\n|-|-|\n|alpha|![photo|small](a.png)|\n|beta|![|200](b.png)|",
    )

    const delCol = deleteColumn(m.model, m.cursor)
    expect(commitTable(text, m, delCol.model, delCol.target, { compact: true }).text).toBe(
      "|Notes|\n|-|\n|alpha|\n|beta|",
    )

    // Row operations
    const insRow = insertRow(m.model, m.cursor, "below")
    expect(insRow.model.rows.length).toBe(3)
    expect(insRow.model.rows[0]?.[0]).toBe("![photo|small](a.png)")

    const movRow = moveRow(m.model, m.cursor, "down")
    expect(movRow.model.rows.map((r) => r[0])).toEqual(["![|200](b.png)", "![photo|small](a.png)"])

    const delRow = deleteRow(m.model, m.cursor)
    expect(delRow.model.rows).toEqual([["![|200](b.png)", "beta"]])

    // Align, sort, nextCell, removeTable
    const aligned = setColumnAlign(m.model, m.cursor, "center")
    expect(aligned.model.aligns).toEqual(["center", "none"])

    const sorted = sortByColumn(m.model, { row: 1, col: 1 }, "desc")
    expect(sorted.model.rows.map((r) => r[0])).toEqual(["![|200](b.png)", "![photo|small](a.png)"])

    const next = nextCell(m.model, m.cursor, false)
    expect(next.target).toEqual({ row: 1, col: 1 })

    expect(removeTable(text, m).text).toBe("")
  })

  test("formats compact table without padding and preserves alignment", () => {
    const formatted = formatCompactTable({
      header: ["Name", "Age", "City", "Score"],
      aligns: ["none", "right", "center", "left"],
      rows: [["Alice", "30", "New York", "99"]],
    })
    expect(formatted).toBe("|Name|Age|City|Score|\n|-|-:|:-:|:-|\n|Alice|30|New York|99|")
  })

  test("commit with compact option strips padding and places caret in target cell", () => {
    const padded = "intro\n\n| Name  | Age |\n| :---- | --: |\n| Alice |  30 |\n\noutro"
    const m = at(padded, "30")
    const fixed = fixTable(m.model, m.cursor)
    const res = commitTable(padded, m, fixed.model, fixed.target, { compact: true })
    expect(res.text).toBe("intro\n\n|Name|Age|\n|:-|-:|\n|Alice|30|\n\noutro")
    expect(res.text.slice(res.caret, res.caret + 2)).toBe("30")
  })

  test("commit puts caret in target cell", () => {
    const m = at(SAMPLE, "1 |")
    const op = insertRow(m.model, m.cursor, "below")
    const res = commitTable(SAMPLE, m, op.model, op.target)
    expect(res.text.startsWith("intro\n\n| a")).toBe(true)
    expect(res.text.endsWith("\n\noutro")).toBe(true)
    const line = res.text.slice(0, res.caret).split("\n").length - 1
    expect(res.text.split("\n")[line]?.startsWith("|")).toBe(true)
    expect(res.text.split("\n")[line]?.replaceAll(/[|\s]/g, "")).toBe("")
  })

  test("tab navigation appends a row at the end", () => {
    const m = at(SAMPLE, "4 |")
    const res = nextCell(m.model, m.cursor, false)
    expect(res.model.rows.length).toBe(3)
    expect(res.target).toEqual({ row: 3, col: 0 })
  })

  test("create and remove", () => {
    const { text, caret } = createTableText(2, 3)
    expect(text.split("\n").length).toBe(4)
    expect(text.slice(caret - 2, caret)).toBe("| ")
    const m = at(SAMPLE, "1 |")
    expect(removeTable(SAMPLE, m).text).toBe("intro\n\n\noutro")
  })
})

describe("textToTableText", () => {
  const t = (s: string) => textToTableText(s)?.text

  test("single line becomes header-only table", () => {
    expect(t("Name")).toBe("| Name |\n| ---- |")
  })
  test("first line header, rest rows (one column)", () => {
    expect(t("Fruit\napple\npear")).toBe("| Fruit |\n| ----- |\n| apple |\n| pear  |")
  })
  test("tab separated", () => {
    expect(t("a\tb\n1\t2")).toBe("| a   | b   |\n| --- | --- |\n| 1   | 2   |")
    expect(t("Image\tNotes\n![photo|small](a.png)\thello")).toBe(
      "| Image                 | Notes |\n| --------------------- | ----- |\n| ![photo|small](a.png) | hello |",
    )
  })
  test("csv with quotes", () => {
    expect(t('a,b\n"x, y",2')).toContain("| x, y | 2   |")
  })
  test("comma in a single line is not split", () => {
    expect(t("Hello, world")).toBe("| Hello, world |\n| ------------ |")
  })
  test("list markers stripped", () => {
    expect(t("- one\n- two")).toBe("| one |\n| --- |\n| two |")
  })
  test("existing markdown table is reformatted", () => {
    expect(t("|a|b|\n|:-|-:|\n|1|2|")).toBe("| a   |   b |\n| :-- | --: |\n| 1   |   2 |")
  })
  test("blank selection returns null", () => {
    expect(textToTableText("  \n ")).toBeNull()
  })
})
