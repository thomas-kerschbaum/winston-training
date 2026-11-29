## Bosun Close-Out

<!--
The Bosun close-out envelope for PRs. Fill in the fields, tick only what you actually
verified, and DO NOT tick "merge approval" until the operator has explicitly approved
the merge to main.

The Bosun home ships a close-out checks helper (scripts/bosun-git-floor.mjs) that pre-fills this body from
live git state (`pr-body --stdout`) and can emit the exact open-PR commands
(`draft-pr --print`). That helper is NOT part of the per-project scaffold — fill this
manually, or copy the helper from the Bosun home if you want it locally.
-->

Session(s):
Write head stamp:
Branch:
Commit(s):

## Checks

- [ ] PROJECT_HANDOFF.md updated
- [ ] Relevant PROJECT_HANDOFF.d chunk updated (if you use chunks)
- [ ] SESSION_LOG.md updated
- [ ] Closed trees collapsed
- [ ] Doc-budget guard passed (plugin Stop hook / local pre-commit)
- [ ] Tests / relevant verification passed

## Merge Approval

- [ ] Operator explicitly approved merge to main
