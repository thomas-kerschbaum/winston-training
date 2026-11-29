# AGENTS.md — Winston Training

This vendor-independent file governs every AI assistant here; vendor pointers MUST defer to it. The
**Bosun** home owns the harness's authoritative `Bosun-Design.md` and `playbook/`.

**A mobile-first, installable PWA for tracking a puppy's training (Winston, b. 2026-05-15): training journal, skill-progression engine, daily care/potty + crate/park tracking, and analytics.** Pure HTML/CSS/JS, no build step, offline-first via `localStorage`, with optional Firebase Realtime Database sync. There is no separate design doc; `README.md` is the closest overview.

**Solo, local-only for now (no GitHub remote yet; deploy target is GitHub Pages).** Without PR review, the close-out checklist is the only drift gate and is load-bearing.

---

## 1. Where to start (boot order)

Resolve opening intent first. Work openings are `bosun start`, `bosun work`, `start`, `work`, `wk`,
`wrk`, or `w`; chat openings are `bosun chat`, `chat`, `let's just chat`, `cht`, `ch`, `c`, or `ct`.
Interpret them in opening context, never as substring triggers. Clarify ambiguous or conflicting intent,
including an unresolved request to determine work or chat, before a write claim. Unqualified work keeps
the existing write default; explicit read-only work stays unnumbered until its first write. A fresh chat
does no write boot or stub/log/branch and loads only context needed for discussion. Chat in a numbered
session keeps that number and live claim; it does not close it. Before chat/read-only converts to write,
reconcile current authority and mint only if not already numbered; after close, reclaim that same number.
Reuse supplied effort and task
details in any order; ask only for missing required facts. Inbox-only follows the admitted send route;
new-write-only requires an active `authority.intra-project-write` ruling plus `new-write/README.md`, registers every intended file's exact
path before writing, and never silently upgrades to general write.
The installed start skill's opening reference supplies examples; these rules stand without that package.

Every work session reads, in order, **tiered — not whole** (this is the read-page rule, §5):

<!-- BOSUN-COORDINATOR-ENTRY v1 | hub=bosunhub.md | mode=additive -->

1. **`bosunhub.md`** — this project's coordination hub: purpose, authority relationships and module
   consultation map. The route is **additive**: this `AGENTS.md` remains the complete native floor, so a
   missing/unreadable hub is reported as a delivery gap and does not silently substitute a smaller
   contract.
2. **The authoritative design doc** (if any) — read its section headers, then only the sections your
   work touches. Linear-reading it every session is the largest avoidable context cost.
3. **`PROJECT_RULINGS.md`** — read the boot-sized project-wide policy plane whole. It sits above individual
   specs and never substitutes for them.
4. **`PROJECT_HANDOFF.md`** — the thin forward-state hub: status, open decisions, next opens.
   Read chunks only after a lane is chosen. Small boot documents are core harness behavior, not
   optional polish.
   New large/reused document families should use the hub+companion shape in [`specs/README.md`](specs/README.md); host-required
   compatibility entries (`AGENTS.md`, `SKILL.md`, `PROJECT_HANDOFF.md`) keep their native names unless
   you deliberately verify a staged split.
5. **This file (`AGENTS.md`)** — how to operate under the discipline.
6. **`SESSION_LOG.md`** (on demand) — historical detail; open only to reconstruct a past decision.
   Not part of the every-session boot.

If the plugin's SessionStart hook injected a project/registry one-liner, use it; don't re-derive it.

## Session identity (run at session start)

<!-- BOSUN-SESSION-RULE v4 — canonical; carry VERBATIM to every session-identity surface, never paraphrase -->

**SESSION = CHAT; ONLY A GENERAL WRITE CLAIM IS NUMBERED; A CONTRIBUTION IS NOT A SESSION.**
A chat is numbered when it claims the general pen, and at no other time. Explicit read-only and
new-write-only work stay unnumbered; a new-write contribution keeps its contribution ID (`nw-…`) for life.

- **Bare `bosun start` ⇒ write.** Unless explicitly read-only, routing-only, or propose-only: reconcile,
  mint the next number, register the stub, and claim the pen.
- **Explicit read-only ⇒ no number.** No stub, log, or branch; title it
  `Winston Training — READ-ONLY — direction · observer`.
- **Read-only ⇒ write numbers then.** Reconcile current state, mint next, stub, branch, and retitle.
- **Admitted new-write-only ⇒ a contribution ID, never a session number.** Before substantive writing,
  register the exact new files in one immutable contribution area. Write no standard stub, shared log or
  general Git state; isolated contributor Git requires explicit admission and a verified binding.
  A general writer later verifies the completed contribution and files it inside its own session's entry.
- **Same numbered chat ⇒ same session.** Never remint after a commit, merge, close, compaction, or redirect.
  A chat that contributed before claiming the pen keeps its one number; accepting its own contribution
  files it there.
- **Arcs are orthogonal:** many-to-many with sessions; never numbered or closed.
- **Per numbered general-write session:** one number and one `SESSION_LOG` entry; commits may be many.
  Each general write claim has one stub and one close. After a completed close, the same chat reclaims
  under its existing number with a fresh obtained timestamp. Accepted contributions are filed inside
  that entry, never beside it.
  **Two log entries from one numbered chat means this rule was broken.**

<!-- /BOSUN-SESSION-RULE v4 -->

> **The reopen edge case is easy to miss.** The canonical block now states the operative rule: the number
> and log entry are per session; stub and close are per claim. The full procedure and measured defect are
> in §4 → *the close-time forcing function*. Read it before resuming work in a chat already closed.

Only the **session** is serialized (see Bosun home `AGENTS.md` §Session identity +
ADR 0005/0007/0008/0009/0010):

- **Session** — one chat as a person experiences it, served today by one write-head context window;
  context-window facts are recorded under it but describe windows, not the session. Serialize and **number it**
  on a general write claim or accepted new-write-only completion: latest + 1 in registration order,
  prefixed with **THIS project's name** (`Acme 1`,
  `Acme 2`, …). Manage the reliable context band, not the advertised window.
  - **DO NOT** adopt another project's series — **never** number a session `bosun N` (that is the Bosun
    *home* repo's series; `bosun start` is only the harness command alias, not your prefix). **DO NOT**
    number the arc — only the session is numbered.
- **Write head** — the coherent subject with memory (you, or one writing head); **may span several
  sessions** via the handoff + log, so it is *not* numbered; it is the sole shared-state writer + sole integration committer. Isolated contributor commits require
  explicit admission and a verified binding; contributors never integrate or push.
  **Register its stamp FIRST** (ADR 0012): the operator declares `Model · Effort/Thinking · Context
  Notes` at session start (e.g. `Opus 4.8 · Extra · Claude Code · solo head`) — model first; Effort is
  the surface's UI label (Claude Code: Low · Medium · High · Extra · Max · Ultracode); Notes is free text.
  Omit undeclared fields, never fabricate (the head cannot introspect effort). **Load-bearing** (context
  management keys off the model) and **mandatory in every `SESSION_LOG` entry** — this project's empirical
  base. On Claude, `bosun start - <effort>` accepts the six labels above case-insensitively; effort never
  changes the write default, while explicit read-only wording wins mode.
- **Arc** — an *informal*, non-serialized pointer to a coherent scope of work; **never numbered or keyed**.
- **A general-write-capable child context is a separate numbered session**, not a suffix; read-only
  children and orchestrated sub-agents take no number. An admitted new-write-only child gets a
  contribution ID (`nw-…`) immediately and never a session number: a contribution is not a session, and
  acceptance files it inside the accepting session's entry.
- **Two write heads never run concurrently *in the same lane*** (a write conflict — forbidden; stop one,
  resolve sequentially). Disjoint declared lanes may (§8). **No `LANE_ROSTER.md` ⇒ no lanes ⇒ one head,
  whole project, total stop on any foreign general in-flight stub** — the default; most projects stay
  there. An admitted new-write record is not a general claim: surface it, but do not halt the general head.
- **Numbering with concurrent heads:** latest + 1 holds with **no live peer**. Booting while a peer is
  live in a disjoint lane, you **join that peer's number** with a `[lane]` bracket — key `(N, lane)`,
  series per boot **cohort** (`38 [cases]` ∥ `38 [corpus]`; next solo `39`). Two heads sharing a number is
  *correct* — do not renumber yourself or a peer.
- **Title** write: `Winston Training <N> — Model · Effort/Thinking — direction · structure`; read-only:
  `Winston Training — READ-ONLY — direction · observer`. Re-title on redirect/conversion.
- **First state the harness identity + freshness.** If a `Bosun harness harness@...` line was injected,
  say this session runs inside the Claude Bosun plugin harness and report the plugin check; if not, say it
  did **not** self-identify and do not assume plugin hooks / SessionStart title / Stop guards are active.
  On non-Claude surfaces, state the surface-specific layer (no Claude plugin-cache axis).
- **Initiate with `bosun start`** (`/harness:new-session`): bare means write; explicit read-only stays
  unnumbered until conversion. Title after boot (`/rename` in Claude; native UI elsewhere).

## 2. Environment facts (not a manifest)

Keep environment specifics in the design doc, not duplicated here. The facts that matter for the
discipline: your shell + platform; that **Node is on PATH** (the design-surface write-guard hook
needs it); the Claude Code CLI version. Add `BOSUN_DEPENDENCIES.json` only once real workflow
requirements exist, or use its explicit `state=none` form when a reviewed dependency-free claim matters —
add structure when pressure appears, never on spec. When the live declaration exists, run
`node scripts/bosun-dependencies.mjs --json` before claiming workflow readiness. Absence and the shipped
`state=example-only` carrier mean undeclared, not ready; receipt writing requires explicit
`--write-receipt`, and the resolver never installs anything.

## 3. Workflow

- **Branch + merge hang on the write head's body of work.** Work on one branch per coherent body of
  work, named `winston-training-N` by its opening session; the write head does a single `--no-ff` merge to
  `main` at its close (only after explicit operator approval), naming the head + sessions. (Local-only
  git is a fully supported fit — the harness's local-path marketplace needs no remote.)
  - **`git merge` does NOT read a message from stdin.** Its `-F` is `--file <path>`, so
    **`git merge -F -` with a heredoc fails** — `-` is taken as a filename. `git commit -F -` *does*
    accept stdin, and that asymmetry is the trap: the pattern that works all session for commits
    breaks on the one command that ends it. Write the multi-line merge message to a **file** and pass
    `-F <path>` (or use repeated `-m`). If it does fail, nothing is lost: the commits are already safe
    on the branch. This is a `git` argument asymmetry, **not** a shell or heredoc limitation.
- **One logical lane = one commit**, message convention `Winston Training N: <desc>`. Don't entangle
  unrelated changes.
- **Reconcile each session to the remote before moving on** (recommended checkpoint, not strictly
  required) — the session is the serialized boundary, so this makes an unreconciled session easy to spot.
- **Plan-don't-move.** Never relocate a live project folder; add new structure in place.

## 4. Maintenance discipline (the discipline contract)

Before declaring any session done:

1. **Update `PROJECT_HANDOFF.md` (forward-only hub), any touched handoff chunk, and `SESSION_LOG.md`
   (narrative) in the same pass.** If a handoff edit reads like a story, it belongs in the log or a
   chunk, not the hub.
2. **Collapse closed work-trees the same session they close — a collapse is a MOVE, never a deletion.**
   **Relocate the block verbatim into that session's own `SESSION_LOG.md` entry, then** leave a one-line
   `→ SESSION_LOG` pointer in the handoff with only forward residue beside it. **Check containment before
   collapsing:** if the block is not already substantially present in the log, relocating it is mandatory
   and deleting it is forbidden — sessions routinely write their close narrative *twice, in different
   words*, so the handoff copy is often the only copy of its own wording. And **a block may not be
   collapsed while it is the only home of live forward state**: extract the forward statements to their
   named companion first, then move the history. Growth in `SESSION_LOG.md` is free by design; the same
   words in the handoff are paid for by every boot. Un-collapsed trees are the monotonic growth that
   bloats a handoff — but an over-eager collapse destroys the record, and that is the more expensive error.
   **Preserve before shrinking:** read the whole removed block and its referenced residue; account for
   dates, triggers, open questions, dependencies and unfinished follow-through, including undated items.
   Keep each live item at a named current target reachable from the hub, preserving its owner (or unknown),
   timing and completion condition; retain uncertain items. Preserve removed history in an append-only
   log or provenance-bearing archive before removal — never substitute another collapsible hub block
   for that historical target. Open the targets and review the diff. In the existing log entry or commit,
   name the collapsed scope, live-item destinations and evidenced closures; disclose unread scope rather
   than claiming nothing else was live. Smaller size is no evidence of preservation.
3. **Recent-session entries in the handoff are one-line cross-references** to the log, never paragraphs.
   The two files are budgeted in **opposite** directions on purpose: the handoff is read whole by every
   session and is hard-capped, the log is read on demand and has **no** budget — so growth in the log is
   free and the same text in the handoff is paid for forever. **Misrouting is therefore an accuracy fault,
   not a budget one:** narrative that settles in the handoff makes the next boot read history as current
   state, so it moves to the log in the session that observes it.
4. **Reconcile against the design doc.** If a session drifts from the design, reconcile toward it or
   log it under Open Decisions. Never silently diverge.
5. **Reconcile entered/changed project-wide rulings** against every active/pending ruling in the same pass;
   never elevate spec-local detail or bypass speccing.
6. **Keep Open Decisions short** — finish one tree (design→do→verify→collapse) before opening the next.
7. **Code-map lives in a per-directory README** at purpose+entry-point altitude — never in the handoff.
8. **Hubs are interfaces, not archives.** A touched hub should state current frame, invariants, pointer
   map, freshness/close duty, and open decisions. Drain history/reference detail into companions,
   `SESSION_LOG.md`, or archives instead of growing the hub.

### The close-time forcing function (accuracy EVERY session; holistic review periodic)

**Close-out is OPERATOR-SIGNALLED; a write head never closes itself.** *When the chat ends* is not
observable to the head, so a head that infers it substitutes the nearest observable thing — *"I finished
the work"* — which is an **arc** ending. The doc steps are reversible; **retiring the marker is not**, since
it tells every other session the pen is free and the next boot then correctly mints over a live head. Three
states, and the head may enter only the middle one on its own judgment:

- **Held** — the default. Work, commit, report, hold the claim.
- **Checkpoint** (`checkpoint`) — accuracy + handoff + log + commit; **number, stub, marker and branch
  untouched.** Say *"the pen is still held."* An arc ending is a good moment for this.
- **Closed** (`fully close`, `close`, `close out`) — accuracy + commit + **marker retired**; the branch is
  left **unmerged** and the head asks.

**Optional automatic checkpoint progress:** when `BOSUN_PROGRESS.json` declares an enabled destination
and the operator's standing log-only grant, run `node scripts/session-progress.mjs --session="Winston Training N"`
after updating your own log at checkpoint and operator-signalled close. For a declared lane, pass
`--session="Winston Training N [lane]" --source=SESSION_LOG.d/<NNN>-<lane>.md`. Inspect JSON state: `published`, `pending` or `disabled`.
Publication adds immutable per-session fragments without code push, normal Git checks or recurring
Bosun approval. Missing permissions: prepare with `--prepare`, request only the narrowest host grant,
respect refusal, and continue locally. Credentials for GitHub Contents write are repository-wide;
offer a dedicated status repository or a security-owned HTTPS append endpoint if code access is too broad.
Adopters receive `BOSUN_PROGRESS.example.json` inactive. At integration the general writer folds accepted
remote progress into the one existing session entry, preserving provenance; never merge the progress
branch wholesale or infer write authority from status. [PROGRESS.md](PROGRESS.md) contains configuration
and endpoint protocol details. Local queues/receipts stay in ignored `.bosun/progress/`.

**Closing and merging are separate decisions with separate words.** Only the literal suffix **`mp`**
(`fully close mp` — *merge and push*) carries the approval §3 requires for the merge and push; never infer
it from *"and merge it"*, from habit, or from the branch looking ready. It is trivial to issue on purpose
and occurs in no natural sentence about finishing work — that is the point. `mp` means *perform the outward
reconciliation this repository actually has*: on a local-only project it is the merge alone, reported as
**complete**, never as an owed push.

**Optional contributor lifecycle.** The new-write contract offers local closure/intake/terminal
dispositions, but the active local ruling must explicitly select each capability before use.
Isolated Git/import and transferred contributor `mp` require separate verified implementation;
this scaffold selects neither. Shared integration stays general-owned. A notice never closes or
automatically merges a receiver. → [contract](new-write/README.md).

**Context pressure is not a close trigger.** A full window ends a window, not a chat and not a claim —
checkpoint and reboot into the same number. Ambiguity (*"let's stop here"*) is one short question plus a
checkpoint while waiting.

**Close-out ends the chat, not an arc** (§Session identity — one number and one entry per chat). Run it
**once**, when the chat ends; work continuing in this chat folds into the **existing** entry. Before
writing `no active head`, ask whether **you** are still live (a premature close-out destroys the evidence).

**If work resumes after a completed close-out, RE-CLAIM the pen exactly as a boot does** — a **fresh
obtained** `opened=`, both surfaces, and a re-scan after writing. This is the one place the *"one stub"*
reading misleads, so it is stated here rather than left to be inferred: **a second *claim* is a different
object from a second *number*.** The prohibitions that carry weight are on a second **number** and a
second **`SESSION_LOG` entry**; the stub and the close are **per claim**. While your marker is still live,
do **not** open a second stub — the one you hold is your claim. But after a correct close-out you retired
it, so there is **no live claim in the tree**: an unclaimed reopen is invisible to a peer's boot scan, and
the dirty close-out surfaces it then leaves read as *a closed session that left work uncommitted*. Use the
**fresh** timestamp, never the original `opened=` — an intersecting claim resolves by `opened=`, so a
stale one would beat a genuinely newer peer.

⚠ **This is a measured field defect, not a theoretical one.** Two projects: `SDSV 33` (three of four
reopens carrying no claim, plus a near-miss that almost committed a live peer's working tree) and
`Sam EGM Integration 59`.

**Accuracy always; curation by warrant.** This template teaches the Bosun home's model (RUL-0028,
superseding RUL-0010). Accuracy runs at every recording boundary: would the next reader read a lie?
Budget pressure is curation debt. It is a soft, accumulating warning, never a demand to shrink at the tail
of a spent session. Any session warranted for the review, because it holds the context it needs, may do
it, and no dedicated session is required. Review rule elegance and whole-session-boot leverage before
choosing retain, clarify, reconcile, restructure or drain; token reduction is not the acceptance test.
The project declares its review cadence and owner. A learner-oriented flavor may instead tie this work to
session boundaries as a declared simplification.
Attention debt counts elapsed cadences without observed advance; an undeclared cadence is an explicit
finding, not zero debt. No background job or additional writer is implied.

1. **Did a work-tree close?** → collapse its handoff footprint now — **move** the block into this session's
   log entry, *then* leave the one-line `→ SESSION_LOG` pointer (§4 item 2: a collapse is a move).
2. **Did the design relationship change?** → rewrite the relevant handoff line to the new now.
3. **Did a project-wide ruling enter/change?** → reconcile its lifecycle/precedence and affected authority,
   or name the pending conflict. Rulings never replace specifications.
4. **Crossed a review band / paginated on read?** → record the measured file's warning and cleanup-lane
   debt; warn, don't clean here. Check whether (1) or (2) was missed and fix that accuracy defect now, but
   size alone does not establish a miss. On the project's declared cadence, inspect minimality, coherence,
   named tensions, definedness, disclosure, whole-boot share and binding host/read-page limits. Apply item
   2's preservation check to every move; unresolved coverage means retain the text. Measure the file,
   never its pointer.
   **The harness reports two segments and they answer different questions:** `SIZE` is this question,
   `ROUTING` is (1)/(2) and is fixed now. Never answer a `ROUTING` finding with *"recorded, over budget,
   left it"* — a hub that keeps its closed narrative grows without bound while every rule is being
   followed correctly.
   **New-write scan (general writer only):** at boot, checkpoint and close, run
   `node scripts/new-write.mjs status --json` when `authority.intra-project-write` is active. Report every OPEN/COMPLETE/ACCEPTED/terminal/INVALID identity plus closure/delivery from
   the captured scan; accept only an explicitly reviewed COMPLETE identity, and leave later arrivals for
   the next scan.
5. **Is this session's work committed — or the non-commit recorded?** (1)–(4) are all *doc* questions, so a
   careful head can pass them with everything uncommitted. **Abstention is legitimate; silent abstention is
   not** — write *"uncommitted, because …"*. Check `git status --porcelain` (**never** `-s`/`--short`:
   cwd-relative); over sibling member **repos** run the plugin's `fleet-git-sweep.mjs`. Sharing a repo with
   siblings ⇒ commit per `§8c`. **Retiring the marker:** delete the line, or — if this project's manual
   mandates supersede-by-edit — use
   `BOSUN-INFLIGHT-STUB v1 | retired=<obtained-iso> | Winston Training <N> closed; see WRITE AUTHORITY` and do
   not explain the live field pair in copyable field form. A retirement that keeps that pair reads as a
   live whole-project claim and halts the next boot. **Commit *ordering*:** retire the IN-FLIGHT marker only *after* this
   commit — keep it as `state=committing` while you write the narrative — or a closing head goes invisible
   to an accidental second boot (a new chat in the same repo) during its own close-out.
6. **Did this session surface a question only an external person can answer — or did an answer arrive?**
   → file it in the right audience file **now** with its **interim choice**, or set the precise return
   status (`open — never sent` vs `conveyed <date>` vs `responded, not answered` vs `answered`: send vs
   chase, responded vs answered). The local contract and audience-file shape are in
   [`external-questions/README.md`](external-questions/README.md).
7. **LIVE registry row drift?** With `registry_root` set, reconcile this project's `active-projects.md` row
   (rename / path / posture / new high-water mark) or record the non-update — the SessionStart hook only
   *echoes* it (with a path-drift nudge), so nothing else does. Silent otherwise.

## 5. Doc budget (tokens are binding; KB is a proxy)

Size every **routine-load** doc (handoff, AGENTS, a spec's banner+§-index) to **one Claude `Read`
hop (~25K tok)**. KB is a labeled proxy only (`tokens ≈ bytes / 2.4` for dense agent-docs — KB
undercounts their tokens ~1.7×). **The authoritative check is pagination:** if a session-start read
forces a *second* `Read` page, the unit is over budget → split it **hub + on-demand chunks** (hub
≤ ~6K tok review band; chunk ≤ ~25K tok) under a warranted curation claim when splitting preserves the
rules and improves the whole set. Accuracy stays mandatory at every close.
The plugin's Stop-hook `check-doc-budget` is an offline warn-only
nudge against a token ceiling; pagination is the exact signal. Soft targets are review bands, not
minimization quotas. Include the host prompt, tools/MCP schemas, skill descriptions and boot-management
cost when evaluating leverage; a full skill body is on demand, while its description is resident.
For specification structure, lifecycle, preservation and examples, use the self-contained
[`specs/README.md`](specs/README.md) contract. Generated sidecars or retrieval indexes may help navigation,
but the human-maintained specification entry remains authoritative.

## 6. Coding / operating posture

- bulletproof > elegant > simple; no unnecessary abstractions (three similar lines beat a premature
  abstraction); no defensive validation past system boundaries; no comments unless the WHY is
  non-obvious; no backwards-compat hacks unless asked.
- **Ground external claims — TurAIbian is the house standard.** Any research/spec/ADR claim leaning on
  outside evidence is cited to a **retrievable** source or flagged `{RESEARCH NEEDED: …}` — never a
  confident assertion with no basis; footnotes use **sequential integers**, never named labels. The
  standard is **TurAIbian** (Chicago/Turabian notes–bibliography + AI-grounding), spelled Tur-AI-bian on
  purpose — **never regularize it to "Turabian".** Apply/check with **`/harness:turaibian`** (advisory
  `check-turaibian.mjs` catches footnote/spelling slips). *Some* ground-truth standard always runs —
  "off" is not valid.
- **Launch from the project root** (`cwd` is the contract — config loads only from the launch dir's
  `.claude/`). Enforcement is surface-conditional: in Claude Code Desktop the app's per-project `cwd` is
  it; on any terminal/CLI there is none, so a shell-profile launcher is — never bare `claude` from home.
- **When you hand the operator a command, name its surface — never assume it** (surfaces in
  `CLAUDE.local.md`); a command in the wrong surface silently does nothing. A **Claude Code in-app
  command** is a slash command (`/rename`, `/plugin`) typed into Claude Code (also where a restart loads a
  plugin update); a **terminal shell command** (`claude …`, `git`, `node`) runs in a terminal — name
  *which* shell when syntax differs — and check `CLAUDE.local.md` for what this machine actually runs
  rather than assuming the oldest shell available. Writing for a shell the operator does not use is its
  own defect: the handed command is needlessly contorted for no benefit. When an action has both forms
  (`/plugin` vs `claude plugin update`), say which.
- **Terminal commands are launch-independent** — prefix with `cd "<project root>"` or use absolute paths
  (Desktop and fresh terminals start from a clean/home `cwd`). The AI's own tool inherits the launch cwd;
  this and the surface rule are about commands **handed to the human**.
- **Share local files as working links, folder first** (offered by the Bosun core; keep, edit or delete).
  When you share a local file or folder with a person, give working links: the container folder first, then
  each item. Get the links from `node scripts/bosun-link.mjs <path>…` and paste its output; never type a path
  or a URL yourself. Put them in the text before any question. A relative path, a bare path or a path in
  backticks is not a link: a relative link opens only while the agent's working directory has not drifted, so
  do not `cd` inside agent shell commands either.
- **The bottom of the chat is the person's** (offered by the Bosun core; keep, edit or delete). When a turn
  needs the person, end it with two sections, each under a heading line of its own: "Important files", the
  folder-first listing; then "Your turn", the concrete request in ordinary text. The request links only the
  document it asks the person to use, in the sentence that names it; for several documents, put them in one
  folder and link the folder. Never repeat the listing in the request. Give each once; put nothing after them.
  One builder call prints both: `node scripts/bosun-link.mjs --request "<action naming {1}>" <path>…`.
- **File content goes through the dedicated read/edit/write tools, not through the shell** — Read over
  `cat`, Edit over `sed`/`awk`, Write over heredoc redirection. This is the host's own documented
  guidance, and on Windows it also avoids a silent-failure class: with `core.autocrlf=true` and no
  `*.md` rule in `.gitattributes`, Markdown is CRLF in the working tree, so a `sed -i` or heredoc write
  emits LF and can **no-op or mix line endings while still exiting 0**. The edit tools normalize endings
  and give one reviewable diff per file. **Assert the result rather than trusting the exit code.**
  Heredocs remain fine for multi-line *arguments*, such as `git commit -F -`.

## 7. Vendor pointer files

`AGENTS.md` is canonical. `CLAUDE.md` is a thin pointer that imports / defers to it
(`@AGENTS.md` + Claude-only notes). Any `.cursorrules` / `.gemini/` follow the same pattern.

## 8. Single-orchestrator swimlane (default posture)

**Default: one orchestrator** — a single session does the work and is the sole writer to shared docs and
sole committer. Solo single-session cadence already *is* this model. Fan out sub-agent writers only when
work is logically independent; the harness ships two role contracts as tool-allowlist-enforced lanes:
- **Design lane** (`Read, Grep, Glob, WebFetch` — no `Edit`/`Write`/`Bash`): cannot mutate source or
  spawn a subprocess; RETURNS proposed content for the orchestrator to write.
- **Operational lane** (full tools, `isolation: worktree`): owns code/test surfaces; the design-surface
  write-guard + a worktrees-scoped `permissions.deny` keep it off the spec, `research/`, and singletons.

Those are **role** lanes under **one** head (one number, **no** bracket — still exactly one writer).
Everything below is the separate case of **two independent heads**.

### 8a. Concurrent heads in disjoint lanes — opt in with `LANE_ROSTER.md`

**Default: your project has no lanes.** Then one general head owns shared state, and any foreign general
IN-FLIGHT stub means **STOP** — go read-only and surface it (not merely skip writing your own stub).
An admitted new-write-only contributor is not a second general head: its exact immutable extent is its
unique registered session area, so surface its OPEN/COMPLETE/ACCEPTED record without halting general work.

> **When you surface a collision, LEAD WITH PLAN A: *"please attempt to have the session properly
> close."*** Make it the default recommendation and the **first** option you offer, not one of several
> weighed evenly — **almost every real instance is a session someone believed had closed and which
> needed to close.** It is also the cheapest route to sufficient context: the holding session is the one
> place the missing context already exists.
>
> **Plan B, only when Plan A is unavailable** — the session is deleted, on another machine, or another
> person's. The binding constraint is then **access, not session length**, and access **can be worked
> around**. Before retiring another head's claim, make a **reasonable effort to acquire reasonably
> complete context**: its stub fields, its session-log entry, its branch, and whether the close-out
> commit it names ever landed. Then retire it **recording what you could not reach** — *no record found*
> is not *recorded as not done*. Effort scales with the cost of the action, and retiring a live claim is
> the expensive end. **Never age a claim out; never clear one silently.**

To run two heads at once, declare a partition in **`LANE_ROSTER.md`** at your project root — **its
presence is the declaration** (no enable flag). One table plus two rules:

| Lane id | Write extent | Purpose |
|---|---|---|
| `cases` | `cases/**`, `specs/cases-*.md` | per-case working material |
| `corpus` | `corpus/**` | corpus curation |

1. **Extents are path prefixes/globs, never prose** — a booting head decides intersection by comparing
   lane ids against this table, without understanding the work.
2. **Do not nest extents.** Nested extents **intersect** — fail closed, no exclusion escape hatch;
   repartition into disjoint globs.

Lane ids must be **filename-safe** (they land in fragment filenames) — the only constraint.

At boot, read the roster right after the handoff, derive your lane from **the roster + the operator's
direction** (never from `cwd`, folder names, or pane titles — `cwd` governs config loading, never write
authority), and compare against any foreign stub's `lane=`:

| What you find | Verdict |
|---|---|
| foreign lane **intersects** yours | **STOP** |
| foreign lane **disjoint** from yours | **proceed** — say so aloud, naming the peer, its lane, and yours |
| foreign stub with **no `lane=`** | **halt** — absent = whole-project claim |
| partial / unclosed `SESSION_LOG` entry | **halt**, always |

Two safety rules bind whenever a second head is possible — **neither optional**:

- **Read-after-write.** After writing your stub, **re-read both forward surfaces** (a peer may have
  claimed inside your boot window). On an intersecting same-number claim, the **later `opened=` yields**
  — withdraws and re-declares; both heads reach this independently, no negotiation. So the stub write is
  a **merge-aware edit, never a blind append or whole-file write** (which would destroy the peer's stub).
- **Re-scan before asserting "no active head."** Boot-time solo status has a shelf life. Before any "no
  active head"/CLOSED line at close, re-scan **fragment-aware** (`HANDOFF_FRAGMENT_*.md`,
  `SESSION_LOG.d/*.md` — not only singletons; a fragment-mode peer never touches them). On a non-clean
  result write *"peer `<N> [<lane>]` still live"* and leave the authority line to the last head out. This
  prevents the inverse of a stale stub: a **live head declared dead**. **Always scope it: "no active head
  *in this project*"** — your scan covers your surfaces only, and among repo-sharing siblings several
  unscoped lines are each true about themselves and collectively misleading.

**Enforcement is advisory.** Nothing blocks a head that ignores the roster; the stub **advertises intent**
("already doing this, don't duplicate it"), it does not prevent corruption, and neither stub age nor a
zero-commit branch is evidence a peer died. For surfaces that need structural isolation, give a head its
own **git worktree** — an escalation, not a default.

> ⚠️ **Never `claude --worktree` / `git worktree add` if `git rev-parse --show-toplevel` run from this
> folder answers with a directory ABOVE it.** It then resolves against **that** repository and checks out
> the **entire enclosing tree** — every sibling — into `.claude/worktrees/`, silently copying never-commit
> material (client documents, licensed corpora, NDA scope) into a git-visible path.
>
> ```sh
> [ "$(git rev-parse --show-toplevel 2>/dev/null)" = "$PWD" ] \
>   && echo "own repo — worktree safe" || echo "NOT your repo — worktree UNSAFE"
> ```
>
> **The hazard is physical, not role-based.** An earlier form of this paragraph conditioned the ban on
> being a *member of a fleet-parent router* — a role a project can lose while the hazard remains, and a
> role most projects never had, which made the rule read as false and invited its deletion. **A rule that
> states the wrong reason gets removed by the next cleanup pass and is then missing on the day the reason
> returns.** One command answers it; state the check, not the relationship.

### 8c. Sharing one repo with sibling projects — the git posture is UNCONDITIONAL

**This should be rare: your project normally has its OWN repo, and a router sits *over* sibling repos**
(Bosun home `Bosun-Design.md §4.0`). If you do share one `.git`, the posture below **binds always — not
only when you think a sibling is live**: a dead head's uncommitted work is destroyed exactly as thoroughly
as a live one's. Never-commit material (client documents, licensed corpora, NDA scope) belongs in a repo
that is never pushed — a repo boundary enforces that; a sentence does not.

```bash
git add "<ThisProject>/"                        # REQUIRED — a pathspec commit omits untracked files
git status --porcelain "<ThisProject>/"          # verify: this, not the index, is what lands
git commit "<ThisProject>/" -m "Winston Training N: …"  # pathspec — never a bare `git commit`
```

- **Path-scoped `add` only, never `-A`/`.` — and that alone is NOT enough.** Path-scoping the `add` does
  not path-scope the `commit`: a bare `git commit` commits the whole index, swallowing a sibling's staged
  work under *your* number. Nothing errors — **that is why the commit takes a pathspec.**
- **No whole-tree git, ever:** `clean`, `checkout -- .`, `restore .`, `stash`.
- **Expect `.git/index.lock` — retry, do not STOP.** A lock is a sibling running git, not a peer collision.
- **A pathspec commit takes your path's WORKING-TREE state, ignoring the index** — verify with
  `git status --porcelain "<ThisProject>/"`, **not** `git diff --cached`.
- **`git status --porcelain` is repo-wide from any `cwd`** — sibling dirtiness, no cross-project read.
  Never `-s`/`--short` (cwd-relative; first-segment parsing yields `..`).

**A sibling head is an *index co-writer*, not a *doc peer* — never halt for one.** Halting is for a stub in
**your own** surfaces. Rationale → the Bosun home's `specs/write-coordination-strategies.md §2.5`.

### 8b. The commons — the two singleton docs sit outside every lane

`PROJECT_HANDOFF.md` and `SESSION_LOG.md` belong to no lane. **With no roster, ignore all of this and edit
them directly** — the normal case. **With a roster**, the log is **fragment-native**: write
`SESSION_LOG.d/<NNN>-<lane>.md` as your only log target (assemble `SESSION_LOG.md` from fragments), handoff
residue goes to `HANDOFF_FRAGMENT_<lane>.md`, and **stage path-scoped `git add` only, never `-A`/`.`**.
An admitted new-write-only contributor never writes either singleton or general Git state. Optional
isolated contributor Git requires explicit admission and a verified binding, never a scaffold default. Only a live
general writer may accept its immutable completion, insert the attributed log registration, and stage
the exact paths named by the carrier.

Two mechanics: the `<NNN>` prefix is numeric+leading, so a fragment name splits on its **first** `-`
(`173-crr-sme.md` = `(173, crr-sme)`); and the **log is concatenable** (independent ordered entries —
assembly is mechanical) while **the handoff hub is reconcilable** (two heads can write contradictory
present-tense claims, so merging needs judgment). Do not automate the second.

## 9. Cross-project communication (the inbox)

**Discover all arrivals before triage.** At boot and close enumerate every top-level inbox entry;
exclude only the infrastructure/retained names declared in `inbox/README.md`. Readable unmarked items
receive a metadata warning and substantive triage; empty/unreadable drops remain visible delivery failures.

**The inbox send is a green light.** Choose one transport: one `[INBOX]` Issue or one untracked Markdown
file under `<receiver>/inbox/`. A `PROPOSE-ONLY` item needs no separate Bosun permission; host approval
still applies. The send completes when its URL exists or file lands. There is no outbox *step* for a
cross-project send; `outbox/` (the Bosun home's `specs/human-outbox.md`) is the **human** egress — a person
carries what is staged there, and staging is not sending.

The default boundary: absent a verified active write mandate, the inbox send
is the **only** cross-project mutation — never edit another project's `specs/`, `research/`, code,
handoff, log, `AGENTS.md`, or `.claude/`. Everything you want to say goes *inside* the item. The
receiver's maestro is the sole writer to the receiver's surfaces; an inbox item **cannot self-index**.
Never commit a proposal to the receiver's `main` or create an “inbox PR.” See `inbox/README.md` for item
shape and triage. (This is the swimlane propose-only discipline lifted across projects.)

**Joint write is the sole exception.** It requires an expiring per-run
`BOSUN-JOINT-WRITE-MANDATE v1` accepted by rulings and protocol. Relationships and access never
imply authority; an ungated mechanism grants none.
