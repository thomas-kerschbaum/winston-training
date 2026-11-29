# Project Handoff — Winston Training

WRITE AUTHORITY — Winston Training 1: IN-FLIGHT (stub). Written by this automated bosun boot ritual (an agent write head), NOT by the operator.
BOSUN-INFLIGHT-STUB v1 | session=Winston Training 1 | author=agent-boot | opened=2026-11-29T11:35:39-05:00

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

Winston Training is a **working, shipped-quality PWA** — a mobile-first puppy training tracker (training
journal, skill-progression engine, daily care / potty + crate/park tracking, analytics). Pure
HTML/CSS/JS, no build step, offline-first via `localStorage`, with **optional** Firebase Realtime
Database sync for a shared multi-device log. The app is feature-complete per `README.md`; this session
adopted it into Bosun and recorded forward state. **No Git remote yet** — local `main` only; the
intended deploy target is GitHub Pages. Service worker cache is at `winston-training-v10` and is
**bumped by hand** on each release (`sw.js`).

**Recent sessions** (cross-reference only; detail in `SESSION_LOG.md`):
- _(none yet — replace this line with the first closed session's cross-reference.)_

---

## Next up (prioritized)

1. **Give the project a GitHub remote + deploy to GitHub Pages.** Highest leverage: enables backup,
   sharing, and the live install URL the README describes. Ask the AI to set up the remote and Pages.
2. **Service-worker cache versioning is manual (`winston-training-v10` in `sw.js`).** Decide whether to
   automate the bump (e.g. derive it, or a tiny release step) so a deploy can't ship stale cached assets.
3. **`DOG_NAME` / `BIRTHDATE` are hardcoded** in `app.js` (and names in `manifest.json` / `index.html`).
   If this is ever reused for another dog, factor these into one config spot.
4. **No automated tests** for the progression engine (the 3-D rules, Not started → Mastered). A few unit
   checks around `app.js`'s progression logic would make future edits safe.
5. **Data model is `version: 1`** with no migration path. Note a plan before any schema change so existing
   `localStorage` logs aren't lost.

> These are forward opens, not decisions made. Promote one to a spec in `specs/` before building it.

---

## Open Decisions

- **Remote or local-only?** Deploying to GitHub Pages means a public repo. Decide what (if anything)
  stays private before pushing. (Firebase web-config values are safe to commit — see `README.md`.)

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
