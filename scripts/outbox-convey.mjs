#!/usr/bin/env node
// outbox-convey.mjs — the outbox's conveyance feature (specs/human-outbox.md §5a). Every conveyance of an
// outbox item has a type, and every type ends in the same §5 record that outbox-state.mjs derives `conveyed`
// from. A bundle (§2a) is the packaging for gitignored files (PDFs, decks, bulky exports): an item folder
// whose envelope (tracked) carries a hash manifest and whose `payload/` (ignored) carries the bytes. Any
// type can carry a bundle. Staging is not sending. A person decides every send; it is carried by that person,
// a deterministic tool, or (where the person approved it) a non-deterministic AI agent, and the record says which.
//
//   types                                          the conveyance types and the carriers each allows
//   scan <path>…                                   classify ignored files under the paths
//   stage --desc <d> --title <t> [--audience <a>] [--session <id>] [--allow-undeclared] <path>…
//   verify <item folder>                           payload bytes against the envelope manifest
//   destinations [--add <name> --path <dir> [--label <l>]]   configured + detected sync folders
//   deliver <item folder> --to <name> --recipients <text> --yes [--approved <where>] [--url <link>]   drive-sync, tool
//   record <item> --type <t> --carrier person|ai --recipients <text> --channel <text> --by <text>
//          [--approved <where>] [--observed <text>] [--fidelity lossless|lossy] [--sent <iso>]
//          [--readback <file>=<sha256>]… [--url <link>] [--basis <text>]
//
// Every command prints JSON. `--root <dir>` selects the project (default: the Git top level of cwd).

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONFIG = 'BOSUN_SHARE.json';
export const DESTINATIONS = '.bosun/share/destinations.json';
const MANIFEST_MARKER = /BOSUN-BUNDLE-MANIFEST v1\s*\|([^\n>]+)/;
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[+-]\d{2}:\d{2}$/;

// The route is the type; the channel is free text inside it. A question packet is conveyed by Bosun Qs and
// recorded in external-questions/conveyances.md, so it is listed here and never recorded by this script.
// The carrier is who performed the send: a person, a deterministic tool, or a non-deterministic AI agent.
// A person decides every send; a tool or an AI carries one only on that person's recorded approval, and an
// AI-carried send is proved by observing its result (a read-back hash, or what was observed after sending).
export const CARRIERS = ['person', 'tool', 'ai'];
export const CONVEYANCE_TYPES = {
  direct: { carries: 'straight to the recipient, by any channel: email, chat, document, screen-share, verbal', carriers: ['person', 'ai'], recordedBy: 'record', fidelity: 'declared per send', readback: false },
  'drive-sync': { carries: 'a copy into a locally synced drive folder (Google Drive, OneDrive, Dropbox …); the sync client uploads it', carriers: ['tool', 'person'], recordedBy: 'deliver (tool), or record when the person copied it', fidelity: 'lossless', readback: false },
  'drive-web': { carries: 'a browser upload to a drive with no local sync folder', carriers: ['person', 'ai'], recordedBy: 'record, with every file read back and hashed', fidelity: 'lossless', readback: true },
  'question-packet': { carries: 'Bosun Qs (playbook/external-questions.md)', carriers: ['person'], recordedBy: 'external-questions/conveyances.md, never this script', fidelity: 'declared per round', readback: false },
};

// Never bundled, whatever a project declares: credentials, machine-local configuration and tool state.
// A workflow check, not a security control (Bosun-Design.md §1 0e); a project adds its own under `refuse`.
export const BUILTIN_REFUSE = [
  '.env', '.env.*', '*.pem', '*.key', '*.p12', '*.pfx', 'id_rsa*', 'id_ed25519*', 'id_ecdsa*', '.ssh/', '.aws/',
  '.netrc', '.npmrc', '*credential*', '*secret*', '*.local.md', '*.local.json', '.git/', '.claude/', '.bosun/',
  'node_modules/', 'outbox/**/payload/',
];

const git = (root, args) => {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${(r.stderr || '').trim()}`);
  return r.stdout;
};
const nul = (out) => out.split('\0').filter(Boolean);
const toPosix = (p) => p.split(sep).join('/');
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

// Local time with its offset, the shape outbox-state.mjs accepts for `staged=` and `Sent`. Obtained from the
// clock at the moment of the act, never composed.
export function obtainedIso(date = new Date()) {
  const pad = (n) => String(Math.abs(n)).padStart(2, '0');
  const off = -date.getTimezoneOffset();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${off >= 0 ? '+' : '-'}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}

// gitignore-flavoured matching: a pattern without a slash matches any path segment; a leading `/` anchors it
// to the root; a trailing `/` matches a directory and everything under it; `**` crosses segments.
function globRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return re;
}

export function matches(pattern, rel) {
  let p = pattern.trim();
  const dirOnly = p.endsWith('/');
  if (dirOnly) p = p.slice(0, -1);
  const anchored = p.startsWith('/');
  if (anchored) p = p.slice(1);
  if (!anchored && !p.includes('/')) {
    const one = new RegExp(`^${globRegex(p)}$`);
    const segments = rel.split('/');
    return (dirOnly ? segments.slice(0, -1) : segments).some((s) => one.test(s));
  }
  return new RegExp(`^${globRegex(p)}${dirOnly ? '/.*' : '(?:/.*)?'}$`).test(rel);
}

export function projectRoot(start = process.cwd()) {
  return git(start, ['rev-parse', '--show-toplevel']).trim();
}

export function readConfig(root) {
  const path = join(root, CONFIG);
  if (!existsSync(path)) return { present: false, project: basename(root), include: [], refuse: [] };
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return {
    present: true,
    project: raw.project || basename(root),
    include: raw.bundle?.include || [],
    refuse: raw.bundle?.refuse || [],
  };
}

// Every file under the paths, sorted by how it can leave the project:
//   tracked     travels by Git (a share or a push); never bundled
//   untracked   neither tracked nor ignored; commit it or ignore it first
//   refused     ignored and matches a refuse pattern; never bundled
//   declared    ignored and matches the project's `include`; bundled
//   undeclared  ignored and not declared; bundled only when named directly with --allow-undeclared
export function classify(root, paths, config = readConfig(root), { allowUndeclared = false } = {}) {
  const rels = paths.map((p) => toPosix(relative(root, resolve(root, p))) || '.');
  const named = new Set(rels);
  const tracked = nul(git(root, ['ls-files', '-z', '--', ...rels]));
  const untracked = nul(git(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...rels]));
  const ignored = nul(git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', ...rels]));
  const out = { tracked, untracked, refused: [], declared: [], undeclared: [] };
  for (const rel of ignored) {
    const full = join(root, rel);
    if (!existsSync(full) || !statSync(full).isFile()) continue;
    const refusedBy = [...BUILTIN_REFUSE, ...config.refuse].find((p) => matches(p, rel));
    if (refusedBy) { out.refused.push({ path: rel, pattern: refusedBy }); continue; }
    const bytes = statSync(full).size;
    if (config.include.some((p) => matches(p, rel)) || (allowUndeclared && named.has(rel))) out.declared.push({ path: rel, bytes });
    else out.undeclared.push({ path: rel, bytes });
  }
  out.declaredBytes = out.declared.reduce((n, f) => n + f.bytes, 0);
  return out;
}

const manifestDigest = (files) => createHash('sha256')
  .update(files.map((f) => `${f.sha256}  ${f.bytes}  ${f.path}\n`).join('')).digest('hex');

function envelope({ title, project, session, audience, staged, files, digest }) {
  const total = files.reduce((n, f) => n + f.bytes, 0);
  const rows = files.map((f, i) => `| ${i + 1} | \`${f.path}\` | ${f.bytes} | \`${f.sha256}\` |`).join('\n');
  return `# ${title}
<!-- BOSUN-OUTBOX-ITEM v1 | project=${project} | session=${session} | class=deliverable | audience=${audience} | staged=${staged} -->
<!-- BOSUN-BUNDLE-MANIFEST v1 | files=${files.length} | bytes=${total} | manifest-sha256=${digest} -->

This item is a **bundle**: ${files.length} file(s), ${total} bytes, that the project keeps out of Git on
purpose. The files are in the \`payload/\` folder beside this note, in their project-relative layout. They
travel by a drive the person sharing them chooses (Google Drive, OneDrive or any synced folder), never by
Git. Staging is not sending: nothing has left the project until a conveyance record names this note.

| # | File | Bytes | SHA-256 |
|---:|---|---:|---|
${rows}

Manifest SHA-256 (the digest of the lines \`<sha256>  <bytes>  <path>\`, in this order):
\`${digest}\`

To check a received copy, compare each file's SHA-256 with the table above.

---
*Staged by session ${session}. The person who conveys this decides where it goes and who can open it.*
`;
}

function readManifest(itemDir) {
  const notes = readdirSync(itemDir).filter((n) => n.endsWith('.md') && !n.startsWith('.'));
  for (const name of notes) {
    const text = readFileSync(join(itemDir, name), 'utf8');
    const marker = text.match(MANIFEST_MARKER)?.[1];
    if (!marker) continue;
    const files = [...text.matchAll(/^\| \d+ \| `([^`]+)` \| (\d+) \| `([a-f0-9]{64})` \|$/gm)]
      .map((m) => ({ path: m[1], bytes: Number(m[2]), sha256: m[3] }));
    const digest = marker.match(/manifest-sha256=([a-f0-9]{64})/)?.[1];
    return { envelope: name, files, digest, envelopeSha256: sha256(join(itemDir, name)) };
  }
  return null;
}

export function stage(root, paths, { desc, title, audience = 'unspecified', session = 'unrecorded', allowUndeclared = false, now = new Date() } = {}) {
  if (!desc || !title) return { ok: false, verdict: 'usage', message: '--desc and --title are required' };
  if (/[\\/:*?"<>|]/.test(desc) || desc.startsWith('.')) return { ok: false, verdict: 'usage', message: 'the description becomes a folder name: no path separators, reserved characters or leading dot' };
  const config = readConfig(root);
  const c = classify(root, paths, config, { allowUndeclared });
  if (c.declared.length === 0) return { ok: false, verdict: 'nothing-to-bundle', classification: c, note: config.present ? 'no ignored file under the paths is declared in BOSUN_SHARE.json bundle.include' : 'no BOSUN_SHARE.json: declare bundle.include, or name files directly with --allow-undeclared' };
  const staged = obtainedIso(now);
  const folder = `${staged.slice(0, 10)} ${desc}`;
  const itemDir = join(root, 'outbox', folder);
  if (existsSync(itemDir)) return { ok: false, verdict: 'exists', item: `outbox/${folder}` };
  const stem = desc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bundle';
  const longest = Math.max(`${stem}.md`.length, ...c.declared.map((f) => `payload/${f.path}`.length));
  if (`${folder}/`.length + longest > 179) return { ok: false, verdict: 'path-too-long', note: 'shorten the description; the archived copy must stay under Windows MAX_PATH (specs/human-outbox.md §3)' };
  const files = [];
  for (const f of c.declared) {
    const dest = join(itemDir, 'payload', ...f.path.split('/'));
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(root, f.path), dest);
    files.push({ path: f.path, bytes: f.bytes, sha256: sha256(dest) });
  }
  const digest = manifestDigest(files);
  writeFileSync(join(itemDir, `${stem}.md`), envelope({ title, project: config.project, session, audience, staged, files, digest }));
  return {
    ok: true, verdict: 'staged', item: `outbox/${folder}`, envelope: `${stem}.md`, staged, files, manifestSha256: digest,
    // false means this project's .gitignore lacks `outbox/**/payload/` and the bytes would be committed
    payloadIgnored: payloadIgnored(root, folder),
    leftBehind: { tracked: c.tracked, untracked: c.untracked, refused: c.refused, undeclared: c.undeclared },
    url: pathToFileURL(itemDir).href,
  };
}

function payloadIgnored(root, folder) {
  const r = spawnSync('git', ['check-ignore', '-q', '--no-index', `outbox/${folder}/payload/probe`], { cwd: root });
  return r.status === 0;
}

export function verify(root, item) {
  const itemDir = resolve(root, item);
  const m = existsSync(itemDir) ? readManifest(itemDir) : null;
  if (!m) return { ok: false, verdict: 'not-a-bundle', item };
  const problems = [];
  for (const f of m.files) {
    const p = join(itemDir, 'payload', ...f.path.split('/'));
    if (!existsSync(p)) problems.push({ path: f.path, problem: 'missing' });
    else if (sha256(p) !== f.sha256) problems.push({ path: f.path, problem: 'changed' });
  }
  if (manifestDigest(m.files) !== m.digest) problems.push({ path: m.envelope, problem: 'manifest-digest-mismatch' });
  return { ok: problems.length === 0, verdict: problems.length ? 'mismatch' : 'intact', item, envelope: m.envelope, envelopeSha256: m.envelopeSha256, manifestSha256: m.digest, files: m.files.length, problems };
}

// Sync clients put their roots in known places. Detection only suggests; the person chooses and names one.
export function detectSyncRoots(home = homedir(), env = process.env) {
  const found = [];
  const cloud = join(home, 'Library', 'CloudStorage');
  if (existsSync(cloud)) {
    for (const name of readdirSync(cloud)) {
      const base = join(cloud, name);
      if (name.startsWith('.') || !statSync(base).isDirectory()) continue;
      const myDrive = join(base, 'My Drive');
      const label = name.startsWith('GoogleDrive') ? 'Google Drive' : name.startsWith('OneDrive') ? 'OneDrive' : name.split('-')[0];
      found.push({ label, path: existsSync(myDrive) ? myDrive : base });
    }
  }
  for (const key of ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer']) {
    if (env[key] && existsSync(env[key]) && !found.some((f) => f.path === env[key])) found.push({ label: 'OneDrive', path: env[key] });
  }
  for (const p of [join(home, 'Google Drive', 'My Drive'), join(home, 'Dropbox')]) {
    if (existsSync(p)) found.push({ label: p.includes('Dropbox') ? 'Dropbox' : 'Google Drive', path: p });
  }
  return found;
}

function readDestinations(root) {
  const path = join(root, DESTINATIONS);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).destinations || {} : {};
}

export function destinations(root, { add, path, label, home, env } = {}) {
  const configured = readDestinations(root);
  if (add) {
    if (!path || !existsSync(path) || !statSync(path).isDirectory()) return { ok: false, verdict: 'usage', message: '--path must name an existing folder' };
    configured[add] = { kind: 'folder', path: resolve(path), label: label || add };
    mkdirSync(dirname(join(root, DESTINATIONS)), { recursive: true });
    writeFileSync(join(root, DESTINATIONS), `${JSON.stringify({ schema: 'bosun-share-destinations/v1', destinations: configured }, null, 2)}\n`);
  }
  const ignored = spawnSync('git', ['check-ignore', '-q', '--no-index', DESTINATIONS], { cwd: root }).status === 0;
  return { ok: true, verdict: add ? 'added' : 'listed', configured, detected: detectSyncRoots(home, env), file: DESTINATIONS, fileIgnored: ignored };
}

// The tool-carried conveyance. The `yes` flag is the person's explicit instruction for this item and this
// destination (control-deep-structure S5: conveyance always needs its own yes); `approved` says where it was
// given (RUL-0008), and without it the record says the source was not recorded. Who can open the folder is
// the drive's sharing, the person's. `copy` is a fixture seam for a faulty copy; it is never passed in earnest.
export function deliver(root, item, { to, recipients, yes, approved, url, now = new Date(), copy = copyFileSync } = {}) {
  if (!yes) return { ok: false, verdict: 'awaiting-yes', note: 'conveyance needs the person\'s own yes for this item and destination; staging is not sending' };
  if (!to || !recipients) return { ok: false, verdict: 'usage', message: '--to and --recipients are required' };
  const dest = readDestinations(root)[to];
  if (!dest) return { ok: false, verdict: 'unknown-destination', to, configured: Object.keys(readDestinations(root)) };
  if (!existsSync(dest.path)) return { ok: false, verdict: 'destination-missing', to, note: 'the synced folder is not present on this machine' };
  const check = verify(root, item);
  if (!check.ok) return { ok: false, verdict: 'not-intact', check };
  const itemDir = resolve(root, item);
  const folder = basename(itemDir);
  const target = join(dest.path, readConfig(root).project, folder);
  if (existsSync(target)) return { ok: false, verdict: 'target-exists', target, note: 'a corrected bundle is a new item, never an overwrite' };
  const m = readManifest(itemDir);
  // A copy that does not re-hash equal records nothing: the send is not proved. The partial target is left
  // for the person to inspect, and a retry is refused as target-exists, so nothing is silently overwritten.
  const mismatch = (path) => ({ ok: false, verdict: 'copy-mismatch', path, target, note: 'nothing recorded; the partial copy is left in place for the person to inspect' });
  mkdirSync(target, { recursive: true });
  copy(join(itemDir, m.envelope), join(target, m.envelope));
  if (sha256(join(target, m.envelope)) !== m.envelopeSha256) return mismatch(m.envelope);
  for (const f of m.files) {
    const out = join(target, 'payload', ...f.path.split('/'));
    mkdirSync(dirname(out), { recursive: true });
    copy(join(itemDir, 'payload', ...f.path.split('/')), out);
    if (sha256(out) !== f.sha256) return mismatch(f.path);
  }
  const sent = obtainedIso(now);
  const record = `
## ${folder}

**Sent:** ${sent}
**Type:** drive-sync
**Recipients / owner:** ${recipients}
**Channel:** drive — ${dest.label} (a locally synced folder; the sync client uploads it)
**Transport fidelity:** lossless
**Visible identity:** integers
**Carrier:** tool (deterministic copy, every file re-hashed)
**Approved:** ${approved || 'the person\'s explicit yes; source not recorded'}
**Conveyed by:** the agent, copying on the person's explicit instruction; who can open it is the drive's sharing
**Item:** \`${toPosix(relative(root, join(itemDir, m.envelope)))}\`
**Item SHA-256:** \`${m.envelopeSha256}\`
**Payload SHA-256:** \`${m.digest}\` (bundle manifest; ${m.files.length} file(s))
${url ? `**Link:** ${url}\n` : ''}`;
  appendFileSync(join(root, 'outbox', 'conveyances.md'), record);
  return { ok: true, verdict: 'conveyed', item, to, label: dest.label, sent, files: m.files.length, envelopeSha256: m.envelopeSha256, recorded: 'outbox/conveyances.md' };
}

// The envelope of an item: a loose `<stem>.md`, or the one Markdown file in a folder carrying the marker.
function itemEnvelope(root, item) {
  const path = resolve(root, item);
  if (!existsSync(path)) return null;
  if (statSync(path).isFile()) return path.endsWith('.md') ? path : null;
  const marked = readdirSync(path).filter((n) => n.endsWith('.md') && !n.startsWith('.'))
    .filter((n) => readFileSync(join(path, n), 'utf8').includes('BOSUN-OUTBOX-ITEM v1'));
  return marked.length === 1 ? join(path, marked[0]) : null;
}

// The record for a send this script did not perform: a person sent it, or a non-deterministic AI agent sent it
// on the person's approval (`direct`, `drive-web`), or the person copied it into a synced folder (`drive-sync`).
// `--carrier` says what performed it and `--by` who, on whose instruction (RUL-0008); a tool or AI carrier
// needs `--approved`, where the person's yes was given. An AI-carried send must be proved by observation:
// `drive-web` by a read-back hash for every file (required whatever the carrier), `direct` by `--observed`.
// `Sent` is the person's obtained time when they give one; otherwise it is obtained now and said so.
export function record(root, item, { type, carrier, recipients, channel, by, approved, observed, fidelity, sent, readback = [], url, basis, now = new Date() } = {}) {
  const spec = CONVEYANCE_TYPES[type];
  if (!spec) return { ok: false, verdict: 'unknown-type', type, types: Object.keys(CONVEYANCE_TYPES) };
  if (type === 'question-packet') return { ok: false, verdict: 'wrong-record', note: 'a question packet is recorded once, in external-questions/conveyances.md (Bosun Qs)' };
  if (!recipients || !channel || !by || !carrier) return { ok: false, verdict: 'usage', message: '--carrier, --recipients, --channel and --by are required' };
  if (!spec.carriers.includes(carrier) || (carrier === 'tool' && type === 'drive-sync')) return { ok: false, verdict: 'wrong-carrier', type, carrier, allowed: spec.carriers.filter((c) => !(c === 'tool' && type === 'drive-sync')), note: type === 'drive-sync' ? 'a tool copy into a synced folder is deliver, which records itself' : undefined };
  if (carrier !== 'person' && !approved) return { ok: false, verdict: 'unapproved', note: 'a tool or AI carries a send only on the person\'s approval; --approved says where it was given' };
  if (carrier === 'ai' && type === 'direct' && !observed) return { ok: false, verdict: 'unobserved', note: 'an AI-carried send is proved by observing its result; --observed says what was seen after sending' };
  const fid = fidelity || (spec.fidelity === 'lossless' ? 'lossless' : null);
  if (!['lossless', 'lossy'].includes(fid)) return { ok: false, verdict: 'usage', message: `--fidelity lossless|lossy is required for type ${type}` };
  if (sent && !(ISO_WITH_OFFSET.test(sent) && Number.isFinite(Date.parse(sent)))) return { ok: false, verdict: 'usage', message: '--sent must be an obtained ISO-8601 time with offset' };
  const envelopePath = itemEnvelope(root, item);
  if (!envelopePath) return { ok: false, verdict: 'not-an-item', item };
  const itemDir = statSync(resolve(root, item)).isDirectory() ? resolve(root, item) : null;
  const manifest = itemDir ? readManifest(itemDir) : null;
  if (manifest) {
    const check = verify(root, item);
    if (!check.ok) return { ok: false, verdict: 'not-intact', check };
  }
  const envelopeSha = sha256(envelopePath);
  const envelopeName = basename(envelopePath);
  if (spec.readback) {
    const seen = Object.fromEntries(readback.map((r) => { const i = r.lastIndexOf('='); return [r.slice(0, i), r.slice(i + 1).toLowerCase()]; }));
    const expected = [[envelopeName, envelopeSha], ...(manifest?.files || []).map((f) => [`payload/${f.path}`, f.sha256])];
    const problems = expected.filter(([file, sha]) => seen[file] !== sha).map(([file]) => ({ file, problem: seen[file] ? 'different' : 'not read back' }));
    if (problems.length) return { ok: false, verdict: 'readback-mismatch', problems, expected: expected.map(([file]) => file) };
  }
  const when = sent || obtainedIso(now);
  const basisLine = [basis, sent ? null : 'Sent is the time of recording, obtained when this record was written.', spec.readback ? `Read back from the drive and hashed: ${readback.length} file(s), all equal to the staged bytes.` : null].filter(Boolean).join(' ');
  const text = `
## ${itemDir ? basename(itemDir) : basename(envelopePath, '.md')}

**Sent:** ${when}
**Type:** ${type}
**Recipients / owner:** ${recipients}
**Channel:** ${channel}
**Transport fidelity:** ${fid}
**Visible identity:** integers
**Carrier:** ${carrier === 'ai' ? 'ai (non-deterministic; proved by the observation below)' : carrier}
${approved ? `**Approved:** ${approved}\n` : ''}**Conveyed by:** ${by}
${observed ? `**Observed:** ${observed}\n` : ''}**Item:** \`${toPosix(relative(root, envelopePath))}\`
**Item SHA-256:** \`${envelopeSha}\`
${manifest ? `**Payload SHA-256:** \`${manifest.digest}\` (bundle manifest; ${manifest.files.length} file(s))\n` : ''}${url ? `**Link:** ${url}\n` : ''}${basisLine ? `**Basis:** ${basisLine}\n` : ''}`;
  appendFileSync(join(root, 'outbox', 'conveyances.md'), text);
  return { ok: true, verdict: 'recorded', item, type, carrier, sent: when, envelopeSha256: envelopeSha, payloadSha256: manifest?.digest || null, recorded: 'outbox/conveyances.md' };
}

function cli(argv) {
  const [command, ...rest] = argv;
  const opts = { readback: [] };
  const positional = [];
  const flags = new Set(['--yes', '--allow-undeclared']);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (flags.has(a)) opts[a.slice(2)] = true;
    else if (a === '--readback') opts.readback.push(rest[++i]);
    else if (a.startsWith('--')) opts[a.slice(2)] = rest[++i];
    else positional.push(a);
  }
  const root = opts.root ? resolve(opts.root) : projectRoot();
  switch (command) {
    case 'scan': return { ok: true, verdict: 'scanned', config: readConfig(root).present ? CONFIG : null, ...classify(root, positional.length ? positional : ['.']) };
    case 'stage': return stage(root, positional, { desc: opts.desc, title: opts.title, audience: opts.audience, session: opts.session, allowUndeclared: opts['allow-undeclared'] });
    case 'verify': return verify(root, positional[0] || '');
    case 'destinations': return destinations(root, { add: opts.add, path: opts.path, label: opts.label });
    case 'deliver': return deliver(root, positional[0] || '', { to: opts.to, recipients: opts.recipients, yes: opts.yes, approved: opts.approved, url: opts.url });
    case 'record': return record(root, positional[0] || '', { type: opts.type, carrier: opts.carrier, recipients: opts.recipients, channel: opts.channel, by: opts.by, approved: opts.approved, observed: opts.observed, fidelity: opts.fidelity, sent: opts.sent, readback: opts.readback, url: opts.url, basis: opts.basis });
    case 'types': return { ok: true, verdict: 'listed', types: CONVEYANCE_TYPES };
    default: return { ok: false, verdict: 'usage', message: 'commands: types | scan | stage | verify | destinations | deliver | record' };
  }
}

// Node resolves symlinks for the main module, so compare real paths: run through a symlinked directory
// (macOS /var → /private/var, a linked checkout), a raw comparison is false and the CLI prints nothing.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  let result;
  try { result = cli(process.argv.slice(2)); } catch (e) { result = { ok: false, verdict: 'error', message: e.message }; }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.ok ? 0 : 1;
}
