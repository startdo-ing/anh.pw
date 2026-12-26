import { expect, test } from "bun:test"
import { en, vi, zh } from "../i18n/modules/capture"
import { CAPTURE_PAGE_KEYS } from "./pageMessages"

const source = await Bun.file(
  new URL("../../components/capture/CapturePage.svelte", import.meta.url),
).text()

/** The body of the first `{ … }` after `start`. */
function block(start: string): string {
  const from = source.indexOf(start)
  if (from < 0) throw new Error(`${start} not found`)
  let depth = 0
  for (let i = source.indexOf("{", from); i < source.length; i++) {
    if (source[i] === "{") depth += 1
    else if (source[i] === "}" && --depth === 0) return source.slice(from, i + 1)
  }
  throw new Error("unbalanced")
}

test("opening the page never makes the server fetch the address; only the button does", () => {
  expect(block("onMount(() =>")).not.toContain("unfurl")
  expect(block("onMount(() =>")).not.toContain("loadPreview")
  expect(source.split("/api/notes/capture/unfurl")).toHaveLength(2)
  expect(block("async function loadPreview()")).toContain("/api/notes/capture/unfurl")
  // Its one use is the click handler.
  expect(source.match(/loadPreview/g)).toHaveLength(2)
  expect(source).toContain("onclick={loadPreview}")
})

test("the button has copy in all three languages, and the page ships it", () => {
  expect(CAPTURE_PAGE_KEYS).toContain("capture.getPreview")
  const labels = [en, zh, vi].map((messages) => messages["capture.getPreview"])
  expect(new Set(labels).size).toBe(3)
})
