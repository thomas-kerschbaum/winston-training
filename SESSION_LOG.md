# Session Log — Winston Training

Append-only historical narrative, **newest on top**. Read **on demand** — this file is *not* part of
the every-session boot (`AGENTS.md §1`, boot-order item 4). The forward-only state lives in
`PROJECT_HANDOFF.md`; this file is *how we got here*.

**One boot-time exception:** a session that claims write authority prepends a timestamped `IN-FLIGHT`
**stub entry** here at open — a live-claim marker a colliding boot will see. At close it becomes the
real narrative, but the marker **survives until _after_ the close-out commit**: flip it to
`state=committing` while you write the entry, commit, then retire it as the final write — so an
accidental second boot in this repo reads a live *closing* head, not a hole (`AGENTS.md §4`).

**Every entry MUST carry the write-head stamp** (`Model · Effort/Thinking · Context Notes`, model
first — ADR 0012). It is mandatory, not decorative: the per-session model + effort record is the
empirical base the context-management discipline is grounded on, and a missing stamp is a lost row.
The operator declares model and effort/thinking at session start — a write head cannot introspect its
own effort, so **omit any field the operator did not state; never fabricate one.**

Entry shape:

```markdown
## Winston Training <N> — <short direction> — CLOSED <iso8601>

**Write head:** <Model> · <Effort/Thinking> · <surface / harness / structure / anything notable>

**Boot.** What the reconciliation found (remote drift, open PRs/inbox, freeze, foreign IN-FLIGHT stub).

**Work.** What actually happened, and what was verified rather than assumed.

**Close.** Operator-approved close time, branch + merge, guards re-run, what collapsed in the handoff.
```

---

<!-- Newest entry goes directly below this line. -->
