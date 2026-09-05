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
  "published",
  "unlisted",
  "protected",
  "public",
])

export const commentStatus = pgEnum("comment_status", ["pending", "approved", "spam"])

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
    externalUrl: text("external_url"),
    /** Optional cover image (all content types). Separate from gallery content_media. */
    coverMediaAssetId: uuid("cover_media_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    status: contentStatus("status").notNull().default("draft"),
    /** Optional password hash for protected posts (Argon2id) */
    passwordHash: text("password_hash"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** JSONB: { x: boolean, facebook: boolean, zalo: boolean, linkedin: boolean } */
    posseChannels: jsonb("posse_channels").$type<{
      x?: boolean
      facebook?: boolean
      zalo?: boolean
      linkedin?: boolean
    }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("content_items_type_status_published_idx").on(t.type, t.status, t.publishedAt),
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

// ─── Relations ────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, () => ({}))

export const contentItemsRelations = relations(contentItems, ({ many, one }) => ({
  contentTags: many(contentTags),
  contentMedia: many(contentMedia),
  comments: many(comments),
  slugAliases: many(slugAliases),
  coverMediaAsset: one(mediaAssets, {
    fields: [contentItems.coverMediaAssetId],
    references: [mediaAssets.id],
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
