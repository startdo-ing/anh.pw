CREATE TYPE "public"."comment_status" AS ENUM('pending', 'approved', 'spam');
CREATE TYPE "public"."content_status" AS ENUM('draft', 'published');
CREATE TYPE "public"."content_type" AS ENUM('post', 'article', 'image', 'link', 'code', 'video');
CREATE TYPE "public"."user_role" AS ENUM('admin');

CREATE TABLE "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "keycloak_sub" text NOT NULL,
  "email" text NOT NULL,
  "display_name" text,
  "role" "user_role" DEFAULT 'admin' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "users_keycloak_sub_unique" UNIQUE("keycloak_sub"),
  CONSTRAINT "users_email_unique" UNIQUE("email")
);

CREATE TABLE "content_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "type" "content_type" NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "summary" text,
  "body" text DEFAULT '' NOT NULL,
  "external_url" text,
  "status" "content_status" DEFAULT 'draft' NOT NULL,
  "published_at" timestamp with time zone,
  "canvas_offset_x" real DEFAULT 0 NOT NULL,
  "canvas_offset_y" real DEFAULT 0 NOT NULL,
  "layout_x" real,
  "layout_y" real,
  "posse_channels" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "content_items_slug_unique" UNIQUE("slug")
);

CREATE TABLE "tags" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tags_name_unique" UNIQUE("name"),
  CONSTRAINT "tags_slug_unique" UNIQUE("slug")
);

CREATE TABLE "content_tags" (
  "content_item_id" uuid NOT NULL,
  "tag_id" uuid NOT NULL,
  CONSTRAINT "content_tags_content_item_id_tag_id_pk" PRIMARY KEY("content_item_id","tag_id")
);

CREATE TABLE "media_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "filename" text NOT NULL,
  "mime" text NOT NULL,
  "size" integer NOT NULL,
  "storage_path" text NOT NULL,
  "cdn_url" text NOT NULL,
  "width" integer,
  "height" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "content_media" (
  "content_item_id" uuid NOT NULL,
  "media_asset_id" uuid NOT NULL,
  "display_order" smallint DEFAULT 0 NOT NULL,
  CONSTRAINT "content_media_content_item_id_media_asset_id_pk" PRIMARY KEY("content_item_id","media_asset_id")
);

CREATE TABLE "commentors" (
  "keycloak_sub" text PRIMARY KEY NOT NULL,
  "display_name" text NOT NULL,
  "avatar_url" text,
  "approved_count" integer DEFAULT 0 NOT NULL,
  "is_trusted" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "comments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "content_item_id" uuid NOT NULL,
  "commentor_sub" text NOT NULL,
  "body" text NOT NULL,
  "status" "comment_status" DEFAULT 'pending' NOT NULL,
  "auto_approved" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "content_tags" ADD CONSTRAINT "content_tags_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "content_tags" ADD CONSTRAINT "content_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "content_media" ADD CONSTRAINT "content_media_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "content_media" ADD CONSTRAINT "content_media_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "comments" ADD CONSTRAINT "comments_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "comments" ADD CONSTRAINT "comments_commentor_sub_commentors_keycloak_sub_fk" FOREIGN KEY ("commentor_sub") REFERENCES "public"."commentors"("keycloak_sub") ON DELETE cascade ON UPDATE no action;

CREATE INDEX "users_email_idx" ON "users" USING btree ("email");
CREATE INDEX "users_keycloak_sub_idx" ON "users" USING btree ("keycloak_sub");
CREATE INDEX "content_items_type_status_published_idx" ON "content_items" USING btree ("type","status","published_at");
CREATE INDEX "content_items_slug_idx" ON "content_items" USING btree ("slug");
CREATE INDEX "content_items_published_at_idx" ON "content_items" USING btree ("published_at");
CREATE INDEX "comments_content_item_status_idx" ON "comments" USING btree ("content_item_id","status");
CREATE INDEX "comments_status_created_idx" ON "comments" USING btree ("status","created_at");
