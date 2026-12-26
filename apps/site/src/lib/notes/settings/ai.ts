import { asRecord, parseBool, type SettingsSection } from "./helpers"

export const DEFAULT_JOURNAL_REWRITE_PROMPT = [
  "You are editing a personal journal entry for clarity and flow.",
  "Rewrite the entry so it reads smoothly and naturally, while strictly following these rules:",
  "- Keep the original language (e.g., Vietnamese stays Vietnamese; do not translate).",
  "- Preserve 100% of the facts, events, names, numbers, dates, and the writer's authentic casual voice and emotions.",
  "- Do NOT invent new details, do NOT add moral lessons or cliché summaries, and do NOT make it sound overly formal or robotic.",
  "- Fix typos, awkward phrasing, punctuation, and paragraph flow only.",
  "- Keep all Markdown formatting intact, especially code blocks, blockquotes, lists, links, images, addresses, phone numbers, and tags (#tag, @person, ^goal).",
].join("\n")

const MAX_REWRITE_PROMPT_LENGTH = 4000

function parseRewritePrompt(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback
  const trimmed = raw.trim()
  if (!trimmed) return fallback
  return trimmed.slice(0, MAX_REWRITE_PROMPT_LENGTH)
}

export interface AiSettings {
  /** Consent gate: nothing private goes to the AI provider until this is on. */
  allowPrivate: boolean
  /** The assistant proposes changes and waits for a confirmation before writing. */
  confirmWrites: boolean
  /** Approved facts and preferences are injected into the assistant's context. */
  memoryEnabled: boolean
  /** Custom instructions used when rewriting journal entries with AI. */
  journalRewritePrompt: string
}

export const aiSettings: SettingsSection<"ai", AiSettings> = {
  key: "ai",
  defaults: {
    allowPrivate: false,
    confirmWrites: true,
    memoryEnabled: true,
    journalRewritePrompt: DEFAULT_JOURNAL_REWRITE_PROMPT,
  },
  parse(raw) {
    const source = asRecord(raw)
    const d = aiSettings.defaults
    return {
      allowPrivate: parseBool(source.allowPrivate, d.allowPrivate),
      confirmWrites: parseBool(source.confirmWrites, d.confirmWrites),
      memoryEnabled: parseBool(source.memoryEnabled, d.memoryEnabled),
      journalRewritePrompt: parseRewritePrompt(source.journalRewritePrompt, d.journalRewritePrompt),
    }
  },
}
