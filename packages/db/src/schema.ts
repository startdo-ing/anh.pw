import { relations } from "drizzle-orm"
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

// ─── Enums ────────────────────────────────────────────────────────────────────

export const userRole = pgEnum("user_role", ["admin"])

export const contentType = pgEnum("content_type", [
  "post",
  "article",
  "image",
  "link",
  "code",
  "video",
  "quote",
])

export const contentStatus = pgEnum("content_status", [
  "draft",
  "scheduled",
  "published",
  "unlisted",
  "protected",
  "public",
])

export const commentStatus = pgEnum("comment_status", ["pending", "approved", "spam"])

export const memoVisibility = pgEnum("memo_visibility", ["private", "protected", "public"])

export const memoMaturity = pgEnum("memo_maturity", ["seedling", "budding", "evergreen"])

export const knowledgeEntityType = pgEnum("knowledge_entity_type", ["content", "memo"])

export const shelfKind = pgEnum("shelf_kind", ["book", "paper", "video", "podcast", "course"])

export const shelfStatus = pgEnum("shelf_status", ["consuming", "finished", "queued", "dropped"])

// ─── Users (admin only — Keycloak-backed) ─────────────────────────────────────

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    keycloakSub: text("keycloak_sub").notNull().unique(),
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    role: userRole("role").notNull().default("admin"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("users_email_idx").on(t.email), index("users_keycloak_sub_idx").on(t.keycloakSub)],
)

// ─── Content Items ─────────────────────────────────────────────────────────────

export const contentItems = pgTable(
  "content_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: contentType("type").notNull(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary"),
    body: text("body").notNull().default(""),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    externalUrl: text("external_url"),
    /** Optional cover image (all content types). Separate from gallery content_media. */
    coverMediaAssetId: uuid("cover_media_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    status: contentStatus("status").notNull().default("draft"),
    /** Optional password hash for protected posts (Argon2id) */
    passwordHash: text("password_hash"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** Target publish timestamp when status === "scheduled" */
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    /** JSONB: { x: boolean, facebook: boolean, zalo: boolean, linkedin: boolean } */
    posseChannels: jsonb("posse_channels").$type<{
      x?: boolean
      facebook?: boolean
      zalo?: boolean
      linkedin?: boolean
    }>(),
    /** Primary language of the content (default: 'vi') */
    primaryLanguage: text("primary_language").notNull().default("vi"),
    /** Permitted display languages, e.g. ['vi', 'en', 'zh'] */
    allowedLanguages: jsonb("allowed_languages")
      .$type<string[]>()
      .notNull()
      .default(["vi", "en", "zh"]),
    /** Fallback language mapping for missing translations: { zh: 'en', ... } */
    languageFallbacks: jsonb("language_fallbacks")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("content_items_type_status_published_idx").on(t.type, t.status, t.publishedAt),
    index("content_items_status_scheduled_idx").on(t.status, t.scheduledAt),
    index("content_items_slug_idx").on(t.slug),
    index("content_items_published_at_idx").on(t.publishedAt),
    index("content_items_cover_media_asset_idx").on(t.coverMediaAssetId),
  ],
)

// ─── Slug Aliases (old slugs → content item, 301 redirect) ───────────────────

export const slugAliases = pgTable(
  "slug_aliases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    contentItemId: uuid("content_item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("slug_aliases_slug_idx").on(t.slug),
    index("slug_aliases_content_item_idx").on(t.contentItemId),
  ],
)

// ─── Reserved Paths (slugs that cannot be used for content) ──────────────────

export const reservedPaths = pgTable("reserved_paths", {
  id: uuid("id").primaryKey().defaultRandom(),
  path: text("path").notNull().unique(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

// ─── Site Pages (about / legal / affiliate — per-locale Markdown) ─────────────

export const sitePages = pgTable(
  "site_pages",
  {
    pageKey: text("page_key").notNull(),
    locale: text("locale").notNull(),
    eyebrow: text("eyebrow"),
    title: text("title").notNull(),
    lede: text("lede"),
    body: text("body").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.pageKey, t.locale] }),
    index("site_pages_page_key_idx").on(t.pageKey),
  ],
)

// ─── Site Settings (key/value, e.g. Google Analytics) ─────────────────────────

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
})

// ─── Content Translations (Multilingual Article System) ──────────────────────

export const contentTranslations = pgTable(
  "content_translations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contentItemId: uuid("content_item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    body: text("body").notNull().default(""),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("content_translations_item_locale_idx").on(t.contentItemId, t.locale),
    index("content_translations_content_item_idx").on(t.contentItemId),
    index("content_translations_locale_idx").on(t.locale),
  ],
)

// ─── AI System Prompts ────────────────────────────────────────────────────────

export const aiPrompts = pgTable("ai_prompts", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  prompt: text("prompt").notNull(),
  defaultPrompt: text("default_prompt").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
})

// ─── Tags ──────────────────────────────────────────────────────────────────────

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const contentTags = pgTable(
  "content_tags",
  {
    contentItemId: uuid("content_item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.contentItemId, t.tagId] })],
)

// ─── Media Assets ──────────────────────────────────────────────────────────────

export const mediaAssets = pgTable("media_assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  /** Path on CDN storage (relative to bucket root) */
  storagePath: text("storage_path").notNull(),
  /** Full public CDN URL */
  cdnUrl: text("cdn_url").notNull(),
  /** Thumbnail CDN URL when original is larger than ~300px on the long edge */
  thumbnailUrl: text("thumbnail_url"),
  width: integer("width"),
  height: integer("height"),
  /** Note space this asset belongs to; survives note deletion so locked-space assets stay hidden */
  space: text("space"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const mediaTags = pgTable("media_tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

export const mediaTagAssignments = pgTable(
  "media_tag_assignments",
  {
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => mediaTags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.mediaAssetId, t.tagId] })],
)

export const contentMedia = pgTable(
  "content_media",
  {
    contentItemId: uuid("content_item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    displayOrder: smallint("display_order").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.contentItemId, t.mediaAssetId] })],
)

// ─── Commentors (reader identity + trust) ─────────────────────────────────────

export const commentors = pgTable("commentors", {
  keycloakSub: text("keycloak_sub").primaryKey(),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url"),
  approvedCount: integer("approved_count").notNull().default(0),
  isTrusted: boolean("is_trusted").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

// ─── Comments ──────────────────────────────────────────────────────────────────

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contentItemId: uuid("content_item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    commentorSub: text("commentor_sub")
      .notNull()
      .references(() => commentors.keycloakSub, { onDelete: "cascade" }),
    body: text("body").notNull(),
    status: commentStatus("status").notNull().default("pending"),
    autoApproved: boolean("auto_approved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("comments_content_item_status_idx").on(t.contentItemId, t.status),
    index("comments_status_created_idx").on(t.status, t.createdAt),
  ],
)

// ─── Memos (Personal Fleeting Notes & Memos Subsystem) ─────────────────────────

export const memos = pgTable(
  "memos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    content: text("content").notNull().default(""),
    visibility: memoVisibility("visibility").notNull().default("private"),
    maturity: memoMaturity("maturity").notNull().default("seedling"),
    passwordHash: text("password_hash"),
    isPinned: boolean("is_pinned").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    space: text("space"),
    metadata: jsonb("metadata").$type<{
      tags?: string[]
      links?: Array<{
        url: string
        title?: string
        description?: string
        image?: string
        icon?: string
      }>
      attachments?: unknown[]
      originalName?: string
      task?: {
        enabled?: boolean
        status?: "todo" | "in_progress" | "done" | "cancelled"
        dueAt?: string | null
        dueHasTime?: boolean
        scheduledAt?: string | null
        priority?: "low" | "medium" | "high" | "urgent" | null
        completedAt?: string | null
      }
      geo?: {
        lat?: number
        lng?: number
        label?: string
        address?: string
        mapUrl?: string
        accuracyMeters?: number
      }
      custom?: Record<string, string | number | boolean | null>
      [key: string]: unknown
    }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("memos_created_at_idx").on(t.createdAt),
    index("memos_visibility_idx").on(t.visibility),
    index("memos_maturity_idx").on(t.maturity),
    index("memos_is_pinned_idx").on(t.isPinned),
    index("memos_is_archived_idx").on(t.isArchived),
    index("memos_space_idx").on(t.space),
    index("memos_deleted_at_idx").on(t.deletedAt),
  ],
)

// ─── Knowledge Links (Bi-directional Notes ↔ Articles Graph) ─────────────────

export const knowledgeLinks = pgTable(
  "knowledge_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceType: knowledgeEntityType("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    targetType: knowledgeEntityType("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    targetSnapshotTitle: text("target_snapshot_title").notNull().default(""),
    targetSnapshotDescription: text("target_snapshot_description").notNull().default(""),
    targetSlug: text("target_slug"),
    isTargetRemoved: boolean("is_target_removed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("knowledge_links_pair_idx").on(t.sourceType, t.sourceId, t.targetType, t.targetId),
    index("knowledge_links_source_idx").on(t.sourceType, t.sourceId),
    index("knowledge_links_target_idx").on(t.targetType, t.targetId),
  ],
)

// ─── Knowledge Embeddings (Unified Semantic Index: Public Content & Notes) ───

export const knowledgeEmbeddings = pgTable(
  "knowledge_embeddings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: knowledgeEntityType("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    locale: text("locale").notNull().default("default"),
    chunkIndex: integer("chunk_index").notNull().default(0),
    contentHash: text("content_hash").notNull(),
    title: text("title").notNull().default(""),
    href: text("href").notNull().default(""),
    chunkText: text("chunk_text").notNull(),
    embedding: jsonb("embedding").$type<number[]>().notNull(),
    dimensions: integer("dimensions").notNull(),
    model: text("model").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("knowledge_embeddings_chunk_idx").on(
      t.entityType,
      t.entityId,
      t.locale,
      t.chunkIndex,
    ),
    index("knowledge_embeddings_entity_idx").on(t.entityType, t.entityId),
    index("knowledge_embeddings_locale_idx").on(t.locale),
  ],
)

// ─── Personal OS: Shelf (Books / Papers / Videos / Podcasts / Courses) ───────

export const shelfItems = pgTable(
  "shelf_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: shelfKind("kind").notNull().default("book"),
    status: shelfStatus("status").notNull().default("consuming"),
    title: text("title").notNull(),
    creator: text("creator"),
    url: text("url"),
    coverUrl: text("cover_url"),
    rating: smallint("rating"),
    takeaway: text("takeaway").notNull().default(""),
    linkedRefs: jsonb("linked_refs")
      .$type<Array<{ type: "content" | "memo"; id: string }>>()
      .notNull()
      .default([]),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("shelf_items_status_idx").on(t.status),
    index("shelf_items_kind_idx").on(t.kind),
    index("shelf_items_updated_at_idx").on(t.updatedAt),
  ],
)

// ─── API Tokens (Agent / Automation Bearer Auth) ──────────────────────────────

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    scopes: jsonb("scopes").$type<string[]>().notNull().default(["*"]),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("api_tokens_token_hash_idx").on(t.tokenHash),
    index("api_tokens_revoked_at_idx").on(t.revokedAt),
    index("api_tokens_created_at_idx").on(t.createdAt),
  ],
)

// ─── Relations ────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  apiTokens: many(apiTokens),
}))

export const apiTokensRelations = relations(apiTokens, ({ one }) => ({
  createdBy: one(users, {
    fields: [apiTokens.createdByUserId],
    references: [users.id],
  }),
}))

export const contentItemsRelations = relations(contentItems, ({ many, one }) => ({
  contentTags: many(contentTags),
  contentMedia: many(contentMedia),
  comments: many(comments),
  slugAliases: many(slugAliases),
  translations: many(contentTranslations),
  coverMediaAsset: one(mediaAssets, {
    fields: [contentItems.coverMediaAssetId],
    references: [mediaAssets.id],
  }),
}))

export const contentTranslationsRelations = relations(contentTranslations, ({ one }) => ({
  contentItem: one(contentItems, {
    fields: [contentTranslations.contentItemId],
    references: [contentItems.id],
  }),
}))

export const slugAliasesRelations = relations(slugAliases, ({ one }) => ({
  contentItem: one(contentItems, {
    fields: [slugAliases.contentItemId],
    references: [contentItems.id],
  }),
}))

export const tagsRelations = relations(tags, ({ many }) => ({
  contentTags: many(contentTags),
}))

export const contentTagsRelations = relations(contentTags, ({ one }) => ({
  contentItem: one(contentItems, {
    fields: [contentTags.contentItemId],
    references: [contentItems.id],
  }),
  tag: one(tags, {
    fields: [contentTags.tagId],
    references: [tags.id],
  }),
}))

export const mediaAssetsRelations = relations(mediaAssets, ({ many }) => ({
  contentMedia: many(contentMedia),
  coverForContent: many(contentItems),
  tagAssignments: many(mediaTagAssignments),
}))

export const mediaTagsRelations = relations(mediaTags, ({ many }) => ({
  assignments: many(mediaTagAssignments),
}))

export const mediaTagAssignmentsRelations = relations(mediaTagAssignments, ({ one }) => ({
  mediaAsset: one(mediaAssets, {
    fields: [mediaTagAssignments.mediaAssetId],
    references: [mediaAssets.id],
  }),
  tag: one(mediaTags, {
    fields: [mediaTagAssignments.tagId],
    references: [mediaTags.id],
  }),
}))

export const contentMediaRelations = relations(contentMedia, ({ one }) => ({
  contentItem: one(contentItems, {
    fields: [contentMedia.contentItemId],
    references: [contentItems.id],
  }),
  mediaAsset: one(mediaAssets, {
    fields: [contentMedia.mediaAssetId],
    references: [mediaAssets.id],
  }),
}))

export const commentorsRelations = relations(commentors, ({ many }) => ({
  comments: many(comments),
}))

export const commentsRelations = relations(comments, ({ one }) => ({
  contentItem: one(contentItems, {
    fields: [comments.contentItemId],
    references: [contentItems.id],
  }),
  commentor: one(commentors, {
    fields: [comments.commentorSub],
    references: [commentors.keycloakSub],
  }),
}))
