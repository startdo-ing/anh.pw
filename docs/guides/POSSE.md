# POSSE cross-posting

Publish on [anh.pw](https://anh.pw), syndicate elsewhere. The dash composer checkboxes choose channels; credentials are env secrets (no OAuth UI yet).

## Quick verify

1. Fill the `POSSE_*` vars you need in `.env.local` (local) or `/etc/startdoing/anh.pw.env` on home (synced to the VPS on deploy), then restart the site.
2. Open **New post** (or edit) → sidebar **POSSE**. Configured channels show **ready**.
3. Click **Test credentials** (calls `POST /api/dash/posse/verify.json` with `mode: "check"`). Fix any failures before publishing.
4. Optional live smoke test (posts a short public message):

```bash
curl -X POST "$APP_URL/api/dash/posse/verify.json" \
  -H "Cookie: <your dash session cookie>" \
  -H "Content-Type: application/json" \
  -d '{"channel":"x","mode":"live"}'
```

5. Set `POSSE_DRY_RUN=0`. Publish a post with the desired checkboxes. The flash/toast includes a POSSE summary.

`GET /api/dash/posse/status.json` returns which channels are configured (never secrets) and whether dry-run is on.

## Environment variables

| Variable | Purpose |
|---|---|
| `POSSE_DRY_RUN` | `1` / `true` → log and skip real API posts |
| `POSSE_X_API_KEY` / `POSSE_X_API_SECRET` | X app consumer key/secret |
| `POSSE_X_ACCESS_TOKEN` / `POSSE_X_ACCESS_TOKEN_SECRET` | X user access token pair (OAuth 1.0a, Read and Write) |
| `POSSE_FACEBOOK_PAGE_ID` | Facebook Page ID |
| `POSSE_FACEBOOK_PAGE_TOKEN` | Long-lived Page access token with `pages_manage_posts` |
| `POSSE_ZALO_APP_ID` / `POSSE_ZALO_APP_SECRET` | Zalo app credentials |
| `POSSE_ZALO_ACCESS_TOKEN` / `POSSE_ZALO_REFRESH_TOKEN` | OA tokens (access ~1h; refresh ~3 months, single-use on refresh) |
| `POSSE_ZALO_COVER_URL` | Optional public image for OA articles (default `${APP_URL}/favicon.svg`) |
| `POSSE_LINKEDIN_ACCESS_TOKEN` | Token with `w_member_social` and/or `w_organization_social` |
| `POSSE_LINKEDIN_AUTHOR_URN` | `urn:li:person:…` or `urn:li:organization:…` |
| `APP_URL` | Canonical site origin used in post text (no trailing slash) |

Unset vars for a channel → that channel is skipped with “Not configured”.

## Per-platform setup

### X (Twitter)

1. Create an app in the [X Developer Portal](https://developer.x.com/) with **Read and Write**.
2. Under **Keys and tokens**, generate **Consumer Keys** and **Access Token and Secret** (user context).
3. Map them to `POSSE_X_*`. OAuth 1.0a user tokens are long-lived (preferred over short-lived OAuth 2.0 for env secrets).

### Facebook Page

1. Create a Meta app; add **Facebook Login** / Pages permissions: `pages_manage_posts`, `pages_read_engagement`.
2. Generate a **Page** access token for your Page (Graph API Explorer → exchange for long-lived).
3. Set `POSSE_FACEBOOK_PAGE_ID` and `POSSE_FACEBOOK_PAGE_TOKEN`.

### Zalo OA

1. Create an OA and a Zalo app; grant content / article permissions.
2. Complete OA OAuth to obtain `access_token` + `refresh_token` (see [Zalo OA token guide](https://www.beehexa.com/devdocs/devops/zalo-oa-tutorial-creating-access-token/)).
3. Put all four `POSSE_ZALO_*` values in env. When the app refreshes tokens at runtime it logs a warning — copy the new refresh token into env before the next process restart.
4. Prefer a real cover image URL via `POSSE_ZALO_COVER_URL` (public HTTPS).

### LinkedIn

1. Create a LinkedIn app; request Community Management / Share products as needed.
2. Obtain an access token that can create posts for you or your org.
3. Set `POSSE_LINKEDIN_AUTHOR_URN` to your person or organization URN and `POSSE_LINKEDIN_ACCESS_TOKEN`. Tokens expire — refresh manually in env until an OAuth UI exists.

## When syndication runs

| Action | Behavior |
|---|---|
| Create → Save & Publish | Persists `posse_channels`, then `crossPost` |
| Edit → Publish (draft → published) | Same |
| Dash Publish toggle | Uses stored `posse_channels` |
| Agent `publish: true` / publish endpoint | Uses stored channels (agent cannot set channels yet) |
| Save draft / already published save | No syndicate |

Payload is text only: title, optional summary, and `${APP_URL}/{slug}`.

## Troubleshooting

| Symptom | Check |
|---|---|
| Checkbox ticked but “skipped / Not configured” | Env vars missing; restart after editing env |
| Dry-run messages only | `POSSE_DRY_RUN=1` |
| X 401/403 | App permissions Read and Write; regenerate user access token |
| Facebook `#200` / permissions | Page token (not user token); `pages_manage_posts` |
| Zalo `-204` / token errors | Refresh token expired — re-run OA OAuth and update env |
| LinkedIn 401/403 | Token scopes + author URN match (person vs org) |
