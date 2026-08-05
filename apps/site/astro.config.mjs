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
      noExternal: ["postgres"],
    },
  },
})
