import { describe, expect, it } from "bun:test"
import {
  assetCacheName,
  assetsInHtml,
  type BuildManifest,
  obsoleteCaches,
  routeRequest,
  shellCacheName,
  shellMatchesBuild,
} from "./cachePolicy"

const origin = "https://anh.pw"
const build: BuildManifest = { id: "new", assets: ["/_astro/NotesApp.N.js", "/_astro/a.css"] }
const route = (path: string, method = "GET", mode = "navigate") =>
  routeRequest({ method, mode, url: new URL(path, origin), origin })

describe("routeRequest", () => {
  it("serves every address of the app from one entry", () => {
    for (const path of ["/notes", "/notes/", "/notes?view=tasks", "/notes?q=a&space=b"]) {
      expect(route(path)).toBe("app")
    }
  })

  it("never touches API reads, other origins or the public site", () => {
    expect(route("/api/notes", "GET", "cors")).toBe("bypass")
    expect(route("/api/notes/offline/snapshot", "GET", "cors")).toBe("bypass")
    expect(route("https://example.com/notes")).toBe("bypass")
    expect(route("/blog")).toBe("bypass")
    expect(route("/notes", "GET", "cors")).toBe("bypass")
    expect(route("/notes", "POST")).toBe("bypass")
  })

  it("recognises sign-out, build files and the other owner pages", () => {
    expect(route("/auth/logout", "POST")).toBe("logout")
    expect(route("/auth/logout")).toBe("bypass")
    expect(route("/_astro/x.js", "GET", "no-cors")).toBe("asset")
    expect(route("/images/icon-192.png", "GET", "no-cors")).toBe("static")
    expect(route("/notes/brief")).toBe("brief")
    expect(route("/notes/settings?section=offline")).toBe("owner-page")
  })
})

describe("obsoleteCaches", () => {
  const names = [
    "notes-cache-v9",
    "notes-assets-v1",
    "notes-shell-old",
    "notes-assets-old",
    shellCacheName(build),
    assetCacheName(build),
    "someone-else",
  ]

  it("deletes every older build, and nothing that is not ours", () => {
    expect(obsoleteCaches(names, build, { keepOlderAssets: false })).toEqual([
      "notes-cache-v9",
      "notes-assets-v1",
      "notes-shell-old",
      "notes-assets-old",
    ])
  })

  it("keeps older assets, never older pages, while another window may need them", () => {
    expect(obsoleteCaches(names, build, { keepOlderAssets: true })).toEqual([
      "notes-cache-v9",
      "notes-assets-v1",
      "notes-shell-old",
    ])
  })
})

describe("shellMatchesBuild", () => {
  it("refuses a page of another build, and one without the app", () => {
    expect(shellMatchesBuild('<x component-url="/_astro/NotesApp.N.js">', build)).toBe(true)
    expect(shellMatchesBuild('<x component-url="/_astro/NotesApp.O.js">', build)).toBe(false)
    expect(shellMatchesBuild("<h1>Sign in</h1>", build)).toBe(false)
  })

  it("lists each file once", () => {
    expect(assetsInHtml('"/_astro/a.B-1.js" "/_astro/a.B-1.js" "/_astro/f.woff2"')).toEqual([
      "/_astro/a.B-1.js",
      "/_astro/f.woff2",
    ])
  })
})
