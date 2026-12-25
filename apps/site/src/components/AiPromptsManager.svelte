<script lang="ts">
  import {
    AlertDialog,
    AlertDialogBackdrop,
    AlertDialogClose,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
    AlertDialogTrigger,
  } from "@ui-sdk/svelte/alert-dialog"
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import { onMount } from "svelte"
  import { toast } from "../lib/toast"

  interface AiPrompt {
    key: string
    name: string
    description: string | null
    prompt: string
    defaultPrompt: string
    updatedAt: string
  }

  interface AiConfigState {
    endpoint: string
    model: string
    hasApiKey: boolean
    maskedApiKey: string
  }

  let config = $state<AiConfigState>({
    endpoint: "",
    model: "",
    hasApiKey: false,
    maskedApiKey: "",
  })
  let configSaving = $state(false)
  let testingConnection = $state(false)

  let prompts = $state<AiPrompt[]>([])
  let loadingPrompts = $state(true)
  let activePromptKey = $state("article_writing")
  let savingPromptKey = $state<string | null>(null)
  let restoringPromptKey = $state<string | null>(null)

  onMount(async () => {
    await Promise.all([loadConfig(), loadPrompts()])
  })

  async function loadConfig() {
    try {
      const res = await fetch("/api/dash/ai/config")
      const data = await res.json()
      if (res.ok && data.ok) {
        config = data.config
      }
    } catch {
      toast.error("Failed to load AI configuration.")
    }
  }

  async function loadPrompts() {
    loadingPrompts = true
    try {
      const res = await fetch("/api/dash/prompts")
      const data = await res.json()
      if (res.ok && data.ok) {
        prompts = data.prompts
        if (prompts.length > 0 && !prompts.some((p) => p.key === activePromptKey)) {
          activePromptKey = prompts[0].key
        }
      }
    } catch {
      toast.error("Failed to load AI prompts.")
    } finally {
      loadingPrompts = false
    }
  }

  async function saveConfig() {
    configSaving = true
    try {
      const res = await fetch("/api/dash/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: config.endpoint,
          model: config.model,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to save AI configuration.")
      toast.success("AI configuration saved successfully.")
      await loadConfig()
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      configSaving = false
    }
  }

  async function testConnection() {
    testingConnection = true
    try {
      const res = await fetch("/api/dash/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          test: true,
          endpoint: config.endpoint,
          model: config.model,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.message || "Connection failed.")
      }
      toast.success(data.message || "Connected to AI Provider successfully!")
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      testingConnection = false
    }
  }

  async function savePrompt(promptItem: AiPrompt) {
    savingPromptKey = promptItem.key
    try {
      const res = await fetch("/api/dash/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          key: promptItem.key,
          prompt: promptItem.prompt,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to save prompt.")
      toast.success(`Saved prompt: ${promptItem.name}`)
    } catch (err: any) {
      toast.error(err?.message || String(err))
    } finally {
      savingPromptKey = null
    }
  }

  async function restorePrompt(key: string) {
    restoringPromptKey = key
    try {
      const res = await fetch("/api/dash/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restore",
          key,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to restore prompt.")
      const idx = prompts.findIndex((p) => p.key === key)
      if (idx !== -1) {
        prompts[idx] = data.prompt
      }
      toast.success("Restored default system prompt.")
    } catch (err: any) {
      toast.error(err?.message || String(err))
      throw err
    } finally {
      restoringPromptKey = null
    }
  }
</script>

<div class="prompts-manager">
  <!-- AI Provider Configuration -->
  <section class="prompts-card">
    <div class="card-header">
      <div>
        <h2 class="card-title">AI provider</h2>
        <p class="card-desc">
          Connect to any AI provider (Google Gemini, OpenAI, OpenRouter, Groq, DeepSeek, Ollama) using an endpoint and API key.
        </p>
      </div>
      <div class="row-actions">
        <button
          type="button"
          class="btn"
          data-variant="secondary"
          data-size="sm"
          disabled={testingConnection}
          onclick={testConnection}
        >
          {testingConnection ? "Testing…" : "Test connection"}
        </button>
        <button
          type="button"
          class="btn"
          data-variant="primary"
          data-size="sm"
          disabled={configSaving}
          onclick={saveConfig}
        >
          {configSaving ? "Saving…" : "Save AI settings"}
        </button>
      </div>
    </div>

    <div class="card-body">
      <div class="config-grid">
        <div class="form-row">
          <label for="ai-endpoint">AI API Base Endpoint *</label>
          <input
            id="ai-endpoint"
            type="url"
            bind:value={config.endpoint}
            placeholder="e.g. https://api.openai.com/v1 or https://generativelanguage.googleapis.com/v1beta/openai"
          />
          <small class="field-hint">
            Standard OpenAI-compatible chat endpoint. Compatible with Gemini, OpenAI, OpenRouter, Ollama, etc.
          </small>
        </div>

        <div class="form-row">
          <label for="ai-model">Model Name *</label>
          <input
            id="ai-model"
            type="text"
            bind:value={config.model}
            placeholder="e.g. gemini-2.0-flash, gpt-4o-mini, deepseek-chat"
          />
          <small class="field-hint">The model identifier passed to the chat completions API.</small>
        </div>

        <div class="form-row config-grid-full">
          <label for="ai-key">AI API Key (Server Environment)</label>
          <div class="api-key-row">
            <input
              id="ai-key"
              type="text"
              readonly
              disabled
              value={config.hasApiKey ? `Configured in ENV (${config.maskedApiKey})` : "Not set (Requires AI_API_KEY in server environment)"}
            />
            {#if config.hasApiKey}
              <span class="badge badge--public">Configured</span>
            {:else}
              <span class="badge badge--pending">Not set</span>
            {/if}
          </div>
          <small class="field-hint">
            API key is read securely from the server environment variable <code>AI_API_KEY</code> (or <code>OPENAI_API_KEY</code>) on the VPS. It is not stored in the database.
          </small>
        </div>
      </div>
    </div>
  </section>

  <!-- AI System Prompts -->
  <section class="prompts-card">
    <div class="card-header">
      <div>
        <h2 class="card-title">System prompts</h2>
        <p class="card-desc">
          Customize the system instructions used by AI for drafting articles and translating content into multiple languages.
        </p>
      </div>
    </div>

    <div class="card-body">
      {#if loadingPrompts}
        <p class="loading-text">Loading system prompts…</p>
      {:else}
        <Tabs bind:value={activePromptKey}>
          <TabsList class="prompt-tabs" aria-label="AI System Prompts">
            {#each prompts as p (p.key)}
              <TabsTab value={p.key} class="prompt-tab-btn">
                <span>{p.name}</span>
              </TabsTab>
            {/each}
          </TabsList>

          {#each prompts as p (p.key)}
            <TabsPanel value={p.key}>
              <div class="prompt-editor-area">
                <div class="prompt-meta-row">
                  <p class="prompt-desc-text">{p.description}</p>
                  <div class="row-actions">
                    <AlertDialog>
                      <AlertDialogTrigger
                        class="btn"
                        data-variant="ghost"
                        data-size="sm"
                        disabled={restoringPromptKey === p.key}
                      >
                        {restoringPromptKey === p.key ? "Restoring…" : "↺ Restore Default"}
                      </AlertDialogTrigger>
                      <AlertDialogBackdrop />
                      <AlertDialogContent>
                        <div data-slot="stack">
                          <AlertDialogTitle>Restore "{p.name}" to default?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This replaces your custom system prompt with the built-in default template.
                          </AlertDialogDescription>
                        </div>
                        <div data-slot="row">
                          <AlertDialogClose class="btn" data-variant="secondary" data-size="sm">
                            Cancel
                          </AlertDialogClose>
                          <AlertDialogClose
                            class="btn"
                            data-variant="danger"
                            data-size="sm"
                            value="confirm"
                            data-agent-confirm={`Restores "${p.name}" to its default system prompt template`}
                            action={() => restorePrompt(p.key)}
                          >
                            Confirm Restore
                          </AlertDialogClose>
                        </div>
                      </AlertDialogContent>
                    </AlertDialog>
                    <button
                      type="button"
                      class="btn"
                      data-variant="primary"
                      data-size="sm"
                      disabled={savingPromptKey === p.key}
                      onclick={() => savePrompt(p)}
                    >
                      {savingPromptKey === p.key ? "Saving…" : "Save prompt"}
                    </button>
                  </div>
                </div>

                <div class="form-row">
                  <label for={`prompt_${p.key}`}>System Prompt Content</label>
                  <textarea
                    id={`prompt_${p.key}`}
                    bind:value={p.prompt}
                    rows="10"
                    class="prompt-textarea"
                  ></textarea>
                </div>

                <details class="default-prompt-preview">
                  <summary>View default template prompt</summary>
                  <pre class="default-prompt-code">{p.defaultPrompt}</pre>
                </details>
              </div>
            </TabsPanel>
          {/each}
        </Tabs>
      {/if}
    </div>
  </section>
</div>

<style>
  .prompts-manager {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-lg);
    max-width: 960px;
  }

  .prompts-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05));
    overflow: hidden;
  }

  .card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--spacing-md);
    padding: var(--spacing-lg);
    border-bottom: 1px solid var(--color-border);
    flex-wrap: wrap;
  }

  .card-title {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
  }

  .card-desc {
    margin: 4px 0 0;
    font-size: 0.85rem;
    color: var(--color-secondary);
  }

  .card-body {
    padding: var(--spacing-lg);
  }

  .config-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--spacing-md);
  }

  .config-grid-full {
    grid-column: 1 / -1;
  }

  .api-key-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
  }

  .api-key-row input {
    flex: 1;
  }

  .field-hint {
    font-size: 0.75rem;
    color: var(--color-secondary);
    margin-top: 4px;
    display: block;
  }

  /* Selected tab = filled pill, heavier weight. No coloured edge bar. */
  :global(.prompt-tabs) {
    display: flex;
    gap: 2px;
    width: fit-content;
    max-width: 100%;
    padding: 3px;
    border-radius: var(--radius-lg);
    background: color-mix(in oklab, var(--color-secondary) 8%, transparent);
    margin-bottom: var(--spacing-md);
    overflow-x: auto;
    scrollbar-width: none;
  }

  :global(.prompt-tab-btn) {
    height: auto;
    padding: 8px 16px;
    font-size: 0.88rem;
    font-weight: 500;
    color: var(--color-secondary);
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    white-space: nowrap;
    cursor: pointer;
    transition:
      color 150ms ease,
      background-color 150ms ease;
  }

  :global(.prompt-tab-btn:hover) {
    color: var(--color-primary);
  }

  :global(.prompt-tab-btn[data-selected]) {
    color: var(--color-primary);
    font-weight: 650;
    background: var(--color-surface);
    box-shadow:
      0 0 0 1px var(--color-border),
      0 1px 2px color-mix(in srgb, #191918 8%, transparent);
  }

  .prompt-meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-md);
    margin-bottom: var(--spacing-sm);
    flex-wrap: wrap;
  }

  .prompt-desc-text {
    font-size: 0.85rem;
    color: var(--color-secondary);
    margin: 0;
  }

  .prompt-textarea {
    width: 100%;
    font-family: var(--font-mono, monospace);
    font-size: 0.85rem;
    line-height: 1.5;
    padding: var(--spacing-md);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg);
    color: var(--color-primary);
    resize: vertical;
  }

  .default-prompt-preview {
    margin-top: var(--spacing-md);
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .default-prompt-preview summary {
    cursor: pointer;
  }

  .default-prompt-code {
    margin-top: var(--spacing-xs);
    padding: var(--spacing-sm);
    background: var(--color-bg-subtle, rgba(0,0,0,0.03));
    border-radius: var(--radius-sm);
    white-space: pre-wrap;
    font-size: 0.78rem;
  }

  @media (max-width: 640px) {
    .config-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
