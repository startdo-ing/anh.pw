/** The copy the capture page needs, so the page ships these strings and not the whole catalogue. */
import type { Messages } from "../i18n"

export const CAPTURE_PAGE_KEYS = [
  "capture.title",
  "capture.subtitle",
  "capture.subtitleTimeline",
  "capture.preview",
  "capture.field.note",
  "capture.field.notePlaceholder",
  "capture.getPreview",
  "capture.fetching",
  "capture.fetchFailed",
  "capture.selection",
  "capture.save",
  "capture.saveTimeline",
  "capture.saving",
  "capture.cancel",
  "capture.failed",
  "capture.saved.title",
  "capture.saved.body",
  "capture.saved.bodyTimeline",
  "capture.saved.closing",
  "capture.saved.close",
  "capture.saved.openInbox",
  "capture.saved.back",
  "capture.empty.title",
  "capture.empty.body",
  "capture.empty.setup",
  "capture.back",
] as const satisfies readonly (keyof Messages)[]

export type CapturePageMessages = Pick<Messages, (typeof CAPTURE_PAGE_KEYS)[number]>

export function pickCaptureMessages(messages: Messages): CapturePageMessages {
  const out: Record<string, string> = {}
  for (const key of CAPTURE_PAGE_KEYS) out[key] = messages[key]
  return out as CapturePageMessages
}
