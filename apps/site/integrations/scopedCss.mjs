import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const SCOPED_STYLE = /[?&]svelte&type=style\b/
const HASH = /svelte-[a-z0-9]{5,8}\b/g

/**
 * Keeps every Svelte component's scoped CSS in the build, and fails the build
 * if a stylesheet still goes missing.
 *
 * Vite drops a scoped stylesheet when its component is tree-shaken out of a
 * chunk (`cssScopeTo`). The server build can prove that markup behind a
 * browser-only value never renders (`{#if width > 0}` under `bind:clientWidth`),
 * so it drops that component's CSS. Astro then deletes the client copy as a
 * duplicate of the server one, and its restore step does not work with
 * rolldown (astro 7.1.6, vite 8.2): the page ships markup with no styles.
 * Development is not affected, only `astro build`, which is why the check
 * below runs on the finished build.
 */
export default function scopedCss() {
  /** Scope hashes of the stylesheets the client build compiled. */
  const compiled = new Set()
  let clientDir = ""
  let serverDir = ""

  const keepOnServer = {
    name: "anh-pw:keep-scoped-css-on-server",
    apply: "build",
    applyToEnvironment: (environment) => environment.name !== "client",
    transform: {
      filter: { id: SCOPED_STYLE },
      handler(code, id) {
        const vite = this.getModuleInfo(id)?.meta?.vite
        if (!vite?.cssScopeTo) return null
        return { code, map: null, meta: { vite: { ...vite, cssScopeTo: undefined } } }
      },
    },
  }

  const recordCompiled = {
    name: "anh-pw:record-scoped-css",
    apply: "build",
    enforce: "pre",
    applyToEnvironment: (environment) => environment.name === "client",
    transform: {
      filter: { id: SCOPED_STYLE },
      handler(code) {
        for (const hash of code.match(HASH) ?? []) compiled.add(hash)
        return null
      },
    },
  }

  return {
    name: "anh-pw:scoped-css",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({ vite: { plugins: [keepOnServer, recordCompiled] } })
      },
      "astro:config:done": ({ config }) => {
        clientDir = fileURLToPath(config.build.client)
        serverDir = fileURLToPath(config.build.server)
      },
      "astro:build:done": ({ logger }) => {
        const missing = findUnstyledComponents({ compiled, clientDir, serverDir })
        if (missing.length > 0) {
          throw new Error(
            `Scoped CSS is missing from the build for ${missing.length} component(s): ${missing.join(", ")}. ` +
              "The markup ships but its styles do not. See integrations/scopedCss.mjs.",
          )
        }
        logger.info(`scoped CSS present for all ${compiled.size} compiled stylesheets`)
      },
    },
  }
}

function readAll(dir, extensions) {
  let text = ""
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) {
      text += `${readFileSync(join(entry.parentPath, entry.name), "utf8")}\n`
    }
  }
  return text
}

/**
 * Hashes whose component reached the browser bundle but whose rules are in no
 * stylesheet: neither a client CSS file nor CSS inlined into a server chunk.
 */
export function findUnstyledComponents({ compiled, clientDir, serverDir }) {
  if (compiled.size === 0) return []
  const shippedJs = new Set(readAll(clientDir, [".js"]).match(HASH) ?? [])
  const css = `${readAll(clientDir, [".css"])}\n${readAll(serverDir, [".mjs", ".js", ".css"])}`
  // A rule always writes the hash as a class selector; markup writes it inside a class attribute.
  return [...compiled].filter((hash) => shippedJs.has(hash) && !css.includes(`.${hash}`)).sort()
}
