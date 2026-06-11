#!/usr/bin/env bun

/**
 * Dev seed data — 3 posts, 5 quotes, 5 links with tags.
 * Requires DATABASE_URL and applied migrations.
 */

import { eq } from "drizzle-orm"
import { getDatabase } from "../packages/db/src/client.ts"
import { contentItems, contentTags, tags } from "../packages/db/src/schema.ts"

const { db, close } = getDatabase()

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

async function ensureTag(name) {
  const slug = slugify(name)
  const existing = await db.query.tags.findFirst({ where: eq(tags.slug, slug) })
  if (existing) return existing.id
  const [row] = await db.insert(tags).values({ name, slug }).returning()
  return row.id
}

async function seedItem(item, tagNames) {
  const existing = await db.query.contentItems.findFirst({
    where: eq(contentItems.slug, item.slug),
  })
  if (existing) {
    console.log(`Skip ${item.slug} (exists)`)
    return
  }

  const now = new Date()
  const [row] = await db
    .insert(contentItems)
    .values({ ...item, publishedAt: now, createdAt: now, updatedAt: now })
    .returning()

  for (const tagName of tagNames) {
    const tagId = await ensureTag(tagName)
    await db.insert(contentTags).values({ contentItemId: row.id, tagId })
  }
  console.log(`Seeded ${item.slug}`)
}

const posts = [
  {
    type: "post",
    slug: "hello-world",
    title: "Hello, world",
    summary: "First post on anh.pw",
    body: "Welcome to my personal site.\n\nThis is **markdown** content.",
    status: "published",
    layoutX: 0,
    layoutY: 0,
  },
  {
    type: "post",
    slug: "building-in-public",
    title: "Building in public",
    summary: "Notes on shipping a spatial blog",
    body: "Phase 1 is foundation. Phase 2 is the canvas.",
    status: "published",
    layoutX: 328,
    layoutY: 0,
  },
  {
    type: "post",
    slug: "on-calm-design",
    title: "On calm design",
    summary: "Notion Beige and whitespace",
    body: "Warm neutrals, one accent, no gradients.",
    status: "published",
    layoutX: 656,
    layoutY: 0,
  },
]

const quotes = [
  { slug: "simplicity", title: "Simplicity", body: "> Simplicity is the ultimate sophistication." },
  { slug: "ship-it", title: "Ship it", body: "> Done is better than perfect." },
  {
    slug: "focus",
    title: "Focus",
    body: "> The main thing is to keep the main thing the main thing.",
  },
  { slug: "craft", title: "Craft", body: "> Details matter." },
  { slug: "space", title: "Space", body: "> Negative space is not empty." },
]

const links = [
  {
    slug: "astro",
    title: "Astro",
    summary: "The web framework for content-driven websites",
    externalUrl: "https://astro.build",
    body: "Server islands and SSR.",
  },
  {
    slug: "svelte",
    title: "Svelte",
    summary: "Cybernetically enhanced web apps",
    externalUrl: "https://svelte.dev",
    body: "",
  },
  {
    slug: "drizzle",
    title: "Drizzle ORM",
    summary: "TypeScript ORM",
    externalUrl: "https://orm.drizzle.team",
    body: "",
  },
  {
    slug: "designdotmd",
    title: "designdotmd",
    summary: "Design tokens in markdown",
    externalUrl: "https://designdotmd.com",
    body: "",
  },
  {
    slug: "bun",
    title: "Bun",
    summary: "Fast JavaScript runtime",
    externalUrl: "https://bun.sh",
    body: "",
  },
]

try {
  for (const post of posts) {
    await seedItem(post, ["meta", "start"])
  }

  const qy = 228
  for (const [i, quote] of quotes.entries()) {
    await seedItem(
      {
        type: "quote",
        slug: quote.slug,
        title: quote.title,
        summary: null,
        body: quote.body,
        status: "published",
        layoutX: (i % 4) * 328,
        layoutY: qy,
      },
      ["quotes"],
    )
  }

  const ly = 456
  for (const [i, link] of links.entries()) {
    await seedItem(
      {
        type: "link",
        slug: link.slug,
        title: link.title,
        summary: link.summary,
        body: link.body,
        externalUrl: link.externalUrl,
        status: "published",
        layoutX: (i % 4) * 328,
        layoutY: ly,
      },
      ["links"],
    )
  }

  console.log("Seed complete.")
} finally {
  await close()
}
