import { describe, expect, it } from "bun:test"
import {
  chunkDocumentText,
  cosineSimilarity,
  fuseWithRrf,
  stripMarkdownForEmbedding,
} from "./embeddings"

describe("embeddings helpers", () => {
  it("strips markdown syntax and preserves knowledge ref labels", () => {
    const clean = stripMarkdownForEmbedding(
      "# Heading\n\nSee [Astro](https://astro.build) and [[note:11111111-2222-3333-4444-555555555555|My Note]].",
    )
    expect(clean).toBe("Heading\n\nSee Astro and My Note.")
  })

  it("chunks long documents without truncating long paragraphs after short ones", () => {
    const shortPara = "Intro paragraph."
    const hugePara = `${"A".repeat(450)}MIDDLE${"B".repeat(450)}TAIL`
    const body = [shortPara, hugePara].join("\n\n")
    const chunks = chunkDocumentText("Caching Guide", body, { maxChars: 500, overlapChars: 60 })
    expect(chunks.length).toBeGreaterThanOrEqual(3)
    const combined = chunks.join(" ")
    expect(combined).toContain("Intro paragraph.")
    expect(combined).toContain("MIDDLE")
    expect(combined).toContain("TAIL")
    for (const chunk of chunks) {
      expect(chunk.startsWith("Caching Guide")).toBe(true)
    }
  })

  it("computes exact cosine similarity", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5)
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5)
    expect(cosineSimilarity([1, 2], [2, 4])).toBeCloseTo(1, 5)
  })

  it("fuses ranked lists with Reciprocal Rank Fusion", () => {
    const fused = fuseWithRrf([
      {
        items: [{ id: "a" }, { id: "b" }, { id: "c" }],
        getKey: (x) => x.id,
      },
      {
        items: [{ id: "b" }, { id: "d" }, { id: "a" }],
        getKey: (x) => x.id,
      },
    ])
    expect(fused[0]?.key).toBe("b")
    expect(fused[1]?.key).toBe("a")
    expect(fused.map((f) => f.key)).toContain("d")
  })
})
