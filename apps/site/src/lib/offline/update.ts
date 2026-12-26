/** The page side of service worker updates. */

/** The built file of the app on this page, e.g. `/_astro/NotesApp.D5uQxESe.js`. */
function appScript(): string {
  const island = document.querySelector('astro-island[component-url*="NotesApp"]')
  return island?.getAttribute("component-url") ?? ""
}

function ask(worker: ServiceWorker, message: unknown): Promise<unknown> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = (event) => resolve(event.data)
    setTimeout(() => resolve(undefined), 1_000)
    worker.postMessage(message, [port2])
  })
}

/**
 * After a deploy the page already comes from the new server while the old worker
 * still runs. The waiting worker then belongs to this very page: let it take
 * over quietly instead of offering an update that would change nothing.
 */
export async function adoptMatchingWorker(worker: ServiceWorker): Promise<boolean> {
  const script = appScript()
  if (!script || (await ask(worker, { type: "MATCHES_BUILD", script })) !== true) return false
  worker.postMessage({ type: "SKIP_WAITING" })
  return true
}

/** Lets the worker refresh its cached page and drop files of builds nobody uses any more. */
export function notifyWorkerReady() {
  if (!("serviceWorker" in navigator)) return
  const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 1_500))
  idle(() => {
    void navigator.serviceWorker.ready.then((registration) =>
      registration.active?.postMessage({ type: "NOTES_READY" }),
    )
  })
}

/** True while something typed in the open view would be lost by a reload. */
export function hasTypedText(root: HTMLElement | null): boolean {
  if (!root) return false
  const fields = root.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>(
    "textarea, input[type='text'], input:not([type])",
  )
  return [...fields].some((field) => field.value !== field.defaultValue && field.value.trim())
}
