import { describe, expect, test } from "bun:test"
import {
  countCommitsInMonth,
  formatReleaseVersion,
  getReleaseYearMonth,
} from "../../../../../scripts/resolve-release-version.mjs"
import { checkRemoteRelease, formatUpdateLabel, isNewReleaseAvailable } from "./pwaUpdate"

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
