<!--
  Assistant view of /notes (`?view=assistant`). Owned by workstream A.

  This file is the whole extension point: replace the placeholder below with the
  real view. It receives exactly `NotesModuleProps` (lib/notes/modules.ts):
  keep filters, search and selection in `params` via `onParamsChange` so they
  live in the address. It is rendered in a column flex container as tall as the
  content area that scrolls vertically; give the root `flex: 1; min-height: 0`
  to manage scrolling yourself. Copy goes in lib/i18n/modules/.
-->
<script lang="ts">
  import type { NotesModuleProps } from "../../lib/notes/modules"
  import ModulePlaceholder from "./ModulePlaceholder.svelte"

  const { messages }: NotesModuleProps = $props()
</script>

<ModulePlaceholder view="assistant" {messages} />
