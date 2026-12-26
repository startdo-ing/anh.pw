/**
 * Small HTML scanners that run in linear time on any input. Used on pages and
 * mails somebody else wrote, where a regular expression such as
 * `<script\b[^>]*>[\s\S]*?<\/script>` takes seconds on a few KB of `<script`
 * repeated: every start that has no end is searched to the end of the text.
 * Each scanner here remembers the next end it found, so no part is read twice.
 */

/** Finds the first match at or after a position that only ever moves forward. */
function forwardFinder(find: (from: number) => { start: number; end: number } | null) {
  let cached: { start: number; end: number } | null | undefined
  return (from: number) => {
    if (cached === undefined || (cached && cached.start < from)) cached = find(from)
    return cached
  }
}

function literalFinder(text: string, literal: string) {
  return forwardFinder((from) => {
    const start = text.indexOf(literal, from)
    return start < 0 ? null : { start, end: start + literal.length }
  })
}

function regexFinder(text: string, source: string) {
  const re = new RegExp(source, "gi")
  return forwardFinder((from) => {
    re.lastIndex = from
    const match = re.exec(text)
    return match ? { start: match.index, end: match.index + match[0].length } : null
  })
}

/** Removes `<!-- … -->`. A comment that is never closed stays. */
export function stripComments(html: string): string {
  let out = ""
  let last = 0
  for (;;) {
    const start = html.indexOf("<!--", last)
    const end = start < 0 ? -1 : html.indexOf("-->", start + 4)
    if (end < 0) return out + html.slice(last)
    out += `${html.slice(last, start)} `
    last = end + 3
  }
}

/**
 * Replaces each `<name …>inner</name>` (first closing tag wins, nesting is not
 * tracked). An element that is never closed stays. `names` are plain tag names.
 */
export function replaceElements(
  html: string,
  names: readonly string[],
  replace: (name: string, inner: string) => string,
): string {
  const open = new RegExp(`<(${names.join("|")})\\b`, "gi")
  const nextTagEnd = literalFinder(html, ">")
  const nextClose = new Map(names.map((name) => [name, regexFinder(html, `</${name}\\s*>`)]))
  let out = ""
  let last = 0
  for (let match = open.exec(html); match; match = open.exec(html)) {
    const tagEnd = nextTagEnd(open.lastIndex)
    if (!tagEnd) break
    const name = match[1].toLowerCase()
    const close = nextClose.get(name)?.(tagEnd.end)
    if (!close) continue
    out += html.slice(last, match.index) + replace(name, html.slice(tagEnd.end, close.start))
    last = close.end
    open.lastIndex = close.end
  }
  return out + html.slice(last)
}

/** What is inside the first `<name …>`, or `null`. Without a closing tag: `null`, or the rest. */
export function firstElement(html: string, name: string, toEnd = false): string | null {
  const open = new RegExp(`<${name}\\b`, "i").exec(html)
  const tagEnd = open ? html.indexOf(">", open.index) : -1
  if (tagEnd < 0) return null
  const rest = html.slice(tagEnd + 1)
  const close = rest.search(new RegExp(`</${name}\\s*>`, "i"))
  if (close < 0) return toEnd ? rest : null
  return rest.slice(0, close)
}

/** Replaces every `<…>`. A `<` that is never closed stays. */
export function replaceTags(html: string, replace: (tag: string) => string): string {
  let out = ""
  let last = 0
  for (;;) {
    const start = html.indexOf("<", last)
    const end = start < 0 ? -1 : html.indexOf(">", start)
    if (end < 0) return out + html.slice(last)
    out += html.slice(last, start) + replace(html.slice(start, end + 1))
    last = end + 1
  }
}

const MAX_TAG_CHARS = 16_000
/** Tags that never end are read up to the limit above: a page made of them is given up on early. */
const MAX_UNCLOSED_TAGS = 20

/**
 * The attributes of the first `maxTags` `<name …>` tags. Quotes are respected
 * (a `>` or the other quote inside a value is part of it), names are lower
 * case, the first of a repeated attribute wins, values are not decoded.
 */
export function readTagAttributes(
  html: string,
  name: string,
  maxTags: number,
): Map<string, string>[] {
  const tags: Map<string, string>[] = []
  const open = new RegExp(`<${name}(?=[\\s/>])`, "gi")
  let unclosed = 0
  while (tags.length < maxTags && unclosed < MAX_UNCLOSED_TAGS) {
    const match = open.exec(html)
    if (!match) break
    const tag = html.slice(open.lastIndex, open.lastIndex + MAX_TAG_CHARS)
    // One attribute, or the end of the tag. Sticky: each step continues where the last one ended.
    const part = /[\s/]*(?:(>)|([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?|=)/y
    const attributes = new Map<string, string>()
    let closed = false
    for (let item = part.exec(tag); item; item = part.exec(tag)) {
      if (item[1]) {
        tags.push(attributes)
        closed = true
        // Continue after this tag, not inside one of its values.
        open.lastIndex += part.lastIndex
        break
      }
      const key = item[2]?.toLowerCase()
      if (key && !attributes.has(key)) attributes.set(key, item[3] ?? item[4] ?? item[5] ?? "")
    }
    if (!closed) unclosed += 1
  }
  return tags
}
