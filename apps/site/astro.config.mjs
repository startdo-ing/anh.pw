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
    optimizeDeps: {
      include: [
        "carta-md",
        "@cartamd/plugin-attachment",
        "@cartamd/plugin-code",
        "@cartamd/plugin-slash",
        "isomorphic-dompurify",
        "marked",
        "@startdoing/markdown-editor",
      ],
    },
    ssr: {
      // Deploy ships dist/ only (no node_modules). Bundle runtime deps that
      // SSR pages import so they resolve without a node_modules tree.
      noExternal: [
        "postgres",
        "drizzle-orm",
        "@anh-pw/db",
        "marked",
        /^shiki/,
        /^@shikijs\//,
        /^photoswipe/,
        /^@ui-sdk\//,
        /^zod/,
        "aws4fetch",
        "svelte-sonner",
        "carta-md",
        /^@cartamd\//,
        "bits-ui",
        "@startdoing/markdown-editor",
      ],
    },
  },
  server: {
    allowedHosts: ["anh.go"],
  },
})
