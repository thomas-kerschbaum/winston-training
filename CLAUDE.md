# CLAUDE.md — Winston Training

Claude-specific pointer. **The canonical operating manual is [`AGENTS.md`](AGENTS.md) — defer to it
for boot order, session identity, the discipline contract, doc budget, and the swimlane posture.**

@AGENTS.md

Claude-only notes:
- **Launch from this project's root** (`cwd` is the contract — config loads only from the launch
  dir's `.claude/`). In **Claude Code Desktop** the app's per-project `cwd` is what enforces this. From
  **a terminal** there is no per-project `cwd`, so use a per-project shell launcher — never bare
  `claude` from home.
- This project runs under the **Bosun** harness plugin (`harness@bosun`), enabled in
  `.claude/settings.json`. The literal close-time `mp` is the approval for the ordinary merge and push;
  Bosun adds no second prompt after it. Security limits (secret reads, destructive commands, any native
  prompt) are your security system's, not the plugin's — the Bosun home offers an optional profile at
  `playbook/permissions-floor.md`.
- **Memory posture — offered; keep, edit or delete this line.** Bosun recommends keeping durable facts
  in this project's Bosun records rather than in Claude Code's auto-memory directory
  (`~/.claude/projects/<slug>/memory/`), because that store sits outside the boot order, close-out and
  review. If you keep this line, it reads: *do not write to auto-memory. Record the fact in the owning
  spec decision or handoff, a ruling, `AGENTS.md`, `SESSION_LOG.md`, or `CLAUDE.local.md`. Surface any
  existing entries to the operator for re-homing.* The Bosun home adopted this posture as its `RUL-0016`.
- <Add any project-specific Claude notes here.>
