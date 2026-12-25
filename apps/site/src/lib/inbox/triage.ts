/**
 * Rule-based triage of an Inbox item: where it could be filed, without AI.
 *
 * - a URL makes it a link note,
 * - a date phrase (Vietnamese or English) becomes a due date, or an event when
 *   a time or an event word comes with it,
 * - words and tags that existing notes use almost only in one Space point to that Space,
 * - people are recognised by `@mention` or by their full name,
 * - a checklist or an opening verb ("mua…", "call…") makes it a task.
 *
 * Everything here only *suggests*. Nothing is written until the owner accepts
 * (see `./filing.ts`). The text of a capture is data: it is matched against
 * these rules and never interpreted as an instruction.
 *
 * Pure (no database imports): safe to import from Svelte components and tests.
 */
import { type DatePhrase, findDatePhrase } from "./dates"
import { blankUrls, extractLinkUrls, foldText, hostOfUrl, type InboxSource } from "./model"

export interface TriagePerson {
  id: string
  name: string
  nickname?: string | null
}

export interface TriageContext {
  /** Today in the notes time zone, YYYY-MM-DD. */
  todayKey: string
  /** Existing Spaces that are not locked. Only these are ever suggested. */
  spaces: readonly string[]
  /** Folded keywords per Space (see `buildSpaceKeywords`). `#tag` entries are tags. */
  spaceKeywords: Readonly<Record<string, readonly string[]>>
  /** Known people. Only these are ever suggested. */
  people: readonly TriagePerson[]
  /** Tags already in use. */
  tags: readonly string[]
}

export type InboxItemKind = "link" | "task" | "event" | "note"

export interface SuggestedDue {
  date: string
  time?: string
  /** The words it was read from; empty when it came from the AI or was typed. */
  phrase: string
}

export interface SuggestedEvent {
  title: string
  date: string
  time?: string
}

export interface InboxSuggestion {
  kind: InboxItemKind
  space: string | null
  tags: string[]
  due: SuggestedDue | null
  people: { id: string; name: string }[]
  /** "Make it a task". */
  task: boolean
  /** "Make it an event". */
  event: SuggestedEvent | null
  link: { url: string; host: string } | null
  /** Where the suggestion came from. */
  origin: "rules" | "ai"
  /** One sentence from the AI about the item, when it gave one. */
  summary?: string
}

export const EMPTY_SUGGESTION: InboxSuggestion = {
  kind: "note",
  space: null,
  tags: [],
  due: null,
  people: [],
  task: false,
  event: null,
  link: null,
  origin: "rules",
}

export const MAX_SUGGESTED_TAGS = 5
export const MAX_SUGGESTED_PEOPLE = 6
export const MAX_EVENT_TITLE = 120

const CHECKLIST_RE = /^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+\S/m

/** Opening words that make a line read like something to do. Matched on the text as written. */
const TASK_CUE_RE =
  /^(?:todo|to-do|to do|task|việc cần làm|cần làm|cần|nhớ|phải|đừng quên|nhắc|mua|gọi|trả|nộp|đặt|gửi|đóng|thanh toán|remember to|need to|have to|don't forget|dont forget|must|call|buy|pay|book|send|email|renew|fix|check|review|submit|schedule)(?=[\s:,.!-]|$)/iu

/** Words that make a dated line read like an event. Matched on accent-folded text. */
const EVENT_CUE_RE =
  /(?<![\p{L}\p{N}])(?:hop|cuoc hop|hen|lich hen|gap|sinh nhat|dam cuoi|tiec|phong van|kham|chuyen bay|su kien|hoi thao|khai giang|le cuoi|meeting|meet|appointment|birthday|wedding|party|interview|flight|event|workshop|webinar|conference|dinner|lunch|concert)(?![\p{L}\p{N}])/u

const STOPWORDS = new Set(
  (
    "the and for with that this from have has had are was were will would can could should not but " +
    "you your our their his her its about into over under more most some any all one two new note notes " +
    "http https www com org net html " +
    "cua cho voi nhung cac mot hai trong ngoai khong duoc nay kia day nhu the thi cung den tu ve len xuong " +
    "minh toi ban anh chi em ong ba roi dang se da can phai neu khi luc sau truoc hom ngay thang nam tuan gio"
  ).split(" "),
)

function tokenize(text: string): string[] {
  return foldText(text)
    .split(/[^\p{L}\p{N}#_-]+/u)
    .map((token) => token.replace(/^[-_]+|[-_]+$/g, ""))
    .filter(Boolean)
}

function isKeywordToken(token: string): boolean {
  if (token.startsWith("#")) return token.length >= 3
  return token.length >= 3 && token.length <= 32 && !/^\d+$/.test(token) && !STOPWORDS.has(token)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** True when `phrase` occurs in `foldedText` as whole words. Both must be folded. */
function containsPhrase(foldedText: string, phrase: string): boolean {
  if (!phrase) return false
  const pattern = escapeRegExp(phrase).replace(/\s+/g, "\\s+")
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "u").test(foldedText)
}

/**
 * Learns, from notes that are already filed, which words and tags are used
 * (almost) only in one Space. Pass unlocked notes only.
 */
export function buildSpaceKeywords(
  notes: readonly { space: string | null; content: string; tags?: readonly string[] | null }[],
  options: { minNotes?: number; minShare?: number; perSpace?: number } = {},
): Record<string, string[]> {
  const minNotes = options.minNotes ?? 2
  const minShare = options.minShare ?? 0.7
  const perSpace = options.perSpace ?? 40

  const total = new Map<string, number>()
  const bySpace = new Map<string, Map<string, number>>()
  for (const note of notes) {
    const tokens = new Set<string>()
    for (const token of tokenize(blankUrls(note.content).slice(0, 4_000))) {
      if (isKeywordToken(token)) tokens.add(token)
    }
    for (const tag of note.tags ?? []) {
      const folded = `#${foldText(String(tag)).trim()}`
      if (folded.length >= 3) tokens.add(folded)
    }
    const space = note.space?.trim() || ""
    const counts = space ? (bySpace.get(space) ?? new Map<string, number>()) : null
    if (space && counts) bySpace.set(space, counts)
    for (const token of tokens) {
      total.set(token, (total.get(token) ?? 0) + 1)
      counts?.set(token, (counts.get(token) ?? 0) + 1)
    }
  }

  const out: Record<string, string[]> = {}
  for (const [space, counts] of bySpace) {
    const keywords = [...counts.entries()]
      .filter(
        ([token, count]) => count >= minNotes && count / (total.get(token) ?? count) >= minShare,
      )
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, perSpace)
      .map(([token]) => token)
    if (keywords.length > 0) out[space] = keywords
  }
  return out
}

function suggestSpace(foldedText: string, tokens: ReadonlySet<string>, ctx: TriageContext) {
  let best: { space: string; score: number } | null = null
  for (const space of ctx.spaces) {
    let score = 0
    const foldedName = foldText(space).replace(/[-_]+/g, " ").trim()
    if (foldedName.length >= 3 && containsPhrase(foldedText.replace(/[-_]+/g, " "), foldedName)) {
      score += 3
    }
    for (const keyword of ctx.spaceKeywords[space] ?? []) {
      if (tokens.has(keyword)) score += keyword.startsWith("#") ? 2 : 1
    }
    if (score >= 2 && (!best || score > best.score)) best = { space, score }
  }
  return best?.space ?? null
}

function suggestTags(foldedText: string, tokens: ReadonlySet<string>, ctx: TriageContext) {
  const out: string[] = []
  for (const tag of ctx.tags) {
    const folded = foldText(tag).trim()
    if (folded.length < 3 || STOPWORDS.has(folded)) continue
    // Already written as a hashtag: the note has it anyway.
    if (tokens.has(`#${folded}`)) continue
    if (containsPhrase(foldedText, folded.replace(/[-_]+/g, " ")) || tokens.has(folded)) {
      out.push(tag)
      if (out.length >= 3) break
    }
  }
  return out
}

/** People named by `@mention` or by their full name (two words or more). */
export function matchPeople(
  text: string,
  people: readonly TriagePerson[],
): { id: string; name: string }[] {
  if (people.length === 0 || !text) return []
  const folded = foldText(blankUrls(text))
  const alreadyLinked = new Set(
    [...text.matchAll(/\[\[person:([0-9a-f-]{36})/gi)].map((match) => match[1].toLowerCase()),
  )
  const mentions = [...folded.matchAll(/(?:^|[\s(])@([\p{L}\p{N}_.-]+)/gu)].map((match) =>
    match[1].replace(/[._-]+/g, " ").trim(),
  )

  const out: { id: string; name: string }[] = []
  const seen = new Set<string>()
  const add = (person: TriagePerson | undefined) => {
    if (!person || seen.has(person.id) || alreadyLinked.has(person.id.toLowerCase())) return
    if (out.length >= MAX_SUGGESTED_PEOPLE) return
    seen.add(person.id)
    out.push({ id: person.id, name: person.name })
  }

  const index = people.map((person) => ({
    person,
    name: foldText(person.name).replace(/\s+/g, " ").trim(),
    nickname: person.nickname ? foldText(person.nickname).replace(/\s+/g, " ").trim() : "",
  }))

  for (const mention of mentions) {
    if (!mention) continue
    const compact = mention.replace(/\s+/g, "")
    add(
      (
        index.find(
          (entry) =>
            entry.name === mention ||
            entry.name.replace(/\s+/g, "") === compact ||
            (entry.nickname && entry.nickname === mention),
        ) ??
        index.find(
          (entry) =>
            entry.name.split(" ").includes(mention) ||
            (entry.nickname.length > 0 && entry.nickname.includes(mention)),
        )
      )?.person,
    )
  }

  for (const entry of index) {
    if (entry.name.split(" ").length >= 2 && containsPhrase(folded, entry.name)) add(entry.person)
  }
  return out
}

function plainLines(content: string): string[] {
  return content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^[ \t]*:::link-details\[[^\]]*\][\s\S]*?^[ \t]*:::[ \t]*$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^[ \t]*#{1,6}[ \t]+/, "")
        .replace(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/, "")
        .replace(/^[ \t]*(?:[-*+>]|\d+[.)])[ \t]+/, "")
        .replace(/[*_`~]+/g, "")
        .trim(),
    )
    .filter(Boolean)
}

/** A title for an event made from a capture: its first line without the date words. */
export function eventTitleFrom(content: string, phrase: string, fallback = ""): string {
  const first = plainLines(blankUrls(content))[0] ?? ""
  let title = first
  if (phrase) {
    const at = foldText(title).indexOf(foldText(phrase))
    if (at >= 0) title = `${title.slice(0, at)} ${title.slice(at + phrase.length)}`
  }
  title = title
    .replace(/\s+/g, " ")
    .replace(/^[\s:,;.–—-]+|[\s:,;–—-]+$/g, "")
    .replace(/\s+(?:vào|lúc|on|at|by)$/iu, "")
    .trim()
  return (title || fallback.trim() || first).slice(0, MAX_EVENT_TITLE).trim()
}

/** What the rules make of one capture. Never throws. */
export function suggestByRules(
  item: { content: string; source?: InboxSource | null },
  ctx: TriageContext,
): InboxSuggestion {
  const content = (item.content ?? "").slice(0, 20_000)
  const source = item.source ?? null
  const lines = plainLines(content)
  const prose = lines.join("\n")
  const matchText = [prose, source?.title ?? ""].filter(Boolean).join("\n")
  const foldedText = foldText(blankUrls(matchText))
  const tokens = new Set(tokenize(blankUrls(matchText)))
  for (const tag of content.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)) {
    tokens.add(`#${foldText(tag[1])}`)
  }

  const url = source?.url ?? extractLinkUrls(content, 1)[0] ?? null
  const link = url ? { url, host: hostOfUrl(url) } : null
  if (link?.host) {
    for (const part of foldText(link.host).split(".")) if (part.length >= 3) tokens.add(part)
  }

  const date: DatePhrase | null = findDatePhrase(prose, ctx.todayKey)
  const hasChecklist = CHECKLIST_RE.test(content)
  const firstLine = (lines[0] ?? "").toLowerCase()
  const taskCue = TASK_CUE_RE.test(firstLine)
  const eventCue = EVENT_CUE_RE.test(foldedText)

  // "Mua quà sinh nhật…" opens with something to do: a task, even with an event word in it.
  const isEvent = Boolean(date && !hasChecklist && !taskCue && (eventCue || date.time))
  const event: SuggestedEvent | null =
    date && isEvent
      ? {
          title: eventTitleFrom(content, date.phrase, source?.title ?? ""),
          date: date.date,
          ...(date.time ? { time: date.time } : {}),
        }
      : null
  const task = hasChecklist || taskCue
  const due: SuggestedDue | null = date
    ? { date: date.date, ...(date.time ? { time: date.time } : {}), phrase: date.phrase }
    : null

  // A capture that is little more than an address is a link note.
  const proseWithoutUrls = blankUrls(prose).replace(/\s+/g, " ").trim()
  const linkOnly = Boolean(link) && (proseWithoutUrls.length <= 280 || source?.kind === "clipper")
  const kind: InboxItemKind = event?.title
    ? "event"
    : task
      ? "task"
      : link && linkOnly
        ? "link"
        : "note"

  return {
    kind,
    space: suggestSpace(foldedText, tokens, ctx),
    tags: suggestTags(foldedText, tokens, ctx),
    due,
    people: matchPeople(matchText, ctx.people),
    task,
    event: event?.title ? event : null,
    link,
    origin: "rules",
  }
}

/**
 * Lays an AI suggestion over the rule-based one: the AI's Space, date and event
 * win when it gave them; tags and people are combined; the link stays as the rules found it.
 */
export function mergeSuggestions(
  rules: InboxSuggestion,
  ai: Partial<Omit<InboxSuggestion, "origin" | "link">>,
): InboxSuggestion {
  const tags = [...rules.tags]
  for (const tag of ai.tags ?? []) {
    if (tags.length >= MAX_SUGGESTED_TAGS) break
    if (!tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag)
  }
  const people = [...rules.people]
  for (const person of ai.people ?? []) {
    if (people.length >= MAX_SUGGESTED_PEOPLE) break
    if (!people.some((existing) => existing.id === person.id)) people.push(person)
  }
  const event = ai.event ?? rules.event
  const task = ai.task ?? rules.task
  const fallbackKind: InboxItemKind = event
    ? "event"
    : task
      ? "task"
      : rules.kind === "link"
        ? "link"
        : "note"
  const aiKind =
    ai.kind === "link" && !rules.link
      ? undefined
      : ai.kind === "event" && !event
        ? undefined
        : ai.kind
  return {
    kind: aiKind ?? fallbackKind,
    space: ai.space ?? rules.space,
    tags,
    due: ai.due ?? rules.due,
    people,
    task,
    event,
    link: rules.link,
    origin: "ai",
    ...(ai.summary ? { summary: ai.summary } : {}),
  }
}
