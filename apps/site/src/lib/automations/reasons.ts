/**
 * Why a change was refused, in the reader's language. The server logs one
 * English sentence; English readers get it as it is, others get the same
 * reason in fewer kinds.
 */
export type ReasonKey =
  | "automations.reason.locked"
  | "automations.reason.trash"
  | "automations.reason.gone"
  | "automations.reason.changed"
  | "automations.reason.unsupported"
  | "automations.reason.other"

const KINDS: readonly (readonly [RegExp, ReasonKey])[] = [
  [/\blocked\b/i, "automations.reason.locked"],
  [/\bis in the trash\b/i, "automations.reason.trash"],
  [/deleted permanently|no longer exists|does not exist/i, "automations.reason.gone"],
  [
    /(edited|changed) (again )?after|logged again later|later check-in/i,
    "automations.reason.changed",
  ],
  [/cannot be undone automatically/i, "automations.reason.unsupported"],
]

export function reasonKey(reason: string): ReasonKey {
  return KINDS.find(([pattern]) => pattern.test(reason))?.[1] ?? "automations.reason.other"
}

export function reasonText(
  reason: string,
  locale: string,
  message: (key: ReasonKey) => string,
): string {
  return locale === "en" && reason ? reason : message(reasonKey(reason))
}
