# External questions

This is the project's Bosun Qs surface: questions that only a person outside the project can answer,
together with the interim choice that lets work continue honestly while an answer is absent. Its presence
does not mean any question exists. Audience authority files are created only when a real question does.

## Layout

```text
external-questions/
  README.md                 this contract and audience index
  <audience-slug>.md        authority for one audience's questions
  conveyances.md            append-only facts about actual sends
  LEDGER.md                 optional replaceable view; never authority
  packets/                  immutable copies of what was actually conveyed
```

## Authority item

Choose one stable project code before the first identifier (ID) is minted. Never renumber or reuse an ID.
Each audience file declares its namespace once and keeps one item per question:

```markdown
<!-- BOSUN-QUESTION-NAMESPACE v1 | project=<PROJECT_CODE> | namespace=<stable-slug> | profile=question-random32-v1 -->

## <short label written for this reader>
<!-- BOSUN-QUESTION v1 | id=<PROJECT_CODE>_Q<3 Crockford symbols> | status=live -->

**Priority:** P1 | P2 | P3
**Status:** open — never sent
**Ask:** <one decision in the reader's vocabulary>
**Interim choice:** <what proceeds while waiting>
**Why it matters:** <the consequence>
**Lands in:** <exact project destination>
```

Distinguish `open — never sent`, `conveyed <date>`, `responded, not answered`, and `answered`. A response
is not automatically an answer. Retired identifiers remain as tombstones. A derived ledger or packet
never overrules the audience authority file.

## Stage, convey and reconcile

Prepare a reader-ready copy in `outbox/`. Staging is not sending. After a person actually conveys it,
freeze the exact packet under `packets/`, obtain the send timestamp, hash the conveyed bytes, and append one
fact record to `conveyances.md`. Returns enter through `inbox/` and are reconciled against the IDs actually
sent before any status changes.

Use the installed Bosun question-aggregation skill and audit when available. If they are unavailable, keep
the same authority/conveyance split and do not manufacture a send record to satisfy a check.

## Audience index

| Authority file | Audience | Open | Conveyed | Next occasion |
|---|---|---:|---:|---|

Counts are a replaceable view and may drift. The authority files rule. If no audience file exists, the
truthful statement is “no external question recorded,” not “no external question exists.”
