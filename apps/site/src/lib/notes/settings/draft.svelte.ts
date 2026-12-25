/**
 * The editing state of one settings section: a draft copy of its slice, whether
 * it differs from what is saved, and the outcome of the last save.
 */
import type { SettingsSaveResult } from "./ui"

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export class SectionDraft<T> {
  /** Edit this (bind controls to its fields). */
  value = $state() as T
  saving = $state(false)
  outcome = $state<"idle" | "saved" | "error">("idle")
  error = $state("")
  readonly #saved: () => T

  /** `saved` returns the stored slice, e.g. `() => settings.brief`. */
  constructor(saved: () => T) {
    this.#saved = saved
    this.value = clone(saved())
  }

  get dirty(): boolean {
    return JSON.stringify(this.value) !== JSON.stringify(this.#saved())
  }

  reset(): void {
    this.value = clone(this.#saved())
    this.outcome = "idle"
    this.error = ""
  }

  /** Runs the save and records the outcome. On success the draft takes the stored (validated) values. */
  async save(run: (value: T) => Promise<SettingsSaveResult>): Promise<boolean> {
    if (this.saving) return false
    this.saving = true
    this.error = ""
    let result: SettingsSaveResult
    try {
      result = await run(clone(this.value))
    } catch (error) {
      result = { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    this.saving = false
    if (result.ok) {
      this.value = clone(this.#saved())
      this.outcome = "saved"
      return true
    }
    this.outcome = "error"
    this.error = result.error
    return false
  }
}

/** The part of a draft the section frame needs. */
export interface SectionDraftState {
  readonly dirty: boolean
  readonly saving: boolean
  readonly outcome: "idle" | "saved" | "error"
  readonly error: string
}
