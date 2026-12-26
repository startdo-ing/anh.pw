/** Bundled into `dist/client/sw.js`; `__NOTES_BUILD__` is filled in by the build script. */
import type { BuildManifest } from "./cachePolicy"
import { createNotesWorker } from "./worker"

declare const __NOTES_BUILD__: BuildManifest

const scope = globalThis as unknown as Parameters<typeof createNotesWorker>[0] & {
  notesOffline?: ReturnType<typeof createNotesWorker>
}
scope.notesOffline = createNotesWorker(scope, __NOTES_BUILD__)
