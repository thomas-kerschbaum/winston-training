#!/usr/bin/env node
// Project-local carrier for Bosun's context-earned, create-only document sessions.
import {
  closeSync,
  chmodSync,
  existsSync,
  lstatSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const SCHEMA = 'bosun-new-write/v1';
const OPENING = 'BOSUN_NEW_WRITE_OPENING.json';
const COMPLETION = 'BOSUN_NEW_WRITE_COMPLETION.json';
const ACCEPTANCE = 'BOSUN_NEW_WRITE_ACCEPTANCE.json';
const CLOSURE = 'BOSUN_NEW_WRITE_CLOSURE.json';
const DISPOSITION = 'BOSUN_NEW_WRITE_DISPOSITION.json';
const CLOSE_SIGNALS = ['fully close', 'full close', 'close', 'bosun close', 'close out'];
const isCloseInstruction = (value) => CLOSE_SIGNALS.flatMap(x => [x, x + ' mp']).includes(value);
const INTAKE = 'BOSUN_NEW_WRITE_INTAKE.json';
const REQUIRED_CONTEXT = ['AGENTS.md', 'PROJECT_RULINGS.md', 'PROJECT_HANDOFF.md', 'new-write/README.md'];
const DOCUMENT_EXTENSIONS = new Set([
  '.csv', '.docx', '.html', '.jpeg', '.jpg', '.json', '.md', '.pdf', '.png', '.pptx', '.svg', '.tsv',
  '.txt', '.webp', '.xlsx',
]);
const FORBIDDEN_NAMES = new Set([
  'agents.md', 'claude.md', 'skill.md', 'project_handoff.md', 'project_rulings.md', 'session_log.md',
  'package.json', 'plugin.json', 'marketplace.json',
]);
// Operating-system metadata the project already gitignores. It can never be a declared artifact, and a
// contributor cannot stop a file browser writing it, so refusing completion over it would strand real work.
const OS_METADATA = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

class NewWriteError extends Error {}

function fail(message) {
  throw new NewWriteError(message);
}

function parse(argv) {
  const positional = [];
  const flags = new Map();
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i];
    if (!value.startsWith('--')) {
      positional.push(value);
      continue;
    }
    const key = value.slice(2);
    if (key === 'json') {
      flags.set(key, ['true']);
      continue;
    }
    const next = argv[++i];
    if (next === undefined || next.startsWith('--')) fail(`--${key} requires a value`);
    flags.set(key, [...(flags.get(key) || []), next]);
  }
  return { positional, flags };
}

const one = (flags, name) => flags.get(name)?.at(-1);
const many = (flags, name) => flags.get(name) || [];
const has = (flags, name) => flags.has(name);
const posix = (value) => value.split(sep).join('/');

function findRoot(candidate) {
  const start = resolve(candidate || process.cwd());
  try {
    return execFileSync('git', ['-C', start, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  } catch {
    fail(`${start} is not inside a Git repository`);
  }
}

function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
}

function hashFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const SUPERSEDED_MARKER = 'BOSUN-NEW-WRITE-SUPERSEDED v1';

// A superseded document says so in its own first lines, so a reader who opens it directly is sent to the live
// version (operator request, bosun 375). The notice is regenerated from the immutable disposition, never stored,
// and verification strips exactly these bytes, so the hash still proves the text below is what was reviewed.
// Markdown only: other formats have no prefix that leaves the document readable.
function supersessionNotice(root, path, disposition) {
  if (disposition?.state !== 'SUPERSEDED' || disposition.inDocumentPointer !== 'v1') return null;
  if (extname(path).toLowerCase() !== '.md') return null;
  const successor = readJson(join(root, 'new-write', disposition.successor.id, OPENING));
  const target = successor.files.find((file) => file.name === basename(path)) || successor.files[0];
  const href = posix(relative(dirname(path), target.path));
  return Buffer.from(`<!-- ${SUPERSEDED_MARKER} | id=${disposition.id} | by=${disposition.successor.id} | disposed=${disposition.disposedAt} -->\n` +
    `> **Superseded** by contribution \`${disposition.successor.id}\`: read [${target.name}](${href}) instead. ` +
    `Recorded ${disposition.disposedAt} by ${disposition.disposedBy}. Everything below this notice is unchanged ` +
    `from the reviewed original, and the new-write carrier verifies it.\n\n`);
}

function withoutNotice(bytes, notice) {
  return notice && bytes.subarray(0, notice.length).equals(notice) ? bytes.subarray(notice.length) : bytes;
}

function readJson(path, label = path) {
  try {
    if (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()) fail(`${label} must be a regular record, never a symlink`);
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`${label} is missing or invalid JSON (${error.message})`);
  }
}

function writeJsonNew(path, value) {
  const temp = join(dirname(path), `.${basename(path)}.${process.pid}.${randomUUID()}.tmp`);
  let error;
  try {
    writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    chmodSync(temp, 0o444);
    linkSync(temp, path);
  } catch (caught) {
    error = caught;
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  if (error) fail(`could not publish immutable record ${path} (${error.code || error.message})`);
}

function repoRelative(root, candidate) {
  const absolute = resolve(root, candidate);
  const rel = relative(root, absolute);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) fail(`path escapes the repository: ${candidate}`);
  return posix(rel);
}

function normalizeArtifactName(value) {
  if (!value || isAbsolute(value) || value.includes('\\')) fail(`artifact name must be relative and use '/': ${value || '(empty)'}`);
  const normalized = value.split('/');
  if (!normalized.length || normalized.some((part) => !part || part === '.' || part === '..')) fail(`artifact name must be exact and normalized: ${value}`);
  if (normalized.some((part) => part.startsWith('.'))) fail(`hidden artifact paths are not permitted: ${value}`);
  if (value.length > 240 || normalized.some((part) => part.length > 120)) fail(`artifact path is too long for the portable contract: ${value}`);
  if (normalized.some((part) => /[<>:"|?*`\u0000-\u001f]/u.test(part) || /[ .]$/.test(part))) fail(`artifact path uses a non-portable or record-breaking character: ${value}`);
  if (normalized.some((part) => /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) fail(`artifact path uses a reserved device name: ${value}`);
  const name = normalized.at(-1).toLowerCase();
  if (FORBIDDEN_NAMES.has(name)) fail(`operative/instruction filename is not permitted: ${value}`);
  const dot = name.lastIndexOf('.');
  const ext = dot === -1 ? '' : name.slice(dot);
  if (!DOCUMENT_EXTENSIONS.has(ext)) fail(`artifact extension is not in the non-operative document set: ${value}`);
  return normalized.join('/');
}

// A contributor may not write outside its own area, so it never creates this file. It declares the pointer
// at open; the general writer materializes it at acceptance under its own authority. A shortcut that is a
// document rather than a symbolic link carries the staging claim, survives a Windows checkout, and cannot
// become a write channel into a file the contributor was never permitted to revise.
function normalizeOutboxName(value) {
  if (!value || value.includes('/') || value.includes('\\')) fail(`outbox pointer must be a single file name in outbox/: ${value || '(empty)'}`);
  if (value.startsWith('.')) fail(`hidden outbox pointer is not permitted: ${value}`);
  if (!value.toLowerCase().endsWith('.md')) fail(`outbox pointer must be a Markdown document: ${value}`);
  if (value.length > 120 || /[<>:"|?*`\u0000-\u001f]/u.test(value) || /[ .]$/.test(value.slice(0, -3))) fail(`outbox pointer uses a non-portable name: ${value}`);
  return value;
}

function contextRecord(root, candidate) {
  const path = repoRelative(root, candidate);
  const absolute = join(root, ...path.split('/'));
  if (!existsSync(absolute) || !statSync(absolute).isFile()) fail(`declared loaded context is not a readable file: ${path}`);
  return { path, sha256: hashFile(absolute), claim: 'declared-loaded-by-actor' };
}

function projectName(root) {
  const handoff = join(root, 'PROJECT_HANDOFF.md');
  if (existsSync(handoff)) {
    const match = /^# Project Handoff — (.+)$/m.exec(readFileSync(handoff, 'utf8'));
    if (match) return match[1].trim();
  }
  return basename(root);
}

function activeGeneralHeads(root) {
  const bodies = ['PROJECT_HANDOFF.md', 'SESSION_LOG.md']
    .filter((name) => existsSync(join(root, name)))
    .map((name) => readFileSync(join(root, name), 'utf8'));
  const found = new Map();
  for (const body of bodies) {
    for (const match of body.matchAll(/^WRITE AUTHORITY — ([^:\n]+):[^\n]*\bIN-FLIGHT \(stub\)/gm)) {
      found.set(match[1].trim(), { session: match[1].trim(), openedAt: 'unknown' });
    }
    for (const match of body.matchAll(/^BOSUN-INFLIGHT-STUB v1 \| session=([^|]+?) \| author=agent-boot \| opened=([^|\n]+?)(?: \||$)/gm)) {
      found.set(match[1].trim(), { session: match[1].trim(), openedAt: match[2].trim() });
    }
  }
  return [...found.values()];
}

// Why a project is not admitted, without exiting: a boot, checkpoint or close scan must be able to ask
// "is anything contributed here?" in a project that never adopted the mode and get an answer, not a crash.
// Exit code 1 has to keep meaning "this call found something wrong" (Sam CRR 82).
function admissionState(root) {
  const dir = join(root, 'new-write');
  if (!existsSync(join(dir, 'README.md'))) return { admitted: false, reason: 'new-write/README.md is absent; this project has not admitted new-write-only authority' };
  if (!lstatSync(dir).isDirectory()) return { admitted: false, reason: 'new-write must be a real project directory, not a file or symbolic link' };
  const rulingsPath = join(root, 'PROJECT_RULINGS.md');
  const rulings = existsSync(rulingsPath) ? readFileSync(rulingsPath, 'utf8') : '';
  for (const match of rulings.matchAll(/<!-- BOSUN-RULING v1 \|([^\n]*?)-->/g)) {
    const fields = Object.fromEntries(match[1].split('|').map((part) => part.trim().split('=', 2)));
    if (fields.key === 'authority.intra-project-write' && fields.status === 'active' && /^RUL-\d{4}$/.test(fields.id || '')) {
      return { admitted: true, dir, lifecycle: fields['contributor-lifecycle'], ruling: { path: 'PROJECT_RULINGS.md', id: fields.id, key: fields.key } };
    }
  }
  return { admitted: false, reason: 'an active authority.intra-project-write ruling is absent; a carrier alone grants no authority' };
}

function newWriteAdmission(root) {
  const state = admissionState(root);
  if (!state.admitted) fail(state.reason);
  return state;
}

function newWriteRoot(root) {
  return newWriteAdmission(root).dir;
}

function sessionDir(root, id) {
  if (!/^nw-[a-z0-9-]{8,80}$/.test(id || '')) fail(`invalid session identity: ${id || '(missing)'}`);
  return join(newWriteRoot(root), id);
}

function supersededBy(root, id) {
  const base = newWriteRoot(root);
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === id) continue;
    const path = join(base, entry.name, DISPOSITION);
    if (!existsSync(path)) continue;
    try {
      const disposition = JSON.parse(readFileSync(path, 'utf8'));
      if (disposition.state === 'SUPERSEDED' && disposition.successor?.id === id) return entry.name;
    } catch { return entry.name; }
  }
  return null;
}

function inventory(root) {
  const base = newWriteRoot(root);
  const rows = [];
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (entry.name === 'README.md') continue;
    if (!entry.isDirectory() || !entry.name.startsWith('nw-')) {
      rows.push({ id: entry.name, state: 'INVALID', error: 'unexpected top-level new-write entry' });
      continue;
    }
    const dir = join(base, entry.name);
    const openingPath = join(dir, OPENING);
    if (!existsSync(openingPath)) {
      rows.push({ id: entry.name, state: 'INVALID', error: `${OPENING} missing` });
      continue;
    }
    try {
      const { opening, completion, acceptance, disposition, closure, intake } = recordSet(root, entry.name);
      rows.push({
        id: entry.name,
        state: disposition?.state || (acceptance ? 'ACCEPTED' : completion ? 'COMPLETE' : 'OPEN'),
        author: closure ? 'closed' : 'unclosed',
        readiness: closure?.readiness || (completion ? 'complete' : 'in-progress'),
        delivery: closure ? deliveryState(root, opening, closure, intake, dir) : 'not-submitted',
        reviewOwner: intake?.reviewOwner || null,
        task: opening.task,
        openedAt: opening.openedAt,
        completedAt: completion?.completedAt || null,
        acceptedBy: acceptance?.acceptedBy || null,
        legacySessionNumber: acceptance?.registeredNumber || null,
        files: opening.files?.map((item) => item.path) || [],
        outbox: opening.outbox?.path || null,
      });
    } catch (error) {
      rows.push({ id: entry.name, state: 'INVALID', error: error.message });
    }
  }
  rows.sort((a, b) => String(a.openedAt || '').localeCompare(String(b.openedAt || '')) || a.id.localeCompare(b.id));
  return rows;
}

function commandOpen(root, flags) {
  const admission = newWriteAdmission(root);
  const task = one(flags, 'task')?.trim();
  if (!task) fail('open requires --task');
  const artifactNames = many(flags, 'file').map(normalizeArtifactName);
  if (!artifactNames.length) fail('open requires at least one --file');
  if (new Set(artifactNames).size !== artifactNames.length) fail('duplicate --file values are not permitted');
  const contexts = many(flags, 'context').map((value) => contextRecord(root, value));
  const contextPaths = new Set(contexts.map((item) => item.path));
  for (const required of REQUIRED_CONTEXT) {
    if (!contextPaths.has(required)) fail(`open requires --context ${required} after that file has been read`);
  }
  const heads = activeGeneralHeads(root);
  if (heads.length > 1) fail(`multiple general write claims are visible (${heads.map((item) => item.session).join(', ')}); resolve them before contributing`);

  let outbox = null;
  const outboxName = one(flags, 'outbox');
  if (outboxName !== undefined) {
    if (!existsSync(join(root, 'outbox'))) fail('this project has no outbox/; there is no human-egress surface to point at');
    const name = normalizeOutboxName(outboxName);
    const claim = one(flags, 'outbox-claim')?.trim();
    if (!claim) fail('--outbox requires --outbox-claim stating what needs human attention and why');
    if (/\r|\n/.test(claim) || claim.length > 300) fail('--outbox-claim must be one line and at most 300 characters');
    const outboxDir = lstatSync(join(root, 'outbox'));
    if (!outboxDir.isDirectory() || outboxDir.isSymbolicLink()) fail('outbox/ must be an ordinary directory');
    if (readdirSync(join(root, 'outbox')).some((entry) => entry.toLowerCase() === name.toLowerCase())) {
      fail(`outbox pointer already exists: outbox/${name}`);
    }
    if (inventory(root).some((row) => row.outbox?.toLowerCase() === `outbox/${name}`.toLowerCase())) {
      fail(`outbox pointer already declared: outbox/${name}`);
    }
    outbox = { path: `outbox/${name}`, claim, materializedBy: 'general-writer-at-acceptance' };
  }

  const id = one(flags, 'id') || `nw-${randomUUID()}`;
  const dir = sessionDir(root, id);
  try {
    mkdirSync(dir);
  } catch (error) {
    fail(`could not create exclusive session area new-write/${id} (${error.code || error.message})`);
  }
  mkdirSync(join(dir, 'artifacts'));
  const files = artifactNames.map((name) => ({
    name: basename(name),
    path: `new-write/${id}/artifacts/${name}`,
  }));
  for (const file of files) {
    if (existsSync(join(root, ...file.path.split('/')))) fail(`declared artifact already exists: ${file.path}`);
  }
  const opening = {
    schema: SCHEMA,
    record: 'opening',
    marker: 'BOSUN-NEW-WRITE-OPEN v1',
    id,
    project: one(flags, 'project') || projectName(root),
    mode: 'new-write-only',
    task,
    actor: {
      surface: one(flags, 'surface') || 'undeclared',
      model: one(flags, 'model') || 'undeclared',
      effort: one(flags, 'effort') || 'undeclared',
    },
    openedAt: new Date().toISOString(),
    source: { gitHead: git(root, ['rev-parse', 'HEAD']), workingTree: 'may-change-concurrently' },
    authority: {
      ruling: admission.ruling,
      contract: 'new-write/README.md',
      area: `new-write/${id}/`,
    },
    observedGeneralHead: heads[0] || null,
    context: contexts,
    files,
    outbox,
  };
  writeJsonNew(join(dir, OPENING), opening);
  process.stdout.write(`${JSON.stringify(opening, null, 2)}\n`);
}

function loadOpening(root, id) {
  const dir = sessionDir(root, id);
  if (!existsSync(dir) || !lstatSync(dir).isDirectory() || lstatSync(dir).isSymbolicLink()) fail(`${id} must be an ordinary session directory`);
  const opening = readJson(join(dir, OPENING), `${id}/${OPENING}`);
  if (opening.schema !== SCHEMA || opening.record !== 'opening' || opening.id !== id) fail(`${id}/${OPENING} has the wrong schema or identity`);
  return { dir, opening };
}

function walkFiles(dir, current = dir) {
  const result = [];
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const absolute = join(current, entry.name);
    // A symbolic link is a write channel, not a document: one ordinary write through it reaches its target,
    // so permitting one would turn create-only into revise-anything with no undeclared file ever appearing.
    if (entry.isSymbolicLink()) fail(`symbolic links are not permitted in a new-write session area: ${absolute}`);
    if (OS_METADATA.has(entry.name.toLowerCase())) continue;
    if (entry.isDirectory()) result.push(...walkFiles(dir, absolute));
    else if (entry.isFile()) result.push(posix(relative(dir, absolute)));
    else fail(`unsupported filesystem entry in new-write session area: ${absolute}`);
  }
  return result.sort();
}

function verifyArtifacts(root, dir, opening, disposition = null) {
  const declared = new Set(opening.files.map((item) => posix(relative(dir, join(root, ...item.path.split('/'))))));
  const allowed = new Set([OPENING, COMPLETION, ACCEPTANCE, CLOSURE, DISPOSITION, INTAKE, ...declared]);
  const actual = walkFiles(dir);
  const extra = actual.filter((path) => !allowed.has(path));
  if (extra.length) fail(`undeclared files exist in ${opening.id}: ${extra.join(', ')}`);
  const outputs = [];
  for (const file of opening.files) {
    const absolute = join(root, ...file.path.split('/'));
    if (!existsSync(absolute) || !lstatSync(absolute).isFile()) fail(`declared artifact is missing: ${file.path}`);
    if ((statSync(absolute).mode & 0o111) !== 0) fail(`artifact must not be executable: ${file.path}`);
    const bytes = withoutNotice(readFileSync(absolute), supersessionNotice(root, file.path, disposition));
    outputs.push({ path: file.path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length });
  }
  return outputs;
}

function commandComplete(root, flags, locked = false, emit = true) {
  if (!locked) return withRegistrationLock(root, () => commandComplete(root, flags, true, emit));
  const id = one(flags, 'id');
  const { dir, opening, closure, disposition } = recordSet(root, id);
  if (disposition) fail(`${id} is terminal; completion is refused`);
  if (closure && closure.readiness !== 'complete') fail(`${id} author is closed with incomplete or failed verification`);
  const completionPath = join(dir, COMPLETION);
  if (existsSync(completionPath)) {
    const prior = readJson(completionPath);
    const outputs = verifyArtifacts(root, dir, opening);
    if (JSON.stringify(outputs) !== JSON.stringify(prior.outputs)) fail(`${id} changed after completion; open a new contribution instead of overwriting`);
    if (emit) process.stdout.write(`${JSON.stringify(prior, null, 2)}\n`);
    return;
  }
  const completion = {
    schema: SCHEMA,
    record: 'completion',
    marker: 'BOSUN-NEW-WRITE-COMPLETE v1',
    id,
    completedAt: new Date().toISOString(),
    task: opening.task,
    outputs: verifyArtifacts(root, dir, opening),
    verification: one(flags, 'verification') || 'not-declared',
    unfinished: one(flags, 'unfinished') || 'none-declared',
  };
  writeJsonNew(completionPath, completion);
  if (emit) process.stdout.write(`${JSON.stringify(completion, null, 2)}\n`);
}

// The registration heading is an index line inside the accepting session's entry, so it ends on a word, not
// mid-word: a heading that stops at "...found, fixed an" reads as a corrupted file to the person scanning it.
function headingTitle(task) {
  const text = task.replace(/\s+/g, ' ').trim();
  if (text.length <= 90) return text;
  const cut = text.slice(0, 90);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.]+$/, '')}…`;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function sessionEntryHeading(log, session) {
  const heading = new RegExp(`^## ${escapeRegExp(session)}(?:\\s+\\[[^\\]]+\\])? —.*$`, 'm').exec(log);
  if (!heading) fail(`${session} has no SESSION_LOG entry to file the contribution in; write the session's stub first`);
  return heading;
}

// A contribution is not a session: it keeps its contribution ID for life and never draws from the session
// series. Acceptance therefore writes no session heading and no WRITE AUTHORITY line; it files a contribution
// subsection inside the accepting session's own entry. Records from before bosun 370 (registeredNumber set)
// took session numbers; they stand as written and are only checked, never re-filed.
function insertLogRegistration(logPath, acceptance, opening, completion) {
  let log = readFileSync(logPath, 'utf8');
  if (acceptance.registeredNumber !== undefined) {
    if (log.includes(`BOSUN-NEW-WRITE-REGISTRATION v1 | id=${opening.id} | number=${acceptance.registeredNumber}`)) return false;
    fail(`${opening.id} is a legacy numbered acceptance whose log registration is missing; repair it by hand from the immutable receipt`);
  }
  const { marker, entry } = registrationEntry(acceptance, opening, completion);
  if (log.includes(marker)) return false;
  const heading = sessionEntryHeading(log, acceptance.acceptedBy);
  const separator = /^---\r?$/m;
  const rest = log.slice(heading.index + heading[0].length);
  const next = separator.exec(rest);
  const at = next ? heading.index + heading[0].length + next.index : log.length;
  // Own the separation explicitly: the insertion point is the entry's closing separator or end-of-file, and the
  // text either side already ends or begins with an arbitrary number of newlines.
  const before = log.slice(0, at).replace(/\n*$/, '');
  const after = log.slice(at).replace(/^\n*/, '');
  const updated = `${before}\n\n${entry}${after ? `\n${after}` : ''}`;
  const temp = join(dirname(logPath), `.SESSION_LOG.md.new-write-${process.pid}.tmp`);
  writeFileSync(temp, updated, 'utf8');
  renameSync(temp, logPath);
  return true;
}

// v5: the accepting session's own log fragment carries the registration, appended through the claims carrier so
// the fragment's header, epochs and seals stay the carrier's (session-records.md). Idempotent on the marker.
function appendFragmentRegistration(root, writer, acceptance, opening, completion) {
  const { marker, entry } = registrationEntry(acceptance, opening, completion);
  const rel = `session-log/fragments/${writer.session}.md`;
  const abs = join(root, rel);
  if (existsSync(abs) && readFileSync(abs, 'utf8').includes(marker)) return { inserted: false, rel };
  const v = claimsCall(root, ['fragment', '--as', writer.session, '--generation', writer.generation, '--kind', 'log', '--text', entry]);
  if (v.ok !== true) fail(`could not register ${opening.id} in ${rel} (${v.verdict ?? 'refused'}${v.note ? ': ' + v.note : ''}); the acceptance record stands, re-run accept after fixing`);
  return { inserted: true, rel };
}

function registrationEntry(acceptance, opening, completion) {
  const marker = `BOSUN-NEW-WRITE-REGISTRATION v2 | id=${opening.id} | accepted-by=${acceptance.acceptedBy}`;
  const files = completion.outputs.map((item) => `- \`${item.path}\` — SHA-256 \`${item.sha256}\`, ${item.bytes} bytes`).join('\n');
  const entry = `### Contribution \`${opening.id}\` — accepted by ${acceptance.acceptedBy}: ${headingTitle(opening.task)}\n\n` +
    `${marker}\n\n` +
    `A contribution, not a session: identified only by its contribution ID, it takes no session number, stub, branch or close ritual. Accepted ${acceptance.acceptedAt} by ${acceptance.acceptedBy}.\n\n` +
    `**Original account.** \`new-write/${opening.id}/${OPENING}\` records the context basis, declared exact output paths and actor stamp; \`${COMPLETION}\` records the immutable completion hashes. Acceptance takes the completed contribution into the project record; it does not silently make its recommendations operative policy.\n\n` +
    `**Declared outputs:**\n\n${files}\n\n` +
    `**Acceptance note:** ${acceptance.note}\n`;
  return { marker, entry };
}

// Written by the general writer, in the general writer's own extent, at acceptance. It records the staging
// claim under an identity and a date, which is what the outbox surface affords and what a bare shortcut
// cannot carry.
function pointerStat(target) {
  try {
    return lstatSync(target);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function outboxPointerBody(opening, acceptance, completion) {
  const rows = completion.outputs
    .map((item) => `| \`${item.path}\` | ${item.bytes} | \`${item.sha256}\` |`)
    .join('\n');
  return `# ${opening.outbox.claim}\n\n` +
    `> Staged for human attention by **${acceptance.acceptedBy}** on accepting new-write-only contribution ` +
    `\`${opening.id}\`${acceptance.registeredLabel ? `, registered as **${acceptance.registeredLabel}**` : ''}. Accepted ${acceptance.acceptedAt}.\n` +
    `> This is the agent's claim that these documents need a person; it is not a decision, and registration ` +
    `is not adoption of anything they recommend.\n\n` +
    `**Task.** ${opening.task}\n\n` +
    `**Acceptance note.** ${acceptance.note}\n\n` +
    `| Document | Bytes | SHA-256 |\n|---|---:|---|\n${rows}\n\n` +
    `Original account: \`new-write/${opening.id}/${OPENING}\` · completion hashes: \`new-write/${opening.id}/${COMPLETION}\`\n`;
}

function verifyOutboxPointer(root, opening, acceptance, completion) {
  if (!opening.outbox) return false;
  const outboxDir = lstatSync(join(root, 'outbox'));
  if (!outboxDir.isDirectory() || outboxDir.isSymbolicLink()) fail('outbox/ must be an ordinary directory');
  const name = basename(opening.outbox.path);
  if (readdirSync(join(root, 'outbox')).some((entry) => entry !== name && entry.toLowerCase() === name.toLowerCase())) {
    fail(`outbox pointer has a case-colliding name: ${opening.outbox.path}`);
  }
  const target = join(root, 'outbox', basename(opening.outbox.path));
  const stat = pointerStat(target);
  if (!stat) return false;
  if (!acceptance || !stat.isFile() || stat.isSymbolicLink() ||
      readFileSync(target, 'utf8') !== outboxPointerBody(opening, acceptance, completion)) {
    fail(`outbox pointer is foreign or changed: ${opening.outbox.path}`);
  }
  return true;
}

function materializeOutboxPointer(root, opening, acceptance, completion) {
  const target = join(root, 'outbox', basename(opening.outbox.path));
  try {
    writeFileSync(target, outboxPointerBody(opening, acceptance, completion), { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    fail(`could not create outbox pointer ${opening.outbox.path} (${error.code || error.message})`);
  }
  return opening.outbox.path;
}

function commandAccept(root, flags) {
  const id = one(flags, 'id');
  const note = one(flags, 'note')?.trim();
  if (!note) fail('accept requires --note describing the general writer\'s disposition');
  if (/\r|\n/.test(note) || note.length > 500) fail('acceptance note must be one line and at most 500 characters');
  return withRegistrationLock(root, () => {
    const { dir, opening, completion, disposition, closure } = recordSet(root, id);
    const writer = generalWriter(root, flags, [`new-write/${id}/`, ...(opening.outbox ? [opening.outbox.path] : []),
      ...(completion?.outputs ?? []).map((item) => item.path)]);
    const heads = [{ session: writer.session }];
    if (disposition) fail(`${id} is terminal; acceptance is refused`);
    if (!completion) fail(`${id} has no completion`);
    if (closure && closure.readiness !== 'complete') fail(`${id} closure verification is incomplete or failed`);
    const currentOutputs = verifyArtifacts(root, dir, opening);
    if (JSON.stringify(currentOutputs) !== JSON.stringify(completion.outputs)) fail(`${id} outputs no longer match the completion record`);
    const logPath = join(root, 'SESSION_LOG.md');
    if (!writer.v5 && !existsSync(logPath)) fail('SESSION_LOG.md is required for general-writer acceptance');
    const acceptancePath = join(dir, ACCEPTANCE);
    let acceptance;
    let pointerExists = false;
    if (existsSync(acceptancePath)) {
      acceptance = readJson(acceptancePath);
      if (acceptance.schema !== SCHEMA || acceptance.record !== 'acceptance' || acceptance.id !== id) fail(`${id} has an invalid acceptance record`);
      if (JSON.stringify(acceptance.outputs) !== JSON.stringify(completion.outputs)) fail(`${id} acceptance does not match its completion record`);
      if (typeof acceptance.note !== 'string' || /\r|\n/.test(acceptance.note) || acceptance.note.length > 500) fail(`${id} acceptance note is invalid`);
      pointerExists = verifyOutboxPointer(root, opening, acceptance, completion);
    } else {
      verifyOutboxPointer(root, opening, null, completion);
      if (!writer.v5) sessionEntryHeading(readFileSync(logPath, 'utf8'), heads[0].session);
      acceptance = {
        schema: SCHEMA,
        record: 'acceptance',
        marker: 'BOSUN-NEW-WRITE-ACCEPTED v2',
        id,
        acceptedAt: new Date().toISOString(),
        acceptedBy: heads[0].session,
        disposition: 'accepted-for-integration',
        note,
        outputs: completion.outputs,
      };
      writeJsonNew(acceptancePath, acceptance);
    }
    const pointer = opening.outbox && !pointerExists
      ? materializeOutboxPointer(root, opening, acceptance, completion)
      : null;
    const registered = writer.v5
      ? appendFragmentRegistration(root, writer, acceptance, opening, completion)
      : { inserted: insertLogRegistration(logPath, acceptance, opening, completion), rel: 'SESSION_LOG.md' };
    const inserted = registered.inserted;
    process.stdout.write(`${JSON.stringify({
      ...acceptance,
      sessionLog: inserted ? 'inserted' : 'already-present',
      outboxPointer: opening.outbox ? (pointer ? 'created' : 'already-present') : 'none-declared',
      stageExactly: [
        `new-write/${id}/${OPENING}`,
        ...completion.outputs.map((item) => item.path),
        `new-write/${id}/${COMPLETION}`,
        `new-write/${id}/${ACCEPTANCE}`,
        ...[CLOSURE, INTAKE].filter(name => existsSync(join(dir, name))).map(name => `new-write/${id}/${name}`),
        ...(opening.outbox ? [opening.outbox.path] : []),
        registered.rel,
      ],
    }, null, 2)}\n`);
  });
}


function lifecycleAdmission(root) {
  const state = newWriteAdmission(root);
  if (state.lifecycle !== 'local-v1' || !readFileSync(join(state.dir, 'README.md'), 'utf8').includes('BOSUN-CONTRIBUTOR-LIFECYCLE v1 | mode=local')) {
    fail('local contributor lifecycle is not admitted by both the active ruling and local contract');
  }
  if (!lstatSync(join(root, '.git')).isDirectory()) fail('local-v1 requires the canonical checkout; isolated worktree submission is not implemented');
}

function withRegistrationLock(root, action) {
  const lock = join(resolve(root, git(root, ['rev-parse', '--git-common-dir'])), 'bosun-new-write-register.lock');
  let fd;
  for (let attempt = 0; attempt < 21; attempt++) {
    try { fd = openSync(lock, 'wx'); break; }
    catch (error) {
      if (error.code !== 'EEXIST') fail('could not obtain registration lock: ' + error.message);
      if (attempt === 20) fail('registration lock already exists: ' + lock + '; never infer takeover from age');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try { return action(); }
  finally { closeSync(fd); unlinkSync(lock); }
}

// Bosun claims (RUL-0026): once activated, the general writer is a live L2 or L3 claim on the ledger, named by its
// session ID and generation, and v4 stubs are never written. Until then (and in projects without the carrier) the
// v4 stub rule below governs unchanged.
function claimsActivated(root) {
  const ok = (args) => spawnSync('git', ['-C', root, ...args], { stdio: 'ignore' }).status === 0;
  return existsSync(join(root, 'scripts', 'claims.mjs'))
    && ok(['cat-file', '-e', 'refs/remotes/origin/main:BOSUN_CLAIMS.json'])
    && ok(['rev-parse', '--verify', '-q', 'refs/remotes/origin/bosun-claims']);
}

function claimsCall(root, args) {
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'claims.mjs'), ...args, '--repo', root], { encoding: 'utf8' });
  try { return JSON.parse(r.stdout); } catch { fail('scripts/claims.mjs returned no verdict: ' + (r.stderr || r.stdout || '').trim().split('\n').at(-1)); }
}

// What the writer's claim must cover: integrate --mp refuses a branch that writes outside its epoch's extents, so a
// gap is reported here, before anything is written, rather than at the merge.
const extentFold = (text) => text.normalize('NFC').toLowerCase();
function claimCovers(extents, path) {
  const target = extentFold(path);
  return extents.some((raw) => {
    const e = extentFold(raw);
    return e === '/' || e === target || (e.endsWith('/') && target.startsWith(e));
  });
}

function generalWriter(root, flags, writes = []) {
  if (claimsActivated(root)) {
    const session = one(flags, 'session'), generation = one(flags, 'generation');
    if (!session || !generation) fail('bosun claims is activated: pass --session <id> --generation <g> of your live L2 or L3 claim');
    const v = claimsCall(root, ['verify', '--as', session, '--generation', generation]);
    if (v.held !== true || !['L2', 'L3'].includes(v.level)) fail(`${session} holds no live L2 or L3 claim under ${generation} (${v.verdict ?? 'refused'}); only a general writer receives, accepts or disposes`);
    const uncovered = writes.filter((path) => !claimCovers(v.extents ?? [], path));
    if (uncovered.length) fail(`${session}'s claim does not cover ${uncovered.join(', ')}; widen it first (claims.mjs widen), then re-run`);
    return { session, generation, v5: true };
  }
  const heads = activeGeneralHeads(root);
  if (heads.length !== 1) fail('operation requires exactly one active general write head; found ' + heads.length);
  return { session: heads[0].session, v5: false };
}

const generalHead = (root, flags, writes) => generalWriter(root, flags, writes).session;

function boundedText(value, label, max = 500) {
  if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value) || value.length > max) fail(label + ' must be a nonempty single line of at most ' + max + ' characters');
  return value.trim();
}

function optionalRecord(dir, name, id, type) {
  const path = join(dir, name);
  if (!pointerStat(path)) return null;
  const value = readJson(path);
  if (value.schema !== SCHEMA || value.record !== type || value.id !== id) fail(id + '/' + name + ' has the wrong schema or identity');
  return value;
}

function checkDigest(value, actual, label) {
  if (!/^[a-f0-9]{64}$/.test(value || '') || value !== actual) fail(label + ' digest mismatch');
}

function recordSet(root, id, seen = new Set()) {
  if (seen.has(id)) fail('contradictory supersession cycle at ' + id);
  seen = new Set([...seen, id]);
  const { dir, opening } = loadOpening(root, id);
  if (!Array.isArray(opening.files) || !opening.files.length) fail(id + ' has no exact file registry');
  const prefix = 'new-write/' + id + '/artifacts/';
  const paths = opening.files.map(file => {
    if (typeof file?.path !== 'string' || !file.path.startsWith(prefix)) fail(id + ' has an artifact outside its area');
    normalizeArtifactName(file.path.slice(prefix.length));
    return file.path;
  });
  if (new Set(paths.map(path => path.toLowerCase())).size !== paths.length) fail(id + ' has duplicate artifact paths');
  const completion = optionalRecord(dir, COMPLETION, id, 'completion');
  const acceptance = optionalRecord(dir, ACCEPTANCE, id, 'acceptance');
  const disposition = optionalRecord(dir, DISPOSITION, id, 'disposition');
  const closure = optionalRecord(dir, CLOSURE, id, 'closure');
  const intake = optionalRecord(dir, INTAKE, id, 'intake');
  if (disposition || closure || intake) lifecycleAdmission(root);
  if (completion && (!Array.isArray(completion.outputs) || JSON.stringify(completion.outputs.map(x => x.path)) !== JSON.stringify(paths) ||
      completion.outputs.some(x => !/^[a-f0-9]{64}$/.test(x.sha256 || '') || !Number.isInteger(x.bytes) || x.bytes < 0))) fail(id + ' completion output registry is invalid');
  // Legacy (pre-370) acceptances carry the session number they were given; current ones carry none.
  const acceptanceShape = acceptance && (acceptance.registeredNumber === undefined
    ? typeof acceptance.acceptedBy === 'string' && acceptance.acceptedBy.trim() && acceptance.registeredLabel === undefined
    : Number.isInteger(acceptance.registeredNumber));
  if (acceptance && (!completion || !acceptanceShape ||
      JSON.stringify(acceptance.outputs) !== JSON.stringify(completion.outputs))) fail(id + ' acceptance/completion relationship is invalid');
  if (disposition) {
    if (acceptance) fail(id + ' has both acceptance and terminal disposition');
    if (!['DECLINED', 'SUPERSEDED', 'WITHDRAWN'].includes(disposition.state)) fail(id + ' terminal state is invalid');
    boundedText(disposition.note, 'disposition note');
    boundedText(disposition.disposedBy, 'disposing session');
    if (!Number.isFinite(Date.parse(disposition.disposedAt))) fail(id + ' disposition time is invalid');
    checkDigest(disposition.openingSha256, hashFile(join(dir, OPENING)), id + ' opening');
    if (completion) {
      checkDigest(disposition.completionSha256, hashFile(join(dir, COMPLETION)), id + ' completion');
      if (JSON.stringify(disposition.outputs) !== JSON.stringify(completion.outputs)) fail(id + ' disposition outputs mismatch');
      if (JSON.stringify(verifyArtifacts(root, dir, opening, disposition)) !== JSON.stringify(completion.outputs)) fail(id + ' terminal artifacts changed');
    } else if (disposition.state !== 'WITHDRAWN' || disposition.completionSha256 !== null || !Array.isArray(disposition.outputs) || disposition.outputs.length) fail(id + ' disposition requires a completion');
    if (disposition.state === 'WITHDRAWN') {
      boundedText(disposition.requester, 'withdrawal requester');
      boundedText(disposition.source, 'withdrawal source');
    }
    if (disposition.state === 'SUPERSEDED') {
      if (disposition.successor?.id === id) fail(id + ' cannot supersede itself');
      const successor = recordSet(root, disposition.successor?.id, seen);
      if (!successor.completion || successor.disposition) fail(id + ' successor is not COMPLETE or ACCEPTED');
      checkDigest(disposition.successor.completionSha256, hashFile(join(successor.dir, COMPLETION)), id + ' successor');
      if (JSON.stringify(verifyArtifacts(root, successor.dir, successor.opening)) !== JSON.stringify(successor.completion.outputs)) fail(id + ' successor artifacts changed');
    }
  }
  if (closure) {
    if (JSON.stringify(closure.actor) !== JSON.stringify(opening.actor) || !Array.isArray(closure.requestedFailures) ||
        !Array.isArray(closure.artifactFailures) || !Array.isArray(closure.outputs) || !Array.isArray(closure.missing)) fail(id + ' closure snapshot/actor is invalid');
    boundedText(closure.verification, 'closure verification', 2000);
    boundedText(closure.unfinished, 'closure unfinished work', 2000);
    for (const value of closure.failedChecks || []) boundedText(value, 'closure failed check', 2000);
    for (const value of closure.requestedFailures) boundedText(value, 'closure requested failure', 2000);
    boundedText(closure.source, 'closure instruction source');
    if (!isCloseInstruction(closure.instruction) ||
        closure.mergeIntent !== (closure.instruction.endsWith(' mp') ? 'mp-requested' : 'review') ||
        !['complete', 'incomplete', 'verification-failed'].includes(closure.readiness) ||
        !Number.isFinite(Date.parse(closure.closedAt)) || closure.submissionKey !== id + '--close' ||
        closure.receiver !== 'canonical-local-checkout' || !Array.isArray(closure.failedChecks)) fail(id + ' closure fields are invalid');
    checkDigest(closure.openingSha256, hashFile(join(dir, OPENING)), id + ' closure opening');
    if (completion) checkDigest(closure.completionSha256, hashFile(join(dir, COMPLETION)), id + ' closure completion');
    else if (closure.completionSha256 !== null || closure.readiness === 'complete') fail(id + ' closure completion relationship is invalid');
    const snapshot = safeSnapshot(root, dir, opening);
    if (JSON.stringify(snapshot.outputs) !== JSON.stringify(closure.outputs) ||
        JSON.stringify(snapshot.missing) !== JSON.stringify(closure.missing) ||
        JSON.stringify(snapshot.failedChecks) !== JSON.stringify(closure.artifactFailures)) fail(id + ' changed after closure');
    if (closure.readiness === 'complete' && (closure.missing.length || closure.failedChecks.length ||
        JSON.stringify(closure.outputs) !== JSON.stringify(completion.outputs))) fail(id + ' falsely claims a complete closure');
    if (closure.readiness === 'incomplete' && (!closure.missing.length || closure.failedChecks.length)) fail(id + ' incomplete closure is contradictory');
    if (closure.readiness === 'verification-failed' && !closure.failedChecks.length) fail(id + ' failed closure has no failed checks');
  }
  if (intake) {
    if (!closure) fail(id + ' intake has no closure');
    checkDigest(intake.closureSha256, hashFile(join(dir, CLOSURE)), id + ' intake closure');
    if (intake.submissionKey !== closure.submissionKey || intake.archive !== 'inbox/archive/' + id + '--close.md' ||
        !Number.isFinite(Date.parse(intake.receivedAt))) fail(id + ' intake fields are invalid');
    validateSent(intake.sentAt, closure);
    boundedText(intake.receivedBy, 'receiving session');
    boundedText(intake.reviewOwner, 'review owner');
    boundedText(intake.note, 'intake note');
    checkDigest(intake.noticeSha256, hashText(noticeBody(opening, closure, hashFile(join(dir, CLOSURE)), intake.sentAt)), id + ' intake notice');
    if (existsSync(join(root, intake.archive))) verifyNotice(root, intake.archive, noticeBody(opening, closure, intake.closureSha256, intake.sentAt));
  }
  return { dir, opening, completion, acceptance, disposition, closure, intake };
}

function safeSnapshot(root, dir, opening) {
  const outputs = [], missing = [], failedChecks = [];
  const declared = new Set(opening.files.map(x => posix(relative(dir, join(root, x.path)))));
  const allowed = new Set([OPENING, COMPLETION, ACCEPTANCE, CLOSURE, DISPOSITION, INTAKE, ...declared]);
  try {
    for (const name of walkFiles(dir)) if (!allowed.has(name)) failedChecks.push('undeclared file: ' + name);
  } catch (error) { failedChecks.push(error.message.replaceAll(root, '<project>')); }
  for (const file of opening.files) {
    try {
      let path = root, absent = false;
      for (const part of file.path.split('/')) {
        path = join(path, part);
        let stat;
        try { stat = lstatSync(path); } catch (error) { if (error.code === 'ENOENT') { absent = true; break; } throw error; }
        if (stat.isSymbolicLink()) fail('symbolic link in declared path: ' + file.path);
      }
      if (absent) { missing.push(file.path); continue; }
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.mode & 0o111) fail('artifact is not a non-executable regular file: ' + file.path);
      outputs.push({ path: file.path, sha256: hashFile(path), bytes: stat.size });
    } catch (error) { failedChecks.push(error.message.replaceAll(root, '<project>')); }
  }
  return { outputs, missing, failedChecks };
}

function hashText(text) { return createHash('sha256').update(text).digest('hex'); }

function noticeBody(opening, closure, closureSha256, sentAt) {
  return '<!-- BOSUN-CONTRIBUTION-SUBMISSION v1 | type=contribution-submission | id=' + opening.id + ' | status=AWAITING-REVIEW | sent=' + sentAt + ' -->\n\n' +
    '# Contributor submission: ' + opening.id + '\n\nAlready written to project, awaiting review and session approval.\n\n' +
    'Submission key: ' + closure.submissionKey + '\n' +
    'Opening: new-write/' + opening.id + '/' + OPENING + ' · sha256=' + closure.openingSha256 + '\n' +
    'Closure: new-write/' + opening.id + '/' + CLOSURE + ' · sha256=' + closureSha256 + '\n' +
    'Completion: ' + (closure.completionSha256 || 'absent; preserved incomplete/failed work') + '\n' +
    'Readiness: ' + closure.readiness + '\nIntent: ' + closure.mergeIntent + ' (recorded intent; no integration approval consumed)\n' +
    'Instruction and source: inspect immutable closure; a notice is not authenticated authorization.\n';
}

function realDirectory(path) {
  if (!existsSync(path) || !lstatSync(path).isDirectory() || lstatSync(path).isSymbolicLink()) fail('ordinary directory required: ' + path);
}


function validateSent(sentAt, closure) {
  if (!Number.isFinite(Date.parse(sentAt)) || Date.parse(sentAt) < Date.parse(closure.closedAt) ||
      Date.parse(sentAt) > Date.now()) fail('submission sent time is invalid or precedes closure');
}

function existingNotice(root, path, opening, closure, closureSha256) {
  realDirectory(join(root, 'inbox'));
  if (path.startsWith('inbox/archive/')) realDirectory(join(root, 'inbox/archive'));
  const absolute = join(root, path), stat = pointerStat(absolute);
  if (!stat?.isFile() || stat.isSymbolicLink()) fail('foreign, missing or unsafe submission notice: ' + path);
  const text = readFileSync(absolute, 'utf8');
  const sentAt = /^<!-- BOSUN-CONTRIBUTION-SUBMISSION v1 \|[^\n]* \| sent=([^|\s]+) -->\n/.exec(text)?.[1];
  validateSent(sentAt, closure);
  const body = noticeBody(opening, closure, closureSha256, sentAt);
  verifyNotice(root, path, body);
  return { body, sentAt };
}

function verifyNotice(root, path, expected) {
  realDirectory(join(root, 'inbox'));
  if (path.startsWith('inbox/archive/')) realDirectory(join(root, 'inbox/archive'));
  const absolute = join(root, path);
  if (!existsSync(absolute) || !lstatSync(absolute).isFile() || lstatSync(absolute).isSymbolicLink() ||
      readFileSync(absolute, 'utf8') !== expected) fail('foreign, changed or missing submission notice: ' + path);
}

function writeNotice(root, path, body) {
  realDirectory(join(root, 'inbox'));
  if (readdirSync(join(root, 'inbox')).some(x => x.toLowerCase() === basename(path).toLowerCase())) {
    verifyNotice(root, path, body);
    return;
  }
  try { writeFileSync(join(root, path), body, { encoding: 'utf8', flag: 'wx' }); }
  catch (error) { fail('could not create submission notice ' + path + ': ' + error.message); }
}

function commandClose(root, flags) {
  lifecycleAdmission(root);
  const id = one(flags, 'id'), instruction = one(flags, 'instruction');
  // The AGENTS.md §4 close vocabulary, verbatim; the exact words are kept, because CL5 binds the literal.
  if (!isCloseInstruction(instruction)) fail('close requires the exhibited literal --instruction: one of ' + CLOSE_SIGNALS.map(x => '"' + x + '"').join(', ') + ', optionally with the " mp" suffix');
  const source = boundedText(one(flags, 'source'), 'closure instruction source');
  const verification = boundedText(one(flags, 'verification'), 'close verification', 2000);
  const unfinished = boundedText(one(flags, 'unfinished') || 'none-declared', 'unfinished work', 2000);
  const requestedFailures = many(flags, 'failed-check').map(x => boundedText(x, 'failed check', 2000));
  withRegistrationLock(root, () => {
    let records = recordSet(root, id);
    if (!records.closure && (records.acceptance || records.disposition)) fail(id + ' is already reviewed; no contributor close may change its record set');
    realDirectory(join(root, 'inbox'));
    if (!records.closure) {
      const snapshot = safeSnapshot(root, records.dir, records.opening);
      const failedChecks = [...snapshot.failedChecks, ...requestedFailures];
      if (records.completion && JSON.stringify(snapshot.outputs) !== JSON.stringify(records.completion.outputs)) failedChecks.push('outputs do not match immutable completion');
      if (!failedChecks.length && !snapshot.missing.length && !records.completion) {
        commandComplete(root, flags, true, false);
        records = recordSet(root, id);
      }
      const closure = {
        schema: SCHEMA, record: 'closure', id, closedAt: new Date().toISOString(),
        actor: records.opening.actor, instruction, source, verification, unfinished,
        openingSha256: hashFile(join(records.dir, OPENING)),
        completionSha256: records.completion ? hashFile(join(records.dir, COMPLETION)) : null,
        readiness: failedChecks.length ? 'verification-failed' : snapshot.missing.length ? 'incomplete' : 'complete',
        outputs: snapshot.outputs, missing: snapshot.missing, artifactFailures: snapshot.failedChecks,
        failedChecks, requestedFailures, submissionKey: id + '--close',
        receiver: 'canonical-local-checkout', mergeIntent: instruction.endsWith(' mp') ? 'mp-requested' : 'review',
      };
      writeJsonNew(join(records.dir, CLOSURE), closure);
      records = recordSet(root, id);
    } else if (records.closure.instruction !== instruction || records.closure.source !== source ||
        records.closure.verification !== verification || records.closure.unfinished !== unfinished ||
        JSON.stringify(records.closure.requestedFailures) !== JSON.stringify(requestedFailures)) fail(id + ' conflicting close retry; the original closure is immutable');
    const closureSha256 = hashFile(join(records.dir, CLOSURE));
    const notice = 'inbox/' + id + '--close.md';
    if (records.intake) verifyNotice(root, records.intake.archive,
      noticeBody(records.opening, records.closure, closureSha256, records.intake.sentAt));
    else if (pointerStat(join(root, 'inbox/archive/' + id + '--close.md'))) fail(id + ' archived notice has no intake receipt; general writer must repair intake');
    else if (pointerStat(join(root, notice))) existingNotice(root, notice, records.opening, records.closure, closureSha256);
    else writeNotice(root, notice, noticeBody(records.opening, records.closure, closureSha256, new Date().toISOString()));
    process.stdout.write(JSON.stringify({ ...records.closure, delivery: records.intake ? 'received' : 'delivered',
      notice: records.intake?.archive || 'inbox/' + id + '--close.md' }, null, 2) + '\n');
  });
}

function commandIntake(root, flags) {
  lifecycleAdmission(root);
  const id = one(flags, 'id'), note = boundedText(one(flags, 'note'), 'intake note');
  const owner = boundedText(one(flags, 'review-owner'), 'review owner');
  withRegistrationLock(root, () => {
    const receivedBy = generalHead(root, flags, [`new-write/${id}/`, `inbox/archive/${id}--close.md`]), records = recordSet(root, id);
    if (!records.closure) fail(id + ' has no closure to receive');
    const closureSha256 = hashFile(join(records.dir, CLOSURE));
    const notice = 'inbox/' + id + '--close.md', archive = 'inbox/archive/' + id + '--close.md';
    realDirectory(join(root, 'inbox'));
    if (!existsSync(join(root, 'inbox/archive'))) mkdirSync(join(root, 'inbox/archive'));
    realDirectory(join(root, 'inbox/archive'));
    const { body, sentAt } = existingNotice(root, pointerStat(join(root, archive)) ? archive : notice,
      records.opening, records.closure, closureSha256);
    const closeScan = one(flags, 'close-scan');
    if (closeScan && (!Number.isFinite(Date.parse(closeScan)) || Date.parse(sentAt) > Date.parse(closeScan))) fail('submission is after close-scan or scan time is invalid; leave it for the next boot');
    if (records.intake && (records.intake.note !== note || records.intake.reviewOwner !== owner)) fail(id + ' conflicting intake retry');
    const archiveCase = readdirSync(join(root, 'inbox/archive')).find(x => x.toLowerCase() === basename(archive).toLowerCase());
    if (archiveCase && archiveCase !== basename(archive)) fail(id + ' archive name has a case collision');
    if (existsSync(join(root, archive))) {
      verifyNotice(root, archive, body);
      if (existsSync(join(root, notice))) {
        verifyNotice(root, notice, body);
        unlinkSync(join(root, notice));
      }
    } else {
      verifyNotice(root, notice, body);
      // Exclusive link publication preserves both copies on interruption; a retry checks their bytes.
      linkSync(join(root, notice), join(root, archive));
      unlinkSync(join(root, notice));
    }
    const intake = records.intake || {
      schema: SCHEMA, record: 'intake', id, receivedAt: new Date().toISOString(), receivedBy,
      submissionKey: records.closure.submissionKey, closureSha256, noticeSha256: hashText(body),
      archive, sentAt, reviewOwner: owner, note, outcome: 'awaiting-review',
    };
    if (!records.intake) writeJsonNew(join(records.dir, INTAKE), intake);
    recordSet(root, id);
    // The archived notice is untracked by design (/inbox/archive/* is ignored); the receipt is staged with every
    // record it binds, so the intake verifies on any clone.
    process.stdout.write(JSON.stringify({ ...intake, archive, stageExactly: areaStagePaths(root, id) }, null, 2) + '\n');
  });
}

// A record that binds others by digest must be committed with them, or every other clone reads the area as
// INVALID (measured at bosun 371: five disposition records committed without their openings).
function areaStagePaths(root, id) {
  const dir = join(root, 'new-write', id), rel = name => `new-write/${id}/${name}`;
  const completionPath = join(dir, COMPLETION);
  const outputs = existsSync(completionPath) ? JSON.parse(readFileSync(completionPath, 'utf8')).outputs.map(item => item.path) : [];
  return [OPENING, ...[COMPLETION, CLOSURE, INTAKE, ACCEPTANCE, DISPOSITION].filter(name => existsSync(join(dir, name)))]
    .map(rel).concat(outputs);
}

function commandDisposition(root, flags, state) {
  lifecycleAdmission(root);
  const id = one(flags, 'id'), note = boundedText(one(flags, 'note'), 'disposition note');
  const requester = state === 'WITHDRAWN' ? boundedText(one(flags, 'requester'), 'withdrawal requester') : null;
  const source = state === 'WITHDRAWN' ? boundedText(one(flags, 'source'), 'withdrawal source') : null;
  withRegistrationLock(root, () => {
    const disposedBy = generalHead(root, flags, [`new-write/${id}/`]), records = recordSet(root, id);
    if (records.acceptance) fail(id + ' is ACCEPTED and cannot receive a terminal disposition');
    if (state !== 'WITHDRAWN' && !records.completion) fail(state + ' requires a COMPLETE contribution');
    if (records.completion && JSON.stringify(verifyArtifacts(root, records.dir, records.opening, records.disposition)) !== JSON.stringify(records.completion.outputs)) fail(id + ' outputs no longer match completion');
    let successor = null;
    if (state === 'SUPERSEDED') {
      const by = one(flags, 'by');
      if (by === id) fail(id + ' cannot supersede itself');
      const replacement = recordSet(root, by);
      if (!replacement.completion || replacement.disposition) fail('successor must be COMPLETE or ACCEPTED');
      if (JSON.stringify(verifyArtifacts(root, replacement.dir, replacement.opening)) !== JSON.stringify(replacement.completion.outputs)) fail('successor outputs changed');
      successor = { id: by, completionSha256: hashFile(join(replacement.dir, COMPLETION)) };
    }
    const prior = records.disposition;
    const dependent = !prior && supersededBy(root, id);
    if (dependent) fail(id + ' is the recorded successor of ' + dependent + '; disposing it would invalidate that record and block number allocation');
    if (prior && (prior.state !== state || prior.note !== note || prior.requester !== requester ||
        prior.source !== source || JSON.stringify(prior.successor) !== JSON.stringify(successor))) fail(id + ' conflicting terminal retry');
    const disposition = prior || {
      schema: SCHEMA, record: 'disposition', id, state, disposedAt: new Date().toISOString(), disposedBy,
      note, requester, source, successor, openingSha256: hashFile(join(records.dir, OPENING)),
      completionSha256: records.completion ? hashFile(join(records.dir, COMPLETION)) : null,
      outputs: records.completion?.outputs || [],
      ...(state === 'SUPERSEDED' ? { inDocumentPointer: 'v1' } : {}),
    };
    if (!prior) writeJsonNew(join(records.dir, DISPOSITION), disposition);
    // Outputs were verified against completion above, so the notice is prepended to exactly the reviewed bytes.
    // A retry after interruption applies only the notices still missing.
    const inDocumentPointers = [];
    for (const output of disposition.outputs) {
      const notice = supersessionNotice(root, output.path, disposition);
      if (!notice) continue;
      const absolute = join(root, ...output.path.split('/')), bytes = readFileSync(absolute);
      if (!bytes.subarray(0, notice.length).equals(notice)) {
        writeFileSync(absolute + '.supersede-tmp', Buffer.concat([notice, bytes]));
        renameSync(absolute + '.supersede-tmp', absolute);
      }
      inDocumentPointers.push(output.path);
    }
    recordSet(root, id);
    const stage = [...new Set([...areaStagePaths(root, id), ...(successor ? areaStagePaths(root, successor.id) : [])])];
    process.stdout.write(JSON.stringify({ ...disposition, inDocumentPointers, stageExactly: stage }, null, 2) + '\n');
  });
}

function deliveryState(root, opening, closure, intake, dir) {
  const digest = hashFile(join(dir, CLOSURE));
  if (intake) {
    const body = noticeBody(opening, closure, digest, intake.sentAt);
    if (!existsSync(join(root, intake.archive))) return 'archive-pending';
    verifyNotice(root, intake.archive, body);
    if (existsSync(join(root, 'inbox/' + closure.submissionKey + '.md'))) return 'duplicate-notice';
    return 'received';
  }
  const path = 'inbox/' + closure.submissionKey + '.md';
  if (!existsSync(join(root, path))) return 'pending';
  existingNotice(root, path, opening, closure, digest);
  return 'delivered';
}

function commandStatus(root, flags) {
  const admission = admissionState(root);
  if (!admission.admitted) {
    if (has(flags, 'json')) process.stdout.write(`${JSON.stringify({ state: 'NOT-ADMITTED', reason: admission.reason, sessions: [] }, null, 2)}\n`);
    else process.stdout.write(`[new-write] NOT-ADMITTED: ${admission.reason}\n`);
    return;
  }
  const rows = inventory(root);
  if (has(flags, 'json')) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }
  if (!rows.length) {
    process.stdout.write('[new-write] no contribution sessions found.\n');
    return;
  }
  for (const row of rows) {
    const acceptedBy = row.acceptedBy ? ` by ${row.acceptedBy}` : '';
    const legacy = row.legacySessionNumber ? ` (legacy: took session number ${row.legacySessionNumber})` : '';
    process.stdout.write(`[new-write] ${row.state}${acceptedBy}${legacy} ${row.id}: ${row.task || row.error || ''}\n`);
    if (row.author === 'closed') process.stdout.write(`  > author closed · ${row.readiness} · delivery=${row.delivery} · review owner=${row.reviewOwner || 'not assigned'}\n`);
    for (const file of row.files || []) process.stdout.write(`  - ${file}\n`);
    if (row.outbox) process.stdout.write(`  > outbox pointer declared: ${row.outbox}\n`);
  }
}

function usage() {
  process.stdout.write(`Usage:\n` +
    `  node scripts/new-write.mjs open --task <text> --file <artifact-name>... --context <repo-path>... [--id <nw-id>]\n` +
    `       [--outbox <pointer.md> --outbox-claim <one line>]   (declared here, created by the general writer at accept)\n` +
    `  node scripts/new-write.mjs complete --id <nw-id> [--verification <text>] [--unfinished <text>]\n` +
    `  node scripts/new-write.mjs status [--json]\n` +
    `  node scripts/new-write.mjs accept --id <nw-id> --note <text>\n` +
    `  node scripts/new-write.mjs close --id <nw-id> --instruction "fully close[ mp]" --source <human-source> --verification <text> [--unfinished <text>] [--failed-check <text>]\n` +
    `  node scripts/new-write.mjs intake --id <nw-id> --review-owner <actor> --note <text>\n` +
    `  node scripts/new-write.mjs decline --id <nw-id> --note <text>\n` +
    `  node scripts/new-write.mjs supersede --id <nw-id> --by <nw-id> --note <text>\n` +
    `  node scripts/new-write.mjs withdraw --id <nw-id> --requester <actor> --source <source> --note <text>\n` +
    `Common: --root <project-root>. Required open contexts: ${REQUIRED_CONTEXT.join(', ')}\n`);
}

try {
  const { positional, flags } = parse(process.argv.slice(2));
  const command = positional[0];
  if (!command || command === 'help' || command === '-h') {
    usage();
    process.exit(command ? 0 : 1);
  }
  const root = findRoot(one(flags, 'root'));
  if (command === 'open') commandOpen(root, flags);
  else if (command === 'complete') commandComplete(root, flags);
  else if (command === 'status' || command === 'list') commandStatus(root, flags);
  else if (command === 'accept') commandAccept(root, flags);
  else if (command === 'close') commandClose(root, flags);
  else if (command === 'intake') commandIntake(root, flags);
  else if (['decline', 'supersede', 'withdraw'].includes(command)) commandDisposition(root, flags, { decline: 'DECLINED', supersede: 'SUPERSEDED', withdraw: 'WITHDRAWN' }[command]);
  else fail(`unknown command: ${command}`);
} catch (error) {
  if (!(error instanceof NewWriteError)) throw error;
  process.stderr.write(`bosun new-write: ${error.message}\n`);
  process.exitCode = 1;
}
