import postgres from "postgres"

const databaseUrl = process.env.DATABASE_URL?.trim()
if (!databaseUrl) {
  console.error("DATABASE_URL is required to check the database schema.")
  process.exit(1)
}

const requiredTables = ["tags", "content_items", "users"]
const sql = postgres(databaseUrl, { max: 1 })

try {
  const rows = await sql`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename = ANY(${requiredTables})
  `
  const have = new Set(rows.map((row) => row.tablename))
  for (const table of requiredTables) {
    if (!have.has(table)) {
      console.error(`Missing required table: ${table}`)
      process.exit(1)
    }
  }

  const [counts] = await sql`
    SELECT
      (SELECT count(*)::int FROM content_items) AS content_items,
      (SELECT count(*)::int FROM users) AS users,
      COALESCE((SELECT count(*)::int FROM memos), 0) AS memos
  `
  console.log(
    `DB schema check OK: ${[...have].sort().join(", ")} (rows: content_items=${counts?.content_items ?? 0}, users=${counts?.users ?? 0}, memos=${counts?.memos ?? 0})`,
  )
} finally {
  await sql.end()
}
