# Project Handoff — Winston Training

WRITE AUTHORITY — Winston Training 3: IN-FLIGHT (stub). Written by this automated bosun boot ritual (an agent write head), NOT by the operator.
BOSUN-INFLIGHT-STUB v1 | session=Winston Training 3 | author=agent-boot | opened=2026-12-17T23:46:24-05:00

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
stripped; legacy `potty`/`durations` fields are dropped from `localStorage` on load (no version bump,
still `version: 1`). **Deployed to GitHub Pages** at `https://thomas-kerschbaum.github.io/winston-training/`
(repo `thomas-kerschbaum/winston-training`, served from `main` root) — the family runs it as iPhone
home-screen PWAs. This folder is now the source of truth: `origin` is set and local `main` was
force-pushed over the repo's old unrelated history (session 2 close). **Deploy = push `main`** (Pages
auto-rebuilds; the network-first SW picks up new assets on next online load). Service worker cache is at
`winston-training-v12`, **bumped by hand** on each release (`sw.js`) — bump it before every deploy.

**Recent sessions** (cross-reference only; detail in `SESSION_LOG.md`):
- Winston Training 1 — adopted the project; seeded this handoff with current state, next-steps and anchors → SESSION_LOG.
- Winston Training 2 — reshaped to training-only (stripped daily-care; one-tap quick-log, today's-plan dashboard, day streak, progress bars; age in months+days); **first deploy to GitHub Pages** (set `origin`, force-pushed `main`) → SESSION_LOG.

---

## Next up (prioritized)

1. **Deploy is a manual two-step: bump `sw.js` cache, then `git push origin main`.** The remote + Pages
   now exist (done session 2). Highest remaining leverage: a tiny release step that bumps the cache and
   pushes in one action, so a deploy can't ship stale cached assets or a forgotten push.
3. **`DOG_NAME` / `BIRTHDATE` are hardcoded** in `app.js` (and names in `manifest.json` / `index.html`).
   If this is ever reused for another dog, factor these into one config spot.
4. **No automated tests** for the progression engine (the 3-D rules, Not started → Mastered). A few unit
   checks around `app.js`'s progression logic would make future edits safe.
5. **Data model is `version: 1`** with no migration path. Note a plan before any schema change so existing
   `localStorage` logs aren't lost.

> These are forward opens, not decisions made. Promote one to a spec in `specs/` before building it.

---

## Open Decisions

- _(None open.)_ The **remote-or-local-only** question is resolved → **remote**: the project is a public
  GitHub repo deployed to Pages (session 2). Firebase web-config is safe to commit (see `README.md`); no
  secrets are in the tree.

---

## Key Architectural Anchors (do not violate)

- **No build step, no dependencies, no backend.** Pure static files served as-is; keep it installable
  and offline-first. Don't introduce a bundler or framework without an explicit decision.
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
