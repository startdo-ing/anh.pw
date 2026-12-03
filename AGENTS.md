# AGENTS.md — Development Guidelines for anh.pw

## Framework & Tooling Standards

- **Runtime**: Bun
- **Framework**: Astro 7 (Node standalone adapter) + Svelte 5
- **Styling**: Tailwind CSS v4 + Vanilla CSS Custom Properties
- **Database & ORM**: PostgreSQL + Drizzle ORM
- **Linting & Checking**: Biome, TypeScript (`tsc`), Svelte Check (`svelte-check`)

## Svelte 5 Official Standards (svelte-core-bestpractices)

Always adhere to official Svelte 5 conventions:

1. **Reactivity & Runes**:
   - Use `$state` only for reactive variables. Use `$state.raw` for large data sets (e.g. lists, API payloads) to prevent proxy overhead.
   - `$derived(expression)` is strictly for expressions (`$derived(a + b)`).
   - `$derived.by(() => { ... })` MUST be used for multiline calculations, complex loops, or filter blocks.
   - **Never** call derived values as functions (`filteredMemos.length`, NOT `filteredMemos()`).
   - Treat props as mutable across renders: destructure with `$props()` and derive dependent values via `$derived`.
   - Avoid `$effect` for state synchronisation or updating local state.

2. **DOM Events & Bindings**:
   - Use standard HTML attributes (`onclick`, `onkeydown`, `onchange`, etc.).
   - Use `<svelte:window>` and `<svelte:document>` instead of manual `addEventListener` in `onMount`.

3. **Snippets & Markup**:
   - Use `{#snippet name(args)}...{/snippet}` and `{@render name(args)}`. Do not use legacy `<slot>`.

4. **Verification & Diagnostics**:
   - After editing any `.svelte` component, always run:
     ```bash
     bunx svelte-check --threshold error
     ```
   - Ensure 0 errors before presenting results.

## ui-sdk

Before using `ui-sdk`, follow the `ui-sdk` skill if it's installed, and read `apps/site/node_modules/@ui-sdk/svelte/docs/llms.txt` (`node_modules/@ui-sdk/svelte/docs/llms.txt` inside `apps/site`). To build a new component, also search `apps/site/node_modules/@ui-sdk/svelte/docs/core.md` by heading, and read `rendering.md` next to it.
