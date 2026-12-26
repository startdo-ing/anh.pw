import { expect, test } from "bun:test"

const caddyfile = await Bun.file(
  new URL("../../../../../deploy/caddy/Caddyfile", import.meta.url),
).text()

/** Applies the `<field> regexp "<pattern>" "<replacement>"` line of the access log. */
function logged(field: string, value: string): string {
  const line = caddyfile.split("\n").find((entry) => entry.trim().startsWith(`${field} regexp `))
  const [, pattern, replacement] = /regexp "([^"]+)" "([^"]+)"/.exec(line ?? "") ?? []
  if (!pattern) throw new Error(`no regexp for ${field}`)
  return value.replace(new RegExp(pattern), replacement.replace(/\$\{(\d)\}/g, "$$$1"))
}

test("the calendar feed, whose address is its credential, is not logged", () => {
  expect(caddyfile).toMatch(/^\s*log_skip \/calendar\/feed\/\*$/m)
})

test("captured text and sign-in codes are dropped from logged addresses", () => {
  for (const [path, kept] of [
    ["/notes/capture?title=Secret&text=Secret", "/notes/capture?redacted"],
    ["/auth/login?returnTo=%2Fnotes%2Fcapture%3Ftext%3DSecret", "/auth/login?redacted"],
    ["/auth/callback?code=Secret&state=x", "/auth/callback?redacted"],
  ]) {
    expect(logged("request>uri", path)).toBe(kept)
    expect(logged("resp_headers>Location", path)).toBe(kept)
    expect(logged("request>headers>Referer", `https://anh.pw${path}`)).toBe(`https://anh.pw${kept}`)
  }
  for (const path of ["/notes?view=tasks", "/articles?page=2", "/notes/capture"]) {
    expect(logged("request>uri", path)).toBe(path)
  }
})
