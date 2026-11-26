import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { db } from "../packages/db/src/client"
import { memos } from "../packages/db/src/schema"

function extractTags(content: string, existingTags: string[] = []): string[] {
  const tagsSet = new Set<string>()
  for (const t of existingTags) {
    if (t) tagsSet.add(t.replace(/^#/, "").trim())
  }
  const matches = content.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)
  for (const match of matches) {
    if (match[1]) {
      tagsSet.add(match[1].trim())
    }
  }
  return Array.from(tagsSet).filter(Boolean)
}

function normalizeSpace(space: unknown): string | null {
  if (!space) return null
  if (typeof space === "string") {
    return space.replace(/^spaces\//, "").trim()
  }
  if (typeof space === "object" && space !== null && "uid" in space) {
    return String((space as { uid: string }).uid).trim()
  }
  return null
}

async function main() {
  const backupPath = resolve(__dirname, "memos-backup.json")
  console.log(`📖 Reading backup from ${backupPath}...`)
  const raw = readFileSync(backupPath, "utf-8")
  const data = JSON.parse(raw)
  const items = data.memos || []

  console.log(`Found ${items.length} memos to import.`)

  let importedCount = 0

  for (const m of items) {
    const content = m.content || ""
    const visibility = (m.visibility?.toLowerCase() || "private") as
      | "private"
      | "protected"
      | "public"
    const isPinned = Boolean(m.pinned)
    const isArchived = m.state === "ARCHIVED"
    const space = normalizeSpace(m.space)
    const tags = extractTags(content, m.tags || [])

    const createdAt = m.createTime ? new Date(m.createTime) : new Date()
    const updatedAt = m.updateTime ? new Date(m.updateTime) : createdAt

    const metadata: Record<string, unknown> = {
      tags,
      originalName: m.name,
    }
    if (m.attachments && m.attachments.length > 0) {
      metadata.attachments = m.attachments
    }

    await db.insert(memos).values({
      content,
      visibility,
      isPinned,
      isArchived,
      space,
      metadata,
      createdAt,
      updatedAt,
    })

    importedCount++
  }

  console.log(`✅ Successfully imported ${importedCount} memos into the database!`)
  process.exit(0)
}

main().catch((err) => {
  console.error("❌ Migration failed:", err)
  process.exit(1)
})
