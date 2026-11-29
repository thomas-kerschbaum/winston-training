# Specification unit — inert example

**EXAMPLE ONLY.** This file defines no active specification, acceptance decision, writer or workflow.
When authorized to create a real unit, copy it to the chosen `<topic>/<topic>-hub.md`, replace prompts with
actual content, and add only needed companions. Remove example status deliberately after the entry
describes real work; do not treat blank prompts as accepted design. Do not create a new spec when an
existing unit already owns the subject.

## Current frame

- **Purpose and reader:** describe the problem and who needs this contract.
- **Scope:** name the bounded behavior and its interfaces.
- **Owner and governing authority:** name the actual owner and applicable project contracts.
- **Design disposition:** state the recorded decision and source, or that no disposition was found.
- **Implementation evidence:** state what is built and observed, with revision/profile and limits, or unbuilt.

Include a short account of intended behavior. The hub is a reader interface, not only metadata. Detailed
behavior, alternatives, policy consequences, acceptance and evidence can live here while the unit is small
or in directly linked companions when they warrant separate reads.

## Invariants

State the properties that must remain true for this design to be valid. Distinguish local design
requirements from governing project policy. Link the latter and explain the relevant consequence.

## Pointer map

Add actual rows when their targets exist; do not leave placeholder file links in a live unit.

| Pointer / stable section | Target | Load when | Status |
|---|---|---|---|

Preserve existing section numbers and meanings when splitting. Keep compatibility routes for existing
readers. Route directly to behavior, acceptance and evidence when those live outside the hub. Mark
superseded targets explicitly rather than recycling their meanings.

## Freshness and update duty

Name the owner and the events that require reconciliation: changed behavior, policy, interfaces, decision
state or implementation evidence. At the project's ordinary checkpoint/close, check that this opening
frame remains current and that live work has an owner and destination. Keep session history in its
historical record and use the project's existing cleanup cadence for general size debt.

## Program shape — only for sustained work

Name the long arc and its smaller outcome arcs. For each smaller arc, state outcome, scope, dependencies
and acceptance. Add stable work-item ids with explicit `needs` edges; derive readiness rather than writing
wave numbers. Mark which ready pairs should become separate multi-agent sessions and why they are logically
independent. Do not declare a lane until its exact write extent exists and the project-root roster/board
entry gates can be satisfied. Delete this section for a genuinely small spec.

## Open decisions

For each real unresolved choice, name the decision, owner or “unassigned,” next review occasion and the
condition that resolves it. Include competing options when a choice is material. If no open decision was
found in the inspected scope, state that scope rather than asserting universal completeness.

Before presenting this as a real unit, review substantive behavior and acceptance as well as these five
parts. A populated skeleton is not evidence of a sound design or completed implementation.
