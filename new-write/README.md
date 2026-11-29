# New-write-only contributions

This directory is the project-owned carrier for context-earned, create-only document sessions. It permits
an admitted contributor to create new, non-operative project documents without acquiring the general
write pen. It permits no revision of existing files, edits to shared session surfaces or cross-project mutation.
Optional isolated Git requires its own admitted, verified binding; local-v1 implements no Git branch,
stage, commit, merge or push operation. Only the general writer integrates project state.

Authority comes from an active ruling with semantic key `authority.intra-project-write` (RUL-0020 in the
Bosun home) and this contract—not from filesystem access or merely placing a file here. The carrier
verifies both before opening. A Bosun record is a workflow declaration, not a host credential.

## Session area and exact file registration

Every contributor owns exactly one unique area:

```text
new-write/<stable-id>/
  BOSUN_NEW_WRITE_OPENING.json
  artifacts/<every declared output>
  BOSUN_NEW_WRITE_COMPLETION.json
  BOSUN_NEW_WRITE_ACCEPTANCE.json          # general writer only
  BOSUN_NEW_WRITE_CLOSURE.json             # contributor on operator close
  BOSUN_NEW_WRITE_INTAKE.json              # general writer only
  BOSUN_NEW_WRITE_DISPOSITION.json         # general writer only
```

The registry is the scan-derived set of these independently owned records, not one central mutable file.
`status` therefore shows the documents currently registered without making concurrent contributors race
to update a shared index.

The opening record is created before substantive writing. It registers:

- the stable session identity, task and actor stamp;
- the governing and task-relevant context the actor declares it loaded, with observed hashes;
- the source Git revision and whether a general write head was observed; and
- the exact repository-relative name and location of every intended output.

The file list is closed when the session opens. If the work needs another output, open another
new-write-only session rather than amending the record. This keeps intent visible while work is in flight
and makes an opening record independently inspectable if the contributor stops early.

The carrier publishes each control record atomically with create-exclusive semantics and removes its
write bits after publication. That is a workflow-strength immutability aid, not a claim that the host
prevents a sufficiently privileged process from changing permissions or bytes.

All outputs live beneath that session's `artifacts/` directory. The deterministic carrier accepts only a
bounded document/media extension set and rejects instruction, package-manifest, executable and hidden
paths. It refuses an existing session identity and an existing destination. This is a create-only
workflow contract; the current host does not structurally confine every editor or subprocess to the
declared paths.

Filename and extension validation is a **coarse pre-filter**, not a complete test of non-operative
effect. A seemingly ordinary document can still change project behavior merely by existing at a
discovery-sensitive path. The general writer must decide that question from the artifact's actual path,
content and project conventions before acceptance; an unclear answer means do not accept it through this
authority.

## Order-independent operation

A new-write-only contributor and one general writer may coexist in either order:

- If the contributor starts first, its opening/completion records remain visible. The next general writer
  lists them during boot before claiming, then claims the normal general-write number and may accept the
  contribution afterwards.
- If the general writer starts first, the contributor records that observed head and proceeds only inside
  its own declared area. The general writer discovers it with `status` during a checkpoint or close pass
  and may accept it without releasing the pen.

An active general-write stub therefore does not block an admitted new-write-only opening. A contributor
does not write a standard `IN-FLIGHT` stub into `PROJECT_HANDOFF.md` or `SESSION_LOG.md`, because doing
so would collide on the singleton surfaces it is forbidden to edit. Its opening record is the live
new-write signal. Multiple visible general claims, an invalid session area, or an absent carrier fail
closed.

This exception applies only inside one project. Joint write and the cross-project inbox contract are
unchanged.

Several independent chats may contribute at once in separate registered areas, without a lane roster
or subagent dispatch. In Codex Desktop use `work new-write — <document task>`. ChatGPT Work uses the
same admitted route when this chat can read the actual local repository and run its Node carrier with
permission to create those artifacts. Without that access, deliver the document for an owning writer
to place. Skill availability and cloud project synchronization do not establish local execution or
native hook delivery. General shared-state authority remains a separate route.

## Shortcuts are documents, never symbolic links

Surfacing finished work where a person looks is an ordinary need, and this contract supports it — but not
with a filesystem shortcut. A symbolic link is a write channel rather than a document: one ordinary write
through it reaches its target, so a contributor permitted to create one could revise any file in the
repository without an undeclared file ever appearing. The carrier therefore refuses a symbolic link both as
a declared artifact and as an extra anywhere in the session area. Nothing structurally prevents a
contributor writing outside its area; what the carrier guarantees is that such a file is never verified,
never hashed, and never staged.

Instead a contributor may **declare one outbox pointer** at open, with a one-line claim of what needs human
attention. The contributor never creates it. On acceptance the general writer materializes it, in its own
extent, as an ordinary Markdown document naming the contribution ID, the accepting session, the obtained
acceptance time, the staging claim and every output's exact path, byte length and SHA-256. That pointer is
what `outbox/` asks for — the agent's claim, recorded under the agent's identity — which a bare shortcut
cannot carry; it also survives a Windows checkout and a repository move, which a symbolic link does not.
Opening refuses a name already materialized or visibly declared by another contribution. Use a unique
name, preferably including the stable identity: simultaneous opens do not reserve a global outbox
namespace and may request the same name. Serial acceptance permits only one owner. A foreign, changed,
or symbolic-link pointer is refused before any acceptance receipt or log registration is written. Re-acceptance reuses
only the exact pointer generated from that identity's immutable acceptance receipt and never rewrites it.

## Completion and general-writer acceptance

The contributor runs `complete` after every declared output exists. Completion:

- refuses undeclared files or symbolic links in the session area;
- refuses missing or executable outputs;
- records each output's exact path, byte length and SHA-256; and
- is immutable. A changed completed output requires a new contribution, which a general writer may record
  as superseding this one (see *Local contributor closure and review dispositions*).

**A contribution is not a session** (RUL-0020). Its contribution ID (`nw-…`) is its only identity, from
opening through acceptance and afterwards; it never draws a session number, a session heading or a
`WRITE AUTHORITY` line. Only general write claims are numbered.

Only the active general writer runs `accept`. Acceptance rechecks every completion hash under the
repository-common registration lock, confirms that the accepting session already has its own
`SESSION_LOG.md` entry, writes a separate immutable acceptance record naming that session
(`acceptedBy`), and files one attributed registration **inside that session's entry**:

```text
### Contribution `nw-…` — accepted by <Project> N: <task title>

BOSUN-NEW-WRITE-REGISTRATION v2 | id=nw-… | accepted-by=<Project> N
```

**Once bosun claims is activated (RUL-0026; `bosun 380`).** The general writer is a live **L2 or L3 ledger
claim**, not a v4 stub. `accept`, `intake`, `decline`, `supersede` and `withdraw` then require
`--session <id> --generation <g>`; the carrier runs `claims.mjs verify` and refuses unless that claim is held
and covers every path the command writes (the area `new-write/<id>/`, the declared outputs and outbox pointer,
and for `intake` the inbox archive copy), because `integrate --mp` refuses a branch that writes outside its
claim. Acceptance registers the same `### Contribution …` block, with the session ID as `accepted-by`, in the
session's **own log fragment** (`session-log/fragments/<id>.md`, appended through `claims.mjs fragment`, so the
fragment must already be registered) — never in the frozen `SESSION_LOG.md`. Before activation, and in a
project without `scripts/claims.mjs`, the v4 rule above applies unchanged.

The accepted contribution has no general pen, standard general in-flight marker, general branch or
general close ritual. A chat that contributes and later claims the pen keeps its one number; accepting its
own contribution files it there. Registrations made by earlier carrier versions took session numbers
(`BOSUN-NEW-WRITE-REGISTRATION v1 | … | number=N`, receipts with `registeredNumber`; in the Bosun home
`305`, `307`, `315`, `316`, `334` and `367`); they stand as recorded, `status` labels them legacy, and
re-running `accept` on one only checks it.

Acceptance means the general writer reviewed the completed contribution and accepted it for integration
into the project record. It does not silently adopt a proposal as policy or make a recommendation
operative. The general writer stages only the exact paths printed by the carrier and owns the integration commit,
handoff judgment and any later synthesis.

Before accepting, ask explicitly: **does any artifact change project behavior merely by existing at its
registered path?** The carrier's filename/extension checks are only the coarse pre-filter. If the answer
is yes or unclear, do not accept through new-write-only; use the authority and review route appropriate to
an operative change.

If the process writes the immutable acceptance receipt but stops before filing the registration, a later
active general writer may rerun `accept` to repair that filing. It files into the entry of the session the
receipt names (`acceptedBy`), refuses when that entry is absent rather than inventing one, and never rewrites
the receipt. The lock is never taken over from age alone.
Ordinary validation failures release the registration lock. An interrupted process may leave the lock;
inspect that process and record before recovering it. If a pointer name became occupied after opening,
leave the original contribution intact and choose a separately declared contribution or an explicit
general-writer filing route.

An opening with no completion remains `OPEN`. A completion with no acceptance remains `COMPLETE`.
Neither blocks unrelated general work, and neither may be inferred abandoned from age.


## Local contributor closure and review dispositions

<!-- BOSUN-CONTRIBUTOR-LIFECYCLE v1 | mode=local -->

This marker offers the local-v1 contract; it selects nothing for an adopter. The active
`authority.intra-project-write` ruling must also carry `contributor-lifecycle=local-v1` before
`close`, `intake`, `decline`, `supersede` or `withdraw` can run. A shipped script or this
README alone is insufficient. Existing basic open/complete/accept adoption remains usable.

Only an exhibited operator close signal closes the contributor chat: one of the `AGENTS.md §4` words
(`fully close`, `full close`, `close`, `bosun close`, `close out`), optionally with the literal `mp`
suffix. Pass the operator's exact words; the carrier refuses anything else rather than rewriting it.
Supply its recoverable human-source locator and observed verification/unfinished-work text.
`close` preserves an immutable closure containing the original instruction, actor, obtained time,
opening/completion digests, each present safe output's path/bytes/SHA-256, missing outputs, failed
checks, readiness and stable submission key. It creates eligible completion only when all declared
non-executable regular outputs are present, there are no extras/symlinks and verification has no
declared failures. Use repeatable `--failed-check` for an observed failure. Missing work is
`incomplete`; unsafe/failed verification is `verification-failed`. Both freeze their snapshot
without inventing completion. Later completion or changes to closed originals are refused.

One reference-only notice obtains its actual first-delivery timestamp (separate from closure time) and lands at `inbox/<stable-id>--close.md` in the **canonical local checkout**.
Local-v1 refuses linked worktrees; canonical receiver binding and commit-blob import belong to the
separately verified isolated-Git increment. The notice's `type=contribution-submission` is a
same-project intake exception, not a foreign sender claiming an inbox-only extent. It does not
copy outputs, accept work, release a general pen or trigger another chat.

The active general writer runs `intake` with a named review owner and note. Intake verifies the
exact notice/closure, archives the notice unchanged at `inbox/archive/<stable-id>--close.md`,
and writes an immutable receipt beside the opening. An interrupted archive/receipt operation is
repairable by the same request; foreign, changed, case-colliding or symlink targets are refused.
A retry after successful intake reuses the archive/receipt and does not recreate a live notice.
Arrivals after the receiving session's obtained close-scan timestamp belong to the next boot;
at close pass that obtained value as `intake --close-scan <timestamp>`, which compares notice send time. Intake stages only its receipt;
the archived notice stays untracked (`/inbox/archive/*` is ignored).

Only the active general writer records terminal outcomes: `decline` on COMPLETE work;
`supersede` on COMPLETE work, naming a distinct verified same-project COMPLETE/ACCEPTED successor;
or `withdraw` on OPEN/COMPLETE work, with an explicit attributed requester and recoverable source.
These preserve opening/completion/artifacts and write no log registration. A contribution that
is the recorded successor of a supersession cannot itself be disposed.

**A superseded document points to its successor from inside itself** (`bosun 375`). `supersede` prepends
one carrier-generated notice to each superseded `.md` output — a `BOSUN-NEW-WRITE-SUPERSEDED v1` comment
naming both identities, then a blockquote linking the successor's same-named artifact (else its first).
The notice is regenerated from the immutable disposition and never stored, and verification strips
exactly those bytes before hashing, so the completion hash still proves that everything below the notice
is the reviewed original. A forged or edited notice is not stripped and reads INVALID. An interrupted
run that left a notice missing still verifies, and an identical retry adds only what is missing. Other
formats are left byte-identical, because no prefix leaves them readable. Dispositions recorded before
`375` carry no `inDocumentPointer` field and receive no notice. Defer remains OPEN/COMPLETE:
for a closed contribution the owner and revisit trigger are its intake record; for an unclosed one
the general writer records them in the handoff, because no carrier record exists for it. Any INVALID
entry stays visible in every scan until repaired; repair is a general-writer step outside the carrier. Acceptance after a
terminal state, terminal completion, self/missing/invalid successors, contradictory chains,
changed digests and ACCEPTED-plus-terminal records are refused or visibly INVALID.

Record publication uses the repository-common registration lock for completion, closure, intake,
acceptance and terminal operations. Brief bounded contention waits do not authorize age-based
takeover. Never remove a lock merely because it looks old. Exact semantic retries reuse original
times/actors/bytes; a conflicting request cannot rewrite an immutable record. Status remains
read-only and exposes readiness, author closure, verified delivery, review owner and terminal state.

`fully close mp` records **mp-requested**. It grants no contributor merge/push and local-v1
consumes no integration approval. The adopted home CL5 exception requires a separately verified
receiver carrier to inspect the trusted human source and bind the unchanged snapshot, whole merge
diff and resulting Git tree at the receiver's own operator-signalled attended close. An ordinary
receiving close is never automatically upgraded by a notice. Optional isolated Git/import and
approval consumption are adopted design, not runnable local-v1 behavior.

Terminal-shell examples from the project root (substitute the actual exhibited source):

```text
node scripts/new-write.mjs close --id <stable-id> --instruction "fully close mp" --source "<chat instruction locator>" --verification "<observed checks>" --unfinished "<remaining work>"
node scripts/new-write.mjs intake --id <stable-id> --review-owner "<owning reviewer>" --note "<review trigger>"
node scripts/new-write.mjs decline --id <stable-id> --note "<reviewed reason>"
node scripts/new-write.mjs supersede --id <stable-id> --by <successor-id> --note "<replacement reason>"
node scripts/new-write.mjs withdraw --id <stable-id> --requester "<requesting human or contributor>" --source "<exhibited request locator>" --note "<reason>"
```

Report **already written to project, awaiting review and session approval**, with actual readiness
and delivery state. Session approval means review/registration, not retrospective opening permission.
For `mp`, say **“I'll fully close and write to the inbox so that a session with sole write authority
can oversee the merge.”** General writers use their own close ritual.

## Commands

Run these from a terminal at the project root. The packaged skills supply the same package-local carrier.

```text
node scripts/new-write.mjs open \
  --task "Prepare the bounded report" \
  --file "report.md" \
  --file "evidence/table.csv" \
  --outbox "bounded-report.md" \
  --outbox-claim "The bounded report needs an operator decision before Friday." \
  --context AGENTS.md \
  --context PROJECT_RULINGS.md \
  --context PROJECT_HANDOFF.md \
  --context new-write/README.md \
  --context specs/the-task-spec.md

node scripts/new-write.mjs status
node scripts/new-write.mjs complete --id <stable-id> --verification "checks performed"
node scripts/new-write.mjs accept --id <stable-id> --note "reviewed disposition"
```

The outbox pair is optional and silent for a project with no `outbox/`. The four governing context files
shown above are mandatory. Add every task-relevant specification,
source, ruling companion or evidence file actually loaded. The opening record says
`declared-loaded-by-actor`: hashes bind the declared basis but do not prove comprehension.
