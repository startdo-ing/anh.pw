/** Private text the /notes app itself keeps outside the offline store. */
const PRIVATE_KEYS = ["notes_draft_content", "notes_clipboard_prefill"]

/** Forgets unsent drafts. Preferences (theme, layout) stay. */
export function clearPrivateWebStorage() {
  try {
    for (const key of PRIVATE_KEYS) {
      localStorage.removeItem(key)
      sessionStorage.removeItem(key)
    }
  } catch {
    // Storage is not available: nothing was kept.
  }
}
