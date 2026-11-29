# PROGRAM_BOARD.md — example (this file is INERT)

**This file does nothing.** The program board's **presence under the exact name `PROGRAM_BOARD.md` is
the declaration** that your project runs an ordered, multi-item work program. While it is named
`PROGRAM_BOARD.example.md`, your project declares no ordering: work is sequenced by judgment in
`PROJECT_HANDOFF.md`, which is the right answer for most projects and every small one.

**To opt in:** copy this to `PROGRAM_BOARD.md`, delete everything above the rule, and fill in the table.
**To stay unordered:** leave this file alone, or delete it.

**Opt in when the program is genuinely concurrent and multi-session** — several work items, real
dependencies between them, and more than one lane that could run at once. A board for a linear list of
tasks is overhead; the handoff already sequences those. The board earns its keep at exactly one moment:
when you are about to run two heads at the same time and need to know whether you *may*.

**It pairs with [`LANE_ROSTER.example.md`](LANE_ROSTER.example.md) and does not replace it.** The roster
is the sole authority for *which files a lane may write*; the board only **references a lane by id** and
must never restate an extent. One writable definition, referenced by identity — ADR 0019.

---

# Program Board — \Winston Training

**Declared here: intent.** Item ids, which lane each runs in, what it needs, merge order, status.
**Derived by `check-program-board.mjs`: everything else** — waves, cycle status, extent intersections.
Nothing derived is ever written into this file. A `Wave` column is an error, not a convenience: a
hand-maintained projection lies the first time a dependency changes, and that is the whole failure this
board exists to prevent.

| Item | Lane | Needs | Merge order | Status | Accept when |
|---|---|---|---|---|---|
| `WO-1` | `cases` | — | 1 | open | \<the observable result that closes this item> |
| `WO-2` | `corpus` | — | 2 | open | \<observable result> |
| `WO-3` | `cases` | `WO-1`, `WO-2` | 3 | open | \<observable result> |

## Rules

1. **Items key on their own ids — never on a session, never on an arc.** A session *references* work
   items; items never key on sessions. Many items may close in one session, and one item may span
   several. Arcs are never keys anywhere in Bosun (ADR 0008/0018), and the board does not make them one.
   Use whatever id scheme you like (`WO-1`, `PARSER-3`) as long as ids are unique and stable.
2. **`Needs` is a relation, not prose.** List the item ids this item depends on, or `—`. Waves are
   derived from this by topological sort. Do not write "after the parser lands" — nothing can check it.
3. **`Lane` is a reference to `LANE_ROSTER.md`, and the extent lives there.** If your project has no
   roster, leave `Lane` empty: you have one head, ordering still helps, and the concurrency check simply
   does not apply.
4. **`Merge order` serializes the merge, not the write.** Two lanes may write concurrently; their
   branches land in a declared order, and **each lane revalidates against the new base after each
   merge**. That is what keeps two lanes from each building on a base the other's merge changed.
5. **`Status` retires an edge.** Mark an item `done` when it closes. A completed item still listed as
   blocking is warned about — it is how a graph quietly keeps constraining work that is already finished.
6. **Closed items collapse the same session they close**, exactly like a handoff work-tree: leave the row
   with `done` and a one-line pointer, and move the narrative to `SESSION_LOG.md`. The handoff hub carries
   a **one-line pointer to this board**, never the board itself — which is the reason the board lives
   outside the budget-capped hub in the first place.

## What the checker enforces

`node scripts/check-program-board.mjs` (Bosun home) — silent when clean, warn-only by default, `--strict`
exits nonzero for CI:

Use `--board <path>` to lint a prospective dependency table inside a specification. That explicit mode
does not activate ordering; only the exact project-root `PROGRAM_BOARD.md` filename declares a live program.

- every `Needs` id resolves to a declared item;
- the dependency graph is acyclic;
- every `Lane` resolves to a lane declared in `LANE_ROSTER.md`;
- **two items in the same derived wave whose lane extents intersect → ERROR.** This is the load-bearing
  one. It mechanizes *logical independence before file independence*: two lanes that both need one file
  are not concurrent no matter how the plan describes them.
- a completed item still listed as blocking → warn; a multi-lane wave with no declared merge order → warn.

Extent intersection is decided **conservatively and fail-closed**: each glob is reduced to its literal
prefix, and two extents intersect when one prefix is a prefix of the other. `src/*.js` vs `src/*.ts` is
therefore reported as intersecting although it is not. That is deliberate — a false stop costs a sentence
in the roster; a false all-clear costs a corrupted concurrent write.
