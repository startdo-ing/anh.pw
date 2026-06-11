import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js"
import postgres from "postgres"

import * as schema from "./schema.js"

export type AnhPwDatabase = PostgresJsDatabase<typeof schema>

export interface DatabaseHandle {
  db: AnhPwDatabase
  sql: postgres.Sql
  close(): Promise<void>
}

let singleton: DatabaseHandle | null = null

export function createDatabase(databaseUrl?: string): DatabaseHandle {
  const url = databaseUrl ?? process.env.DATABASE_URL?.trim()
  if (!url) {
    throw new Error("DATABASE_URL is required to create the database client.")
  }

  const sql = postgres(url, { max: 10 })
  const db = drizzle(sql, { schema })

  return {
    close: () => sql.end(),
    db,
    sql,
  }
}

export function getDatabase(): DatabaseHandle {
  if (!singleton) {
    singleton = createDatabase()
  }
  return singleton
}
