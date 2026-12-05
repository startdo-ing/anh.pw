-- Remember which note space an asset belongs to, so assets stay hidden/manageable
-- within their (possibly locked) space after the owning note is deleted.
ALTER TABLE "media_assets" ADD COLUMN IF NOT EXISTS "space" text;

CREATE INDEX IF NOT EXISTS "media_assets_space_idx" ON "media_assets" ("space");

-- Backfill from existing notes that reference the asset.
UPDATE "media_assets" AS a
SET "space" = m."space"
FROM "memos" AS m
WHERE m."space" IS NOT NULL
  AND a."space" IS NULL
  AND (
    (a."cdn_url" <> '' AND position(a."cdn_url" in m."content") > 0)
    OR m."content" LIKE '%/media/' || a."id"::text || '%'
    OR (a."cdn_url" <> '' AND position(a."cdn_url" in m."metadata"::text) > 0)
    OR m."metadata"::text LIKE '%/media/' || a."id"::text || '%'
  );
