#!/usr/bin/env node
// Generates a VAPID key pair for web push (Notes → Settings → Notifications).
//
//   node scripts/generate-vapid-keys.mjs [mailto:you@example.com]
//
// Add the three lines it prints to the server environment (.env.local for local
// runs) and restart. Keep VAPID_PRIVATE_KEY secret. Generating new keys later
// invalidates every existing push subscription: each device must enable push again.
import { createECDH } from "node:crypto"

const subject = process.argv[2] ?? "mailto:you@example.com"
if (!/^(mailto:|https:\/\/)/.test(subject)) {
  console.error("The subject must start with mailto: or https://")
  process.exit(1)
}

const ecdh = createECDH("prime256v1")
ecdh.generateKeys()

console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString("base64url")}`)
console.log(`VAPID_PRIVATE_KEY=${ecdh.getPrivateKey().toString("base64url")}`)
console.log(`VAPID_SUBJECT=${subject}`)
