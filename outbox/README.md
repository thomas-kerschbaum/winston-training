# `outbox/` — Human outbox (this project's human egress)

<!-- BOSUN-OUTBOX-MANIFEST v1 | project=<PROJECT> | piece-classes=deliverable,review-draft | record-classes=question-packet -->

**Staged here is not sent. The conveyance record is the record of sending.**

If `inbox/` is this project's *machine ingress* (another project proposes; this project's maestro disposes),
this folder is its *human egress*: the one place where this project stages anything a **person outside the
project** must carry further, review, or answer — a question packet for an expert, a deliverable for a client
contact, a draft for a reviewer, a report for a committee. Agents prepare and stage; a person decides every
send and disposition, and the send is carried by that person, a tool, or, where approved, an AI agent.
The question-shaped half is the local Bosun Qs contract at
[`../external-questions/README.md`](../external-questions/README.md).

This is **not** a cross-project outbox. A drop into another project's `inbox/` is the send itself — there is
no outbox *step* for a cross-project send (`AGENTS.md §9`). The human outbox has a different receiver: a
person, who has no `inbox/` to drop into.

## Layout

```text
outbox/
  README.md          this hub (tracked)
  conveyances.md     append-only facts about actual sends (tracked)
  <YYYY-MM-DD> <description>/   one staged item = one folder (tracked), named by its staging date
    <stem>.md        exactly one envelope: the Markdown file carrying the marker
    <payload>.<ext>  any payloads when Markdown would lose the artifact (.docx, .pdf, .html, .xlsx, .md …)
  archive/           conveyed or superseded item folders, moved here whole at the next close-out
```

Items are **copies**: authority stays where it lives (`research/`, `specs/`, the question authority files).
Adopt this folder when the first human-facing outbound artifact appears, not on spec.

- **One item = one folder.** The name is the date part of the obtained `staged=` (never composed), a space,
  and a description a person would recognize. State, `supersedes=` and archiving all act on the folder.
- **Loose `<stem>.md` items at this root** (an older shape, with at most one same-stem payload) still derive
  correctly; stage new items as folders, and let loose ones leave through the archive.
- **Dot-entries are never items** (`.claude/`, `.DS_Store`): host-tool state here is ignored.
- **Path length counts the folder.** With the project root unknown, keep
  `<YYYY-MM-DD> <description>/<longest file>` ≤179 characters so the archived copy stays under Windows
  `MAX_PATH`; shorten the description, never truncate silently.
- **Link the folder, then its items, whenever you report or ask about an item.** Run
  `node scripts/bosun-link.mjs "outbox/<item folder>" "outbox/<item folder>/<file>"…` and paste its output: working
  `file://` links with the item folder first. Never type a link, and never give a relative or backticked path
  (the Bosun home's `specs/link-delivery.md §2`). `node scripts/outbox-state.mjs` prints the same folder link in
  its third column. Keep links out of the envelope, because an absolute path is machine-specific.

## Item shape

```markdown
# <Title a person would recognize>
<!-- BOSUN-OUTBOX-ITEM v1 | project=<PROJECT> | session=<session-id> | class=<question-packet|deliverable|review-draft> | audience=<free text> | staged=<iso8601-with-offset> -->

<the artifact, or the cover for the same-stem payload>

---
*Prepared by <model · effort> under <human reviewer>'s review for <the purpose this is warranted for>.
An identical copy is filed at <path>. Reply to <handle>; "re: 12" is a complete reply.*
```

- **`class`** is the one controlled field (`question-packet` — the reader answers it · `deliverable` — the
  reader receives and uses it · `review-draft` — the reader refines it and hands it back). **`audience`** is
  free text. **`staged=`** is obtained with one shell call (`date -Iseconds`; PowerShell `Get-Date -Format
  o`), never composed. Append `| supersedes=<earlier folder name>` when this item replaces an earlier one
  (a loose item is named by its stem).
- **The closing cover is written for a human, and it is the metadata that survives.** The marker is an HTML
  comment and will not survive email, paste, or an export; the cover will. **Metadata that must survive a
  human transport has to be written for a human to see.** Internal severity glyphs (`⬤ ⚠ ⛔ ✅`) never appear
  in anything a person outside the project receives.

## State is derived, never written on the item

| State | Condition |
|---|---|
| `staged` | present here; no conveyance record names its envelope's SHA-256 |
| `conveyed` | a conveyance record names its envelope's SHA-256, with channel and obtained `Sent` |
| `superseded` | a later item's envelope names it in `supersedes=` |

The hash is the **envelope's alone**; a sent payload is bound by the record's own `Payload SHA-256` line.
A `question-packet` is recorded **once**, in the Bosun Qs record (`external-questions/conveyances.md`); every
other class is recorded in `outbox/conveyances.md` below. At close-out, move `conveyed` and `superseded`
item folders whole to `archive/` so this folder reads as "what is still waiting for a person."

## Conveyance record (`outbox/conveyances.md`)

Append **only after an actual send that a person decided**, whoever carried it (the person, a tool, or an
approved AI agent; name the carrier and where the approval was given). Obtain the timestamp; never infer a
send from a draft, a filename, or a modification time.

```markdown
## <item folder name>

**Sent:** <obtained ISO-8601 timestamp with offset>
**Recipients / owner:** <free text, exactly as used>
**Channel:** <document | email | chat-paste | screen-share | verbal | direct inspection | …>
**Transport fidelity:** lossless | lossy
**Visible identity:** integers | tokens — <reason when tokens>
**Pretest:** <who read it as the recipient, when, what changed>   (optional)
**Item:** `outbox/<YYYY-MM-DD> <description>/<stem>.md`
**Item SHA-256:** `<64 hex>`            (and `Payload SHA-256` when a payload was sent)
```

- **Record the channel first, then read any return in its light.** A verbal or on-screen round leaves
  silence in the document that is not silence.
- **`lossy`** means the transport strips invisible text: markers and comments did not travel, the reply
  handle is the visible reader number, and a Bosun Qs return is reconciled in number mode
  (`question-ids.mjs intake --crosswalk <frozen packet> --returned <return>`).
- **Informal conveyance** (the file was shown in a meeting; nothing immutable was sent): write
  `**Item:** none — informal conveyance` with a required `**Basis:**` naming what was shown and where the
  return is archived. Never fabricate an item or packet to make a record look complete.

## Returns — two routes, one record

Anything that comes back lands in `inbox/` as an item of `type=return`, `sender=` the person (free text),
naming the outbox item or packet it answers and the channel. **Route A:** a returned file is dropped there.
**Route B:** the operator pastes the return, or describes what was said, into the chat — the head writes it
**verbatim** to `inbox/` with that envelope **before interpreting a word of it**. From then on Route B is
Route A. A response is not necessarily an answer.

## Duties

- **Conveying stays a human action.** The head's job ends at *this item is ripe and staged*.
- **Pretest before declaring ripe** (Bosun Qs packets): read it once as the recipient; record the line.
- **Never edit a conveyed artifact.** A correction is a new item, optionally `supersedes=` the old one.
- **Close-time:** stage what is ripe, record what was sent, archive what is conveyed or superseded, and
  re-scan `inbox/` for returns (`AGENTS.md §4` Q6).
