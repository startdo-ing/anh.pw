ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "primary_language" text NOT NULL DEFAULT 'vi';
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "allowed_languages" jsonb NOT NULL DEFAULT '["vi", "en", "zh"]'::jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_translations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_item_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"body" text DEFAULT '' NOT NULL,
	"seo_title" text,
	"seo_description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_translations_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "content_translations_item_locale_idx" ON "content_translations" USING btree ("content_item_id","locale");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_translations_content_item_idx" ON "content_translations" USING btree ("content_item_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_translations_locale_idx" ON "content_translations" USING btree ("locale");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_prompts" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"prompt" text NOT NULL,
	"default_prompt" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "ai_prompts" ("key", "name", "description", "prompt", "default_prompt")
VALUES 
(
  'article_writing',
  'AI Article Writing',
  'System prompt used for drafting new articles and generating title, summary, and content in Markdown.',
  'You are an expert personal blog writer and tech journalist. Your task is to write high-quality, engaging, and clear blog posts or articles based on the user''s topic and requirements. Always structure output with clean Markdown, thoughtful headings, and concise paragraphs. Respond with valid JSON matching the requested schema containing title, summary, body (Markdown), and recommended tags.',
  'You are an expert personal blog writer and tech journalist. Your task is to write high-quality, engaging, and clear blog posts or articles based on the user''s topic and requirements. Always structure output with clean Markdown, thoughtful headings, and concise paragraphs. Respond with valid JSON matching the requested schema containing title, summary, body (Markdown), and recommended tags.'
),
(
  'article_translation',
  'AI Article Translation',
  'System prompt used for translating articles to target languages while preserving Markdown formatting and nuance.',
  'You are a professional multilingual translator and localization specialist. Your task is to translate articles accurately into the target language. Maintain the original tone, personality, technical accuracy, code snippets, and Markdown formatting exactly. Return valid JSON with title, summary, body, seoTitle, and seoDescription in the target language.',
  'You are a professional multilingual translator and localization specialist. Your task is to translate articles accurately into the target language. Maintain the original tone, personality, technical accuracy, code snippets, and Markdown formatting exactly. Return valid JSON with title, summary, body, seoTitle, and seoDescription in the target language.'
)
ON CONFLICT ("key") DO NOTHING;
