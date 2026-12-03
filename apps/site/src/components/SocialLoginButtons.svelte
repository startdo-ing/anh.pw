<script lang="ts">
  import { readerLoginUrl } from "../lib/auth/returnTo"
  import type { SocialProvider } from "../lib/auth/socialProviders"

  interface Props {
    providers: SocialProvider[]
    returnTo: string
    loginWithLabel: string
  }

  const { providers, returnTo, loginWithLabel }: Props = $props()
</script>

<div class="social-login-container">
  <div class="social-login">
    {#each providers as provider (provider.alias)}
      <a
        href={readerLoginUrl(returnTo, provider.alias)}
        class="social-login__btn"
        data-provider={provider.alias}
      >
        <span class="social-login__icon" aria-hidden="true">
        {#if provider.alias === "google"}
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        {:else if provider.alias === "github"}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path
              d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.694.825.576C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z"
            />
          </svg>
        {:else if provider.alias === "facebook"}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="#1877F2">
            <path
              d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
            />
          </svg>
        {:else if provider.alias === "twitter"}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path
              d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
            />
          </svg>
        {:else if provider.alias === "microsoft"}
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path fill="#F25022" d="M1 1h10v10H1z" />
            <path fill="#7FBA00" d="M13 1h10v10H13z" />
            <path fill="#00A4EF" d="M1 13h10v10H1z" />
            <path fill="#FFB900" d="M13 13h10v10H13z" />
          </svg>
        {:else if provider.alias === "apple"}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path
              d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"
            />
          </svg>
        {:else}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <circle cx="12" cy="12" r="10" />
          </svg>
        {/if}
      </span>
      <span class="social-login__label">{loginWithLabel} {provider.label}</span>
    </a>
  {/each}
  </div>
</div>

<style>
  .social-login-container {
    flex: 1;
    min-width: 0;
  }

  .social-login {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .social-login__btn {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    flex: initial;
    min-width: 0;
    padding: 10px 16px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.875rem;
    font-weight: 500;
    text-decoration: none;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .social-login__btn:hover {
      background: color-mix(in srgb, var(--color-secondary) 6%, var(--color-surface));
      border-color: color-mix(in srgb, var(--color-secondary) 30%, var(--color-border));
      text-decoration: none;
    }
  }

  .social-login__btn:active,
  .social-login__btn.is-pressed {
    transform: scale(0.98);
  }

  @media (prefers-reduced-motion: reduce) {
    .social-login__btn {
      transition: background-color 150ms ease, border-color 150ms ease;
    }
    .social-login__btn:active,
    .social-login__btn.is-pressed {
      transform: none;
    }
  }

  @media (min-width: 640px) {
    .social-login {
      flex-direction: row;
    }

    .social-login__btn {
      flex: 1;
      justify-content: center;
    }
  }

  .social-login__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 20px;
    height: 20px;
  }

  .social-login__label {
    line-height: 1.2;
  }
</style>
