/**
 * Proactive (workstream B): daily brief, weekly review and nudge copy.
 *
 * Owned by its feature team. Add keys to `en`, then to `zh` and `vi`: both
 * are typed against `en`, so a missing or misspelt key is a type error, and
 * `modules.test.ts` checks the same at runtime. Prefix keys with the feature
 * name (`proactive.…`) so catalogues never collide.
 */
export const en = {}

export const zh: Record<keyof typeof en, string> = {}

export const vi: Record<keyof typeof en, string> = {}
