/** Client-side helpers for inserting media into a Markdown textarea. */

export const MEDIA_PICK_MESSAGE = "anh-pw:media-pick" as const

export type MediaPickPayload = {
  type: typeof MEDIA_PICK_MESSAGE
  url: string
  filename: string
  mime: string
  /** Present when picking from the media library (needed for gallery media_ids). */
  id?: string
  thumbnailUrl?: string | null
}

/** Which field last opened the media library picker (avoids dual listeners). */
let armedPickerId: string | null = null

export function armMediaPicker(pickerId: string) {
  armedPickerId = pickerId
}

export function isMediaPickerArmed(pickerId: string): boolean {
  return armedPickerId === pickerId
}

export function disarmMediaPicker(pickerId: string) {
  if (armedPickerId === pickerId) armedPickerId = null
}

/** True when a field-specific picker (cover/gallery) has claimed the next pick. */
export function hasArmedMediaPicker(): boolean {
  return armedPickerId != null
}

export function isMediaPickPayload(data: unknown): data is MediaPickPayload {
  if (!data || typeof data !== "object") return false
  const d = data as Record<string, unknown>
  return (
    d.type === MEDIA_PICK_MESSAGE &&
    typeof d.url === "string" &&
    typeof d.filename === "string" &&
    typeof d.mime === "string" &&
    (d.id === undefined || typeof d.id === "string") &&
    (d.thumbnailUrl === undefined ||
      d.thumbnailUrl === null ||
      typeof d.thumbnailUrl === "string")
  )
}

/** True when the pick includes a media asset id (required for gallery fields). */
export function hasMediaPickId(
  data: MediaPickPayload,
): data is MediaPickPayload & { id: string } {
  return typeof data.id === "string" && data.id.length > 0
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
