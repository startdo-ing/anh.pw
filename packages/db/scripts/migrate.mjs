import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import postgres from "postgres"

const databaseUrl = process.env.DATABASE_URL?.trim()
if (!databaseUrl) {
  console.error("DATABASE_URL is required to run database migrations.")
  process.exit(1)
}

const migrationsDir = new URL("../migrations/", import.meta.url)
const sql = postgres(databaseUrl, { max: 1 })

try {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamp with time zone NOT NULL DEFAULT now()
    )
  `

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort((left, right) => left.localeCompare(right))

  for (const file of files) {
    const [applied] = await sql`SELECT id FROM schema_migrations WHERE id = ${file} LIMIT 1`
    if (applied) {
      console.log(`Skipping ${file}`)
      continue
    }

    const migrationSql = await readFile(path.join(migrationsDir.pathname, file), "utf8")
    await sql.begin(async (transaction) => {
      await transaction.unsafe(migrationSql)
      await transaction`INSERT INTO schema_migrations (id) VALUES (${file})`
    })
    console.log(`Applied ${file}`)
  }
} finally {
  await sql.end()
}
