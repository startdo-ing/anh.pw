import { asRecord, parseBool, type SettingsSection } from "./helpers"

export interface AiSettings {
  /** Consent gate: nothing private goes to the AI provider until this is on. */
  allowPrivate: boolean
  /** The assistant proposes changes and waits for a confirmation before writing. */
  confirmWrites: boolean
  /** Approved facts and preferences are injected into the assistant's context. */
  memoryEnabled: boolean
}

export const aiSettings: SettingsSection<"ai", AiSettings> = {
  key: "ai",
  defaults: { allowPrivate: false, confirmWrites: true, memoryEnabled: true },
  parse(raw) {
    const source = asRecord(raw)
    const d = aiSettings.defaults
    return {
      allowPrivate: parseBool(source.allowPrivate, d.allowPrivate),
      confirmWrites: parseBool(source.confirmWrites, d.confirmWrites),
      memoryEnabled: parseBool(source.memoryEnabled, d.memoryEnabled),
    }
  },
}
