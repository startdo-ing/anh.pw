# Generic Keycloak Integration Guide

This guide captures the authentication pattern proven in the url-shortener `management-web` app. Use it as a blueprint when adding Keycloak to a new app on a **different realm** (same Keycloak instance: `https://auth.startdo.ing`).

It is intentionally generic. Replace placeholders like `{app-name}`, `{realm}`, and `{client-id}` with your app-specific values.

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

## Recommended OIDC Flow

Use the **Authorization Code flow with PKCE (S256)**, server-side:

1. User clicks "Sign in with SSO".
2. App generates PKCE `code_verifier` + `code_challenge`, stores them in the server session along with a random `state` value.
3. App redirects browser to Keycloak `/protocol/openid-connect/auth`.
4. User authenticates at Keycloak.
5. Keycloak redirects to `/auth/callback?code=…&state=…`.
6. App validates `state`, exchanges `code` + `code_verifier` + `client_secret` at the token endpoint.
7. App calls the userinfo endpoint with the access token.
8. App provisions or loads the local user by `keycloak_sub`, then sets the local session cookie.
9. App redirects to the original destination (e.g. `/dashboard`).

**Do not use:** implicit flow, direct access grants (resource-owner password), or storing access tokens in the browser.

**Scopes to request:** `openid profile email`

---

## Keycloak Admin Console Setup

### 1. Create or select a realm

Each app gets its own realm (or shares a realm only if you intentionally want shared users/clients).

Example naming:

| App | Realm |
|-----|-------|
| url-shortener | `startdoing` |
| your-new-app | `{your-realm}` |

### 2. Create a confidential OIDC client

| Setting | Value |
|---------|-------|
| Client ID | `{app-name}-web` (e.g. `my-app-management-web`) |
| Client type | OpenID Connect |
| Client authentication | **On** |
| Standard flow | **On** |
| Direct access grants | **Off** |
| Implicit flow | **Off** |
| Authorization | **Off** (unless you need UMA/policy features) |

After saving, copy the **client secret** — you need it in app env vars.

### 3. Configure redirect URIs and origins

Use your app's public base URL (`APP_URL`) consistently everywhere.

**Local development** (example port 3000):

```
Valid redirect URIs:          http://localhost:3000/auth/callback
Valid post logout redirect:   http://localhost:3000/auth
Web origins:                  http://localhost:3000
```

**Production** (replace host):

```
Valid redirect URIs:          https://app.example.com/auth/callback
Valid post logout redirect:   https://app.example.com/auth
Web origins:                  https://app.example.com
```

Rules:

- Redirect URIs must match **exactly** (scheme, host, port, path).
- `APP_URL` in the app must match the browser URL you actually open.
- Register **both** localhost and production URIs on the same client.

### 4. Prepare users

- Every user who can sign in must have a **non-empty email** in Keycloak (the url-shortener app rejects login without email).
- Set passwords or connect your upstream identity source as usual.

### 5. Optional: reserve Keycloak role names

Define realm or client roles for future claim-to-role mapping:

```
{app-name}-admin   → local admin
{app-name}-member  → local member
```

You can assign these in Keycloak now, but the proven pattern keeps local DB roles authoritative until you implement explicit sync.

---

## Environment Variables

```env
# App base URL — must match browser URL exactly
APP_URL=http://localhost:3000

# Signed session cookie secret — at least 32 characters
SESSION_SECRET=replace-with-a-long-random-string

# Keycloak OIDC
KEYCLOAK_URL=https://auth.startdo.ing
KEYCLOAK_REALM={your-realm}
KEYCLOAK_CLIENT_ID={your-client-id}
KEYCLOAK_CLIENT_SECRET=replace-with-client-secret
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

### Module layout (suggested)

```
src/lib/auth/
  config.ts       # env parsing, issuer/endpoint URLs, logout URL builder
  keycloak.ts     # PKCE generation, auth URL builder, code exchange + userinfo
  session.ts      # signed HttpOnly cookie read/write
  constants.ts    # session keys, flash keys
  permissions.ts  # role → permission mapping
  messages.ts     # user-facing error formatting

src/pages/auth/
  index           # login page with "Sign in with SSO" button
  login.ts        # GET → generate PKCE/state, redirect to Keycloak
  callback.ts     # GET → validate state, exchange code, provision user
  logout.ts       # POST → clear local session, redirect to Keycloak logout
```

### Session cookie design

Store in a **signed, HttpOnly, SameSite=Lax** cookie:

| Key | Purpose |
|-----|---------|
| `auth.userId` | Local user ID for authorization lookups |
| `oidc.state` | CSRF state during login (temporary) |
| `oidc.codeVerifier` | PKCE verifier during login (temporary) |
| `oidc.returnTo` | Post-login redirect target (temporary) |
| `keycloak.idToken` | Used for RP-initiated logout (`id_token_hint`) |
| `pendingBootstrap` | First-admin setup payload (temporary) |
| `flashes` | One-shot error/notice messages |

Cookie flags:

- Add `Secure` when `APP_URL` starts with `https://`
- Typical max-age: 14 days
- Sign payload with HMAC-SHA256 using `SESSION_SECRET`

**Do not** put access tokens or refresh tokens in the cookie.

### Auth routes

| Route | Method | Behavior |
|-------|--------|----------|
| `/auth` | GET | Login landing page; show config errors if env incomplete |
| `/auth/login` | GET | Start OIDC flow |
| `/auth/callback` | GET | Complete OIDC flow |
| `/auth/logout` | POST | End local + Keycloak session |

Use POST for logout to avoid CSRF-triggered logouts.

### Middleware / route protection

1. Define a set of protected paths (e.g. `/dashboard`, admin pages).
2. On each request to a protected path:
   - Read session cookie.
   - If no `auth.userId`, redirect to `/auth?returnTo=…`.
   - Load local user from DB by ID.
   - If user missing or `is_active = false`, clear session and redirect to `/auth`.
   - Check permissions for admin-only routes.
3. Rate-limit `/auth/*` and bootstrap routes (e.g. 30 req/min/IP).

### Local user model

Minimum columns:

```sql
users (
  id            TEXT PRIMARY KEY,
  keycloak_sub  TEXT NOT NULL UNIQUE,  -- OIDC `sub` claim
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT,
  role          TEXT NOT NULL,         -- e.g. 'admin' | 'member'
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
)
```

Provisioning rules (proven pattern):

1. Look up by `keycloak_sub` first.
2. If found, update email/display name from Keycloak profile.
3. If not found, look up by email:
   - If email belongs to a **different** `keycloak_sub`, reject (prevent account linking attacks).
   - Otherwise insert new user with default role `member`.
4. Reject login if user is inactive.

Email normalization: lowercase before storage/comparison.

### First-admin bootstrap

For single-tenant apps with no existing users:

1. After first successful Keycloak login, if `COUNT(users) = 0`:
   - Store Keycloak profile in `pendingBootstrap` session state.
   - Redirect to `/setup/first-admin`.
2. User confirms; app creates first local user with role `admin`.
3. After any user exists, disable bootstrap route (redirect to dashboard).

Guard bootstrap with:

- Session must contain valid `pendingBootstrap` from a fresh Keycloak login.
- Atomic check: `COUNT(users) = 0` at insert time (race-safe).

### Permissions model

Define explicit permissions and map roles:

```typescript
// Example
ROLE_PERMISSIONS = {
  admin:  ["dashboard:view", "items:manage", "users:manage"],
  member: ["dashboard:view", "items:manage"],
}
```

Check permissions in middleware and mutation handlers — not only in UI.

### Logout flow

1. Clear local session cookie.
2. Redirect to Keycloak logout URL with:
   - `post_logout_redirect_uri` = `{APP_URL}/auth`
   - `client_id` = your client ID
   - `id_token_hint` = stored id token (if available)

---

## Login Flow Diagram

```
Browser                Your App                  Keycloak
   |                      |                          |
   |-- GET /dashboard --->|                          |
   |<-- 302 /auth --------|                          |
   |                      |                          |
   |-- GET /auth/login -->|                          |
   |                      |-- store state+PKCE       |
   |<-- 302 auth URL -----|                          |
   |------------------------------------------------->|
   |                      |                   user logs in
   |<-------------------------------------------------|
   |-- GET /auth/callback?code&state ---------------->|
   |                      |-- exchange code          |
   |                      |------------------------->|
   |                      |<-- access_token,id_token |
   |                      |-- GET userinfo --------->|
   |                      |<-- sub,email,name ------|
   |                      |-- upsert local user      |
   |                      |-- set session cookie     |
   |<-- 302 /dashboard ---|                          |
```

---

## Security Requirements

- **PKCE (S256):** Required even for confidential server-side clients.
- **State parameter:** Validate on callback; reject mismatch.
- **Client secret:** Server-side only; never expose to browser.
- **HttpOnly cookies:** Prevent XSS token theft.
- **SameSite=Lax:** Default CSRF mitigation for session cookie.
- **Email required:** Reject profiles without email.
- **No cross-linking:** One email → one `keycloak_sub`.
- **Inactive users:** Deny access even with valid Keycloak login.
- **Rate limiting:** Protect auth endpoints from abuse.
- **POST logout:** Avoid GET-triggered session termination.

---

## Troubleshooting

| Symptom | Likely cause |
|---------|--------------|
| "Configuration incomplete" on `/auth` | Missing env var, invalid URL, or `SESSION_SECRET` < 32 chars |
| Keycloak "Invalid redirect URI" | `APP_URL` mismatch vs registered redirect URI; wrong port or path |
| Callback fails after Keycloak login | Wrong `KEYCLOAK_CLIENT_SECRET`; PKCE/state expired or tampered |
| "No email address" | Keycloak user profile missing email |
| Wrong local user linked | Existing row with same email but different `keycloak_sub` |
| Logout returns to Keycloak error | Missing post-logout redirect URI in client config |
| Login works in prod but not locally | Localhost redirect URI not registered on client |

---

## New App Setup Steps (Quick Reference)

1. Create realm `{your-realm}` on `https://auth.startdo.ing`.
2. Create confidential OIDC client `{your-client-id}`.
3. Register localhost + production redirect/logout URIs and web origins.
4. Create test users with email addresses.
5. Add env vars to the new app (see above).
6. Implement auth modules following the checklist.
7. Add `users` table migration with `keycloak_sub`.
8. Implement middleware protection + first-admin bootstrap (if single-tenant).
9. Test locally against the shared Keycloak instance (no local Keycloak required).
10. Deploy with production `APP_URL` and matching Keycloak client URIs.

---

## What to Copy from url-shortener

Reference implementation files in this repo:

| File | Purpose |
|------|---------|
| `apps/management-web/src/lib/auth/config.ts` | Env validation, endpoint URL construction |
| `apps/management-web/src/lib/auth/keycloak.ts` | PKCE, auth URL, token exchange, userinfo |
| `apps/management-web/src/lib/auth/session.ts` | Signed cookie session |
| `apps/management-web/src/pages/auth/login.ts` | Start OIDC flow |
| `apps/management-web/src/pages/auth/callback.ts` | Complete OIDC flow + user provisioning |
| `apps/management-web/src/pages/auth/logout.ts` | RP-initiated logout |
| `apps/management-web/src/middleware.ts` | Route protection, bootstrap, rate limiting |
| `apps/management-web/src/lib/models/user.ts` | Local user upsert + first-admin creation |
| `docs/guides/KEYCLOAK-SETUP.md` | url-shortener-specific Keycloak admin steps |

Adapt naming (`KEYCLOAK_REALM`, client ID, role names, cookie name) for your new app. The flow and security model should stay the same.

---

## Out of Scope (Current Milestone)

These are documented as future work in url-shortener — do not assume they exist unless you implement them:

- Automatic Keycloak role → local role synchronization
- Access token refresh in app session
- Keycloak session back-channel logout
- Machine-to-machine (client credentials) auth for APIs
- Multi-tenant isolation

Implement these only when your new app explicitly needs them.
