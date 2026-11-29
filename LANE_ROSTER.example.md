# LANE_ROSTER.md — example (this file is INERT)

**This file does nothing.** The lane roster's **presence under the exact name `LANE_ROSTER.md` is the
declaration** that your project runs concurrent write heads. While it is named `LANE_ROSTER.example.md`,
your project has **no lanes**: one write head owns the whole project, and any foreign IN-FLIGHT stub means
STOP. That is the default, and most projects should stay there.

**To opt in:** copy this to `LANE_ROSTER.md`, delete everything above the rule, and fill in the table with
your project's real partition. **To stay single-lane:** leave this file alone, or delete it.

**Already keep a roster somewhere else?** Don't move it. Make `LANE_ROSTER.md` a three-line pointer —
the fixed filename exists so a booting head and `orient.mjs` can *find* the declaration, not to own its
content. The pointed-to doc must still carry the table and rules below.

```markdown
# Lane Roster — Winston Training
This project's lane partition is maintained in [`specs/<your-roster>.md`](specs/<your-roster>.md).
The presence of THIS file is the declaration that concurrent write heads are permitted here.
```

Do not opt in because concurrency sounds useful. Opt in when you have **two heads' worth of work that
cannot invalidate each other** — logical independence comes before file independence. Enforcement is
advisory: nothing stops a head that ignores this table. See `AGENTS.md §8a`.

---

# Lane Roster — Winston Training

Concurrent write heads are permitted **only** in disjoint lanes declared here. Authority is **declared,
never inferred**: derive your lane from this table plus the operator's direction — never from `cwd`, folder
names, pane titles, tab position, or which CLI you launched.

| Lane id | Write extent | Purpose |
|---|---|---|
| `<lane-id>` | `<path>/**`, `specs/<prefix>-*.md` | <one line: what work this lane does> |
| `<lane-id>` | `<path>/**` | <one line> |

## Rules

1. **Extents are path prefixes or globs, relative to the project root — never prose.** A booting head has
   to decide intersection by comparing two lane ids against this table, without understanding the work.
   Two extents intersect iff any path matches both.
2. **Do not nest extents — repartition instead.** If two extents nest (`src/**` and `src/parser/**`),
   they **intersect** — fail closed. There is **no exclusion escape hatch**: the checker fail-closes on
   any nesting and does not read an exclusion list. Split the wider extent into disjoint globs, or move
   the nested work into its own non-overlapping extent, rather than relying on precedence.
3. **Lane ids must be filename-safe.** That is the only constraint on the value; it is otherwise opaque
   (it lands in `SESSION_LOG.d/<NNN>-<lane>.md`, and that name is split on its **first** `-` only, because
   the numeric `<NNN>` prefix leads).
4. **The commons is outside every lane and is never listed as an extent.** `PROJECT_HANDOFF.md` and
   `SESSION_LOG.md` belong to no lane; `AGENTS.md §8b` governs how concurrent heads write them.
5. **Roster edits are not retroactive.** A session already in flight keeps the extents it claimed.
