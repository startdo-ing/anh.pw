import { afterAll, expect, test } from "bun:test"
import { GET as atom } from "../../pages/atom.xml"
import { GET as rss } from "../../pages/rss.xml"
import { GET as sitemap } from "../../pages/sitemap.xml"
import { createMemo, deleteMemoWithOutcome } from "../models/memos"
import { cachedPublicXml } from "./publicIndex"

const RUN = `feedtest${Date.now()}`
const memoIds: string[] = []

afterAll(async () => {
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true })
})

test("one build serves concurrent requests and the next five minutes", async () => {
  let builds = 0
  const build = async () => {
    builds += 1
    await new Promise((resolve) => setTimeout(resolve, 20))
    return `v${builds}`
  }
  const now = Date.now()
  const results = await Promise.all(
    Array.from({ length: 20 }, () => cachedPublicXml(RUN, build, now)),
  )
  expect(new Set(results)).toEqual(new Set(["v1"]))
  expect(await cachedPublicXml(RUN, build, now + 4 * 60_000)).toBe("v1")
  expect(await cachedPublicXml(RUN, build, now + 6 * 60_000)).toBe("v2")
  expect(builds).toBe(2)
})

test("a failed build is not kept", async () => {
  const key = `${RUN}-fail`
  await expect(cachedPublicXml(key, () => Promise.reject(new Error("db down")))).rejects.toThrow()
  expect(await cachedPublicXml(key, async () => "ok")).toBe("ok")
})

test("made-up keys cannot grow the cache without end", async () => {
  for (let i = 0; i < 100; i++) await cachedPublicXml(`${RUN}-${i}`, async () => "x")
  let rebuilt = false
  await cachedPublicXml(`${RUN}-0`, async () => {
    rebuilt = true
    return "x"
  })
  expect(rebuilt).toBe(true)
})

test("the routes answer from the cache (db)", async () => {
  const get = async (route: typeof rss, path: string) => {
    const url = new URL(path, "https://feed.example")
    const response = (await route({ url } as Parameters<typeof rss>[0])) as Response
    expect(response.status).toBe(200)
    return response.text()
  }
  const all = () =>
    Promise.all([
      get(rss, "/rss.xml"),
      get(atom, "/atom.xml"),
      get(sitemap, "/sitemap.xml"),
      get(rss, "/rss.xml?lang=en"),
    ])
  const before = await all()
  expect(before[0]).toContain("<rss")
  expect(before[1]).toContain("<feed")
  expect(before[2]).toContain("<urlset")
  expect(before[3]).not.toBe(before[0])
  memoIds.push((await createMemo({ content: `Public ${RUN}`, visibility: "public" })).id)
  expect(await all()).toEqual(before)
})
