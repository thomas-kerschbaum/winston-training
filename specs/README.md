# Specifications

This directory holds the project's bounded system and feature contracts: what should happen, why the
design takes that shape, and what would establish that it works. The project manual and applicable
rulings continue to govern. A specification supplies implementation detail within that authority;
it neither creates write permission nor replaces project-wide policy.

## Find the right specification

Read the current project handoff, choose the relevant subject, then read its owning entry. Add real
specifications to a small index here with their subject, current entry and when to consult them. An
inert example is not an active specification. Do not load the entire specifications directory at boot.

| Subject | Current entry | Consult when | Status |
|---|---|---|---|
| Training cadence: weekly planning, scheduled reminders, timed sessions | [`training-cadence.md`](training-cadence.md) | building the notification/planning/timed-session rebuild | Stage 1 implemented (session 3); Stage 2 pending OD-1 |
| Specification authoring pattern | [`spec-unit.example.md`](spec-unit.example.md) | creating or restructuring a specification | inert example |

For a small bounded change, amend the existing specification or write a compact single-file contract.
For sustained concept design, frequently reused detail or a family that has grown hard to read, use a
hub with companions. A file that actually needs a second page from its intended reading tool must be
split into manageable reading units. Static byte/token estimates are warnings, not observations that
pagination happened.

## What a specification contains

State the problem, intended reader, scope and owner; the intended behavior, failure cases, interfaces
and constraints; the grounds and alternatives for significant choices; acceptance conditions; actual
implementation evidence and its limits; and open decisions. Link evidence and governing policy instead
of copying their full text. Keep uncertain or contrary evidence visible.

Report **design disposition** separately from **implementation evidence**. “Proposed,” “accepted” and
“superseded” describe decisions; “unbuilt,” “partly implemented” and “observed on this profile” describe
different facts. Use the actual decision source and evidence. A commit, merge, generated heading or green
link check establishes none of those decisions by itself. If no acceptance record was found, say that.

## A hub with companions

For a new foldered unit, prefer `specs/<topic>/<topic>-hub.md`. Use the
[`spec-unit.example.md`](spec-unit.example.md) starter as a checklist while supplying real content.
Companions are detailed documents loaded only for a named need; separate files do not make separate modules.

Every hub carries five parts:

1. **Current frame:** purpose, scope, owner, present design disposition and observed implementation state.
2. **Invariants:** what must remain true, with links to applicable policy where needed.
3. **Stable pointer map:** concept, actual target, when to load it and its status.
4. **Freshness/update duty:** who reconciles the unit and which changes or work occasions trigger it.
5. **Open decisions:** unresolved choice, decision owner or “unassigned,” return occasion and completion condition.

Put detailed behavior, interfaces, acceptance, evidence and history into companions as consultation needs
warrant. Terms that need repeated distinction belong in a glossary. Preserve superseded text in a named
archive or the session log with provenance. Create those destinations before draining material; do not
create empty files merely to match a diagram.

The hub links directly to every normally consulted companion. Choose pointer names for meanings, update
targets visibly, and do not reuse an old pointer for an unrelated topic.

## References survive movement

Keep section numbers and meanings when moving sections between files. Update the hub's `§N → file` map.
Preserve old entry paths or section routes when readers depend on them, and mark supersession rather than
silently replacing the meaning. A path is a location, not proof of identity.

Keep `AGENTS.md`, `SKILL.md`, `PROJECT_HANDOFF.md` and other host-required entries where their actual reader
expects them. They may route to companions while retaining the operative rules their reader requires. Do
not replace a native entry with a thin pointer until the project's authority approves the changed delivery
promise and the affected surface is observed to load it correctly.

## Preserve before splitting or retiring

Read the full source and its referenced unfinished work. Account for decisions, dependencies, dates,
triggers and open obligations, including undated ones. Give each live item a current destination with its
owner or “unassigned,” return occasion and completion condition. Preserve former text verbatim at a durable
historical destination before removing it from the working surface.

Reopen the destinations and compare the content, not only the sizes. Record the moved scope, historical
destination, live-item locations and evidenced closures in the existing session log or commit. When
coverage is uncertain, retain that source scope. Archiving alone does not accept or retire a proposal.

## Review, implement and maintain

Present the current entry and required companions together for review. Record the scope actually accepted,
then implement and verify against it; keep unbuilt or unverified acceptance conditions visible. A
profile-specific result stays specific to its source, revision and environment.

At a checkpoint or close, reconcile each touched specification's current frame, decision state, evidence
and open work. Put scheduling in the handoff, session narrative in the log, and current design in the spec.
General size cleanup follows the project's declared cadence and must preserve the same obligations.

Checks may establish that selected files, headings or links exist. Their output must name the inspected
scope and distinguish a finding from inability to check. They cannot establish that a design is correct,
that its opening frame is current, or that the implementation works. Review those questions explicitly.

## Plan sustained work from dependencies

For a non-trivial multi-session effort, name one human-readable long arc and smaller outcome arcs. Give
each smaller arc its outcome, scope, dependencies and acceptance. Arcs orient people; they are never
serialized keys. Put executable work under stable item ids with explicit `needs` edges, and derive ready
work rather than hand-numbering waves.

Ready items that cannot invalidate one another, have exact disjoint write extents, and each warrant a head
with memory should normally run as separate multi-agent sessions. Name the reason when they are serialized.
A persistent or independently owned concurrent process is a session; bounded, awaited support may remain a
sub-agent under one head. Before any concurrent writing, use the platform's native Bosun specs and
multi-agent planning skills to declare the project-root lane roster and program board, verify bases, and
assign integration. A prospective lane in a spec grants no write authority.
