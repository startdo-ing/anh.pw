CREATE TABLE IF NOT EXISTS "media_tags" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL UNIQUE,
  "slug" text NOT NULL UNIQUE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "media_tag_assignments" (
  "media_asset_id" uuid NOT NULL,
  "tag_id" uuid NOT NULL,
  CONSTRAINT "media_tag_assignments_media_asset_id_tag_id_pk" PRIMARY KEY("media_asset_id","tag_id")
);

ALTER TABLE "media_tag_assignments" ADD CONSTRAINT "media_tag_assignments_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "media_tag_assignments" ADD CONSTRAINT "media_tag_assignments_tag_id_media_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."media_tags"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX IF NOT EXISTS "media_tag_assignments_tag_id_idx" ON "media_tag_assignments" USING btree ("tag_id");
