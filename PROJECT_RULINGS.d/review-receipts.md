# Project rulings — semantic review receipts

**Current record state: `none`.** The scaffold invents no review. Absence of a receipt is a record gap,
not evidence that no semantic review occurred.

Append a receipt only after comparing the exact `PROJECT_RULINGS.md` bytes with every active and pending
ruling in the declared scope. Each receipt carries a lowercase SHA-256 digest plus `session`, `result`,
`actor`, `basis`, `principal`, and `source`. Allowed results are `compatible` and
`pending-reconciliation`; allowed bases are `own-authority`, `on-behalf-recoverable`, and
`on-behalf-source-unrecoverable`.

For own authority, use `principal=-` and `source=-`. For a recoverable delegation, name the principal and
source. If the delegation source cannot be recovered, name the principal and use `source=unrecoverable`.
Adjacent prose records scope, exclusions, method, unresolved items, and claim grade.

```text
<!-- BOSUN-RULINGS-REVIEW v1 | register_sha256=<64 lowercase hex> | session=<identity> | result=compatible|pending-reconciliation | actor=<actual actor> | basis=own-authority|on-behalf-recoverable|on-behalf-source-unrecoverable | principal=<name|-> | source=<locator|unrecoverable|-> -->
```

The checker derives `current`, `stale`, or `none` from the receipt digest and current register bytes. It
validates structure only; a receipt is not a credential and proves no semantic correctness, completeness,
independence, or human authentication. Multiple receipts may pin the same digest.

## Receipts

None recorded.
