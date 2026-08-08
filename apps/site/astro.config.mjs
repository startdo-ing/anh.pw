import { setMaxListeners } from "node:events"
import node from "@astrojs/node"
import svelte from "@astrojs/svelte"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"

setMaxListeners(50)

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [svelte()],
  security: {
    checkOrigin: false,
  },
  vite: {
    plugins: [tailwindcss()],
    ssr: {
      // Deploy ships dist/ only (no node_modules). Bundle DB runtime deps so
      // drizzle-orm/postgres-js does not try to resolve `postgres` at runtime.
      noExternal: ["postgres", "drizzle-orm", "@anh-pw/db"],
    },
  },
})
