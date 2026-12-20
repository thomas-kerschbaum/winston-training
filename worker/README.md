# Winston Training — push reminder Worker

This is the Stage 2 backend for reminders (see [`../specs/training-cadence.md`](../specs/training-cadence.md)).
It's a tiny **Cloudflare Worker** that runs every minute, reads your training plan from the Firebase
database the app already uses, and sends a Web Push when a reminder is due. iOS can't fire notifications
while the app is closed without a server doing this — that's the whole reason it exists.

**You deploy this once.** The app code is already done. These steps need your own accounts; nothing here
costs money (Cloudflare's free plan covers it with no card).

Everything runs from this `worker/` folder:

```bash
cd worker
```

You need **Node.js** installed (`node -v` should print a version). All commands use `npx`, so there's
nothing else to install globally.

---

## 1. Create a Firebase service-account key

This lets the Worker read your plan from the database.

1. Open the [Firebase console](https://console.firebase.google.com/) → your **winston-training** project.
2. Gear icon → **Project settings** → **Service accounts** tab.
3. Click **Generate new private key** → **Generate key**. A `.json` file downloads (keep it private — it's
   like a password for your database). Note where it saved, e.g. `~/Downloads/winston-sa.json`.

## 2. Log in to Cloudflare (free, no card)

```bash
npx wrangler login
```

This opens a browser to sign in / sign up for a free Cloudflare account and authorize the CLI.

## 3. Deploy the Worker

```bash
npx wrangler deploy
```

The first deploy prints your Worker URL, like `https://winston-push.<your-subdomain>.workers.dev`.
(The 1-minute cron schedule is already configured in `wrangler.toml`.)

## 4. Set the three secrets

Run these from the `worker/` folder. The first pipes your downloaded service-account file straight in
(replace the path with where yours saved); the others read from the local key file and `.dev.vars` that
were generated for you.

```bash
# a) the Firebase service account (point at your downloaded file):
npx wrangler secret put FIREBASE_SA < ~/Downloads/winston-sa.json

# b) the VAPID private key (from the gitignored worker/.vapid.local.json):
node -p "JSON.stringify(require('./.vapid.local.json').privateJwk)" | npx wrangler secret put VAPID_PRIVATE_JWK

# c) a trigger key for manual test runs (value is in worker/.dev.vars):
grep '^TRIGGER_KEY=' .dev.vars | cut -d= -f2- | npx wrangler secret put TRIGGER_KEY
```

Then deploy once more so the secrets are picked up:

```bash
npx wrangler deploy
```

## 5. Turn it on in the app & test

1. On your iPhone, open the app **from the Home Screen** (not Safari). If it isn't installed: Share →
   **Add to Home Screen**.
2. Go to ⚙️ → **Reminders**, turn **Notifications** on, allow the prompt. If asked, set a **family code**
   first (⚙️ Sync) — the server needs it; a private code is fine.
3. In **Weekly plan**, add a training slot a couple of minutes from now.
4. Close the app and wait — a reminder push should arrive, and keep re-nagging every few minutes until you
   start the session.

**Force an immediate run** (don't wait for the minute tick) — sends whatever is genuinely *due*:

```bash
curl "https://winston-push.<your-subdomain>.workers.dev/run?key=<TRIGGER_KEY>"
```

**Fire a sample of each notification type on demand** — no rigged plan/slot needed. The `/test` endpoint
sends a `[test]`-marked sample of the chosen type to every subscription in a room, bypassing the
due/throttle gate. Types: `plan` (planning nudge), `slot` (training-slot nudge), `all` (one of each).

```bash
# via the bundled runner (reads TRIGGER_KEY from .dev.vars; no curl):
node worker/test-push.mjs all <family-code>
node worker/test-push.mjs plan <family-code>
node worker/test-push.mjs slot <family-code>

# or directly:
curl "https://winston-push.<your-subdomain>.workers.dev/test?key=<TRIGGER_KEY>&room=<family-code>&type=all"
```

Both `/run` and `/test` require `TRIGGER_KEY` to be set as a Worker secret
(`npx wrangler secret put TRIGGER_KEY`) — without it they return `403`. A device must be subscribed
(reminders enabled on an installed PWA), and on iOS the push only shows on a Home-Screen-installed app.

**Watch the logs live** while testing:

```bash
npx wrangler tail
```

---

## How it works / notes

- **Data store:** the Worker reuses your Firebase Realtime Database. Each phone writes its push
  subscription + reminder settings to `rooms/<family-code>/subscriptions/<deviceId>`; the Worker reads the
  plan + slots, sends due pushes, and records `rooms/<family-code>/push/<deviceId>` timestamps so it
  doesn't spam. When you set the plan or start a session, the app writes that back and the nagging stops.
- **No database rules change needed** — the Worker uses the service account (admin), and each phone writes
  its own subscription under the room it's already authorized for.
- **Keys:** `worker/.vapid.local.json` (VAPID private key) and `worker/.dev.vars` are **gitignored** — keep
  them. The matching VAPID *public* key is committed in the app (`app.js` `PUSH_VAPID_PUBLIC`) and
  `wrangler.toml`. If you ever regenerate the VAPID pair, update both places.
- **Local dev:** `npx wrangler dev --test-scheduled` runs it locally; `.dev.vars` supplies secrets (add
  your `FIREBASE_SA` line there for local testing).
- **Cost:** Cloudflare's free plan includes cron triggers and far more than a family-sized app needs.
