# Spec — Training Cadence: weekly planning, scheduled reminders, timed sessions

<!-- BOSUN-SPEC v1 | id=training-cadence | disposition=stage1-accepted | evidence=stage1-implemented -->

**Status:** Stage 1 **accepted & implemented** (session 3; committed on `winston-training-3`). Stage 2 (push delivery) **code-complete** on Cloudflare Workers (OD-1), session 3 — client/SW verified in preview; **not yet deployed or tested on device** (needs the operator's Cloudflare + Firebase service-account setup). **Owner:** operator + write head.
**Supersedes:** nothing. **Touches architectural anchor:** *No backend* — not yet (Stage 1 stays inside it; the break is Stage 2 only, see §7, §9 OD-1).

---

## 1. Problem & intent

Winston's training today is **spontaneous**: the app logs what already happened but does nothing to make
training *happen on purpose*. The operator wants a **weekly cadence** — set a deliberate plan each week
(which skills, how much time, and *when*), then be **reminded** to both make the plan and carry out each
planned training slot, with the reminders escalating until acted on. The unlock is that **iOS 16.4+
installed PWAs can receive Web Push**, which the family already runs as home-screen apps.

**Intended reader:** the write head implementing this; the operator reviewing the design.

## 2. Scope

**In scope:** a weekly-plan model; a planning reminder (chosen day/time, re-nag until the plan is set);
specific training **slots** (datetime + skill(s) + intended minutes) with reminders that re-nag every few
minutes until a session is started; **timed** training sessions (start/stop → real duration) with
per-session and rolling-window (e.g. last 7 days) totals; an in-app **settings** surface for all
times/intervals; one-way **calendar export** (`.ics`); and the **push backend** that makes "while the app
is closed" reminders possible on iOS.

**Out of scope (unchanged):** the skill model, the 5-stage progression engine, the 3 D's rules, the
celebration/streak UX, Firebase family-code sync mechanics. Live two-way calendar API sync (not free/
simple — §8). The progression engine is **not** re-tuned by duration data.

## 3. The governing platform constraint (why the design is shaped this way)

iOS has **no local scheduling API** — Notification Triggers never shipped, and Background Sync / Periodic
Background Sync / Background Fetch are unavailable in Safari. A page's timers run only while it is open.
Therefore **any notification that must fire while the app is closed requires a server to send a Web Push
at that moment.** Every escalating reminder in §2 is a "while closed" reminder → a backend is mandatory
for them. (Prereq already met: the family uses the app installed to the Home Screen, the one hard
requirement for iOS Web Push.) Sources: Apple "Sending web push notifications in web apps and browsers";
WebKit/Safari lack of Notification Triggers, confirmed 2026.

## 4. Data model (additive; `localStorage` + optional RTDB mirror)

Current state is `{ version, skills[], sessions[], suggestSeed }`. Add two top-level keys and extend
`sessions`. **Bump `version` 1 → 2** with a soft migration (absent keys default; no data loss).

```
state.plans: { [weekKey]: Plan }        // weekKey = Sunday-date of the week, "YYYY-MM-DD" (session 4; was ISO "YYYY-Www")
Plan = {
  weekKey, createdAt, committedAt|null,  // committedAt set when the operator marks the plan "set"
  skillIds: [id, …],                     // this week's prioritized focus skills
  timeBudgetMin,                         // minutes/week they intend to train
  slots: [ Slot, … ],
}
Slot = {
  id, skillIds:[id,…], start,            // start = ms epoch of the intended training time
  plannedMin,                            // intended length
  status: 'scheduled' | 'done' | 'skipped',
  startedSessionId | null,               // set when a session is started from/for this slot
}

state.notify: {
  enabled,                               // master on/off
  permission,                            // mirror of Notification.permission
  planDay,                               // 0–6 (weekly planning nudge day)
  planTime,                              // "HH:MM" local
  planRenagHours,                        // default 2 — re-nag cadence until the plan is set
  slotRenagMin,                          // default 5 — re-nag cadence until the slot's session starts
  subscription | null,                   // FCM token or Web Push subscription (per device)
  tz,                                    // IANA tz so the server fires at local time
}

sessions[*] additions: startedAt, endedAt|null, durationMin (derived), slotId|null
```

**Session timing.** `startedAt`/`endedAt` are new; existing instantaneous logs backfill
`startedAt=endedAt=timestamp`, `durationMin=0`. One-tap "✓ Trained" stays an instant log (duration 0).
"Log with detail" gains **Start → Stop** so the session records real elapsed time. Aggregates derive at
read time: this-session minutes, rolling 7-day total, per-skill time.

## 5. Behavior

### 5.1 Weekly planning flow
- On first open after ship, and whenever no plan exists for the current `weekKey`, the dashboard shows a
  **"Set this week's plan"** card.
- Planning = pick focus skills (seeded from current suggestions/priority), set a weekly time budget, and
  add **slots** ("Tue 6:00pm · Loose-leash · 10 min"). Marking the plan **set** writes `committedAt`.
- First run also prompts for the **planning reminder** day+time and asks for notification permission
  (must be a user gesture; §6).

### 5.2 Reminders (server-sent; §6)
- **Planning nudge:** at `planDay`/`planTime`, if the current week's plan has no `committedAt`, notify;
  re-send every `planRenagHours` until set or the week ends.
- **Slot nudge:** when a scheduled slot's `start` arrives, notify; re-send every `slotRenagMin` until a
  session is started for it (`startedSessionId` set) or the slot is snoozed/skipped. Tapping the
  notification deep-links into the app's Start screen for that slot.

### 5.3 Timed session
- Start/Stop on the detail logger. On Stop, the normal 3-D/reinforcer/reflection capture + progression +
  celebrations run **unchanged**; the session additionally carries its duration and links to its slot.

### 5.4 Settings
- A Notifications settings surface (adjustable): master toggle, planning day/time, `planRenagHours`,
  `slotRenagMin`, permission status + re-request, and a per-device enable. Lives alongside the existing
  ⚙️ Sync screen.

### 5.5 Calendar export
- Each slot offers **Add to calendar** → a generated `.ics` VEVENT (title "Train Winston: <skill>",
  start, `plannedMin` duration, a 0-minute VALARM). Optionally one `.ics` for the whole week's slots.
  Fully client-side, no accounts.

## 6. Notification delivery architecture

**Client:** request permission on a user gesture (only works installed); on grant, obtain an FCM token /
Web Push subscription and write it under the family room in RTDB. The service worker (`sw.js`) gains a
`push` handler (show notification) and `notificationclick` handler (focus/►deep-link the slot).

**Server (scheduled worker) — Cloudflare Workers (OD-1):** a Worker with a 1-minute Cron Trigger. Every
minute — read each room's `plans` + `notify` + subscriptions from RTDB, compute due planning/slot nudges
per §5.2, send the push, and write a per-target `lastSentAt` back to RTDB to throttle the re-nag. The app
writing `committedAt` / `startedSessionId` back to RTDB is what **stops** the nag. This **reuses the
existing Firebase RTDB** as the shared schedule + throttle store.

**Worker ↔ Firebase auth:** the RTDB rules require `auth != null`, which a server can't satisfy anonymously.
The Worker authenticates with a **Google service-account** key (project `winston-training-4dd64`): it signs
a JWT via Web Crypto, exchanges it for an OAuth access token, and calls the RTDB REST API with admin
access. The service-account JSON and the **VAPID private key** are stored as Worker **secrets**; the VAPID
**public key** ships in the client. (Operator-supplied setup — see §12.)

**Split of work:** the write head writes all code (Worker + `wrangler` config, client subscription flow,
`sw.js` push/`notificationclick` handlers, RTDB schema, deploy guide) and generates the VAPID keypair. The
**operator** creates the free Cloudflare account, creates a Firebase service-account key, pastes the two
secrets, and runs the deploy — I provide exact copy-paste steps.

**Constraint — notifications require sync on.** Because the server must read the schedule and know the
device, enabling notifications requires a **family code** (the existing sync room). A single-device family
just uses a private code. Local-only devices cannot receive push (nothing server-side knows them). → OD-2.

## 7. Staged delivery (the anchor break is isolated to Stage 2)

- **Stage 1 — no backend, immediate value (stays inside the current architecture):** weekly-plan model +
  planning card, slot scheduling, `.ics` export, **timed sessions + duration aggregates**, the full
  notification **settings UI** (values stored), and in-app "due now" surfacing while the app is open.
  Zero backend; the *No backend* anchor is untouched.
- **Stage 2 — push delivery (the only part that breaks the anchor):** stand up the chosen worker, wire the
  client subscription + SW push handlers, implement the server re-nag logic. Everything in §5.2/§6.

Staging means the planning/tracking rebuild ships and is useful before any server exists, and the backend
is a clean, separable addition.

## 8. Backend options (grounds & alternatives) — see OD-1

| Option | Mechanism | Cost | Trade |
|---|---|---|---|
| **A. Firebase Cloud Functions (2nd-gen scheduled) + FCM** *(recommended)* | reuse the existing Firebase project; Cloud Scheduler triggers a function that reads RTDB and sends FCM web push | Blaze free tier covers family scale (~$0) **but requires a card on file** | one ecosystem, config already exists, FCM web-push is first-class; the only catch is enabling billing |
| **B. Cloudflare Worker Cron + Web Push (VAPID)** | a Worker cron (1-min) reads Firebase RTDB over REST and sends standards Web Push signed with VAPID | truly free, **no card** | most reliable free cron, but a second service + you implement VAPID signing yourself |

Both send only **user-visible** pushes (iOS forbids silent push) — fine here. **Calendar:** one-way `.ics`
is free and in scope; live Google/Apple API sync needs OAuth + backend upkeep → out of scope.

## 9. Open decisions

- **OD-1 — RESOLVED (session 3): Cloudflare Workers (option B).** No card required; a Worker cron reads
  Firebase RTDB (service-account auth) and sends VAPID Web Push. Chosen over Firebase/Blaze to avoid a card
  on file. Firebase RTDB is still reused as the data store.
- **OD-2 — notifications require a family code (sync on).** Owner: operator. Confirm acceptable, or we drop
  "while-closed" reminders for local-only devices. Return: before Stage 2 client work.
- **OD-3 — quick-log vs timed session.** Keep both (instant "✓ Trained" *and* Start/Stop detail), or make
  every session timed? *Recommendation:* keep both. Owner: operator.
- **OD-4 — anchor amendment.** The *No backend* anchor in `PROJECT_HANDOFF.md` is relaxed **only** for
  Stage 2 push delivery. Record the amendment (and whether it warrants a `PROJECT_RULINGS.md` entry) when
  the design is accepted.

## 10. Acceptance conditions (unbuilt)

**Stage 1:** create/edit a weekly plan with slots and a time budget; mark it set; Start/Stop a session and
see its duration + a 7-day total; export a slot to `.ics` and have it import into Apple/Google Calendar;
change all reminder times/intervals in settings and have them persist; progression engine behaves exactly
as today. `node --check app.js` clean; verified in local preview; data migrates v1→v2 with no loss.

**Stage 2:** on an installed iOS PWA, granting permission registers a subscription; the planning nudge
fires at the set day/time and re-nags every `planRenagHours` until the plan is set; a slot nudge fires at
`start` and re-nags every `slotRenagMin` until a session is started; marking done stops the nags; tapping a
notification deep-links to the right screen.

## 11. Evidence

**Stage 1 — implemented (session 3), verified in local preview (`python http.server`):** v2 data model +
soft migration (persists across reload); weekly plan with focus skills, time budget and slots; timed
start→stop sessions with a live clock and recorded `durationMin`; slot auto-marked done on save; dashboard
plan card + due "Now" slot + week/7-day totals; reminders settings persist; `.ics` export built (download
not click-tested); progression engine behaviour unchanged (celebrations fired correctly); `node --check`
clean on `app.js`/`sw.js`; SW cache v12→v13. **Not yet:** `.ics` import into a real calendar app on
device; notification permission on an installed iOS PWA (preview browser reported `denied`).

**Stage 2 — code-complete, unverified end-to-end (session 3).** Built: the Cloudflare Worker
(`worker/`, 1-min cron, Firebase service-account auth, tz-aware planning + slot nudges with re-nag
throttle, VAPID + aes128gcm Web Push in pure Web Crypto); client push subscription + per-device settings
write to `rooms/<room>/subscriptions/<deviceId>`; service-worker `push`/`notificationclick` handlers;
deep-link on notification tap; "reminders require a family code" gate; VAPID keypair generated (public in
`app.js`/`wrangler.toml`, private gitignored). **Verified:** client renders in preview, family-code gate
works, no console errors; `node --check` clean on `worker/src/index.js`, `app.js`, `sw.js`; SW v13→v14.
**Not yet verified (operator steps):** Worker deploy, secrets, and an actual push landing on an installed
iOS PWA — see [`../worker/README.md`](../worker/README.md). Known simplifications: planning-nudge week
uses a Sunday-based planDay against ISO `weekKey`; day arithmetic ignores DST shifts (±1h twice a year);
`uploadLocalToRoom` (backup import) would overwrite the room's `subscriptions` (re-enable re-subscribes).

**Session 4 — weekly-planning cleanup (on `winston-training-4`, unmerged).** Weeks now run **Sunday–Saturday**
and `weekKey` is the Sunday-date `YYYY-MM-DD` (client + Worker both updated — **resolves** the Sunday-vs-ISO
mismatch above; Worker needs `wrangler deploy` at ship). Existing plans soft-migrate on load (ISO key →
Sunday-week of that ISO week's Thursday). The Weekly-plan screen gained a week switcher (plan any week ahead)
and an "Other weeks" jump-list; any current/upcoming plan is editable anytime. Verified in local preview.
Operator-flagged for a **future** build (not done here): move the Reminders screen under Settings, and
investigate an app freeze (blank screen, fixed only by delete+reinstall) seen while toggling reminders.
