<script lang="ts">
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
  }

  const { contentId, readerAuth }: Props = $props()

  let comments = $state<Comment[]>([])
  let loading = $state(true)
  let submitting = $state(false)
  let body = $state("")
  let submitStatus = $state<"idle" | "pending" | "success" | "error">("idle")
  let submitMessage = $state("")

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
      }

      if (!res.ok) {
        submitStatus = "error"
        submitMessage = data.error ?? "Failed to submit comment."
      } else if (data.autoApproved) {
        submitStatus = "success"
        submitMessage = "Comment published!"
        comments = [...comments, data.comment as Comment]
        body = ""
      } else {
        submitStatus = "pending"
        submitMessage = "Cảm ơn bạn! Bình luận đang chờ anh Brian duyệt 🙏"
        body = ""
      }
    } catch {
      submitStatus = "error"
      submitMessage = "Network error. Please try again."
    } finally {
      submitting = false
    }
  }
</script>

<section class="comments-section" aria-label="Comments">
  <h2 class="comments-title">Comments ({comments.length})</h2>

  <!-- Comment list -->
  {#if loading}
    <div class="skeleton" style="height:60px; margin-bottom:12px;"></div>
    <div class="skeleton" style="height:60px;"></div>
  {:else if comments.length > 0}
    <div class="comment-list">
      {#each comments as comment (comment.id)}
        <div class="comment" data-trusted={comment.commentor.isTrusted ? "true" : undefined}>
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
                <span class="badge badge--approved" style="font-size:0.6rem;">✓ Trusted</span>
              {/if}
            </div>
            <time class="meta" datetime={comment.createdAt}>
              {new Date(comment.createdAt).toLocaleDateString("vi-VN", { year: "numeric", month: "short", day: "numeric" })}
            </time>
          </div>
          <p class="comment__body">{comment.body}</p>
        </div>
      {/each}
    </div>
  {:else}
    <p class="meta" style="margin-bottom:var(--spacing-md);">Chưa có bình luận nào. Hãy là người đầu tiên!</p>
  {/if}

  <!-- Submit status -->
  {#if submitStatus === "pending"}
    <div class="banner banner--notice animate-fade-in">{submitMessage}</div>
  {:else if submitStatus === "success"}
    <div class="banner banner--notice animate-fade-in">{submitMessage}</div>
  {:else if submitStatus === "error"}
    <div class="banner banner--error animate-fade-in">{submitMessage}</div>
  {/if}

  <!-- Comment form -->
  {#if readerAuth}
    <form class="comment-form" onsubmit={handleSubmit}>
      <div class="comment-form__header">
        <span class="meta">Commenting as <strong>{readerAuth.displayName}</strong></span>
        <a href="/auth/logout" class="meta" style="font-size:0.7rem;">Sign out</a>
      </div>
      <textarea
        bind:value={body}
        placeholder="Viết bình luận..."
        rows={3}
        maxlength={2000}
        required
        disabled={submitting || submitStatus === "pending"}
      ></textarea>
      <div class="comment-form__footer">
        <span class="meta">{body.length}/2000</span>
        <button type="submit" disabled={submitting || !body.trim() || submitStatus === "pending"}>
          {submitting ? "Đang gửi…" : "Gửi bình luận"}
        </button>
      </div>
    </form>
  {:else}
    <div class="login-prompt">
      <p>Đăng nhập để bình luận:</p>
      <a href="/auth/reader-login" class="btn" data-variant="secondary">
        Đăng nhập với Keycloak
      </a>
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

  .comment-list {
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
  }

  .comment-form textarea {
    width: 100%;
    min-height: 80px;
    resize: vertical;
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
    align-items: center;
    gap: var(--spacing-md);
  }

  .login-prompt p {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.9rem;
  }
</style>
