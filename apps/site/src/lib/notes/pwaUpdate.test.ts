import { describe, expect, test } from "bun:test"
import {
  countCommitsInMonth,
  formatReleaseVersion,
  getReleaseYearMonth,
} from "../../../../../scripts/resolve-release-version.mjs"
import {
  AUTO_RELOAD_COOLDOWN_MS,
  checkRemoteRelease,
  formatUpdateLabel,
  isNewReleaseAvailable,
  PENDING_UPDATE_MAX_AGE_MS,
  resolveCompletedUpdateToast,
  shouldAutoReload,
} from "./pwaUpdate"

describe("PWA update detection", () => {
  test("detects newer SHA or version from /health", () => {
    expect(
      isNewReleaseAvailable(
        { version: "2026.11.51-abc1234", sha: "abc1234567890" },
        { ok: true, version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
      ),
    ).toBe(true)
  })

  test("returns false when SHA and version match", () => {
    expect(
      isNewReleaseAvailable(
        { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
        { ok: true, version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
      ),
    ).toBe(false)
  })

  test("returns false in local dev when both sides are dev with same version", () => {
    expect(
      isNewReleaseAvailable(
        { version: "0.1.0", sha: "dev" },
        { ok: true, version: "0.1.0", sha: "dev" },
      ),
    ).toBe(false)
  })

  test("returns false when health payload reports ok: false", () => {
    expect(
      isNewReleaseAvailable(
        { version: "2026.11.51-abc1234", sha: "abc1234567890" },
        { ok: false, version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
      ),
    ).toBe(false)
  })

  test("formatUpdateLabel avoids duplicating embedded shortSha", () => {
    expect(formatUpdateLabel({ version: "2026.11.52-9560ffb", shortSha: "9560ffb" })).toBe(
      "v2026.11.52-9560ffb",
    )

    expect(formatUpdateLabel({ version: "0.1.44", shortSha: "b9f068d" })).toBe("v0.1.44 · b9f068d")
  })

  test("checkRemoteRelease returns snapshot only when newer release exists", async () => {
    const newerFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          version: "2026.11.53-deadbee",
          sha: "deadbeef123456",
        }),
        { status: 200 },
      )) as unknown as typeof fetch

    const result = await checkRemoteRelease(
      { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
      newerFetch,
    )
    expect(result).toEqual({
      version: "2026.11.53-deadbee",
      sha: "deadbeef123456",
      shortSha: "deadbee",
    })

    const offlineFetch = (async () => {
      throw new Error("Network offline")
    }) as unknown as typeof fetch
    expect(
      await checkRemoteRelease(
        { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
        offlineFetch,
      ),
    ).toBeNull()
  })

  test("checkRemoteRelease falls back to /version.json in production if /health returns non-JSON", async () => {
    const proxyTextHealthFetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === "/health") {
        return new Response("ok", { status: 200, headers: { "Content-Type": "text/plain" } })
      }
      return new Response(
        JSON.stringify({
          version: "2026.12.1-deadbee",
          sha: "deadbeef123456",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )
    }) as unknown as typeof fetch

    expect(
      await checkRemoteRelease(
        { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
        proxyTextHealthFetch,
      ),
    ).toEqual({
      version: "2026.12.1-deadbee",
      sha: "deadbeef123456",
      shortSha: "deadbee",
    })

    // Local dev should not fall back to static /version.json
    expect(
      await checkRemoteRelease({ version: "0.1.0", sha: "dev" }, proxyTextHealthFetch),
    ).toBeNull()
  })

  test("shouldAutoReload blocks immediate repeat reload for same key within cooldown", () => {
    const now = 1_000_000
    expect(shouldAutoReload("release:abc:1.0", null, now)).toBe(true)
    expect(
      shouldAutoReload("release:abc:1.0", { key: "release:abc:1.0", at: now - 5_000 }, now),
    ).toBe(false)
    expect(
      shouldAutoReload("release:def:1.1", { key: "release:abc:1.0", at: now - 5_000 }, now),
    ).toBe(true)
    expect(
      shouldAutoReload(
        "release:abc:1.0",
        { key: "release:abc:1.0", at: now - AUTO_RELOAD_COOLDOWN_MS },
        now,
      ),
    ).toBe(true)
  })

  test("resolveCompletedUpdateToast returns confirmation only when update completed", () => {
    const now = 2_000_000
    expect(
      resolveCompletedUpdateToast(
        {
          kind: "release",
          fromVersion: "2026.11.52-9560ffb",
          fromSha: "9560ffb4e95f4",
          targetVersion: "2026.12.1-deadbee",
          targetSha: "deadbeef123456",
          targetLabel: "v2026.12.1-deadbee",
          createdAt: now - 2_000,
        },
        { version: "2026.12.1-deadbee", sha: "deadbeef123456" },
        now,
      ),
    ).toBe("Updated to v2026.12.1-deadbee")

    // Reloaded into the exact same old bundle -> do not claim update succeeded
    expect(
      resolveCompletedUpdateToast(
        {
          kind: "release",
          fromVersion: "2026.11.52-9560ffb",
          fromSha: "9560ffb4e95f4",
          targetVersion: "2026.12.1-deadbee",
          targetSha: "deadbeef123456",
          createdAt: now - 2_000,
        },
        { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
        now,
      ),
    ).toBeNull()

    // SW-only update without version bump
    expect(
      resolveCompletedUpdateToast(
        {
          kind: "sw",
          fromVersion: "2026.11.52-9560ffb",
          fromSha: "9560ffb4e95f4",
          createdAt: now - 2_000,
        },
        { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
        now,
      ),
    ).toBe("Updated to latest version")

    // Expired marker
    expect(
      resolveCompletedUpdateToast(
        {
          kind: "sw",
          fromVersion: "2026.11.52-9560ffb",
          fromSha: "9560ffb4e95f4",
          createdAt: now - PENDING_UPDATE_MAX_AGE_MS - 1,
        },
        { version: "2026.11.52-9560ffb", sha: "9560ffb4e95f4" },
        now,
      ),
    ).toBeNull()
  })
})

describe("Monthly release version schema", () => {
  test("extracts YYYY and MM in Asia/Ho_Chi_Minh timezone", () => {
    // 2026-11-30T17:30:00Z is 2026-12-01T00:30:00+07:00 in Asia/Ho_Chi_Minh
    expect(getReleaseYearMonth("2026-11-30T17:30:00Z")).toEqual({
      year: "2026",
      month: "12",
      key: "2026-12",
    })
  })

  test("counts only commits in target month and formats YYYY.MM.count-hash", () => {
    const timestamps = [
      "2026-12-01T00:30:00+07:00",
      "2026-11-30T17:30:00Z", // also 2026-12 in +07:00
      "2026-11-30T23:59:00+07:00",
      "2026-11-01T00:00:00+07:00",
      "2026-10-31T23:59:00+07:00",
    ]
    expect(countCommitsInMonth(timestamps, "2026-11")).toBe(2)
    expect(countCommitsInMonth(timestamps, "2026-12")).toBe(2)

    expect(
      formatReleaseVersion({
        year: "2026",
        month: "11",
        monthCommitCount: 52,
        shortSha: "9560ffb",
      }),
    ).toBe("2026.11.52-9560ffb")
  })
})
