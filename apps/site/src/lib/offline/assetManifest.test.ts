import { describe, expect, it } from "bun:test"
import { buildId, collectAssets } from "./assetManifest"

const languages = Array.from({ length: 45 }, (_, i) => `lang${i}.X.js`)
const built: Record<string, string> = {
  "NotesApp.A.js": `import{a}from"./shared.B.js";const v=()=>import("./Lazy.C.js");`,
  "shared.B.js": `d.f=["_astro/Lazy.C.js","_astro/lazy.D.css","_astro/lang1.X.js"]`,
  "Lazy.C.js": `import("./registry.E.js");import("./mermaid.M.js")`,
  "lazy.D.css": `@font-face{src:url(/_astro/font.F.woff2)}`,
  "font.F.woff2": "",
  "registry.E.js": languages.map((name) => `()=>import("./${name}")`).join(","),
  "mermaid.M.js": "",
  "Unrelated.Z.js": "",
  ...Object.fromEntries(languages.map((name) => [name, ""])),
}
const collect = (files = built, entries = ["NotesApp"]) =>
  collectAssets(Object.keys(files), (file) => files[file] ?? "", entries)

describe("collectAssets", () => {
  it("follows static and lazy imports, styles and fonts", () => {
    expect(collect()).toEqual([
      "/_astro/Lazy.C.js",
      "/_astro/NotesApp.A.js",
      "/_astro/font.F.woff2",
      "/_astro/lazy.D.css",
      "/_astro/registry.E.js",
      "/_astro/shared.B.js",
    ])
  })

  it("leaves out registries' entries, diagrams and other pages", () => {
    const assets = collect().join(" ")
    for (const name of ["lang1", "mermaid", "Unrelated"]) expect(assets).not.toContain(name)
  })

  it("fails the build when an entry is missing", () => {
    expect(() => collect(built, ["NotesApp", "Gone"])).toThrow("No built file for Gone")
  })
})

describe("buildId", () => {
  it("is the same for the same files and different otherwise", () => {
    expect(buildId(["a", "b"])).toBe(buildId(["b", "a"]))
    expect(buildId(["a", "b"])).not.toBe(buildId(["a", "c"]))
  })
})
