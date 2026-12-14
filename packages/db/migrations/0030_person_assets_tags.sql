ALTER TABLE "person_assets"
  ADD COLUMN IF NOT EXISTS "tags" jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE "person_assets"
SET "tags" = CASE "category"
  WHEN 'photo' THEN '["Photo"]'::jsonb
  WHEN 'document' THEN '["Document"]'::jsonb
  WHEN 'id_card' THEN '["ID / Card"]'::jsonb
  WHEN 'contract' THEN '["Contract"]'::jsonb
  WHEN 'other' THEN '["Other"]'::jsonb
  ELSE jsonb_build_array("category")
END
WHERE jsonb_array_length("tags") = 0
  AND "category" IS NOT NULL
  AND "category" <> '';
