# Winston Training coordination hub

<!-- BOSUN-COORDINATOR-HUB v1 | scope=adopter | native_floor=retained -->

This is Winston Training's Bosun coordination entry. It connects the project's purpose, current work, governing
authority, responsibilities and consultation occasions. It does not import the Bosun home project's
private state or project-specific instructions, and it is not a second backlog, policy plane or log.

**Migration state:** additive. [`AGENTS.md`](AGENTS.md) remains the complete native operating floor. If
this hub is missing or unreadable, report the coordination-delivery gap and continue under that complete
floor. Do not thin the native entry until this project explicitly approves an exact replacement promise
and verifies delivery on every affected host profile. [`BOSUN_ADOPTION.json`](BOSUN_ADOPTION.json)
declares the coordinator contract version used to detect source-level entry/hub drift; that declaration
does not prove host delivery or refresh.

## Project frame

- Put one sentence describing the project's durable purpose here.
- Name the authoritative design or product source, if one exists.
- [`PROJECT_RULINGS.md`](PROJECT_RULINGS.md) is the boot-loaded project-wide policy plane.
- [`PROJECT_HANDOFF.md`](PROJECT_HANDOFF.md) carries current forward state and write authority;
  [`SESSION_LOG.md`](SESSION_LOG.md) is historical narrative, loaded only when needed.
- [`AGENTS.md`](AGENTS.md) defines the working discipline and complete boot order.

After this hub, continue that boot order. This page routes responsibility; it does not make every linked
entry a startup read or grant authority that the project has not declared.

## Consultation map

| Need or action | Owning entry | Consult when |
|---|---|---|
| Session identity, authority, handoff and close | `AGENTS.md` + `PROJECT_HANDOFF.md` | claiming, resuming, checkpointing, closing or recovering context |
| Project-wide policy | `PROJECT_RULINGS.md` | changing general design/process force or checking a specification against policy |
| Feature and system design | `specs/README.md` + the owning spec | designing, decomposing, accepting or changing a mechanism |
| Cross-project communication | `inbox/README.md` | sending or receiving a propose-only project boundary item |
| Human-facing delivery | `outbox/README.md` | staging an artifact or action for a person; staging is not sending |
| Outside-person questions | `external-questions/README.md` | recording a question only an external person can answer or its return |
| Dependencies and machine state | `BOSUN_DEPENDENCIES.json` when declared + `scripts/bosun-dependencies.mjs` | declaring or checking a workflow requirement without installing anything |
| Concurrent ordering | `LANE_ROSTER.md` and `PROGRAM_BOARD.md` only when deliberately activated | assigning more than one writer or declaring temporal work waves |

## Coordination rules

- Rulings constrain specifications and operations; routing never demotes their force.
- The handoff owns forward state and the log owns history.
- Native host and operator precedence remains in force. A same-directory native override can shadow the
  ordinary entry, so its presence is a delivery state to inspect, never evidence that this hub or the
  retained native floor loaded.
- A nested project resolves its own root, adoption manifest, native entry and coordinator. An ancestor's
  coordinator neither substitutes for missing nested material nor grants authority across that boundary.
- Parent delivery does not prove child/sub-agent delivery; delegated work carries its applicable limits,
  and the receiving actor checks its own delivered entry.
- Resume and compaction preserve the numbered session through durable records, not through a prompt cache.
  Re-read the effective entry, adoption manifest and coordinator before relying on an earlier source-state
  classification; a prior `current` observation is not a freshness guarantee.
- Empty, missing, unavailable and uninspected are different states. Never infer a negative finding from
  absence alone.
- Paths, packages, access and role names grant no write authority by themselves.

## Freshness duty

Update this hub when the project purpose, authority relationships, consultation map or migration state
changes. Keep progress and next decisions in the owning spec/handoff, and narrative in `SESSION_LOG.md`.
