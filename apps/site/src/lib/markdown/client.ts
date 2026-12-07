import { createFetchAdapter, type EditorNotice } from "@startdoing/markdown-editor"
import { toast } from "../toast"
import { createEditorSanitizer, FULL_EDITOR_FEATURES } from "./config"

export const editorAttachmentAdapter = createFetchAdapter("/api/md-attachments")

export const notifyEditorNotice: EditorNotice = (kind, message) => {
  toast[kind](message)
}

export const fullEditorSanitizer = createEditorSanitizer(FULL_EDITOR_FEATURES)
