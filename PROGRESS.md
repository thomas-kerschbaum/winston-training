# Automatic checkpoint progress

This is an optional log-only publication route. Copy the inactive project
`BOSUN_PROGRESS.example.json` to `BOSUN_PROGRESS.json`, record the operator's standing grant for the
exact destination, content and audience, and enable it. The JSON records authority; it cannot grant
authority itself. Keep credentials in the host credential system or environment. Missing/disabled
configuration makes no network or runtime writes.

After updating your own log, invoke automatically at every checkpoint and operator-signalled close,
before ordinary Git checks. No recurring Bosun approval, code commit, PR review, branch-age check,
merge preflight or `mp` is required for this route. Code integration retains its own workflow.
This is an instruction to the head, not a scheduler or an enforced native Stop hook.

From the project root, use the project carrier, or the package's `scripts/session-progress.mjs`:
`node scripts/session-progress.mjs --session="<Project> N"`.
For a declared lane, name the lane in the session (`--session="<Project> N [lane]"`) and also pass
`--source=SESSION_LOG.d/<NNN>-<lane>.md`.
`--prepare` queues without network and returns the payload path for review/permission requests.
Exit 0 is advisory: inspect JSON state `disabled`, `queued`, `published` or `pending`. A pending result's
`reason` separates the head's own input (`session-entry-unavailable`, `configuration-invalid`,
`queue-not-ignored`) from `access-refused`, `conflict` and `unavailable-or-conflicting`.
The whole named session entry is included, preserving fenced history and the headings of collapsed blocks
moved into it; only the next heading of the same session series ends it.
Do not include credentials or material outside the audience/content grant.

## Choose the destination

| Choice | Configuration | Scope |
|---|---|---|
| Same-repository progress branch | `transport:"github"`, `repository:"OWNER/REPO"`, `branch:"bosun-progress"`, `baseBranch:"main"` | GitHub discovery is convenient; credentials with Contents write also permit code writes across that repository. Helper path checks are workflow, not token confinement. |
| Dedicated status repository | Same GitHub fields pointing to a status-only repository with an existing base branch | Fine-grained credentials restricted to that repository separate status from code access. Receiver authority must be explicit if this is a separate governed project. |
| Security-owned append endpoint | `transport:"endpoint"`, `endpoint:"https://status.example/append"`, optional `tokenEnv:"BOSUN_PROGRESS_TOKEN"` | Server can enforce project/session append scope. Bosun provides a client; the security owner supplies and verifies the service. |
| Local only | Missing config or `enabled:false` | No publication; existing queues stay local. |

All enabled variants also need `schema:"bosun-progress/v1"` and a nonempty `authorization` recording
the standing grant. GitHub uses the existing `gh` credential context. It creates the progress branch
from the declared existing base if needed and creates only immutable
`SESSION_PROGRESS/<publisher-UUID>/<content-hash>.md` files. The branch must be `bosun-progress` or
`bosun-progress/<name>`, so it never pushes a working branch,
mutates local Git metadata, writes singletons, overwrites events or force-updates/deletes refs.
The new branch includes the base's existing tree; new publisher commits add log fragments only.
Repository visibility applies equally to status. Pre-creating the branch avoids branch-create access.

The endpoint must use HTTPS, no URL credential/query/fragment, and no redirects. The client POSTs event
JSON with `idempotency-key: <UUID>/<hash>`; optional bearer auth comes only from the named environment
variable. Success must return JSON matching event `id` and `hash`, with optional viewing `url`.
The server must enforce scope, validate payloads and make retries idempotent; the client cannot prove
these properties. A no-token endpoint needs the security owner's permission.

## Request narrowly; respect refusal

Use an existing sufficient grant without another Bosun prompt. If missing, prepare first and request
the narrowest available host scope: read the named project log/config, write only local
`.bosun/progress/`, reach the exact destination and create the declared event files; branch creation
is a one-time extra operation. Prefer a fine-grained GitHub token for one destination repository with
Contents write. GitHub does not provide path-scoped Contents tokens. Offer a status-only repository or
server-enforced append grant if that is too broad. Do not request broad shell/Git permission merely to
publish status.

A host/security system may legitimately ask or refuse. Report the action and stated reason, leave
cloud publication pending and continue locally. Do not weaken settings, change identity, bypass the
refusal or widen the grant. Avoid repeating the same permission question at every checkpoint.
Unavailable auth/service, invalid configuration, conflicting bytes and malformed receipts remain
pending without blocking local work. No raw credentials or service diagnostics are logged.

## Queue and integration

Ignored `.bosun/progress/` stores publisher identities, immutable queue files and receipts. Inside a
repository where that directory is not ignored, nothing is queued (`queue-not-ignored`): a committed
queue would hand one clone's identity to every clone. Queue before network; retry the same actor and destination at later checkpoints. Distinct clones use distinct
UUIDs; unchanged content is suppressed; different content appends. Destination changes do not forward
older queues to a new audience. A remote file at the same path holding this publisher's identical body
under another `written` stamp is the update already published. Any other content is a conflict. For an
older update it is recorded once and counted (`conflicts`), so later checkpoints still publish; for the
current update it stays pending. A filesystem failure can prevent queueing, so pending asserts only that
the log remains local. Receipts record observed success, not permanent remote availability.

At integration the live general writer reads relevant remote versions/receipts, reconciles
UUID/session/source identity, and folds accepted progress into each session's **one existing**
`SESSION_LOG.md` entry with checkpoint provenance preserved. Retain uncertain collisions; client-clock
recency is not authority. Keep remote events; never merge the progress branch wholesale or feed these
events directly to the lane-fragment collector. Endpoint use needs an owner-provided reader/export.
Automatic reduction is outside this bounded route.

Status visibility grants no code-write authority, atomic numbering or distributed pen lease.
New-write-only contributors remain inside their exact registered areas; a general accepting writer
may publish their registration in its own entry. Publication never retires a held claim.

Protocol basis: [GitHub Contents](https://docs.github.com/en/rest/repos/contents),
[Git refs](https://docs.github.com/en/rest/git/refs).
