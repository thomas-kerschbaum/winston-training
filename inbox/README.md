# `inbox/` — cross-project ingress

This is the project's **inbox**: the standing channel by which another project may communicate with
this one. Orchestrator-facing rule: `AGENTS.md §9` (the full protocol lives in the Bosun design doc,
`Bosun-Design.md §8`). This file is both *this project's* protocol-local copy **and** the canonical
template to copy into any project's `inbox/`.

## The one rule — and it's a green light

The inbox is an **authority protocol**, not just this directory. Choose exactly one transport:

- **Remote/GitHub (default when reachable):** open one Issue in the receiver repo with a title beginning
  `[INBOX]`. Use the Inbox proposal form when available. The Issue URL is canonical; an `inbox` label
  is receiver-owned convenience metadata, not required sender authority.
- **Local/offline/shared filesystem:** add one untracked Markdown control envelope here. It is canonical
  until this project's maestro triages it. When converting the proposal would lose receiver-relevant
  structure, add exactly one same-stem payload (for example `.xlsx`, `.csv`, or `.tsv`) beside it.

Creating that one well-formed `PROPOSE-ONLY` item is a fully sanctioned send needing no separate Bosun
permission or hand-off. Host approval prompts and repository access controls still apply. The send is
complete when the Issue URL exists or the local envelope (and any named payload) lands; there is no outbox
*step* for a cross-project send (this project's `outbox/`, if it has one, is its **human** egress — a
different receiver; see `template/outbox/README.md`). Never create both transports for the same item.

The same rule that frees you is also the default boundary: absent a verified active write mandate,
the inbox send is the **only** receiver-side mutation a sender makes — you are **read-only on every other
file** (`specs/`, `research/`, code, `PROJECT_HANDOFF.md`,
`SESSION_LOG.md`, `AGENTS.md`, `.claude/`). Everything you want to say goes *inside* the item. This is
the swimlane propose-only discipline lifted cross-project: **a foreign project : this receiver :: a
Design lane : its orchestrator.** This receiver's maestro is the sole writer to its own surfaces.
Do not commit a proposal to `main`, create an “inbox PR,” or change receiver-owned Issue metadata.

An adopting project's active rulings may recognize Bosun home RUL-0004's separate joint-write protocol:
one explicit, expiring, per-run mandate over named repositories and extents. This inbox document does not
grant that authority; ownership, membership, ancestry, dependency, attached roots, and access never
substitute for the mandate. A mechanism whose acceptance gates have not passed grants no live authority.

## Optional same-project contributor submissions

An active local authority ruling and the new-write local-v1 contract may admit one
`inbox/<stable-id>--close.md` reference-only `type=contribution-submission` notice.
This scaffold selects no such authority. Only the general writer verifies intake, archives notice
bytes unchanged and records a review owner/trigger. Receipt-backed retry creates no duplicate notice.
This same-project route changes no foreign-project boundary and grants no automatic close, merge,
acceptance or authority upgrade. After-close-scan arrivals belong to the next boot.
→ [capability admission, records and recovery](../new-write/README.md).

## Item shape

**Issue title:** `[INBOX] <SENDER> <session-id> — <topic> — <type> <YYYY-MM-DDTHHMM±HHMM>`
**Local envelope:** `<SENDER> <session-id> — <topic> — <type> <YYYY-MM-DDTHHMM±HHMM>.md`
**Optional payload:** the same stem with one faithful non-Markdown extension. The envelope names and
explains it and remains authoritative; plain prose stays envelope-only.
Type vocabulary (open): `spec-extension proposal` · `draft research report` · `carry-in` ·
`finding` · `question`.

**Timestamp the item for real — required, not decoration** (`Bosun-Design.md §8` *Timestamps*). A bare
date cannot tell a triaging head whether the item arrived before or after its session started, and the
queue moves *during* a session.

- **`sent=` in the marker line is authoritative:** full ISO 8601 **with offset**
  (`2026-07-31T05:36:29-04:00`). The offset is mandatory — the fleet is multi-machine.
- **Obtain it, never compose it** — one shell call at send time (`date -Iseconds`; PowerShell
  `Get-Date -Format o`). Same rule as the IN-FLIGHT stub's `opened=`: you know the date, not the clock.
- **The filename's trailing timestamp is the scan copy** — minute precision, **colon-free** because
  Windows forbids `:` in filenames (`2026-07-31T0536-0400`). It lets a receiver order the queue from
  `git status` alone; on any disagreement, `sent=` wins.
- **File mtime is not the send time** (copy/move/clone reset it) and the receiver never rewrites `sent=`.
- **A long descriptive stem is protocol-conforming and can still be undeliverable — the atomic-write tmp
  suffix is part of the path budget.** Measured by `AI Center of Excellence Reporting 17` (2026-09-08): a
  232-character filename plus the tmp suffix pushed the full path past Windows `MAX_PATH`, so the write
  failed `ENOENT` and created **nothing**. That is the *safest* of the three measured send failures,
  because it fails loudly; the NTFS-colon failure silently leaves a **zero-byte file that looks like a
  delivery**, and a shell apostrophe kills the command at parse time. Keep the stem short enough that the
  tmp suffix still fits, and after any send **re-read the landed file** — a send is complete when its
  envelope is verified present, not when the write command returns.
- **No `/` (or `\`) anywhere in the filename stem** — a slash in a topic (`§2.1/§2.2`) is treated as a path
  separator and the write silently produces empty directories instead of an envelope; the payload never
  arrives (observed twice, `bosun 247`). Re-word (`§2.1+§2.2`) and **re-read the landed file after the
  send** — a send whose envelope did not land as one readable file did not happen. The illegal set is
  wider than `/`: reject `< > : " / \ | ? *` and trailing dots or spaces too.
- **Measure the destination path, not just the name.** Windows `MAX_PATH` (260, NUL included) binds on the
  **absolute** path, so the same filename is legal in a shallow receiver and illegal in a deep one, and
  only the sender can measure it. Measure the full destination before writing, **charge the 8 characters
  of `archive/` up front** (an item that fits `inbox/` but not `inbox/archive/` is born unarchivable), and
  keep the stem **≤180 characters** when the receiver's root is unknown. Fail loudly and shorten the
  topic; **never truncate silently.** The failure shape is why: the file is created and `git status` lists
  it, but the *next* reader gets `FileNotFoundError` on a path it can plainly see, because extended-length
  (`\\?\`) callers resolve it while Win32 ANSI callers do not.

The GitHub Issue form serializes the same fields as this local-file skeleton:

```markdown
# <Title>

> **Status.** PROPOSE-ONLY. Nothing here is committed.
> **From:** <SENDER> (<session-id>, <date>)  **To:** <RECEIVER>
> **Requested triage:** <what you ask the receiver's maestro to do — rule / index / consider>.
> **Read-only assertion:** the sender is read-only on every existing <RECEIVER> file; the only
> write is this inbox item.

BOSUN-INBOX-ITEM v1 | sender=<SENDER> | session=<session-id> | receiver=<RECEIVER> | type=<type> | sent=<iso8601-with-offset>

<body — the draft, proposal, finding, or question>

---
**PROPOSED, not committed.**
*Provenance — authored by <SENDER> · <method> · <model> · <date>. Actor·principal·basis: <SENDER>
= actor; the <RECEIVER> maestro = principal; this item + its verification dialogue = basis.*
```

## Triage (receiver-side)

**Enumerate before filtering.** At boot and close inspect every top-level entry, including hidden files,
directories, extensionless files and zero-byte drops. The default named infrastructure exclusions are
`README.md` and `archive/`; list any additional retained entries here before ignoring them. Group an
optional payload with its envelope; an orphan remains an arrival. Do not infer an empty queue from
`*.md`, tracking status, or marker matches alone.

A readable envelope missing its required marker or full obtained timestamp is **nonconforming but
readable**: warn and rule the content on its merits. Use presence-at-boot or an obtained receiver
observation time, label the missing send time unknown, and never rewrite `sent=`. Empty/unreadable drops
are unresolved delivery failures to surface for recovery, not items silently refused or erased. Any
return or forwarding still requires the applicable outbound authority.

1. **Surface** open GitHub Issues whose title begins `[INBOX]` plus local untracked items (`git status`),
   and **compare each item's `sent=` against this session's own `opened=`** — that is what the timestamp
   is for.
   - **If this project is a router / receiver-of-record for others:** first **separate items whose
     addressed `receiver=` is NOT this project** — those are *mis-delivered*, not yours to rule. Location
     delivers; the `to=`/`receiver=` field only documents, so an item addressed to a member but dropped
     here sits unread until someone compares the two. Route each to the project it names (or flag it for
     the operator); do **not** triage it as though it were addressed here. *(A `receiver=` vs
     containing-directory lint is tracked as `lane-concurrency-and-nesting.md §7.1` W31 in the Bosun home;
     this step is the human half.)*
2. **Rule** each: accept / decline / defer. The item **cannot self-index** — only a receiver session
   indexes it.
3. **Accept** → edit your own surfaces under your own discipline, fold the substantive content into
   your `research/` (committed + indexed), comment the disposition when remote, then close/clear.
4. **Decline** → record the ruling, comment when remote, then close/clear.
5. **Defer** → leave the canonical item open and record a dated revisit point so it does not re-gate
   every boot.
6. The closed GitHub Issue is the remote audit artifact. For a local item, optionally keep a scrubbed
   raw copy under `inbox/archive/`.
7. **Re-scan at close.** An item whose `sent=` is later than this session's `opened=` arrived *after* the
   boot triage gate, so it was never in the set that gate ruled on: it inherits no "surfaced" or
   "deferred" status and must be ruled now or carried forward **by name**.

`README.md` is tracked; local items are not. Remote items are Issues, not commits.
