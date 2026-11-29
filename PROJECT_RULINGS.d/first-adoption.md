# Project rulings — first adoption

Use this checklist when the project first creates `PROJECT_RULINGS.md`. It is a one-time adoption
companion, not a second policy plane.

## Starting state

The scaffold starts `coverage=partial` because it is safe for both new projects and adoption into an
existing repository. A missing register is not evidence that the project had no binding project-wide
guidance.

Before changing the header to `coverage=complete`, review:

1. authoritative design or architecture documents;
2. `AGENTS.md` and any vendor pointer or companion manuals;
3. ADRs, decision records and governance notes;
4. operating playbooks and permission/safety procedures;
5. active specifications with cross-cutting constraints;
6. current handoff residue, open decisions and pending reconciliation; and
7. any project-specific policy location not covered above.

For every project-wide candidate, record a disposition: active; pending reconciliation; superseded or
retired; routed to a scoped spec/procedure; or explicitly left as unfinished migration. Compare every
proposed active or pending record with every existing active and pending ruling. Chronology never decides.

`coverage=complete` is allowed only when the inventory scope and exclusions are recorded, every located
candidate has a disposition, unresolved conflicts remain visible, and the semantic comparison was decided
by the operator or by an owning write head whose governance contract explicitly delegates that decision
class. Holding the pen alone is not the delegation. Record an attributed, content-pinned `compatible`
receipt for the current register bytes in `review-receipts.md`, then run
`check-project-rulings.mjs --plain --strict --review-state` and require `state=current`. This means the
reviewed inventory is accounted for; it is not a coherence, implementation, or universal-completeness
claim. `state=none` or `state=stale` is a record gap, never evidence that no review occurred.

## Minimal record

```markdown
## RUL-0001 — <Concise title>

<!-- BOSUN-RULING v1 | id=RUL-0001 | key=<stable.semantic-key> | scope=project | status=active | adopted=<session> | decided=YYYY-MM-DD | supersedes=- | check=human -->

**Ruling.** <Concise project-wide decision.>

**Elaboration.** <Optional pointer to the owning spec or ADR.>
```

After adding it, advance the header cursor to `next=RUL-0002`.

## Supersession example

If a later normative decision replaces `RUL-0001`, allocate `RUL-0002`. Mark `RUL-0001`
`status=superseded`; keep its ID and body as history. The replacement keeps the same semantic key when it
occupies the same policy slot and records `supersedes=RUL-0001`. Advance the cursor to `RUL-0003`.

```markdown
## RUL-0002 — Replacement policy

<!-- BOSUN-RULING v1 | id=RUL-0002 | key=<same.semantic-key> | scope=project | status=active | adopted=<session> | decided=YYYY-MM-DD | supersedes=RUL-0001 | check=human -->

**Ruling.** <Replacement project-wide decision.>
```

An editorial clarification may retain an ID only after the responsible decision-maker determines that
normative meaning did not change and the writer attributes that determination. If that is uncertain, stop
for the decision.
