import { defineConfig } from "drizzle-kit"

export default defineConfig({
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://anh_pw:anh_pw_dev@localhost:5432/anh_pw",
  },
  dialect: "postgresql",
  out: "./migrations",
  schema: "./src/schema.ts",
})
