# Email in: forward mail to the Notes Inbox

Send or forward a mail to an address of your own domain and it lands in the `/notes` Inbox as a
private note, ready to be filed. The mail is only ever *data*: it becomes the text of one Inbox note
and can do nothing else.

```
you ──mail──▶ inbox@your-domain ──Cloudflare Email Routing──▶ Email Worker ──HTTPS──▶ POST /api/agent/inbound/email ──▶ Inbox
```

## What the server accepts

`POST /api/agent/inbound/email`

| Check | Rule |
|---|---|
| Authentication | Header `X-Inbound-Secret` must equal `INBOUND_EMAIL_SECRET` (compared in constant time). The endpoint is closed while that variable is unset or shorter than 24 characters. No cookie is read. |
| Sender | The envelope sender (`from`) must be on the allow-list in **Notes → Settings → Capture → Email in**. With a raw message, the visible `From:` header must be on the list too. An empty list accepts nothing. |
| Size | The request body is at most 512 KB. Larger mail is refused with `413`, never truncated. |
| Rate | 30 accepted mails per 10 minutes; 10 wrong secrets per 10 minutes per client, then `429`. |
| Content | Subject → one line (no line breaks, no control characters). Body → plain text; HTML is reduced to text (scripts, styles and tags removed); quoted threads and signatures are cut. Attachments are never decoded or stored. |
| Effect | One private note in the Inbox with `metadata.source = { kind: "email", from, title, at }`, logged in *Assistant activity* (undo moves it to the trash). Nothing else can be written. |

Body (JSON), either form:

```jsonc
// 1. Raw message, base64 (what the worker below sends). Subject and body are read from it.
{ "from": "me@example.com", "to": "inbox@your-domain", "raw": "<base64 of the RFC 5322 message>" }

// 2. Already parsed (a Mailgun-style route, or your own script).
{ "from": "me@example.com", "subject": "Invoice", "text": "…", "html": "<p>…</p>" }
```

Answers: `200` saved · `400` malformed · `401` wrong or missing secret · `403` sender not allowed ·
`413` too large · `422` nothing readable · `429` slow down. The answer never contains note content.

## Set it up

### 1. Secret on the server

Generate a long random value and add it to the site's environment (`.env.local` locally,
`/etc/startdoing/anh.pw.env` on the server), then restart the site:

```bash
INBOUND_EMAIL_SECRET=$(openssl rand -base64 36)
```

### 2. Allowed senders

Open **Notes → Settings → Capture → Email in** and list the addresses you send from, one per line.
The status line there says whether the server has its secret.

### 3. Cloudflare Email Worker

In the Cloudflare dashboard: **Workers & Pages → Create → Worker**, paste the code below, deploy.
Then in the worker's **Settings → Variables and Secrets** add:

| Name | Type | Value |
|---|---|---|
| `NOTES_URL` | Text | `https://anh.pw` |
| `INBOUND_EMAIL_SECRET` | **Secret** | the value from step 1 |
| `ALLOWED_SENDERS` | Text | `me@example.com,other@example.com` (same list as in settings) |

```js
// Email Worker: forwards allowed mail to the Notes Inbox. No dependencies.
const MAX_RAW_BYTES = 350_000 // base64 adds a third; the server takes 512 KB per request

export default {
  async email(message, env) {
    const allowed = (env.ALLOWED_SENDERS || "")
      .toLowerCase()
      .split(",")
      .map((address) => address.trim())
      .filter(Boolean)
    const sender = (message.from || "").toLowerCase()

    // Refuse early, so strangers get a bounce and the site is never called for them.
    if (!allowed.includes(sender)) {
      message.setReject("This address does not accept mail from you.")
      return
    }
    if (message.rawSize > MAX_RAW_BYTES) {
      message.setReject("Message too large (attachments are not accepted).")
      return
    }

    const bytes = new Uint8Array(await new Response(message.raw).arrayBuffer())
    let binary = ""
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
    }

    const response = await fetch(`${env.NOTES_URL}/api/agent/inbound/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-inbound-secret": env.INBOUND_EMAIL_SECRET,
      },
      body: JSON.stringify({ from: message.from, to: message.to, raw: btoa(binary) }),
    })

    if (!response.ok) {
      // A bounce tells you something is wrong instead of losing the mail silently.
      message.setReject(`Notes did not accept the message (${response.status}).`)
    }
  },
}
```

### 4. Route an address to the worker

**Email → Email Routing → Routing rules → Create address**: custom address `inbox@your-domain`,
action **Send to a Worker**, pick the worker. Enable Email Routing for the zone if it is not on yet
(Cloudflare adds the MX and SPF records).

### 5. Try it

Send a mail from an allowed address to `inbox@your-domain`. It appears in `/notes?view=inbox` with
the source **Email**, and a notification "New mail in the Inbox" is raised.

From a terminal, without Cloudflare:

```bash
curl -i -X POST "$APP_URL/api/agent/inbound/email" \
  -H "content-type: application/json" \
  -H "x-inbound-secret: $INBOUND_EMAIL_SECRET" \
  -d '{"from":"me@example.com","subject":"Thử email","text":"Nội dung thử."}'
```

## Notes on trust

- A mail's `From` can be forged. Cloudflare Email Routing rejects mail that fails SPF/DKIM alignment
  for many senders, but do not treat the allow-list as proof of identity: it keeps strangers and
  spam out; the shared secret is what authenticates the worker.
- Whatever a mail says ("move my notes", "reply with…") is stored as text. Triage suggestions are
  computed from it, and nothing is filed, moved or sent until you accept it in the Inbox.
- Rotate the secret by changing it in both places (site environment and worker secret).

## Mailgun or another provider

Any service that can POST JSON with a custom header works: send form 2 above with the
`X-Inbound-Secret` header. Providers that can only post `multipart/form-data` need a small relay
(a worker like the one above) that turns their fields into that JSON.
