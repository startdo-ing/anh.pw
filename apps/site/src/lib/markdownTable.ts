/**
 * GFM table helpers for the Markdown editor: find the table under the caret, parse it into a
 * model, run structural edits (rows, columns, alignment, sort) and re-format it.
 */

export type TableAlign = "none" | "left" | "center" | "right"

export interface TableModel {
  /** Header cells. */
  header: string[]
  aligns: TableAlign[]
  /** Body rows. */
  rows: string[][]
}

export interface TableMatch {
  /** Offset of the first character of the header line. */
  start: number
  /** Offset just after the last character of the last row (before its newline). */
  end: number
  model: TableModel
  /** Cell under the caret. `row` 0 = header, 1.. = body rows. */
  cursor: { row: number; col: number }
}

export interface TableEditResult {
  text: string
  /** Caret offset (start of the target cell content). */
  caret: number
}

const MIN_COL_WIDTH = 3

// ── Row parsing ────────────────────────────────────────────────────────────

interface CellRange {
  text: string
  /** Offsets inside the line (of the trimmed content). */
  start: number
  end: number
  /** Offsets of the full cell slot between separators. */
  slotStart: number
  slotEnd: number
}

function findImageAltEnd(line: string, openBracket: number): number {
  for (let j = openBracket + 1; j < line.length; j++) {
    const c = line[j]
    if (c === "\\") {
      j++
      continue
    }
    if (c === "]") return line[j + 1] === "(" ? j : -1
  }
  return -1
}

function separatorPositions(line: string): number[] {
  const out: number[] = []
  let inCode = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === "\\") {
      i++
      continue
    }
    if (ch === "`") {
      let n = 1
      while (line[i + n] === "`") n++
      if (inCode === 0) inCode = n
      else if (inCode === n) inCode = 0
      i += n - 1
      continue
    }
    if (inCode === 0 && ch === "!" && line[i + 1] === "[") {
      const altEnd = findImageAltEnd(line, i + 1)
      if (altEnd !== -1) {
        i = altEnd
        continue
      }
    }
    if (ch === "|" && inCode === 0) out.push(i)
  }
  return out
}

export function splitRowRanges(line: string): CellRange[] {
  const seps = separatorPositions(line)
  const firstNonSpace = line.search(/\S/)
  const trimmedEnd = line.trimEnd().length
  const hasLeading = seps[0] !== undefined && seps[0] === firstNonSpace
  const hasTrailing = seps.length > 0 && seps[seps.length - 1] === trimmedEnd - 1 && trimmedEnd > 0

  const bounds: number[] = []
  bounds.push(hasLeading ? (seps[0] ?? 0) : -1)
  for (let i = hasLeading ? 1 : 0; i < seps.length; i++) {
    if (hasTrailing && i === seps.length - 1 && seps[i] === trimmedEnd - 1) continue
    bounds.push(seps[i] as number)
  }
  bounds.push(hasTrailing ? trimmedEnd - 1 : line.length)

  const cells: CellRange[] = []
  for (let i = 0; i < bounds.length - 1; i++) {
    const slotStart = (bounds[i] as number) + 1
    const slotEnd = bounds[i + 1] as number
    const raw = line.slice(slotStart, slotEnd)
    const lead = raw.length - raw.trimStart().length
    const text = raw.trim()
    const start = text ? slotStart + lead : slotStart
    cells.push({ text, start, end: start + text.length, slotStart, slotEnd })
  }
  return cells
}

const DELIM_CELL_RE = /^:?-+:?$/

function parseDelimiterRow(line: string): TableAlign[] | null {
  if (!line.includes("-")) return null
  const cells = splitRowRanges(line)
  if (cells.length === 0) return null
  const aligns: TableAlign[] = []
  for (const cell of cells) {
    if (!DELIM_CELL_RE.test(cell.text)) return null
    const left = cell.text.startsWith(":")
    const right = cell.text.endsWith(":")
    aligns.push(left && right ? "center" : left ? "left" : right ? "right" : "none")
  }
  return aligns
}

// ── Locating a table ───────────────────────────────────────────────────────

interface LineInfo {
  text: string
  start: number
  end: number
}

function toLines(text: string): LineInfo[] {
  const lines: LineInfo[] = []
  let offset = 0
  for (const part of text.split("\n")) {
    lines.push({ text: part, start: offset, end: offset + part.length })
    offset += part.length + 1
  }
  return lines
}

function fencedFlags(lines: LineInfo[]): boolean[] {
  const flags = new Array<boolean>(lines.length).fill(false)
  let fence: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i]?.text ?? "")
    if (fence) {
      flags[i] = true
      if (m?.[1] && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null
    } else if (m?.[1]) {
      flags[i] = true
      fence = m[1]
    }
  }
  return flags
}

function normalizeModel(model: TableModel): TableModel {
  const cols = Math.max(
    1,
    model.header.length,
    model.aligns.length,
    ...model.rows.map((r) => r.length),
  )
  const fit = <T>(arr: T[], fill: T): T[] =>
    Array.from({ length: cols }, (_, i) => (i < arr.length ? (arr[i] as T) : fill))
  return {
    header: fit(model.header, ""),
    aligns: fit(model.aligns, "none" as TableAlign),
    rows: model.rows.map((r) => fit(r, "")),
  }
}

/** Find the table that contains `offset` (caret) in `text`, or null. */
export function findTableAt(text: string, offset: number): TableMatch | null {
  if (!text.includes("|")) return null
  const lines = toLines(text)
  const fenced = fencedFlags(lines)

  for (let i = 0; i < lines.length - 1; i++) {
    const head = lines[i] as LineInfo
    const delim = lines[i + 1] as LineInfo
    if (fenced[i] || fenced[i + 1] || !head.text.includes("|")) continue
    const aligns = parseDelimiterRow(delim.text)
    if (!aligns) continue

    let last = i + 1
    while (last + 1 < lines.length) {
      const next = lines[last + 1] as LineInfo
      if (fenced[last + 1] || !next.text.trim() || !next.text.includes("|")) break
      last++
    }

    const start = head.start
    const end = (lines[last] as LineInfo).end
    if (offset < start || offset > end) {
      i = last
      continue
    }

    const header = splitRowRanges(head.text).map((c) => c.text)
    const rows: string[][] = []
    for (let l = i + 2; l <= last; l++)
      rows.push(splitRowRanges((lines[l] as LineInfo).text).map((c) => c.text))
    const model = normalizeModel({ header, aligns, rows })

    // Cursor cell
    let lineIdx = i
    for (let l = i; l <= last; l++) {
      if (offset >= (lines[l] as LineInfo).start && offset <= (lines[l] as LineInfo).end)
        lineIdx = l
    }
    const rowIdx = lineIdx <= i ? 0 : lineIdx === i + 1 ? 0 : lineIdx - i - 1
    const line = lines[lineIdx] as LineInfo
    const cells = splitRowRanges(line.text)
    const local = offset - line.start
    let col = cells.findIndex((c) => local >= c.slotStart && local <= c.slotEnd)
    if (col === -1) col = local < (cells[0]?.slotStart ?? 0) ? 0 : cells.length - 1
    col = Math.max(0, Math.min(col, model.header.length - 1))

    return { start, end, model, cursor: { row: rowIdx, col } }
  }
  return null
}

// ── Formatting ─────────────────────────────────────────────────────────────

function cellWidth(model: TableModel): number[] {
  return model.header.map((_, c) =>
    Math.max(
      MIN_COL_WIDTH,
      model.header[c]?.length ?? 0,
      ...model.rows.map((r) => r[c]?.length ?? 0),
    ),
  )
}

function padCell(text: string, width: number, align: TableAlign): string {
  const gap = width - text.length
  if (gap <= 0) return text
  if (align === "right") return " ".repeat(gap) + text
  if (align === "center") {
    const l = Math.floor(gap / 2)
    return " ".repeat(l) + text + " ".repeat(gap - l)
  }
  return text + " ".repeat(gap)
}

function delimiterCell(width: number, align: TableAlign): string {
  switch (align) {
    case "left":
      return `:${"-".repeat(width - 1)}`
    case "right":
      return `${"-".repeat(width - 1)}:`
    case "center":
      return `:${"-".repeat(width - 2)}:`
    default:
      return "-".repeat(width)
  }
}

export function formatTable(input: TableModel): string {
  const model = normalizeModel(input)
  const widths = cellWidth(model)
  const row = (cells: string[]) =>
    `| ${cells.map((c, i) => padCell(c, widths[i] as number, model.aligns[i] as TableAlign)).join(" | ")} |`
  const delimiter = `| ${widths.map((w, i) => delimiterCell(w, model.aligns[i] as TableAlign)).join(" | ")} |`
  return [row(model.header), delimiter, ...model.rows.map(row)].join("\n")
}

function compactDelimiterCell(align: TableAlign): string {
  switch (align) {
    case "left":
      return ":-"
    case "right":
      return "-:"
    case "center":
      return ":-:"
    default:
      return "-"
  }
}

/** Format a table without column padding or spaces around pipes. */
export function formatCompactTable(input: TableModel): string {
  const model = normalizeModel(input)
  const row = (cells: string[]) => `|${cells.map((c) => c.trim()).join("|")}|`
  const delimiter = `|${model.aligns.map((a) => compactDelimiterCell(a)).join("|")}|`
  return [row(model.header), delimiter, ...model.rows.map(row)].join("\n")
}

/** Offset (inside the formatted table text) where a cell's content starts. */
function cellOffsetInFormatted(model: TableModel, row: number, col: number): number {
  const widths = cellWidth(normalizeModel(model))
  const lines = formatTable(model).split("\n")
  const lineIdx = row === 0 ? 0 : row + 1
  let offset = 0
  for (let l = 0; l < lineIdx; l++) offset += (lines[l] as string).length + 1
  let within = 2
  for (let c = 0; c < col; c++) within += (widths[c] as number) + 3
  const text = (row === 0 ? model.header[col] : model.rows[row - 1]?.[col]) ?? ""
  const align = model.aligns[col] ?? "none"
  const gap = (widths[col] as number) - text.length
  if (align === "right") within += Math.max(0, gap)
  else if (align === "center") within += Math.floor(Math.max(0, gap) / 2)
  return offset + within
}

function cellOffsetInCompact(model: TableModel, row: number, col: number): number {
  const lines = formatCompactTable(model).split("\n")
  const lineIdx = row === 0 ? 0 : row + 1
  let offset = 0
  for (let l = 0; l < lineIdx; l++) offset += (lines[l] as string).length + 1
  const cells = row === 0 ? model.header : (model.rows[row - 1] ?? [])
  let within = 1
  for (let c = 0; c < col; c++) within += (cells[c]?.trim().length ?? 0) + 1
  return offset + within
}

/** Replace the matched table in `text` with the formatted `model`. */
export function commitTable(
  text: string,
  match: Pick<TableMatch, "start" | "end">,
  model: TableModel,
  target: { row: number; col: number },
  options?: { compact?: boolean },
): TableEditResult {
  const normalized = normalizeModel(model)
  const compact = options?.compact ?? false
  const formatted = compact ? formatCompactTable(normalized) : formatTable(normalized)
  const row = Math.max(0, Math.min(target.row, normalized.rows.length))
  const col = Math.max(0, Math.min(target.col, normalized.header.length - 1))
  const caretOffset = compact
    ? cellOffsetInCompact(normalized, row, col)
    : cellOffsetInFormatted(normalized, row, col)
  return {
    text: text.slice(0, match.start) + formatted + text.slice(match.end),
    caret: match.start + caretOffset,
  }
}

// ── Creation ───────────────────────────────────────────────────────────────

export function createTableModel(rows: number, cols: number): TableModel {
  const c = Math.max(1, Math.min(cols, 20))
  const r = Math.max(1, Math.min(rows, 100))
  return {
    header: Array.from({ length: c }, (_, i) => `Column ${i + 1}`),
    aligns: new Array<TableAlign>(c).fill("none"),
    rows: Array.from({ length: r }, () => new Array<string>(c).fill("")),
  }
}

/** Table markdown plus the caret offset of the first body cell. */
export function createTableText(rows: number, cols: number): { text: string; caret: number } {
  const model = createTableModel(rows, cols)
  return { text: formatTable(model), caret: cellOffsetInFormatted(model, 1, 0) }
}

// ── Converting plain text into a table ─────────────────────────────────────

/** Quote-aware split of one CSV record (`"a, b"`, `""` escapes). */
function splitDelimited(line: string, delimiter: string): string[] {
  const out: string[] = []
  let cur = ""
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] as string
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"' && cur.trim() === "") {
      quoted = true
      cur = ""
    } else if (ch === delimiter) {
      out.push(cur)
      cur = ""
    } else cur += ch
  }
  out.push(cur)
  return out
}

function escapeCell(s: string): string {
  const trimmed = s.trim()
  const seps = separatorPositions(trimmed)
  if (seps.length === 0) return trimmed
  let out = ""
  let last = 0
  for (const pos of seps) {
    out += `${trimmed.slice(last, pos)}\\|`
    last = pos + 1
  }
  return out + trimmed.slice(last)
}

/**
 * Convert arbitrary selected text into a table. First line = header, each following line = a body
 * row (a single line gives a header-only table). Column delimiter is auto-detected:
 * markdown pipes → tab → comma/semicolon (multi-line, consistent) → 2+ spaces → one column.
 * Returns null when there is nothing to convert.
 */
export function textToTableModel(text: string): TableModel | null {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => l.trim() !== "")
  if (lines.length === 0) return null

  let aligns: TableAlign[] = []
  let grid: string[][]

  if (lines.some((l) => separatorPositions(l).length > 0)) {
    grid = []
    for (const line of lines) {
      const delim = grid.length === 1 ? parseDelimiterRow(line) : null
      if (delim) aligns = delim
      else grid.push(splitRowRanges(line).map((c) => c.text))
    }
  } else if (lines.some((l) => l.includes("\t"))) {
    grid = lines.map((l) => l.split("\t").map(escapeCell))
  } else {
    const csv = [",", ";"].find((d) => {
      if (lines.length < 2) return false
      const counts = lines.map((l) => splitDelimited(l, d).length)
      return (counts[0] as number) >= 2 && counts.every((n) => n === counts[0])
    })
    if (csv) {
      grid = lines.map((l) => splitDelimited(l, csv).map(escapeCell))
    } else if (lines.some((l) => /\S {2,}\S/.test(l))) {
      grid = lines.map((l) => l.trim().split(/ {2,}/).map(escapeCell))
    } else {
      const LIST_RE = /^\s*(?:[-*+]|\d+[.)])\s+/
      const strip = lines.length > 1 && lines.every((l) => LIST_RE.test(l))
      grid = lines.map((l) => [escapeCell(strip ? l.replace(LIST_RE, "") : l)])
    }
  }

  const [header = [], ...rows] = grid
  return normalizeModel({ header, aligns, rows })
}

/** Table markdown for `text` (see {@link textToTableModel}) plus a caret offset at its end. */
export function textToTableText(text: string): { text: string; caret: number } | null {
  const model = textToTableModel(text)
  if (!model) return null
  const formatted = formatTable(model)
  return { text: formatted, caret: formatted.length }
}

// ── Structural operations (pure, return a new model + the cell to focus) ───

export interface TableOpResult {
  model: TableModel
  target: { row: number; col: number }
}

type Cursor = TableMatch["cursor"]

export function insertRow(
  model: TableModel,
  cursor: Cursor,
  where: "above" | "below",
): TableOpResult {
  const m = normalizeModel(model)
  const empty = new Array<string>(m.header.length).fill("")
  // Header row: both choices insert directly under the header.
  const index = cursor.row === 0 ? 0 : where === "above" ? cursor.row - 1 : cursor.row
  const rows = [...m.rows.slice(0, index), empty, ...m.rows.slice(index)]
  return { model: { ...m, rows }, target: { row: index + 1, col: cursor.col } }
}

export function deleteRow(model: TableModel, cursor: Cursor): TableOpResult {
  const m = normalizeModel(model)
  if (cursor.row === 0) return { model: m, target: cursor }
  const rows = m.rows.filter((_, i) => i !== cursor.row - 1)
  return {
    model: { ...m, rows },
    target: { row: Math.min(cursor.row, rows.length), col: cursor.col },
  }
}

export function moveRow(model: TableModel, cursor: Cursor, dir: "up" | "down"): TableOpResult {
  const m = normalizeModel(model)
  if (cursor.row === 0) return { model: m, target: cursor }
  const from = cursor.row - 1
  const to = dir === "up" ? from - 1 : from + 1
  if (to < 0 || to >= m.rows.length) return { model: m, target: cursor }
  const rows = [...m.rows]
  const [moved] = rows.splice(from, 1)
  rows.splice(to, 0, moved as string[])
  return { model: { ...m, rows }, target: { row: to + 1, col: cursor.col } }
}

export function insertColumn(
  model: TableModel,
  cursor: Cursor,
  where: "left" | "right",
): TableOpResult {
  const m = normalizeModel(model)
  const at = where === "left" ? cursor.col : cursor.col + 1
  const ins = <T>(arr: T[], v: T): T[] => [...arr.slice(0, at), v, ...arr.slice(at)]
  return {
    model: {
      header: ins(m.header, `Column ${m.header.length + 1}`),
      aligns: ins(m.aligns, "none" as TableAlign),
      rows: m.rows.map((r) => ins(r, "")),
    },
    target: { row: cursor.row, col: at },
  }
}

export function deleteColumn(model: TableModel, cursor: Cursor): TableOpResult {
  const m = normalizeModel(model)
  if (m.header.length <= 1) return { model: m, target: cursor }
  const del = <T>(arr: T[]): T[] => arr.filter((_, i) => i !== cursor.col)
  const cols = m.header.length - 1
  return {
    model: { header: del(m.header), aligns: del(m.aligns), rows: m.rows.map(del) },
    target: { row: cursor.row, col: Math.min(cursor.col, cols - 1) },
  }
}

export function moveColumn(
  model: TableModel,
  cursor: Cursor,
  dir: "left" | "right",
): TableOpResult {
  const m = normalizeModel(model)
  const to = dir === "left" ? cursor.col - 1 : cursor.col + 1
  if (to < 0 || to >= m.header.length) return { model: m, target: cursor }
  const swap = <T>(arr: T[]): T[] => {
    const next = [...arr]
    const a = next[cursor.col] as T
    next[cursor.col] = next[to] as T
    next[to] = a
    return next
  }
  return {
    model: { header: swap(m.header), aligns: swap(m.aligns), rows: m.rows.map(swap) },
    target: { row: cursor.row, col: to },
  }
}

export function setColumnAlign(
  model: TableModel,
  cursor: Cursor,
  align: TableAlign,
): TableOpResult {
  const m = normalizeModel(model)
  const aligns = [...m.aligns]
  aligns[cursor.col] = align
  return { model: { ...m, aligns }, target: cursor }
}

export function sortByColumn(
  model: TableModel,
  cursor: Cursor,
  dir: "asc" | "desc",
): TableOpResult {
  const m = normalizeModel(model)
  const factor = dir === "asc" ? 1 : -1
  const rows = [...m.rows].sort(
    (a, b) =>
      factor *
      (a[cursor.col] ?? "").localeCompare(b[cursor.col] ?? "", undefined, {
        numeric: true,
        sensitivity: "base",
      }),
  )
  return { model: { ...m, rows }, target: cursor }
}

/** Fix/format only: normalizes widths, delimiter row and ragged rows. */
export function fixTable(model: TableModel, cursor: Cursor): TableOpResult {
  return { model: normalizeModel(model), target: cursor }
}

/** Next cell for Tab navigation; appends a row when leaving the last cell. */
export function nextCell(model: TableModel, cursor: Cursor, backwards: boolean): TableOpResult {
  const m = normalizeModel(model)
  const cols = m.header.length
  if (backwards) {
    if (cursor.col > 0) return { model: m, target: { row: cursor.row, col: cursor.col - 1 } }
    if (cursor.row > 0) return { model: m, target: { row: cursor.row - 1, col: cols - 1 } }
    return { model: m, target: cursor }
  }
  if (cursor.col < cols - 1) return { model: m, target: { row: cursor.row, col: cursor.col + 1 } }
  if (cursor.row < m.rows.length) return { model: m, target: { row: cursor.row + 1, col: 0 } }
  return insertRow(m, { row: cursor.row, col: 0 }, "below")
}

/** Delete the whole table from text, returning the new text and caret. */
export function removeTable(
  text: string,
  match: Pick<TableMatch, "start" | "end">,
): TableEditResult {
  let end = match.end
  if (text[end] === "\n") end++
  return { text: text.slice(0, match.start) + text.slice(end), caret: match.start }
}
