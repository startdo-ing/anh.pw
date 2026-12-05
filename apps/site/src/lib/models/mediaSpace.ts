import { db } from "@anh-pw/db"
import { mediaAssets } from "@anh-pw/db/schema"
import { eq } from "drizzle-orm"
import { deleteMediaAsset, isMediaAssetUsedElsewhere } from "../media/storage"
import { extractMemoAttachmentRefs } from "../notes/attachments"
import { bodyMentionsAsset } from "./mediaUsage"
import type { MemoMetadata } from "./memos"

interface MemoLike {
  id: string
  content: string
  space: string | null
  metadata: unknown
}

/** Media assets referenced by a memo (body, markdown embeds, metadata attachments). */
export async function findMemoAssets(memo: MemoLike) {
  const rows = await db.select().from(mediaAssets)
  const refs = extractMemoAttachmentRefs(memo.content, (memo.metadata || {}) as MemoMetadata)
  return rows.filter(
    (asset) =>
      bodyMentionsAsset(memo.content, asset.id, asset.cdnUrl) ||
      refs.some(
        (r) =>
          r.url === asset.cdnUrl ||
          r.url === asset.thumbnailUrl ||
          r.url.includes(`/media/${asset.id}`) ||
          (asset.storagePath && r.url.includes(asset.storagePath)),
      ),
  )
}

/** Stamp the memo's space onto its assets so they stay scoped to it once the memo is gone. */
export async function stampMemoAssetSpace(memo: MemoLike): Promise<void> {
  if (!memo.space) return
  const assets = await findMemoAssets(memo)
  for (const asset of assets) {
    if (asset.space === memo.space) continue
    await db.update(mediaAssets).set({ space: memo.space }).where(eq(mediaAssets.id, asset.id))
  }
}

/** Delete assets of a memo that nothing else references. Returns number deleted. */
export async function deleteMemoExclusiveAssets(memo: MemoLike): Promise<number> {
  const assets = await findMemoAssets(memo)
  let deleted = 0
  for (const asset of assets) {
    if (await isMediaAssetUsedElsewhere(asset.id, { excludeMemoId: memo.id })) continue
    if (await deleteMediaAsset(asset.id)) deleted++
  }
  return deleted
}
