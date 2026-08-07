CREATE TABLE "slug_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"content_item_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slug_aliases_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "reserved_paths" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"path" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserved_paths_path_unique" UNIQUE("path")
);
--> statement-breakpoint
ALTER TABLE "slug_aliases" ADD CONSTRAINT "slug_aliases_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "slug_aliases_slug_idx" ON "slug_aliases" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "slug_aliases_content_item_idx" ON "slug_aliases" USING btree ("content_item_id");--> statement-breakpoint
INSERT INTO "reserved_paths" ("path", "note") VALUES
	('about', 'Static page'),
	('api', 'API routes'),
	('auth', 'Authentication'),
	('daily', 'Daily archive'),
	('dash', 'Admin dashboard'),
	('health', 'Health check'),
	('links', 'Links section'),
	('media', 'Media CDN'),
	('quotes', 'Quotes section'),
	('setup', 'First-admin setup'),
	('tags', 'Tags page');
