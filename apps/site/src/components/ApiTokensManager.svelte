<script lang="ts">
  import { onMount } from "svelte"
  import { AGENT_SCOPE_CATALOG, type AgentScope } from "../lib/auth/apiTokenScopes"
  import type { ApiTokenSummary } from "../lib/models/apiTokens"
  import { toast } from "../lib/toast"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"

  interface Props {
    initialTokens?: ApiTokenSummary[]
    initialEnvTokenConfigured?: boolean
    compact?: boolean
    siteOrigin?: string
  }

  const {
    initialTokens,
    initialEnvTokenConfigured = false,
    compact = false,
    siteOrigin = "",
  }: Props = $props()

  let fetchedTokens = $state.raw<ApiTokenSummary[] | null>(null)
  let fetchedEnvTokenConfigured = $state<boolean | null>(null)
  let fetchError = $state(false)
  let origin = $state("https://anh.pw")

  const tokens = $derived(fetchedTokens ?? initialTokens ?? [])
  const envTokenConfigured = $derived(fetchedEnvTokenConfigured ?? initialEnvTokenConfigured)
  const loading = $derived(fetchedTokens === null && initialTokens === undefined && !fetchError)

  let tokenName = $state("")
  let expiresPreset = $state<"never" | "30" | "90" | "365">("never")
  let scopeMode = $state<"full" | "custom">("full")
  let selectedScopes = $state<AgentScope[]>(["notes:read", "notes:write", "content:read", "content:write"])
  let creating = $state(false)
  let nameError = $state("")
  let nameInteracted = $state(false)

  let revealedToken = $state<{ name: string; plaintextToken: string; scopes: AgentScope[] } | null>(null)
  let copiedField = $state<string | null>(null)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  let liveAnnouncement = $state("")

  let activeConnectTab = $state<"curl" | "mcp" | "discovery">("curl")
  let mutatingTokenId = $state<string | null>(null)

  let confirmDialogEl: HTMLDialogElement | null = null
  let pendingConfirm = $state<{
    action: "revoke" | "delete"
    token: ApiTokenSummary
  } | null>(null)

  const idPrefix = $derived(compact ? "dash-home-tokens" : "dash-tokens")
  const granularScopes = $derived(AGENT_SCOPE_CATALOG.filter((s) => s.scope !== "*"))
  const activeTokensCount = $derived(tokens.filter((t) => t.status === "active").length)
  const visibleTokens = $derived(compact ? tokens.slice(0, 6) : tokens)

  const sampleTokenPlaceholder = $derived(revealedToken?.plaintextToken ?? "anh_YOUR_API_TOKEN")
  const curlSnippet = $derived(
    [
      `# 1. Read live agent guide & endpoints`,
      `curl -s -H "Authorization: Bearer ${sampleTokenPlaceholder}" \\`,
      `  "${origin}/api/agent/help" | jq .`,
      ``,
      `# 2. List & create Notes (Memos)`,
      `curl -s -H "Authorization: Bearer ${sampleTokenPlaceholder}" \\`,
      `  "${origin}/api/agent/notes?limit=10" | jq .`,
      ``,
      `curl -s -X POST -H "Authorization: Bearer ${sampleTokenPlaceholder}" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '{"content":"Idea for next post #ideas","visibility":"private"}' \\`,
      `  "${origin}/api/agent/notes" | jq .`,
    ].join("\n"),
  )

  const mcpSnippet = $derived(
    JSON.stringify(
      {
        mcpServers: {
          "anh-pw": {
            command: "bun",
            args: ["run", "--cwd", "/path/to/anh.pw/packages/mcp", "start"],
            env: {
              APP_URL: origin,
              MANAGEMENT_API_TOKEN: sampleTokenPlaceholder,
            },
          },
        },
      },
      null,
      2,
    ),
  )

  const discoverySnippet = $derived(
    [
      `LLMs.txt (public site guide):`,
      `  ${origin}/llms.txt`,
      ``,
      `Live Agent Help (JSON / ?format=markdown):`,
      `  ${origin}/api/agent/help`,
      ``,
      `OpenAPI 3.1 Spec (Bearer Auth):`,
      `  ${origin}/api/agent/openapi.json`,
      ``,
      `Header:`,
      `  Authorization: Bearer ${sampleTokenPlaceholder}`,
    ].join("\n"),
  )

  onMount(async () => {
    if (siteOrigin) {
      origin = siteOrigin.replace(/\/$/, "")
    } else if (typeof window !== "undefined") {
      origin = window.location.origin
    }

    if (initialTokens === undefined) {
      await loadTokens()
    }
  })

  function attachDialogDismiss(dialog: HTMLDialogElement) {
    confirmDialogEl = dialog
    const cleanup = wireDialogDismiss(dialog, () => {
      pendingConfirm = null
    })
    return () => {
      cleanup()
      if (confirmDialogEl === dialog) confirmDialogEl = null
    }
  }

  async function loadTokens() {
    fetchError = false
    try {
      const res = await fetch("/api/dash/tokens")
      const data = await res.json()
      if (res.ok && data.ok) {
        fetchedTokens = data.tokens ?? []
        fetchedEnvTokenConfigured = Boolean(data.envTokenConfigured)
      } else {
        fetchError = true
      }
    } catch {
      fetchError = true
      toast.error("Failed to load API tokens.")
    }
  }

  function validateName(value: string): string {
    const trimmed = value.trim()
    if (!trimmed) return "Enter a token name (e.g. Lily Assistant or Cursor MCP)."
    if (trimmed.length > 80) return "Token name must be 80 characters or fewer."
    return ""
  }

  function handleNameInput() {
    if (nameError) {
      nameError = validateName(tokenName)
    }
  }

  function handleNameBlur() {
    if (nameInteracted || tokenName.length > 0) {
      nameError = validateName(tokenName)
    }
  }

  function toggleGranularScope(scope: AgentScope) {
    if (selectedScopes.includes(scope)) {
      selectedScopes = selectedScopes.filter((s) => s !== scope)
    } else {
      selectedScopes = [...selectedScopes, scope]
    }
  }

  async function handleCreateToken(e: SubmitEvent) {
    e.preventDefault()
    nameInteracted = true
    const err = validateName(tokenName)
    if (err) {
      nameError = err
      const input = document.getElementById(`${idPrefix}-name`)
      input?.focus()
      return
    }

    const scopesToSend: AgentScope[] =
      scopeMode === "full"
        ? ["*"]
        : selectedScopes.length > 0
          ? selectedScopes
          : ["*"]

    const expiresInDays = expiresPreset === "never" ? null : Number(expiresPreset)

    creating = true
    try {
      const res = await fetch("/api/dash/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tokenName.trim(),
          scopes: scopesToSend,
          expiresInDays,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to create API token.")
      }

      revealedToken = {
        name: data.token.name,
        plaintextToken: data.plaintextToken,
        scopes: data.token.scopes,
      }
      fetchedTokens = [data.token, ...tokens]
      tokenName = ""
      nameError = ""
      nameInteracted = false
      toast.success(`Created API token "${data.token.name}". Copy it now.`)
      liveAnnouncement = `Created API token ${data.token.name}. Copy the token now as it is shown only once.`
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to create API token."
      toast.error(message)
    } finally {
      creating = false
    }
  }

  async function handleCopy(fieldKey: string, text: string, label: string) {
    const ok = await copyToClipboard(text)
    if (!ok) {
      toast.error("Could not copy to clipboard.")
      return
    }
    copiedField = fieldKey
    liveAnnouncement = `${label} copied to clipboard.`
    toast.success(`${label} copied!`)
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copiedField = null
    }, 2000)
  }

  function openConfirmDialog(action: "revoke" | "delete", token: ApiTokenSummary) {
    pendingConfirm = { action, token }
    confirmDialogEl?.showModal()
  }

  async function closeConfirm() {
    await closeDialogSmoothly(confirmDialogEl)
    pendingConfirm = null
  }

  async function executePendingAction() {
    const current = pendingConfirm
    if (!current) return
    mutatingTokenId = current.token.id
    try {
      if (current.action === "revoke") {
        const res = await fetch(`/api/dash/tokens/${current.token.id}/revoke`, {
          method: "POST",
        })
        const data = await res.json()
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to revoke token.")
        fetchedTokens = tokens.map((t) => (t.id === current.token.id ? data.token : t))
        toast.success(`Revoked token "${current.token.name}".`)
      } else {
        const res = await fetch(`/api/dash/tokens/${current.token.id}`, {
          method: "DELETE",
        })
        const data = await res.json()
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete token.")
        fetchedTokens = tokens.filter((t) => t.id !== current.token.id)
        toast.success(`Deleted token "${current.token.name}".`)
      }
      await closeConfirm()
    } catch (error) {
      const message = error instanceof Error ? error.message : "Action failed."
      toast.error(message)
    } finally {
      mutatingTokenId = null
    }
  }

  function formatDate(iso: string | null): string {
    if (!iso) return "—"
    const parsed = new Date(iso)
    if (Number.isNaN(parsed.getTime())) return "—"
    return parsed.toLocaleDateString(undefined, { dateStyle: "medium" })
  }

  function formatScopesSummary(scopes: string[]): string {
    if (scopes.includes("*")) return "Full access (*)"
    if (scopes.length <= 2) return scopes.join(", ")
    return `${scopes.slice(0, 2).join(", ")} +${scopes.length - 2}`
  }

  function statusBadgeClass(status: ApiTokenSummary["status"]): string {
    if (status === "active") return "badge--public"
    if (status === "expired") return "badge--scheduled"
    return "badge--draft"
  }
</script>

<section class="tokens-manager" aria-labelledby={`${idPrefix}-heading`}>
  <div class="visually-hidden" role="status" aria-live="polite">{liveAnnouncement}</div>

  <div class="tokens-header">
    <div>
      <h2 id={`${idPrefix}-heading`} class="tokens-title">
        🔑 AI Agent API Tokens
      </h2>
      <p class="tokens-subtitle">
        Create Bearer tokens so AI assistants (Cursor, Claude, OpenAI agents, or custom scripts) can read and manage your notes, articles, media, and site settings via <code>/api/agent/*</code>.
      </p>
    </div>
    <div class="tokens-header-meta">
      <span class={["badge", activeTokensCount > 0 || envTokenConfigured ? "badge--public" : "badge--draft"]}>
        {activeTokensCount} active token{activeTokensCount === 1 ? "" : "s"}
      </span>
      {#if envTokenConfigured}
        <span class="badge badge--unlisted" title="MANAGEMENT_API_TOKEN is set in server environment">
          Env token active
        </span>
      {/if}
      {#if compact}
        <a href="/dash/tokens" class="btn" data-variant="secondary" data-size="sm">
          Manage all →
        </a>
      {/if}
    </div>
  </div>

  <!-- Create Token Form -->
  <form class="token-create-card" onsubmit={handleCreateToken} novalidate aria-labelledby={`${idPrefix}-create-legend`}>
    <div class="token-create-grid">
      <div class="field-group">
        <label for={`${idPrefix}-name`}>
          Token name <span aria-hidden="true">*</span>
        </label>
        <input
          id={`${idPrefix}-name`}
          name="name"
          type="text"
          bind:value={tokenName}
          required
          maxlength="80"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          placeholder="e.g. Lily Assistant, Cursor MCP, Publishing Bot"
          aria-invalid={nameError ? "true" : "false"}
          aria-describedby={nameError ? `${idPrefix}-name-hint ${idPrefix}-name-error` : `${idPrefix}-name-hint`}
          oninput={() => {
            nameInteracted = true
            handleNameInput()
          }}
          onblur={handleNameBlur}
        />
        <span id={`${idPrefix}-name-hint`} class="field-hint">
          Identifies which AI agent or workflow uses this credential.
        </span>
        {#if nameError}
          <p id={`${idPrefix}-name-error`} class="field-error">
            <span role="img" aria-label="Error">⚠</span> {nameError}
          </p>
        {/if}
      </div>

      <div class="field-group">
        <label for={`${idPrefix}-expiry`}>Expiration</label>
        <select id={`${idPrefix}-expiry`} name="expiresPreset" bind:value={expiresPreset}>
          <option value="never">Never expires</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">1 year</option>
        </select>
        <span class="field-hint">You can revoke any token instantly.</span>
      </div>
    </div>

    <fieldset class="scope-fieldset">
      <legend id={`${idPrefix}-create-legend`}>Permissions</legend>
      <div class="scope-mode-row">
        <label class="radio-option">
          <input
            type="radio"
            name={`${idPrefix}-scope-mode`}
            value="full"
            checked={scopeMode === "full"}
            onchange={() => (scopeMode = "full")}
          />
          <span>Full access (<code>*</code>) — recommended for personal AI assistant</span>
        </label>
        <label class="radio-option">
          <input
            type="radio"
            name={`${idPrefix}-scope-mode`}
            value="custom"
            checked={scopeMode === "custom"}
            onchange={() => (scopeMode = "custom")}
          />
          <span>Custom scopes</span>
        </label>
      </div>

      {#if scopeMode === "custom"}
        <div class="scope-grid">
          {#each granularScopes as item (item.scope)}
            <label class="scope-checkbox">
              <input
                type="checkbox"
                checked={selectedScopes.includes(item.scope)}
                onchange={() => toggleGranularScope(item.scope)}
              />
              <span>
                <strong>{item.label}</strong>
                <small>{item.scope}</small>
              </span>
            </label>
          {/each}
        </div>
      {/if}
    </fieldset>

    <div class="token-create-actions">
      <button type="submit" class="btn" disabled={creating}>
        {creating ? "Generating…" : "+ Create API Token"}
      </button>
    </div>
  </form>

  <!-- One-Time Plaintext Token Reveal -->
  {#if revealedToken}
    <div class="token-reveal-card" role="region" aria-label="Newly created API token">
      <div class="token-reveal-header">
        <div>
          <strong>Token created: {revealedToken.name}</strong>
          <p class="token-reveal-warning">
            Copy this token now — for your security, it will never be shown again.
          </p>
        </div>
        <button
          type="button"
          class="btn"
          data-variant="ghost"
          data-size="sm"
          onclick={() => (revealedToken = null)}
        >
          Dismiss
        </button>
      </div>

      <div class="token-secret-box">
        <code class="token-secret-value">{revealedToken.plaintextToken}</code>
        <button
          type="button"
          class="btn copy-action-btn"
          data-size="sm"
          onclick={() => handleCopy("secret", revealedToken?.plaintextToken ?? "", "API token")}
        >
          {copiedField === "secret" ? "✓ Copied" : "Copy token"}
        </button>
      </div>
    </div>
  {/if}

  <!-- Quick Connect Guide -->
  {#if !compact || revealedToken}
    <div class="connect-card">
      <div class="connect-header">
        <div>
          <h3 class="connect-title">Connect any AI agent</h3>
          <p class="connect-desc">
            Agents should start with <code>GET /api/agent/help</code> or load <code>/api/agent/openapi.json</code> and <code>/llms.txt</code>.
          </p>
        </div>
        <div class="connect-tablist" role="tablist" aria-label="Agent connection snippets">
          <button
            type="button"
            id={`${idPrefix}-tab-curl`}
            role="tab"
            aria-selected={activeConnectTab === "curl"}
            class="connect-tab"
            onclick={() => (activeConnectTab = "curl")}
          >
            cURL
          </button>
          <button
            type="button"
            id={`${idPrefix}-tab-mcp`}
            role="tab"
            aria-selected={activeConnectTab === "mcp"}
            class="connect-tab"
            onclick={() => (activeConnectTab = "mcp")}
          >
            MCP Config
          </button>
          <button
            type="button"
            id={`${idPrefix}-tab-discovery`}
            role="tab"
            aria-selected={activeConnectTab === "discovery"}
            class="connect-tab"
            onclick={() => (activeConnectTab = "discovery")}
          >
            Discovery & OpenAPI
          </button>
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-curl`}
        hidden={activeConnectTab !== "curl"}
      >
        <div class="snippet-wrap">
          <pre class="snippet-pre"><code>{curlSnippet}</code></pre>
          <button
            type="button"
            class="btn copy-action-btn snippet-copy"
            data-variant="secondary"
            data-size="sm"
            onclick={() => handleCopy("curl", curlSnippet, "cURL example")}
          >
            {copiedField === "curl" ? "✓ Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-mcp`}
        hidden={activeConnectTab !== "mcp"}
      >
        <div class="snippet-wrap">
          <pre class="snippet-pre"><code>{mcpSnippet}</code></pre>
          <button
            type="button"
            class="btn copy-action-btn snippet-copy"
            data-variant="secondary"
            data-size="sm"
            onclick={() => handleCopy("mcp", mcpSnippet, "MCP config")}
          >
            {copiedField === "mcp" ? "✓ Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-discovery`}
        hidden={activeConnectTab !== "discovery"}
      >
        <div class="snippet-wrap">
          <pre class="snippet-pre"><code>{discoverySnippet}</code></pre>
          <button
            type="button"
            class="btn copy-action-btn snippet-copy"
            data-variant="secondary"
            data-size="sm"
            onclick={() => handleCopy("discovery", discoverySnippet, "Discovery URLs")}
          >
            {copiedField === "discovery" ? "✓ Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- Existing Tokens Table -->
  {#if loading}
    <p class="meta">Loading API tokens…</p>
  {:else if visibleTokens.length === 0}
    <div class="tokens-empty">
      <p class="meta" style="margin:0;">
        No dashboard API tokens yet. Create one above so your AI agent can authenticate with <code>Authorization: Bearer &lt;token&gt;</code>.
      </p>
    </div>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div tabindex="0" role="region" aria-labelledby={`${idPrefix}-table-caption`} class="table-wrapper">
      <table class="table tokens-table">
        <caption id={`${idPrefix}-table-caption`} class="visually-hidden">
          Issued API tokens for AI agents
        </caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Prefix</th>
            <th scope="col">Scopes</th>
            <th scope="col">Status</th>
            <th scope="col">Last used</th>
            <th scope="col">Expires</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {#each visibleTokens as t (t.id)}
            <tr>
              <th scope="row" class="token-row-name">{t.name}</th>
              <td><code class="token-prefix">{t.tokenPrefix}…</code></td>
              <td class="meta" title={t.scopes.join(", ")}>{formatScopesSummary(t.scopes)}</td>
              <td>
                <span class={["badge", statusBadgeClass(t.status)]}>{t.status}</span>
              </td>
              <td class="meta">{formatDate(t.lastUsedAt)}</td>
              <td class="meta">{t.expiresAt ? formatDate(t.expiresAt) : "Never"}</td>
              <td class="table-actions">
                <div class="table-actions__inner">
                  {#if t.status === "active"}
                    <button
                      type="button"
                      class="btn"
                      data-variant="secondary"
                      data-size="sm"
                      disabled={mutatingTokenId === t.id}
                      aria-label={`Revoke token ${t.name}`}
                      onclick={() => openConfirmDialog("revoke", t)}
                    >
                      Revoke
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="btn"
                    data-variant="ghost"
                    data-size="sm"
                    disabled={mutatingTokenId === t.id}
                    aria-label={`Delete token ${t.name}`}
                    onclick={() => openConfirmDialog("delete", t)}
                  >
                    Delete
                  </button>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  <!-- Native Confirmation Dialog -->
  <dialog
    {@attach attachDialogDismiss}
    class="token-confirm-dialog"
    aria-labelledby={`${idPrefix}-confirm-title`}
  >
    {#if pendingConfirm}
      <h3 id={`${idPrefix}-confirm-title`} class="confirm-title">
        {pendingConfirm.action === "revoke"
          ? `Revoke "${pendingConfirm.token.name}"?`
          : `Delete "${pendingConfirm.token.name}"?`}
      </h3>
      <p class="confirm-body">
        {pendingConfirm.action === "revoke"
          ? "Any AI agent or script using this token will immediately receive 401 Unauthorized. You can keep the audit record or delete it later."
          : "This permanently removes the token record. Any AI agent using it will immediately lose access."}
      </p>
      <div class="confirm-actions">
        <!-- svelte-ignore a11y_autofocus -->
        <button
          type="button"
          class="btn"
          data-variant="secondary"
          data-size="sm"
          autofocus
          onclick={closeConfirm}
        >
          Cancel
        </button>
        <button
          type="button"
          class="btn"
          data-variant="danger"
          data-size="sm"
          disabled={mutatingTokenId === pendingConfirm.token.id}
          onclick={executePendingAction}
        >
          {mutatingTokenId === pendingConfirm.token.id
            ? "Working…"
            : pendingConfirm.action === "revoke"
              ? "Revoke Token"
              : "Delete Token"}
        </button>
      </div>
    {/if}
  </dialog>
</section>

<style>
  .tokens-manager {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .visually-hidden {
    position: absolute !important;
    clip-path: inset(50%) !important;
    overflow: hidden !important;
    width: 1px !important;
    height: 1px !important;
    margin: -1px !important;
    padding: 0 !important;
    border: 0 !important;
    white-space: nowrap !important;
  }

  .tokens-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--spacing-md);
  }

  .tokens-title {
    margin: 0 0 4px;
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .tokens-subtitle {
    margin: 0;
    font-size: 0.875rem;
    color: var(--color-secondary);
    max-width: 68ch;
  }

  .tokens-header-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .token-create-card,
  .connect-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .token-create-grid {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(180px, 1fr);
    gap: var(--spacing-md);
    align-items: start;
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-group label {
    margin-bottom: 2px;
  }

  .field-group input:user-invalid {
    border-color: #c53030;
  }

  .field-hint {
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .field-error {
    margin: 2px 0 0;
    font-size: 0.8rem;
    color: #c53030;
    font-weight: 500;
  }

  .scope-fieldset {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--spacing-sm) var(--spacing-md);
    margin: 0;
  }

  .scope-fieldset legend {
    padding: 0 6px;
    font-size: var(--font-size-label);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label);
    color: var(--color-secondary);
    font-weight: 600;
  }

  .scope-mode-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-md);
  }

  .radio-option {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 0.875rem;
    text-transform: none;
    letter-spacing: normal;
    color: var(--color-primary);
    cursor: pointer;
    min-block-size: 32px;
  }

  .radio-option input[type="radio"],
  .scope-checkbox input[type="checkbox"] {
    width: auto;
    accent-color: var(--color-tertiary);
    cursor: pointer;
  }

  .scope-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px;
    margin-top: var(--spacing-sm);
    padding-top: var(--spacing-sm);
    border-top: 1px solid var(--color-border);
  }

  .scope-checkbox {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    margin: 0;
    text-transform: none;
    letter-spacing: normal;
    color: var(--color-primary);
    cursor: pointer;
  }

  .scope-checkbox span {
    display: flex;
    flex-direction: column;
    font-size: 0.8rem;
    line-height: 1.3;
  }

  .scope-checkbox small {
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
  }

  .token-create-actions {
    display: flex;
    justify-content: flex-start;
  }

  .token-reveal-card {
    background: color-mix(in srgb, var(--color-tertiary) 7%, var(--color-surface));
    border: 1px solid color-mix(in srgb, var(--color-tertiary) 40%, var(--color-border));
    border-radius: var(--radius-lg);
    padding: var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
  }

  .token-reveal-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--spacing-sm);
  }

  .token-reveal-warning {
    margin: 2px 0 0;
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .token-secret-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
    flex-wrap: wrap;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: 8px 12px;
  }

  .token-secret-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.86rem;
    word-break: break-all;
    color: var(--color-primary);
  }

  .copy-action-btn {
    min-inline-size: 36px;
    min-block-size: 36px;
  }

  .connect-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--spacing-sm);
    border-bottom: 1px solid var(--color-border);
    padding-bottom: 8px;
  }

  .connect-title {
    margin: 0 0 2px;
    font-size: 0.95rem;
    font-weight: 600;
  }

  .connect-desc {
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .connect-tablist {
    display: flex;
    gap: 4px;
    overflow-x: auto;
  }

  .connect-tab {
    position: relative;
    background: transparent;
    color: var(--color-secondary);
    border: none;
    border-radius: var(--radius-sm);
    padding: 6px 12px;
    font-size: 0.82rem;
    font-weight: 500;
    flex: none;
  }

  .connect-tab[aria-selected="true"] {
    color: var(--color-tertiary);
  }

  .connect-tab[aria-selected="true"]::after {
    content: "";
    position: absolute;
    inset: auto 0 0;
    border-block-end: 2px solid var(--color-tertiary);
  }

  .snippet-wrap {
    position: relative;
  }

  .snippet-pre {
    margin: 0;
    padding: 12px 76px 12px 12px;
    background: var(--color-neutral);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.78rem;
    line-height: 1.5;
    overflow-x: auto;
    color: var(--color-primary);
  }

  .snippet-copy {
    position: absolute;
    inset-block-start: 8px;
    inset-inline-end: 8px;
    background: var(--color-surface);
  }

  .tokens-empty {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--spacing-md);
  }

  .table-wrapper {
    overflow: auto;
    max-inline-size: 100%;
    container-type: inline-size;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .tokens-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
  }

  .token-row-name {
    font-weight: 600;
    color: var(--color-primary);
    text-align: left;
  }

  .token-prefix {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  @container (width < 640px) {
    .tokens-table,
    .tokens-table thead,
    .tokens-table tbody,
    .tokens-table tr,
    .tokens-table th,
    .tokens-table td {
      display: block;
    }

    .tokens-table thead {
      display: none;
    }

    .tokens-table tr {
      border-bottom: 1px solid var(--color-border);
      padding: 10px 12px;
    }

    .tokens-table tr:last-child {
      border-bottom: none;
    }

    .tokens-table td,
    .tokens-table th {
      border: none;
      padding: 4px 0;
    }

    .tokens-table td:nth-child(2)::before { content: "Prefix: "; font-weight: 600; color: var(--color-secondary); }
    .tokens-table td:nth-child(3)::before { content: "Scopes: "; font-weight: 600; color: var(--color-secondary); }
    .tokens-table td:nth-child(4)::before { content: "Status: "; font-weight: 600; color: var(--color-secondary); }
    .tokens-table td:nth-child(5)::before { content: "Last used: "; font-weight: 600; color: var(--color-secondary); }
    .tokens-table td:nth-child(6)::before { content: "Expires: "; font-weight: 600; color: var(--color-secondary); }
  }

  .token-confirm-dialog {
    padding: var(--spacing-lg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    color: var(--color-primary);
    max-width: min(440px, calc(100vw - 32px));
    margin: auto;
    box-shadow: var(--shadow-modal);
  }

  .token-confirm-dialog[open] {
    display: block;
  }

  .token-confirm-dialog:modal {
    overscroll-behavior: contain;
  }

  .token-confirm-dialog::backdrop {
    background: color-mix(in srgb, var(--color-primary) 28%, transparent);
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .confirm-title {
    margin: 0 0 8px;
    font-size: 1.05rem;
    font-weight: 700;
  }

  .confirm-body {
    margin: 0 0 16px;
    font-size: 0.875rem;
    color: var(--color-secondary);
    line-height: 1.5;
  }

  .confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  @media (max-width: 640px) {
    .token-create-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
