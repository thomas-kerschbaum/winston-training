# Bosun Qs conveyances — actual sends

Append only after a person actually conveys a question set. Obtain `Sent` from the clock; never infer it
from a draft, filename, staging action or modification time. A question packet is recorded here once, not
again in the human-outbox conveyance record.

A real entry names the round, obtained send time, recipients, channel, exact packet or informal basis,
the durable question IDs sent, and the packet SHA-256 when a packet exists. Do not copy a blank round into
this file: every round heading is read as a claim that a conveyance happened.

---

*No conveyances recorded.*
