import { db } from "@anh-pw/db"
import { contentItems, memos } from "@anh-pw/db/schema"
import type { APIRoute } from "astro"
import { and, eq, ilike, inArray, isNull, or } from "drizzle-orm"
import { callAiChat } from "../../../lib/ai/client"
import { jsonError } from "../../../lib/api/jsonResponse"
import { CACHE_NO_STORE } from "../../../lib/http/cacheControl"
import {
  deriveMemoTitleAndDescription,
  type KnowledgeEntityType,
} from "../../../lib/knowledge/refs"
import { searchSemanticChunks } from "../../../lib/models/knowledgeEmbeddings"
import { escapeIlikePattern } from "../../../lib/models/knowledgeLinks"

export interface AskCitation {
  index: number
  entityType: KnowledgeEntityType
  entityId: string
  title: string
  href: string
  snippet: string
}

// Bounded in-memory rate limiter (20 requests / 10 minutes per IP, max 5,000 entries)
const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_MAX = 20
const MAX_RATE_BUCKETS = 5_000
const rateBuckets = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  if (rateBuckets.size >= MAX_RATE_BUCKETS) {
    for (const [key, entry] of rateBuckets) {
      if (entry.resetAt <= now) rateBuckets.delete(key)
    }
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      const oldest = rateBuckets.keys().next().value
      if (oldest !== undefined) rateBuckets.delete(oldest)
    }
  }
  const bucket = rateBuckets.get(ip)
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  if (bucket.count >= RATE_MAX) return false
  bucket.count += 1
  return true
}

async function fallbackKeywordRetrieval(question: string): Promise<
  Array<{
    entityType: KnowledgeEntityType
    entityId: string
    title: string
    href: string
    chunkText: string
  }>
> {
  const words = question
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}-]/gu, ""))
    .filter((w) => w.length >= 3)
    .slice(0, 4)

  if (words.length === 0) return []
  const patterns = words.map((w) => `%${escapeIlikePattern(w)}%`)

  const [foundContents, foundMemos] = await Promise.all([
    db
      .select({
        id: contentItems.id,
        type: contentItems.type,
        slug: contentItems.slug,
        title: contentItems.title,
        summary: contentItems.summary,
        body: contentItems.body,
      })
      .from(contentItems)
      .where(
        and(
          inArray(contentItems.status, ["public", "published"]),
          or(
            ...patterns.flatMap((p) => [
              ilike(contentItems.title, p),
              ilike(contentItems.summary, p),
              ilike(contentItems.body, p),
            ]),
          ),
        ),
      )
      .limit(4),
    db
      .select({
        id: memos.id,
        content: memos.content,
      })
      .from(memos)
      .where(
        and(
          eq(memos.visibility, "public"),
          eq(memos.isArchived, false),
          isNull(memos.deletedAt),
          or(...patterns.map((p) => ilike(memos.content, p))),
        ),
      )
      .limit(4),
  ])

  return [
    ...foundContents.map((c) => ({
      entityType: "content" as const,
      entityId: c.id,
      title: c.title,
      href: c.type === "quote" ? `/quotes/${c.slug}` : `/posts/${c.slug}`,
      chunkText: `${c.title}\n\n${c.summary ?? ""}\n\n${c.body.slice(0, 900)}`.trim(),
    })),
    ...foundMemos.map((m) => {
      const derived = deriveMemoTitleAndDescription(m.content)
      return {
        entityType: "memo" as const,
        entityId: m.id,
        title: derived.title,
        href: `/notes/${m.id}`,
        chunkText: m.content.slice(0, 900),
      }
    }),
  ]
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  // Use trusted Cloudflare header or direct socket address; never trust spoofable leftmost X-Forwarded-For
  const ip = request.headers.get("cf-connecting-ip")?.trim() || clientAddress || "unknown"

  if (!checkRateLimit(ip)) {
    return jsonError("Too many questions right now. Please try again in a few minutes.", {
      status: 429,
    })
  }

  let body: { question?: unknown }
  try {
    body = (await request.json()) as { question?: unknown }
  } catch {
    return jsonError("Invalid JSON body.", { status: 400 })
  }

  const question = typeof body.question === "string" ? body.question.trim() : ""
  if (question.length < 3 || question.length > 500) {
    return jsonError("Question must be between 3 and 500 characters.", { status: 400 })
  }

  let retrievalMode: "semantic" | "keyword" = "semantic"
  let chunks: Array<{
    entityType: KnowledgeEntityType
    entityId: string
    title: string
    href: string
    chunkText: string
  }> = await searchSemanticChunks(question, { limit: 6, minScore: 0.22 }).catch(() => [])

  if (chunks.length === 0) {
    retrievalMode = "keyword"
    chunks = await fallbackKeywordRetrieval(question)
  }

  if (chunks.length === 0) {
    return new Response(
      JSON.stringify({
        ok: true,
        answer:
          "I couldn't find any published articles or public notes on anh.pw that cover this topic yet.",
        citations: [],
        retrievalMode,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": CACHE_NO_STORE },
      },
    )
  }

  const citations: AskCitation[] = []
  const keyToIndex = new Map<string, number>()
  const contextBlocks: string[] = []

  for (const chunk of chunks) {
    const key = `${chunk.entityType}:${chunk.entityId}`
    let idx = keyToIndex.get(key)
    if (!idx) {
      idx = citations.length + 1
      keyToIndex.set(key, idx)
      citations.push({
        index: idx,
        entityType: chunk.entityType,
        entityId: chunk.entityId,
        title: chunk.title,
        href: chunk.href,
        snippet: chunk.chunkText.replace(/\s+/g, " ").slice(0, 180),
      })
    }
    contextBlocks.push(
      `[${idx}] (${chunk.entityType === "memo" ? "Public Note" : "Article"}) ${chunk.title}\n${chunk.chunkText}`,
    )
  }

  const systemPrompt = [
    "You are the knowledge assistant for anh.pw, Brian Cao's personal website and digital garden.",
    "Answer the visitor's question using ONLY the provided published articles and public notes.",
    "Cite sources inline using square brackets like [1] or [2] matching the numbered sources.",
    "Keep the answer concise, clear, and well-structured. Match the language of the visitor's question.",
    "If the provided sources do not contain enough information to answer, say so clearly and never fabricate facts.",
  ].join("\n")

  const userPrompt = [`Question: ${question}`, "", "Sources:", ...contextBlocks].join("\n\n")

  try {
    const answer = await callAiChat({
      systemPrompt,
      userPrompt,
      temperature: 0.2,
    })

    return new Response(
      JSON.stringify({
        ok: true,
        answer: answer.trim(),
        citations,
        retrievalMode,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": CACHE_NO_STORE },
      },
    )
  } catch (err) {
    console.error("[POST /api/ai/ask] failed:", err)
    return jsonError("Failed to generate an answer right now. Please try again later.", {
      status: 500,
    })
  }
}
