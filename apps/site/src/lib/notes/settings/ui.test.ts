import { describe, expect, test } from "bun:test"
import {
  DEFAULT_NOTES_BACK_HREF,
  isSettingsUrl,
  parseNotesReturnHref,
  resolveSettingsBackHref,
} from "./ui"

const ORIGIN = "https://anh.pw"

describe("parseNotesReturnHref", () => {
  test("accepts same-origin /notes URLs across main views and preserves query params", () => {
    expect(parseNotesReturnHref(`${ORIGIN}/notes`, ORIGIN)).toBe("/notes")
    expect(parseNotesReturnHref(`${ORIGIN}/notes/`, ORIGIN)).toBe("/notes")
    expect(parseNotesReturnHref(`${ORIGIN}/notes?view=assistant`, ORIGIN)).toBe(
      "/notes?view=assistant",
    )
    expect(parseNotesReturnHref(`${ORIGIN}/notes?view=assistant&m_c=conv-1`, ORIGIN)).toBe(
      "/notes?view=assistant&m_c=conv-1",
    )
    expect(parseNotesReturnHref(`${ORIGIN}/notes?view=calendar&month=2026-12`, ORIGIN)).toBe(
      "/notes?view=calendar&month=2026-12",
    )
    expect(parseNotesReturnHref("/notes?view=tasks&taskScope=today", ORIGIN)).toBe(
      "/notes?view=tasks&taskScope=today",
    )
  })

  test("rejects non-notes paths, unknown views, cross-origin URLs, and empty values", () => {
    expect(parseNotesReturnHref(null, ORIGIN)).toBeNull()
    expect(parseNotesReturnHref("", ORIGIN)).toBeNull()
    expect(parseNotesReturnHref(`${ORIGIN}/`, ORIGIN)).toBeNull()
    expect(parseNotesReturnHref(`${ORIGIN}/dash`, ORIGIN)).toBeNull()
    expect(parseNotesReturnHref(`${ORIGIN}/notes/settings?section=ai`, ORIGIN)).toBeNull()
    expect(parseNotesReturnHref(`${ORIGIN}/notes/abc123`, ORIGIN)).toBeNull()
    expect(parseNotesReturnHref(`${ORIGIN}/notes?view=unknown`, ORIGIN)).toBeNull()
    expect(parseNotesReturnHref("https://evil.example/notes?view=assistant", ORIGIN)).toBeNull()
    expect(parseNotesReturnHref("//evil.example/notes", ORIGIN)).toBeNull()
  })
})

describe("isSettingsUrl", () => {
  test("identifies same-origin /notes/settings URLs", () => {
    expect(isSettingsUrl(`${ORIGIN}/notes/settings`, ORIGIN)).toBe(true)
    expect(isSettingsUrl(`${ORIGIN}/notes/settings?section=money`, ORIGIN)).toBe(true)
    expect(isSettingsUrl(`${ORIGIN}/notes`, ORIGIN)).toBe(false)
    expect(isSettingsUrl("https://evil.example/notes/settings", ORIGIN)).toBe(false)
  })
})

describe("resolveSettingsBackHref", () => {
  test("returns to the previous /notes page from referrer and persists it", () => {
    expect(
      resolveSettingsBackHref({
        referrer: `${ORIGIN}/notes?view=assistant&m_c=abc`,
        origin: ORIGIN,
        storedBackHref: "/notes?view=calendar",
      }),
    ).toEqual({
      href: "/notes?view=assistant&m_c=abc",
      persist: "/notes?view=assistant&m_c=abc",
    })
  })

  test("preserves stored back target (or lastMainPage) across internal /notes/settings navigations", () => {
    expect(
      resolveSettingsBackHref({
        referrer: `${ORIGIN}/notes/settings?section=inbox`,
        origin: ORIGIN,
        storedBackHref: "/notes?view=assistant",
      }),
    ).toEqual({
      href: "/notes?view=assistant",
      persist: "/notes?view=assistant",
    })

    expect(
      resolveSettingsBackHref({
        referrer: `${ORIGIN}/notes/settings?section=ai`,
        origin: ORIGIN,
        storedBackHref: null,
        lastMainPage: "/notes?view=assistant",
      }),
    ).toEqual({
      href: "/notes?view=assistant",
      persist: "/notes?view=assistant",
    })
  })

  test("falls back to Timeline and clears stale storage when arriving from outside /notes", () => {
    expect(
      resolveSettingsBackHref({
        referrer: `${ORIGIN}/dash`,
        origin: ORIGIN,
        storedBackHref: "/notes?view=assistant",
        lastMainPage: "/notes?view=tasks",
      }),
    ).toEqual({
      href: DEFAULT_NOTES_BACK_HREF,
      persist: null,
    })
  })

  test("uses stored back href or lastMainPage when referrer is empty (reload / stripped referrer)", () => {
    expect(
      resolveSettingsBackHref({
        referrer: "",
        origin: ORIGIN,
        storedBackHref: "/notes?view=money",
        lastMainPage: "/notes?view=tasks",
      }),
    ).toEqual({
      href: "/notes?view=money",
      persist: "/notes?view=money",
    })

    expect(
      resolveSettingsBackHref({
        referrer: "",
        origin: ORIGIN,
        storedBackHref: null,
        lastMainPage: "/notes?view=journal",
      }),
    ).toEqual({
      href: "/notes?view=journal",
      persist: "/notes?view=journal",
    })
  })

  test("falls back to Timeline when nothing can be detected", () => {
    expect(
      resolveSettingsBackHref({
        referrer: "",
        origin: ORIGIN,
        storedBackHref: null,
        lastMainPage: null,
      }),
    ).toEqual({
      href: DEFAULT_NOTES_BACK_HREF,
      persist: null,
    })
  })
})
