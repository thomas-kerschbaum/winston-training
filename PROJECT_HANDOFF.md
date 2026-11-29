# Project Handoff — Winston Training

<!-- WRITE AUTHORITY — Winston Training N: no active head. -->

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

<One paragraph: the current gate / status. What's done, what's live, what's blocked.>

**Recent sessions** (cross-reference only; detail in `SESSION_LOG.md`):
<!-- One line per closed session, e.g.  - Winston Training N — <the work> → SESSION_LOG.
     Kept as a COMMENT until a real session exists (bosun 325): before a project records its first
     session, orient.mjs may scan this file for a session number, and a live example line carrying a
     number is indistinguishable from a real session, so the first head would skip the first number.
     The orient scripts now ignore comments; this one still names no digit, as a second guard. -->
- _(none yet — replace this line with the first closed session's cross-reference.)_

---

## Open Decisions

- <Open tree, tagged with a §topic if it touches the design. Keep this list short.>

---

## Key Architectural Anchors (do not violate)

- <Invariants this project must not break — e.g. the cwd-is-the-contract launch rule, the
  three-transport-layers separation, and cross-project writes default to inboxes; a joint write requires
  an explicit verified per-run mandate.>

---

## End-of-session discipline

Run the close-time forcing function (`AGENTS.md §4`): did a tree close? → collapse it to a one-line
SESSION_LOG pointer now. Did the design relationship or a project-wide ruling change? → reconcile the
rulings plane and affected lower authority, then rewrite the handoff hub/chunk. Crossed a review band? →
inspect truth/routing, rule elegance, whole-boot leverage and binding limits in the dedicated cleanup lane;
retain complete current text when that is the better result. Update rulings/handoff + SESSION_LOG in the
same pass; one logical lane = one commit.
