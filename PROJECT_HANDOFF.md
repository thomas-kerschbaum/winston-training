# Project Handoff — Winston Training

WRITE AUTHORITY — no active head. Winston Training 4 CLOSED 2026-12-19T20:23:03-05:00 (arc 2: Worker `/test` notification-tester merged to `main`; Worker redeploy owed to pick it up — Next up #1). See `SESSION_LOG.md`.

Living document tracking **forward state** between sessions. Update at the end of every working
session. Keep entries terse; point to the design doc by `§` rather than restating it.

Active high-altitude project policy lives in `PROJECT_RULINGS.md`; this handoff carries only open ruling
reconciliation work and pointers. A ruling constrains but never replaces a specification.

> **Size budget: the read-page is the binding constraint — tokens, not KB** (`AGENTS.md §5`). Keep
> this file as a lean boot hub; use ~6K tokens as a review band once the project has enough state to need
> chunks. Review rule elegance and this file's share of the whole session boot set before moving text;
> token reduction is neither required nor sufficient.
> The authoritative check is pagination (if it spills to a second page, split it hub + on-demand
> chunks). **Recent-session entries are one-line
> cross-references** to `SESSION_LOG.md`, never paragraphs. **When a work-tree closes, collapse its
> handoff footprint to a one-line SESSION_LOG pointer in the same session.** This file answers
> *where we are now / what's open / what's next* — not how we got here.

---

## Current State

Winston Training is a **working, shipped-quality PWA** — a mobile-first puppy **training** tracker
(today's-plan dashboard, one-tap quick-log, skill-progression engine with the 3 D's, day streak,
visible progress bars, journal). Pure HTML/CSS/JS, no build step, offline-first via `localStorage`,
with **optional** Firebase Realtime Database sync for a shared multi-device log. **As of session 2 the
app is training-only** — all daily-care (potty + crate/park timers, bathroom/crate analytics) was
stripped; legacy `potty`/`durations` fields are dropped from `localStorage` on load (`version: 1`
through session 2; session 3 migrated the model to **`version: 2`**). **Deployed to GitHub Pages** at `https://thomas-kerschbaum.github.io/winston-training/`
(repo `thomas-kerschbaum/winston-training`, served from `main` root) — the family runs it as iPhone
home-screen PWAs. This folder is now the source of truth: `origin` is set and local `main` was
force-pushed over the repo's old unrelated history (session 2 close). **Deploy = push `main`** (Pages
auto-rebuilds; the network-first SW picks up new assets on next online load). Service worker cache is at
`winston-training-v15`, **bumped by hand** on each release (`sw.js`) — bump it before every deploy.

**Training-cadence feature — SHIPPED (session 3; detail → SESSION_LOG).** Purposeful weekly training with
reminders now reaches the family: **weekly plan** (focus skills + time budget + scheduled slots), **timed
start/stop sessions** with durations and week/7-day totals, a reminders-settings screen, and one-way `.ics`
export — plus a **Web Push backend** so reminders fire while the app is closed. Pages serves `v15`; the
**Cloudflare Worker** (`worker/`, `winston-push.winston-training.workers.dev`, 1-min cron) reads the plan
from Firebase and sends VAPID Web Push per device. Spec: [`specs/training-cadence.md`](specs/training-cadence.md).
**Reminders require a family code**; the "no backend" anchor was **amended (OD-4)** for this optional,
out-of-band Worker. *Operator still to confirm:* a push actually landing on an installed iPhone — the
backend is deployed and verified healthy (`/run` → `ok:true`), but no device had subscribed yet at close.
**Second server to redeploy:** the Worker deploys separately via `cd worker && npx wrangler deploy` (not
`git push`); its secrets live in Cloudflare + gitignored `worker/.vapid.local.json` / `.dev.vars`.

**Weekly planning — Sunday–Saturday + week selection — SHIPPED (session 4; detail → SESSION_LOG).** Weeks
run **Sunday–Saturday** and `weekKey` is the week's **Sunday date `YYYY-MM-DD`** (was ISO `YYYY-Www`; old
plans soft-migrate on load). The Weekly-plan screen has a **week switcher** (plan any week ahead) and an
**"Other weeks"** jump-list to reach/edit any current-or-upcoming plan anytime. The Worker uses the same
Sunday-date key (resolves the old §11 Sunday-vs-ISO mismatch) — **but the deployed Worker is not yet
updated: redeploy it (Next up #1)** so client and server agree before any device push goes live.

**Notification tester — SHIPPED to `main` (session 4 arc 2; detail → SESSION_LOG).** A Worker **`/test`
endpoint** + `worker/test-push.mjs` runner fire a `[test]`-marked sample of each push type on demand
(`node worker/test-push.mjs plan|slot|all <room>`), bypassing the due/throttle gate — to test notifications
without rigging a plan. **Not usable until the Worker is redeployed** (Next up #1): the endpoint only exists
in the new code, needs `TRIGGER_KEY` set as a Worker secret, and a subscribed device.

**Recent sessions** (cross-reference only; detail in `SESSION_LOG.md`):
- Winston Training 1 — adopted the project; seeded this handoff with current state, next-steps and anchors → SESSION_LOG.
- Winston Training 2 — reshaped to training-only (stripped daily-care; one-tap quick-log, today's-plan dashboard, day streak, progress bars; age in months+days); **first deploy to GitHub Pages** (set `origin`, force-pushed `main`) → SESSION_LOG.
- Winston Training 3 — training-cadence rebuild (weekly planning, timed sessions, reminders) + **Web Push backend** (Cloudflare Worker); merged to `main`, deployed to Pages (`v14`) + Cloudflare; on-device push test left to operator → SESSION_LOG.
- Winston Training 4 — **Sunday–Saturday weeks + week selection** (week switcher, "Other weeks" jump-list, `weekKey` → Sunday-date + migration, Worker aligned; Pages `v15`); **arc 2:** Worker `/test` notification-tester + `test-push.mjs` runner to fire each push type on demand; both merged to `main`, **Worker redeploy owed** → SESSION_LOG.

---

## Next up (prioritized)

1. **Redeploy the Worker (picks up `/test`), then confirm reminders on an installed iPhone.** Arc 2 added
   the `/test` endpoint, so redeploy once more: `cd worker && npx wrangler deploy` (and `npx wrangler secret
   put TRIGGER_KEY` if it isn't set — `/run` and `/test` 403 without it). Then the one manual step: on an
   installed Home-Screen PWA, set a family code + enable reminders to subscribe the device. Fire each
   notification type with `node worker/test-push.mjs all <family-code>` (or drop a near-future slot for a
   real due push). `npx wrangler tail` shows live logs. Pages already serves `v15` with the Sunday-date
   `weekKey`; no device had subscribed yet, so end-to-end push is still unverified.
2. **Move reminders/notifications into Settings (future build — operator-flagged, session 4).** Today the
   🔔 Reminders screen is a dashboard tile; it belongs under the ⚙️ settings surface, not on the home
   screen. **Also investigate a freeze seen while toggling reminders:** the app went to a blank
   background-only screen and only a delete + reinstall of the Home-Screen PWA recovered it — likely a
   push-subscribe / permission path throwing during `renderNotify`/subscribe (unverified). Reproduce with
   `wrangler tail` + Safari remote inspector before changing the notify flow.
3. **`DOG_NAME` / `BIRTHDATE` are hardcoded** in `app.js` (and names in `manifest.json` / `index.html`).
   If this is ever reused for another dog, factor these into one config spot.
4. **No automated tests** for the progression engine or the new planning/timing/Worker logic. A few unit
   checks (progression rules; `weekKey`; the Worker's nudge/tz logic) would make future edits safe.
5. **Stage-2 polish** (deferred, in spec §11): day math ignores DST; `uploadLocalToRoom` (backup import)
   overwrites room `subscriptions`. *(The Sunday-vs-ISO weekKey mismatch is resolved in session 4.)*

> These are forward opens, not decisions made. Promote one to a spec in `specs/` before building it.

---

## Open Decisions

Remote-or-local-only is resolved → **remote** (public GitHub repo deployed to Pages, session 2; Firebase
web-config is safe to commit, no secrets in the tree). Training-cadence decisions (full text in
[`specs/training-cadence.md §9`](specs/training-cadence.md)):

- **OD-1 push backend — RESOLVED (session 3): Cloudflare Workers** (free cron, no card). Built in `worker/`.
- **OD-2 — confirmed:** reminders **require a family code** (the server needs a shared place to read the
  plan). Enforced in the Reminders UI.
- **OD-3 — default kept:** both logging paths (quick-log + timed start/stop) stay; timing is optional.
- **OD-4 — open:** the "no backend" anchor is now relaxed for the *optional* push Worker. Decide whether
  this warrants a `PROJECT_RULINGS.md` ruling or stays a spec-local anchor amendment (below).

---

## Key Architectural Anchors (do not violate)

- **No build step, no dependencies, no backend — for the app itself.** The PWA stays pure static files,
  installable and offline-first; no bundler or framework without an explicit decision. **Amended session 3
  (OD-4):** one *optional, out-of-band* server is now allowed — the `worker/` Cloudflare Worker that sends
  Web Push — because iOS cannot fire while-closed notifications without one. It is a separate deploy, has
  no dependencies baked into the app, and the app degrades cleanly without it (reminders just don't fire).
- **All user data lives in the browser (`localStorage`), optionally mirrored to Firebase.** Offline must
  keep working; the cache is only a fallback (network-first for navigations, per `sw.js`).
- **The "family code" is the access key** for Firebase sync — treat it like a password; never log or
  expose it.

---

## End-of-session discipline

Run the close-time forcing function (`AGENTS.md §4`): did a tree close? → collapse it to a one-line
SESSION_LOG pointer now. Did the design relationship or a project-wide ruling change? → reconcile the
rulings plane and affected lower authority, then rewrite the handoff hub/chunk. Crossed a review band? →
inspect truth/routing, rule elegance, whole-boot leverage and binding limits in the dedicated cleanup lane;
retain complete current text when that is the better result. Update rulings/handoff + SESSION_LOG in the
same pass; one logical lane = one commit.
