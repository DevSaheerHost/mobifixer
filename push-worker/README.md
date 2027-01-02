# Mobifixer push sender

Sends two kinds of push while the app is closed, and deletes replaced device photos:

1. **Service app job reminders** from project `c24o-c038b`.
2. **Cashbook staff-edit alerts** from project `recat-auth-test` — when a staff member edits
   an entry, the shop owner's registered phones get a notification. Owner edits stay quiet.
3. **Cloudinary photo deletions** from `shops/{shop}/photoDeleteQueue` in `c24o-c038b`.

FCM does not schedule anything — something has to wake at the due time, find what is due and
send it. That is this Worker, on a one-minute cron. It reads each app's Realtime Database
directly, so there is no second copy to keep in sync.

Cloudflare's free tier covers this: cron triggers are included and no card is required.

---

## Setup

### 1. Get the public VAPID keys

**Service app (`c24o-c038b`):** Firebase console → **Project settings** → **Cloud Messaging**
→ *Web Push certificates* → **Generate key pair**. Copy the key (it starts `B…`) into `main.js`:

```js
const PUSH_VAPID_KEY = 'BPaste-your-key-here';
```

**Cashbook (`recat-auth-test`):** open the **Cashbook** Firebase project (not the service app
project!) → **Project settings** → **Cloud Messaging** → *Web Push certificates* →
**Generate key pair**. Paste that key into `cashbook/main.js`:

```js
const CASHBOOK_PUSH_VAPID_KEY = 'BPaste-the-cashbook-key-here';
```

Both keys are **public by design** and safe to commit. Until they are set, that app skips push
entirely and behaves exactly as before. The Cashbook settings toggle stays disabled with a
"Push notifications are not configured yet" hint until its key is present.

The Cashbook page and its service worker (`cashbook/sw.js`) use **relative paths**, so the
same code works from both hosts:

- `https://mobifixer.vercel.app/cashbook/`
- `https://devsaheerhost.github.io/mobifixer/cashbook/`

No host-specific config is needed.

### 2. Create service account keys

**Service app (`c24o-c038b`):** Firebase console → **Project settings** → **Service accounts**
→ **Generate new private key**. A JSON file downloads.

**Cashbook (`recat-auth-test`):** in the **Cashbook** Firebase project, do the same
(**Service accounts** → **Generate new private key**) and keep that JSON separate.

**Do not commit it, and do not paste it into a chat, an issue, or a message.** It grants read
and write access to the whole project — every shop's customers, phone numbers and amounts — and
lets the holder send push as you. It belongs in exactly one place: a Cloudflare secret.

If it is ever exposed, treat it as compromised immediately:

1. Google Cloud console → **Service Accounts** → the `firebase-adminsdk-…` account → **Keys**
2. Delete the exposed key id — this invalidates it at once, even for someone who already copied it
3. **Add key → Create new key → JSON**
4. `wrangler secret put FIREBASE_SERVICE_ACCOUNT` with the new one
   (or `CASHBOOK_SERVICE_ACCOUNT` for the Cashbook project)

`scripts/check.mjs` fails the build if a PEM private key or a service-account JSON is ever
committed, but it cannot help with a key pasted somewhere else — rotation is the only fix.

### 3. Deploy

```bash
cd push-worker
npx wrangler login
npx wrangler deploy

# Pipe the file in - do NOT paste at the prompt. The downloaded JSON is
# pretty-printed across many lines and that prompt reads a single line, so a
# paste stores "{" and the Worker throws on JSON.parse. Check the path matches
# the file you actually downloaded.
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT < ~/Downloads/your-service-account.json

# Cashbook project's own service account, same pipe-from-file rule.
npx wrangler secret put CASHBOOK_SERVICE_ACCOUNT < ~/Downloads/your-cashbook-service-account.json

# Short and single line, so typing this one at the prompt is fine.
# It enables the manual /run check below.
npx wrangler secret put RUN_KEY

# Cloudinary API key + secret for deleting replaced/removed device photos.
# Get the secret from Cloudinary Dashboard -> Settings -> Access keys -> Reveal.
# The key must have permission to call image/destroy.
echo -n '874813415147829' | npx wrangler secret put CLOUDINARY_API_KEY
printf '%s' 'YOUR_CLOUDINARY_API_SECRET' | npx wrangler secret put CLOUDINARY_API_SECRET
```

### 4. Check it

```bash
curl https://mobifixer-push.<your-subdomain>.workers.dev/health          # -> ok
curl "https://mobifixer-push.<your-subdomain>.workers.dev/run?key=YOUR_RUN_KEY"
```

`/health` now reports both projects under `cashbook` (parsed secret, token minting) and
`cloudinary` (`canDelete`, proven by destroying a dedicated 1x1 sentinel asset in
`mobifixer/service/__health_probe__`, recreated through the unsigned preset when missing —
the secret itself is never reported). A nonexistent public_id cannot prove delete permission:
Cloudinary returns 200 "not found" before checking permissions.
`/run` returns the sweep's own counts, so it says what actually happened:

| Response | Meaning |
|---|---|
| `{"shops":9,"due":0,"pushes":0,"pruned":0}` | Service reminders working. Nothing was due this minute. |
| `{"shops":9,...,"cashbook":{"shops":0,"queued":0,"pushes":0,"pruned":0}}` | Both apps swept; no Cashbook edit alerts queued. |
| `404` | `RUN_KEY` is unset or the `key=` does not match. |
| `500 SyntaxError … JSON` | A service account secret is truncated — it was pasted, not piped. |
| `500 oauth 400 …` | The JSON parsed but Google rejected the key: wrong project, or already revoked. |
| `{"shops":0,…}` | The credential cannot read `shops` / `users` — check the service account has Realtime Database access. |

Then the real tests:
- Service: set a reminder two minutes out, **lock the phone**, and wait.
- Cashbook: sign in as owner on a phone, enable **Staff Edit Alerts** in Settings, then edit an
  entry from a staff login and wait for the push.

---

## How a reminder travels

1. Someone taps **Remind** on a job → written to `shops/{shop}/reminders/{sn}`.
2. The browser registers for push and stores its token at `shops/{shop}/pushTokens/{deviceId}`.
3. Each minute this Worker reads the shop list (`?shallow=true`, so it stays small), finds
   reminders whose `dueAt` has passed and that are not yet `fired`, and sends one data-only
   FCM message per device.
4. `sw.js` receives the `push` event and draws the notification with the Mobifixer logo.
5. The reminder is marked `fired`, which also stops the in-app ticker repeating it.

Messages are **data-only** on purpose. With a `notification` payload FCM's own service worker
draws the notification and the icon, badge and tag would be out of our hands.

## How a Cashbook staff-edit alert travels

1. The owner opens **Settings → Staff Edit Alerts** and turns it on. The browser registers
   `cashbook/sw.js` (relative scope, works on both hosts), asks for notification permission,
   gets an FCM token for the Cashbook project, and stores it at
   `users/{shop}/pushTokens/{deviceId}` with `role: "owner"`.
2. A staff member edits an entry. `updateTransaction()` already knows the editor's role.
   Only when `role === "staff"` (owner edits do not) it appends a small note to
   `users/{shop}/pushQueue/{id}` with editor, date, entry type, changes and reason.
3. Each minute the Worker reads `users?shallow=true`, checks each shop's `pushQueue`, and sends
   a data-only FCM message to that shop's `pushTokens` rows where `role === "owner"`.
4. `cashbook/sw.js` receives the `push` event and draws the notification; tapping it opens or
   focuses that Cashbook host and goes to `#home`.
5. The queue note is cleared and dead tokens are pruned.

## How a replaced device photo is deleted

1. The app uploads the compressed photo to Cloudinary's `mobifixer_service` unsigned preset and
   saves its URL + `publicId` under `devices[].photos` in RTDB.
2. When a photo is replaced or removed (or an unsaved form is reset), the app writes the old
   `publicId` to `shops/{shop}/photoDeleteQueue` in RTDB. No Cloudinary secret is in the app or
   APK, and the shop's own authenticated write rule permits the queue.
3. Each minute the Worker reads each shop's queue, rejects any ID outside `mobifixer/service/`,
   calls Cloudinary's `image/destroy` with `invalidate: true`, and clears the queue entry. On
   failure the entry stays for the next run.

Both `pushTokens` and `pushQueue` live under the existing `/users/{shop}` node so the current
Cashbook rules / permissions continue to allow the app to write them. Signing out (or a staff
login on the same device) removes that device's token.

## Notes

- **Dead tokens are pruned.** When FCM reports a token as unregistered, that row is deleted, so
  old phones don't accumulate.
- **A reminder is marked fired even if delivery failed.** The in-app path still surfaces it when
  the shop next opens the app, and a reminder that retried forever would become spam.
- **Cost: nothing, and no card.** Cloudflare's free plan includes cron triggers. One run a
  minute is 1,440 invocations a day against a 100,000/day allowance. An idle run makes
  `2 + (number of shops)` subrequests for the service app; once Cashbook push is configured it
  adds `1 + (number of users)` for the Cashbook queue checks (12 at eleven shops/users, so ~23
  total at nine shops), still under the 50-per-invocation limit.
  FCM itself is free and unlimited on every Firebase plan, and the Realtime Database reads
  here are a few hundred bytes a minute. Nothing in this design needs a paid tier.
- **Watch this as the shop list grows.** The per-shop reminder read is what scales: past
  roughly 45 shops an idle sweep would hit the subrequest limit. The fix then is a single
  index node the app writes to (`pendingReminders/{shop}/{sn}`) so the sweep does one read
  instead of one per shop. Not worth doing at nine.
- **The OAuth token is cached for its full hour** rather than re-minted every minute. RSA
  signing is the only real CPU this Worker spends, and CPU per invocation is the tightest
  free-tier limit.
- **Accuracy.** A one-minute cron means a reminder lands within about a minute of its time.
  Cloudflare schedules crons on a best-effort basis, so treat that as "within a minute or
  two", not to the second.
- **Security.** `FIREBASE_SERVICE_ACCOUNT` and `CASHBOOK_SERVICE_ACCOUNT` are Cloudflare
  secrets, never in this repo. If either leaks, revoke that key in the matching Firebase
  console and generate a new one. Note that the databases currently have **no enforced
  security rules**, so push tokens — and all customer data — may be readable; that is tracked
  separately in `firebase/SECURITY-AUDIT.md`. Also remember owner-vs-staff is a client-side
  display role in Cashbook (staff share the owner's login), so the alert is an audit
  convenience, not a tamper-proof security control.
