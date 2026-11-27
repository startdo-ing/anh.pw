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
      console.error(
        "If schema_migrations already lists 0001_initial.sql from an older schema, reset the public schema then re-run migrate.",
      )
      process.exit(1)
    }
  }
  console.log("DB schema check OK:", [...have].sort().join(", "))
} finally {
  await sql.end()
}
