<script lang="ts">
  import SiteIcon from "./SiteIcon.svelte"
  import SocialLoginButtons from "./SocialLoginButtons.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"
  import MarkdownEditor from "./MarkdownEditor.svelte"
  import { editorAttachmentAdapter, notifyEditorNotice } from "../lib/markdown/client"
  import { createEditorSanitizer, SITE_EMBED_PROVIDERS } from "../lib/markdown/config"
  import { readerLogoutUrl } from "../lib/auth/returnTo"
  import type { SocialProvider } from "../lib/auth/socialProviders"
  import { localeToDateLocale, type Locale, type Messages } from "../lib/i18n"

  interface Comment {
    id: string
    body: string
    createdAt: string
    commentor: {
      displayName: string
      avatarUrl: string | null
      isTrusted: boolean
    }
  }

  interface Props {
    contentId: string
    readerAuth: { sub: string; displayName: string; avatarUrl?: string } | null
    adminAuth: { displayName: string } | null
    locale: Locale
    messages: Messages
    returnTo: string
    socialProviders: SocialProvider[]
  }

  const { contentId, readerAuth, adminAuth, locale, messages, returnTo, socialProviders }: Props =
    $props()

  const canComment = $derived(Boolean(adminAuth ?? readerAuth))
  const commentDisplayName = $derived(
    adminAuth?.displayName ?? readerAuth?.displayName ?? "",
  )
  const showReaderSignOut = $derived(Boolean(readerAuth) && !adminAuth)

  const dateLocale = $derived(localeToDateLocale(locale))
  let locationHash = $state(typeof window !== "undefined" ? window.location.hash : "")
  const commentHashActive = $derived(locationHash.startsWith("#comment-"))

  let comments = $state<Comment[]>([])
  let loading = $state(true)
  let submitting = $state(false)
  let body = $state("")
  let submitStatus = $state<"idle" | "pending" | "success" | "error">("idle")
  let submitMessage = $state("")
  const editorDisabled = $derived(submitting || submitStatus === "pending")
  const commentFeatures = $derived({
    richPaste: true,
    tables: true,
    imageSize: true,
    embeds: true,
    linkPreview: Boolean(adminAuth),
    attachments: false,
    pasteImageUpload: Boolean(adminAuth),
  })
  const commentSanitizer = $derived(createEditorSanitizer(commentFeatures))

  $effect(() => {
    const id = contentId
    let cancelled = false
    fetch(`/api/comments/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return
        comments = data
        loading = false
      })
      .catch(() => {
        if (!cancelled) loading = false
      })
    return () => {
      cancelled = true
    }
  })

  $effect(() => {
    if (loading || comments.length === 0) return
    const hash = typeof window !== "undefined" ? window.location.hash : ""
    if (!hash.startsWith("#comment-")) return
    requestAnimationFrame(() => {
      document.querySelector(hash)?.scrollIntoView({ behavior: "smooth", block: "center" })
    })
  })

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (submitting || !body.trim()) return

    submitting = true
    submitStatus = "idle"

    try {
      const res = await fetch(`/api/comments/${contentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: body.trim() }),
      })

      const data = await res.json() as {
        autoApproved?: boolean
        status?: string
        error?: string
        comment?: Comment
      }

      if (!res.ok) {
        submitStatus = "error"
        submitMessage = data.error ?? messages["comments.submitError"]
      } else if (data.autoApproved && data.comment) {
        submitStatus = "success"
        submitMessage = messages["comments.published"]
        comments = [...comments, data.comment]
        body = ""
      } else {
        submitStatus = "pending"
        submitMessage = messages["comments.pending"]
        body = ""
      }
    } catch {
      submitStatus = "error"
      submitMessage = messages["comments.networkError"]
    } finally {
      submitting = false
    }
  }
</script>

<svelte:window onhashchange={() => (locationHash = window.location.hash)} />

<section class="comments-section" aria-label={messages["comments.title"]}>
  <h2 class="comments-title">
    {messages["comments.title"]}{#if !loading} ({comments.length}){/if}
  </h2>

  {#if loading}
    <div class="skeleton" style="height:60px; margin-bottom:12px;"></div>
    <div class="skeleton" style="height:60px;"></div>
  {:else if comments.length > 0}
    <VirtualWindow
      items={comments}
      getKey={(comment) => comment.id}
      layout="list"
      estimateSize={120}
      gap={16}
      minCount={commentHashActive ? comments.length + 1 : 16}
      class="comment-list"
    >
      {#snippet item(comment)}
        <div
          class="comment"
          id={`comment-${comment.id}`}
          data-trusted={comment.commentor.isTrusted ? "true" : undefined}
        >
          <div class="comment__header">
            <div class="comment__author">
              {#if comment.commentor.avatarUrl}
                <img src={comment.commentor.avatarUrl} alt="" width="32" height="32" class="comment__avatar" />
              {:else}
                <div class="comment__avatar-placeholder" aria-hidden="true">
                  {comment.commentor.displayName.charAt(0).toUpperCase()}
                </div>
              {/if}
              <span class="comment__name">{comment.commentor.displayName}</span>
              {#if comment.commentor.isTrusted}
                <span class="badge badge--approved" style="font-size:0.68rem;">
                  <SiteIcon name="check" size={11} stroke={2.2} />
                  {messages["comments.trusted"]}
                </span>
              {/if}
            </div>
            <time class="meta" datetime={comment.createdAt}>
              {new Date(comment.createdAt).toLocaleDateString(dateLocale, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
            </time>
          </div>
          <p class="comment__body">{comment.body}</p>
        </div>
      {/snippet}
    </VirtualWindow>
  {:else}
    <p class="meta" style="margin-bottom:var(--spacing-md);">{messages["comments.empty"]}</p>
  {/if}

  {#if submitStatus === "pending"}
    <div class="banner banner--notice animate-fade-in">{submitMessage}</div>
  {:else if submitStatus === "success"}
    <div class="banner banner--notice animate-fade-in">{submitMessage}</div>
  {:else if submitStatus === "error"}
    <div class="banner banner--error animate-fade-in">{submitMessage}</div>
  {/if}

  {#if canComment}
    <form class="comment-form" onsubmit={handleSubmit}>
      <div class="comment-form__header">
        <span class="meta comment-form__identity">
          {messages["comments.commentingAs"]} <strong>{commentDisplayName}</strong>
          {#if adminAuth}
            <span class="badge badge--approved" style="font-size:0.6rem;">{messages["comments.owner"]}</span>
          {/if}
        </span>
        {#if showReaderSignOut}
          <a href={readerLogoutUrl()} class="meta" style="font-size:0.7rem;">{messages["comments.signOut"]}</a>
        {/if}
      </div>
      <div
        class="comment-form__editor"
        aria-label={messages["comments.placeholder"]}
        inert={editorDisabled || undefined}
      >
        <MarkdownEditor
          bind:value={body}
          mentions={false}
          name="comment-body"
          placeholder={messages["comments.placeholder"]}
          minHeight="140px"
          required
          features={commentFeatures}
          adapter={adminAuth ? editorAttachmentAdapter : undefined}
          can={() => Boolean(adminAuth)}
          sanitize={commentSanitizer}
          embedProviders={SITE_EMBED_PROVIDERS}
          onNotice={notifyEditorNotice}
        />
      </div>
      <div class="comment-form__footer">
        <span class="meta">{body.length}/2000</span>
        <button type="submit" disabled={submitting || !body.trim() || submitStatus === "pending"}>
          {submitting ? messages["comments.submitting"] : messages["comments.submit"]}
        </button>
      </div>
    </form>
  {:else}
    <div class="login-prompt">
      <p>{messages["comments.loginPrompt"]}</p>
      <SocialLoginButtons
        providers={socialProviders}
        {returnTo}
        loginWithLabel={messages["comments.loginWith"]}
      />
    </div>
  {/if}
</section>

<style>
  .comments-section {
    padding: 0;
  }

  .comments-title {
    font-size: 1.1rem;
    margin-bottom: var(--spacing-md);
  }

  :global(.comment-list) {
    display: flex;
    flex-direction: column;
    gap: 16px;
    margin-bottom: var(--spacing-lg);
  }

  .comment {
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    padding: 16px;
    border: 1px solid var(--color-border);
  }

  .comment:target {
    border-color: var(--color-tertiary);
    outline: 2px solid color-mix(in srgb, var(--color-tertiary) 35%, transparent);
    outline-offset: 2px;
  }

  .comment[data-trusted="true"] {
    border-color: color-mix(in srgb, #2e7d32 20%, transparent);
  }

  .comment__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
    gap: var(--spacing-sm);
  }

  .comment__author {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .comment__avatar {
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
  }

  .comment__avatar-placeholder {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--color-tertiary) 20%, transparent);
    color: var(--color-tertiary);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 0.875rem;
    flex-shrink: 0;
  }

  .comment__name {
    font-weight: 600;
    font-size: 0.875rem;
  }

  .comment__body {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
    color: var(--color-primary);
  }

  .comment-form {
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    padding: 16px;
    margin-top: var(--spacing-md);
  }

  .comment-form__header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 10px;
    gap: var(--spacing-sm);
  }

  .comment-form__identity {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .comment-form__editor {
    margin-bottom: 10px;
  }

  .comment-form__footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .login-prompt {
    margin-top: var(--spacing-md);
    padding: var(--spacing-md);
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
  }

  .login-prompt p {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.9rem;
  }
</style>
