/** Client-side helpers for inserting media into a Markdown textarea. */

export const MEDIA_PICK_MESSAGE = "anh-pw:media-pick" as const

export type MediaPickPayload = {
  type: typeof MEDIA_PICK_MESSAGE
  url: string
  filename: string
  mime: string
}

export function isMediaPickPayload(data: unknown): data is MediaPickPayload {
  if (!data || typeof data !== "object") return false
  const d = data as Record<string, unknown>
  return (
    d.type === MEDIA_PICK_MESSAGE &&
    typeof d.url === "string" &&
    typeof d.filename === "string" &&
    typeof d.mime === "string"
  )
}

export function markdownForMedia(filename: string, url: string, mime: string): string {
  if (mime.startsWith("image/")) return `![${filename}](${url})`
  return `[${filename}](${url})`
}

export function insertAtCursor(textarea: HTMLTextAreaElement, text: string) {
  const start = textarea.selectionStart
  const end = textarea.selectionEnd
  const before = textarea.value.slice(0, start)
  const after = textarea.value.slice(end)
  const padBefore = before.length > 0 && !before.endsWith("\n") ? "\n" : ""
  const insert = `${padBefore}${text}\n`
  textarea.value = before + insert + after
  const pos = before.length + insert.length
  textarea.selectionStart = textarea.selectionEnd = pos
  textarea.focus()
  textarea.dispatchEvent(new Event("input", { bubbles: true }))
}
