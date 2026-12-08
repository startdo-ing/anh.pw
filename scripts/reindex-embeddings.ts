/**
 * Backfill / reindex semantic embeddings for all published articles and public notes.
 * Usage: bun ./scripts/reindex-embeddings.ts
 */
import { reindexAllPublicKnowledge } from "../apps/site/src/lib/models/knowledgeEmbeddings"

async function main() {
  console.log("[reindex-embeddings] Starting full public knowledge reindex...")
  const startedAt = Date.now()
  const result = await reindexAllPublicKnowledge()
  const elapsedMs = Date.now() - startedAt
  console.log(
    `[reindex-embeddings] Done in ${elapsedMs}ms — contents: ${result.indexedContents}, public notes: ${result.indexedMemos}, chunks: ${result.totalChunks}`,
  )
  process.exit(0)
}

main().catch((err) => {
  console.error("[reindex-embeddings] Failed:", err)
  process.exit(1)
})
