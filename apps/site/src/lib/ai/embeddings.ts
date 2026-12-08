import { createHash } from "node:crypto"

export interface EmbeddingResult {
  vectors: number[][]
  model: string
  dimensions: number
}

/** Strip heavy markdown syntax while preserving readable text for chunking/embeddings. */
export function stripMarkdownForEmbedding(markdown: string): string {
  return markdown
    .replace(/:::link-details[\s\S]*?:::/g, " ")
    .replace(/(?:```|~~~)[^\n]*\n([\s\S]*?)(?:```|~~~)/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(
      /\[\[(?:note|memo|article|post|content):[0-9a-f-]+(?:\|([^\]]+))?\]\]/gi,
      (_m, label) => (label ? String(label).trim() : ""),
    )
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`~>]+/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

/**
 * Paragraph-aware text chunker with overlap. Prefixes each chunk with the document title
 * so semantic retrieval retains topic context even for deep sections.
 */
export function chunkDocumentText(
  title: string,
  body: string,
  options: { maxChars?: number; overlapChars?: number } = {},
): string[] {
  const maxChars = options.maxChars ?? 1200
  const overlapChars = options.overlapChars ?? 180
  const cleanTitle = title.trim()
  const cleanBody = stripMarkdownForEmbedding(body)

  if (!cleanTitle && !cleanBody) return []
  if (!cleanBody) return [cleanTitle]

  const prefix = cleanTitle ? `${cleanTitle}\n\n` : ""
  const effectiveMax = Math.max(300, maxChars - prefix.length)

  if (cleanBody.length <= effectiveMax) {
    return [`${prefix}${cleanBody}`.trim()]
  }

  const paragraphs = cleanBody
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)

  const chunks: string[] = []
  let current = ""

  const pushLongParagraph = (para: string) => {
    let cursor = 0
    while (cursor < para.length) {
      const slice = para.slice(cursor, cursor + effectiveMax).trim()
      if (slice) chunks.push(`${prefix}${slice}`)
      if (cursor + effectiveMax >= para.length) break
      cursor += Math.max(100, effectiveMax - overlapChars)
    }
  }

  for (const para of paragraphs) {
    if (!current) {
      if (para.length <= effectiveMax) {
        current = para
      } else {
        pushLongParagraph(para)
      }
      continue
    }

    if (current.length + 2 + para.length <= effectiveMax) {
      current = `${current}\n\n${para}`
    } else {
      chunks.push(`${prefix}${current}`)
      if (para.length > effectiveMax) {
        pushLongParagraph(para)
        current = ""
      } else {
        const overlap = current.slice(-overlapChars).trim()
        current =
          overlap && overlap.length + 2 + para.length <= effectiveMax
            ? `${overlap}\n\n${para}`
            : para
      }
    }
  }

  if (current.trim()) {
    chunks.push(`${prefix}${current.trim()}`)
  }

  return chunks
}

/** Stable SHA-256 hash of a chunk + model so unchanged chunks skip re-embedding. */
export function hashChunkContent(text: string, model: string): string {
  return createHash("sha256").update(`${model}\n${text}`).digest("hex")
}

/** Exact cosine similarity between two equal-length vectors. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    dot += x * y
    normA += x * x
    normB += y * y
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

/**
 * Reciprocal Rank Fusion (RRF) for combining keyword + semantic ranked lists.
 */
export function fuseWithRrf<T>(
  lists: Array<{ items: T[]; getKey: (item: T) => string; weight?: number }>,
  k = 60,
): Array<{ key: string; item: T; score: number }> {
  const scores = new Map<string, { item: T; score: number }>()

  for (const list of lists) {
    const weight = list.weight ?? 1
    for (let idx = 0; idx < list.items.length; idx++) {
      const item = list.items[idx]
      if (!item) continue
      const key = list.getKey(item)
      const contrib = weight / (k + idx + 1)
      const prev = scores.get(key)
      if (prev) {
        prev.score += contrib
      } else {
        scores.set(key, { item, score: contrib })
      }
    }
  }

  return [...scores.entries()]
    .map(([key, entry]) => ({ key, item: entry.item, score: entry.score }))
    .sort((a, b) => b.score - a.score)
}

export async function getEmbeddingConfig(): Promise<{
  endpoint: string
  apiKey: string
  model: string
}> {
  const { getAiConfig } = await import("./config")
  const ai = await getAiConfig()
  const endpoint = (process.env.AI_EMBEDDING_ENDPOINT?.trim() || ai.endpoint).replace(/\/+$/, "")
  const apiKey = process.env.AI_EMBEDDING_API_KEY?.trim() || ai.apiKey
  const model =
    process.env.AI_EMBEDDING_MODEL?.trim() ||
    (endpoint.includes("googleapis.com") ? "text-embedding-004" : "text-embedding-3-small")

  return { endpoint, apiKey, model }
}

const MAX_EMBEDDING_BATCH_SIZE = 32

/**
 * Generate embeddings via OpenAI-compatible `/embeddings` endpoint in bounded batches.
 * Returns `null` gracefully if embeddings are not configured or the provider errors.
 */
export async function createEmbeddings(inputs: string[]): Promise<EmbeddingResult | null> {
  if (inputs.length === 0) return null
  const cfg = await getEmbeddingConfig()
  if (!cfg.apiKey || !cfg.endpoint) return null

  const url = cfg.endpoint.endsWith("/embeddings") ? cfg.endpoint : `${cfg.endpoint}/embeddings`
  const allVectors: number[][] = []

  try {
    for (let offset = 0; offset < inputs.length; offset += MAX_EMBEDDING_BATCH_SIZE) {
      const batch = inputs.slice(offset, offset + MAX_EMBEDDING_BATCH_SIZE)
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          input: batch,
        }),
        signal: AbortSignal.timeout(30_000),
      })

      if (!res.ok) {
        const errText = await res.text().catch(() => "")
        console.warn(`[Embeddings] Provider returned ${res.status}:`, errText.slice(0, 200))
        return null
      }

      const payload = (await res.json()) as {
        data?: Array<{ index?: number; embedding?: number[] }>
      }
      if (!Array.isArray(payload.data) || payload.data.length === 0) return null

      const sorted = [...payload.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      const vectors = sorted
        .map((row) => row.embedding)
        .filter((vec): vec is number[] => Array.isArray(vec) && vec.length > 0)

      if (vectors.length !== batch.length) return null
      allVectors.push(...vectors)
    }

    if (allVectors.length !== inputs.length || !allVectors[0]) return null

    return {
      vectors: allVectors,
      model: cfg.model,
      dimensions: allVectors[0].length,
    }
  } catch (err) {
    console.warn("[Embeddings] Request failed:", err)
    return null
  }
}
