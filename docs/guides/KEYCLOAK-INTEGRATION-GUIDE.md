# Keycloak Integration Guide

This guide captures the authentication pattern used in this project. Use it as the source of truth when reviewing, debugging, or extending Keycloak auth in this codebase.

It is intentionally designed to be transferable. Replace placeholders like `{app-name}`, `{realm}`, and `{client-id}` with the app-specific values found in `.env`.

---

## Architecture Overview

### What Keycloak does

- **Authentication (who you are):** Keycloak handles login, password/SSO, and OIDC tokens.
- **Identity claims:** After login, the app receives a stable subject (`sub`), email, and display name via the OIDC userinfo endpoint.

### What the app does

- **Authorization (what you can do):** The app keeps a local `users` table as the source of truth for roles and permissions.
- **Session management:** After a successful OIDC callback, the app stores a signed, HttpOnly cookie session pointing at the local user record — not the Keycloak access token.

This split is deliberate:

| Concern | Owner |
|---------|-------|
| Login, passwords, SSO | Keycloak |
| App roles (`admin`, `member`, …) | Local database |
| Route/feature access | Local permissions checked in middleware |
| Logout from Keycloak session | RP-initiated logout via stored `id_token` |

Keycloak roles may exist for future mapping, but **local authorization should not be silently overridden** by Keycloak role sync until you explicitly implement that policy.

---

## Two Keycloak Clients (anh.pw-specific)

This app uses **two separate confidential OIDC clients** in the same realm:

| Client | Purpose | Redirect URI |
|---|---|---|
| `anh-pw-web` | Admin login → `/dash` | `{APP_URL}/auth/callback` |
| `anh-pw-reader` | Reader social login for comments | `{APP_URL}/auth/reader-callback` |

Keeping them separate ensures reader social accounts can never escalate to admin access.

---

## Recommended OIDC Flow

Use the **Authorization Code flow with PKCE (S256)**, server-side:

1. User clicks "Sign in with SSO".
2. App generates PKCE `code_verifier` + `code_challenge`, stores them in the server session along with a random `state` value and the `returnTo` destination.
3. App redirects browser to Keycloak `/protocol/openid-connect/auth`.
4. User authenticates at Keycloak.
5. Keycloak redirects to `/auth/callback?code=…&state=…`.
6. App validates `state`, exchanges `code` + `code_verifier` + `client_secret` at the token endpoint.
7. App calls the userinfo endpoint with the access token.
8. App provisions or loads the local user by `keycloak_sub`, then sets the local session cookie.
9. App redirects to the original destination (e.g. `/dash`).

**Do not use:** implicit flow, direct access grants (resource-owner password), or storing access tokens in the browser.

**Scopes to request:** `openid profile email`

---

## Keycloak Admin Console Setup

### 1. Create or select a realm

Each app gets its own realm (or shares a realm only if you intentionally want shared users/clients).

This app: realm `anh-pw` on `https://auth.bizchain.vn`.

### 2. Create a confidential OIDC client

| Setting | Value |
|---------|-------|
| Client ID | `{app-name}-web` (e.g. `anh-pw-web`) |
| Client type | OpenID Connect |
| Client authentication | **On** |
| Standard flow | **On** |
| Direct access grants | **Off** |
| Implicit flow | **Off** |
| Authorization | **Off** |

After saving, copy the **client secret** — you need it in app env vars.

For the reader client (`anh-pw-reader`), use the same settings with its own client secret.

### 3. Configure redirect URIs and origins

Use your app's public base URL (`APP_URL`) consistently everywhere.

**Local development** (port 3512):

```
Valid redirect URIs:          http://localhost:3512/auth/callback
                              http://localhost:3512/auth/reader-callback
Valid post logout redirect:   http://localhost:3512/
                              http://localhost:3512/auth
Web origins:                  http://localhost:3512
```

**Production**:

```
Valid redirect URIs:          https://anh.pw/auth/callback
                              https://anh.pw/auth/reader-callback
Valid post logout redirect:   https://anh.pw/
                              https://anh.pw/auth
Web origins:                  https://anh.pw
```

Rules:

- Redirect URIs must match **exactly** (scheme, host, port, path).
- `APP_URL` in the app must match the browser URL you actually open.
- Register **both** localhost and production URIs on the same client.

### 4. Prepare users

- Every user who can sign in via the **admin client** must have a **non-empty email** in Keycloak.
- Reader users (social login) need only `sub` and `name`/`preferred_username`.

### 5. Optional: reserve Keycloak role names

Define realm or client roles for future claim-to-role mapping:

```
{app-name}-admin   → local admin
{app-name}-member  → local member
```

---

## Social Login (Identity Providers)

Reader comments use **Keycloak Identity Providers** to broker social logins. The app does not talk to Google/GitHub/Facebook directly — Keycloak handles OAuth with each provider and returns a unified OIDC profile to the app.

### How it works

1. User clicks "Continue with Google" (or GitHub, Facebook, …) in the comment section.
2. App redirects to Keycloak with `kc_idp_hint=google` to skip the broker chooser.
3. Keycloak redirects to the provider's OAuth consent screen.
4. After consent, Keycloak creates/links a federated user and redirects back to `/auth/reader-callback`.
5. App stores `readerAuth` in the session cookie.

### Step 1 — Configure Identity Providers in Keycloak

In Keycloak Admin Console → realm `anh-pw` → **Identity Providers**:

#### Google

1. Click **Add provider** → choose **Google**.
2. Set **Alias** to `google` (must match the app's `kc_idp_hint` value).
3. Copy **Client ID** and **Client Secret** from [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - Create an OAuth 2.0 Client ID (Web application).
   - Authorized redirect URI: `https://auth.bizchain.vn/realms/anh-pw/broker/google/endpoint`
4. Paste Client ID and Secret into Keycloak.
5. Save.

#### GitHub

1. Add provider → **GitHub**.
2. Set **Alias** to `github`.
3. Create an OAuth App at [GitHub Developer Settings](https://github.com/settings/developers):
   - Authorization callback URL: `https://auth.bizchain.vn/realms/anh-pw/broker/github/endpoint`
4. Paste Client ID and Secret into Keycloak.
5. Save.

#### Facebook

1. Add provider → **Facebook**.
2. Set **Alias** to `facebook`.
3. Create an app at [Meta for Developers](https://developers.facebook.com/):
   - Valid OAuth Redirect URI: `https://auth.bizchain.vn/realms/anh-pw/broker/facebook/endpoint`
4. Paste App ID and App Secret into Keycloak.
5. Save.

> **Important:** The **Alias** field is the value used by `kc_idp_hint`. If you change the alias in Keycloak, update `SOCIAL_LOGIN_PROVIDERS` in the app env to match.

### Step 2 — Configure the reader client

The reader client (`anh-pw-reader`) does **not** need separate redirect URIs per provider. All social logins flow through the same OIDC callback:

```
{APP_URL}/auth/reader-callback
```

Ensure this URI is registered on the reader client (see section 3 above).

### Step 3 — Configure the app

Set which providers appear in the comment login UI:

```env
# Comma-separated Keycloak IdP aliases (default: google,github,facebook)
SOCIAL_LOGIN_PROVIDERS=google,github,facebook
```

The aliases must match the Identity Provider aliases in Keycloak exactly.

### Step 4 — Test locally

1. Register `http://localhost:3512/auth/reader-callback` on the reader client.
2. For each provider, also register the Keycloak broker callback with your local Keycloak URL if testing against a local Keycloak instance.
3. Open a post (e.g. `http://localhost:3512/ship-it`), scroll to Comments, click a provider button.
4. After OAuth consent, you should return to the post with "Commenting as …" shown.

### Troubleshooting social login

| Symptom | Likely cause |
|---------|--------------|
| Button redirects to Keycloak login page (no provider) | IdP alias mismatch — check Keycloak alias vs `SOCIAL_LOGIN_PROVIDERS` |
| Provider OAuth error "redirect_uri mismatch" | Broker callback URL not registered at the provider (Google/GitHub/Facebook) |
| Login succeeds but no avatar/name | Provider may not return `picture` claim; app falls back to `preferred_username` |
| "Reader login is not configured" | Missing `KEYCLOAK_READER_CLIENT_ID` or `KEYCLOAK_READER_CLIENT_SECRET` |
| User lands on homepage after login | `returnTo` was missing or pointed to `/auth/*` — now fixed via `returnTo` param |

### Adding more providers

Keycloak supports Twitter/X, Microsoft, Apple, LinkedIn, and custom OIDC providers. To add one:

1. Configure the Identity Provider in Keycloak with a unique **alias** (e.g. `microsoft`).
2. Add the alias to `SOCIAL_LOGIN_PROVIDERS` in the app env.
3. The app already includes icons for `google`, `github`, `facebook`, `twitter`, `microsoft`, and `apple`. Other aliases get a generic icon.

---

## Environment Variables

```env
# App base URL — must match browser URL exactly
APP_URL=http://localhost:3512

# Signed session cookie secret — at least 32 characters
SESSION_SECRET=replace-with-a-long-random-string

# Keycloak OIDC (admin client)
KEYCLOAK_URL=https://auth.bizchain.vn
KEYCLOAK_REALM=anh-pw
KEYCLOAK_CLIENT_ID=anh-pw-web
KEYCLOAK_CLIENT_SECRET=replace-with-client-secret

# Keycloak OIDC (reader client — social login for comments)
KEYCLOAK_READER_CLIENT_ID=anh-pw-reader
KEYCLOAK_READER_CLIENT_SECRET=replace-with-reader-client-secret

# Comma-separated Keycloak Identity Provider aliases shown in comment login UI
SOCIAL_LOGIN_PROVIDERS=google,github,facebook
```

Notes:

- `KEYCLOAK_URL` is the **base URL**, not the realm URL.
- Issuer is derived as: `{KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}`
- OIDC endpoints are built from issuer:
  - Auth: `{issuer}/protocol/openid-connect/auth`
  - Token: `{issuer}/protocol/openid-connect/token`
  - Userinfo: `{issuer}/protocol/openid-connect/userinfo`
  - Logout: `{issuer}/protocol/openid-connect/logout`

Validate all required vars at startup and surface clear diagnostics when misconfigured.

---

## App Implementation Checklist

### Module layout

```
src/lib/auth/
  config.ts       # env parsing, issuer/endpoint URLs, logout URL builder
  pkce.ts         # PKCE generation (code_verifier, code_challenge, state)
  session.ts      # signed HttpOnly cookie read/write
  constants.ts    # session keys, flash keys
  permissions.ts  # role → permission mapping

src/pages/auth/
  index.astro           # login page with "Sign in with SSO" button → /auth/login
  login.ts              # GET → generate PKCE/state, store in session, redirect to Keycloak
  callback.astro        # GET → validate state, exchange code+PKCE, provision admin user
  reader-login.ts       # GET → generate PKCE/state for reader client, redirect to Keycloak
  reader-callback.astro # GET → validate state, exchange code+PKCE, set reader session
  logout.ts             # POST → clear local session, redirect to Keycloak logout
```

### Session cookie design

Store in a **signed, HttpOnly, SameSite=Lax** cookie (`anh_session`):

| Key | Purpose |
|-----|---------|
| `auth.userId` | Local user ID for authorization lookups |
| `kcSession.idToken` | Used for RP-initiated logout (`id_token_hint`) |
| `kcSession.accessToken` | Stored briefly; not used after login |
| `readerAuth` | Reader identity `{ sub, displayName, avatarUrl }` |
| `oidc.state` | CSRF state during login (temporary) |
| `oidc.codeVerifier` | PKCE verifier during login (temporary) |
| `oidc.returnTo` | Post-login redirect target (temporary) |
| `pendingBootstrap` | First-admin setup payload (temporary) |
| `flashError` | One-shot error message |
| `flashNotice` | One-shot notice message |

Cookie flags:

- Add `Secure` when `NODE_ENV=production`
- Max-age: **14 days**
- Sign payload with HMAC-SHA256 using `SESSION_SECRET`

**Do not** put access tokens or refresh tokens in the cookie beyond what is listed above.

### Auth routes

| Route | Method | Behavior |
|-------|--------|----------|
| `/auth` | GET | Login landing page; show config errors if env incomplete |
| `/auth/login` | GET | Start OIDC flow — generate PKCE + state, redirect to Keycloak |
| `/auth/callback` | GET | Complete OIDC flow — validate state + PKCE, provision admin user |
| `/auth/reader-login` | GET | Start reader OIDC flow |
| `/auth/reader-callback` | GET | Complete reader OIDC flow, set `readerAuth` session |
| `/auth/logout` | POST | End local + Keycloak session |

Use POST for logout to avoid CSRF-triggered logouts.

### Middleware / route protection

1. Define a set of protected paths (`/dash`, `/api/dash`).
2. On each request to a protected path:
   - Read session cookie.
   - If no `auth.userId`, redirect to `/auth?returnTo=…`.
   - Load local user from DB by ID.
   - If user missing or `is_active = false`, clear session and redirect to `/auth`.
   - Check permissions for admin-only routes.
3. Rate-limit `/auth/*` and bootstrap routes (e.g. 30 req/min/IP).

### Local user model

```sql
users (
  id            UUID PRIMARY KEY,
  keycloak_sub  TEXT NOT NULL UNIQUE,  -- OIDC `sub` claim
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT,
  role          user_role NOT NULL DEFAULT 'admin',
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL
)
```

Provisioning rules:

1. Look up by `keycloak_sub` first.
2. If found and active → set session, redirect.
3. If not found and `COUNT(users) = 0` → store `pendingBootstrap`, redirect to `/setup/first-admin`.
4. If not found and users exist → reject login ("not authorized").
5. Reject login if user is inactive.

### First-admin bootstrap

For a fresh install with no existing users:

1. After first successful Keycloak login, if `COUNT(users) = 0`:
   - Store Keycloak profile in `pendingBootstrap` session state.
   - Redirect to `/setup/first-admin`.
2. User confirms; app creates first local user with role `admin`.
3. After any user exists, the bootstrap route auto-redirects to `/dash`.

Guard bootstrap with:

- Session must contain valid `pendingBootstrap` from a fresh Keycloak login.
- Atomic check: `COUNT(users) = 0` at insert time (race-safe).

### Permissions model

Define explicit permissions and map roles:

```typescript
// All permissions require role === 'admin' && is_active === true
"dash:view" | "dash:write" | "content:create" | "content:edit" |
"content:delete" | "content:publish" | "comments:moderate" | "media:upload"
```

Check permissions in middleware and mutation handlers — not only in UI.

### Logout flow

1. Clear local session cookie.
2. Redirect to Keycloak logout URL with:
   - `post_logout_redirect_uri` = `{APP_URL}/` (home page)
   - `client_id` = your client ID
   - `id_token_hint` = stored id token (if available)

---

## Login Flow Diagram

```
Browser               anh.pw (Astro SSR)               Keycloak
   |                        |                               |
   |-- GET /dash ---------->|                               |
   |<-- 302 /auth?returnTo= |                               |
   |                        |                               |
   |-- GET /auth ---------->|                               |
   |<-- 200 (login page)    |                               |
   |                        |                               |
   |-- GET /auth/login ---->|                               |
   |                        |-- generate PKCE + state       |
   |                        |-- store in session            |
   |<-- 302 auth URL -------|                               |
   |------------------------------------------------------->|
   |                                              user logs in
   |<-------------------------------------------------------|
   |-- GET /auth/callback?code&state                        |
   |                        |-- validate state              |
   |                        |-- POST token (code+verifier)->|
   |                        |<-- access_token, id_token ----|
   |                        |-- GET userinfo -------------->|
   |                        |<-- sub, email, name ----------|
   |                        |-- upsert local user           |
   |                        |-- set session cookie          |
   |<-- 302 /dash ----------|                               |
```

---

## Security Requirements

- **PKCE (S256):** Required even for confidential server-side clients.
- **State parameter:** Validate on callback; reject mismatch.
- **Client secret:** Server-side only; never expose to browser.
- **HttpOnly cookies:** Prevent XSS token theft.
- **SameSite=Lax:** Default CSRF mitigation for session cookie.
- **Secure flag:** Added in production (`NODE_ENV=production`).
- **Timing-safe comparison:** Use `crypto.timingSafeEqual` for HMAC verification.
- **Email required:** Reject admin profiles without email.
- **Inactive users:** Deny access even with valid Keycloak login.
- **Rate limiting:** Protect auth endpoints from abuse (30 req/min/IP).
- **POST logout:** Avoid GET-triggered session termination.
- **Reader isolation:** `readerAuth` session key never grants access to `/dash`.

---

## Troubleshooting

| Symptom | Likely cause |
|---------|--------------| 
| "Configuration incomplete" on `/auth` | Missing env var, invalid URL, or `SESSION_SECRET` < 32 chars |
| Keycloak "Invalid redirect URI" | `APP_URL` mismatch vs registered redirect URI; wrong port (use 3512) or path |
| Callback fails after Keycloak login | Wrong `KEYCLOAK_CLIENT_SECRET`; PKCE/state expired or tampered |
| "Not authorized" after Keycloak login | No local user with that `keycloak_sub` and DB already has users |
| Stuck on `/setup/first-admin` | Session expired or `pendingBootstrap` missing — go through `/auth` again |
| Logout returns to Keycloak error | Missing post-logout redirect URI in client config |
| Login works in prod but not locally | `localhost:3512/auth/callback` not registered on Keycloak client |
| Reader login works but comment fails | `readerAuth` not set — reader callback may have failed |

---

## New App Setup Steps (Quick Reference)

1. Create realm on `https://auth.bizchain.vn` (or reuse `anh-pw`).
2. Create confidential OIDC client `{app-name}-web`.
3. Register localhost (`:3512`) + production redirect/logout URIs and web origins.
4. (Optional) Create reader client `{app-name}-reader` for social login.
5. Add env vars to the app (see above).
6. Implement `src/lib/auth/pkce.ts`, `config.ts`, `session.ts`, `constants.ts`, `permissions.ts`.
7. Implement auth routes: `login.ts`, `callback.astro`, `logout.ts` (and reader variants).
8. Add `users` migration. Add `commentors` migration if using reader auth.
9. Implement middleware protection + first-admin bootstrap.
10. Test locally. Deploy with production `APP_URL` and matching Keycloak client URIs.

---

## Out of Scope (Current Milestone)

- Automatic Keycloak role → local role synchronization
- Access token refresh in app session
- Keycloak session back-channel logout
- Machine-to-machine (client credentials) auth for APIs
- Multi-tenant isolation

Implement these only when the app explicitly needs them.
