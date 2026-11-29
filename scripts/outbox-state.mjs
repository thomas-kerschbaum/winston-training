#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileUrl } from './bosun-link.mjs';

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[+-]\d{2}:\d{2}$/;
const OUTBOX_MARKER = /BOSUN-OUTBOX-ITEM v1\s*\|([^\n>]+)/;

function validIso(value) {
  return ISO_WITH_OFFSET.test(value || '') && Number.isFinite(Date.parse(value));
}

function topLevel(path, excluded) {
  if (!existsSync(path)) return [];
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => !excluded.has(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

function markerFields(text) {
  const marker = text.match(OUTBOX_MARKER)?.[1]?.replace(/\s*--\s*$/, '');
  if (!marker) return null;
  const fields = {};
  for (const segment of marker.split('|')) {
    const index = segment.indexOf('=');
    if (index < 1) continue;
    fields[segment.slice(0, index).trim()] = segment.slice(index + 1).trim();
  }
  return fields;
}

function digest(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function validConveyanceHashes(projectRoot) {
  const hashes = new Set();
  for (const relative of ['outbox/conveyances.md', 'external-questions/conveyances.md']) {
    const path = join(projectRoot, ...relative.split('/'));
    if (!existsSync(path)) continue;
    let text = '';
    try { text = readFileSync(path, 'utf8'); } catch { continue; }
    for (const section of text.split(/^##\s+/m).slice(1)) {
      const sent = section.match(/^\*\*Sent:\*\*\s*(\S+)/m)?.[1];
      const channel = section.match(/^\*\*Channel:\*\*\s*(.+)$/m)?.[1]?.trim();
      if (!validIso(sent) || !channel) continue;
      for (const match of section.matchAll(/SHA-256:\*\*\s*`?([a-f0-9]{64})`?/gi)) {
        hashes.add(match[1].toLowerCase());
      }
    }
  }
  return hashes;
}

function envelopeStems(entries) {
  return new Set(entries
    .filter((entry) => entry.isFile() && extname(entry.name).toLowerCase() === '.md')
    .map((entry) => basename(entry.name, extname(entry.name))));
}

function isPayload(name, stems) {
  return [...stems].some((stem) => name.startsWith(`${stem}.`) && name !== `${stem}.md`);
}

export function deriveInboxState(projectRoot) {
  const inbox = join(projectRoot, 'inbox');
  const entries = topLevel(inbox, new Set(['README.md', 'archive']));
  const stems = envelopeStems(entries);
  const items = [];
  let unknownSent = false;

  for (const entry of entries) {
    if (entry.isFile() && isPayload(entry.name, stems)) continue;
    let sent = null;
    if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
      try {
        const text = readFileSync(join(inbox, entry.name), 'utf8');
        sent = text.match(/(?:^|\|)\s*sent=([^|\s]+)/m)?.[1] || null;
      } catch { /* unreadable entries remain visible */ }
    }
    if (!validIso(sent)) unknownSent = true;
    items.push({ name: entry.name, sent: validIso(sent) ? sent : null });
  }

  const known = items.map((item) => item.sent).filter(Boolean)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    count: items.length,
    oldestSent: items.length === 0 ? null : unknownSent ? 'unknown' : known[0],
    items,
  };
}

function readEnvelope(path) {
  const text = readFileSync(path, 'utf8');
  return { fields: markerFields(text), sha256: digest(path) };
}

// An item folder holds exactly one envelope: the Markdown file carrying the marker. Markdown payloads are
// allowed beside it, so a folder with one Markdown file and no marker is reported as unmarked, not orphaned.
function folderItem(outbox, entry, warnings) {
  const folder = join(outbox, entry.name);
  const files = topLevel(folder, new Set()).filter((child) => child.isFile() && !child.name.startsWith('.'));
  const markdown = files.filter((child) => extname(child.name).toLowerCase() === '.md');
  if (!/^\d{4}-\d{2}-\d{2} \S/.test(entry.name)) {
    warnings.push(`${entry.name}/: folder name is not "<YYYY-MM-DD> <description>"`);
  }
  if (markdown.length === 0) {
    warnings.push(`${entry.name}/: no Markdown envelope`);
    return { envelope: null, fields: null, sha256: null };
  }
  const read = [];
  for (const child of markdown) {
    try {
      read.push({ name: child.name, ...readEnvelope(join(folder, child.name)) });
    } catch {
      warnings.push(`${entry.name}/${child.name}: unreadable`);
    }
  }
  const marked = read.filter((candidate) => candidate.fields);
  if (marked.length > 1) {
    warnings.push(`${entry.name}/: ${marked.length} envelopes carry a BOSUN-OUTBOX-ITEM marker; one expected`);
    return { envelope: null, fields: null, sha256: null };
  }
  const chosen = marked[0] || (read.length === 1 ? read[0] : null);
  if (!chosen && read.length > 1) warnings.push(`${entry.name}/: no Markdown file carries a BOSUN-OUTBOX-ITEM marker`);
  return chosen ? { envelope: chosen.name, fields: chosen.fields, sha256: chosen.sha256 } : { envelope: null, fields: null, sha256: null };
}

export function deriveOutboxState(projectRoot) {
  const outbox = join(projectRoot, 'outbox');
  const entries = topLevel(outbox, new Set(['README.md', 'conveyances.md', 'archive']))
    .filter((entry) => !entry.name.startsWith('.'));
  const stems = envelopeStems(entries);
  const conveyed = validConveyanceHashes(projectRoot);
  const warnings = [];
  const items = [];

  for (const entry of entries) {
    if (entry.isFile() && isPayload(entry.name, stems)) continue;
    const path = join(outbox, entry.name);
    let shape = 'loose';
    let envelope = null;
    let fields = null;
    let sha256 = null;
    let label = entry.name;
    if (entry.isDirectory()) {
      shape = 'folder';
      label = `${entry.name}/`;
      ({ envelope, fields, sha256 } = folderItem(outbox, entry, warnings));
      if (envelope && !fields) warnings.push(`${entry.name}/${envelope}: missing BOSUN-OUTBOX-ITEM v1 marker`);
    } else {
      const markdown = entry.isFile() && extname(entry.name).toLowerCase() === '.md';
      if (markdown) envelope = entry.name;
      if (entry.isFile()) {
        try {
          ({ fields, sha256 } = readEnvelope(path));
          if (!markdown) fields = null;
        } catch {
          warnings.push(`${entry.name}: unreadable`);
        }
      }
      if (!markdown) warnings.push(`${entry.name}: no Markdown envelope`);
      else if (!fields) warnings.push(`${entry.name}: missing BOSUN-OUTBOX-ITEM v1 marker`);
    }
    if (fields && !validIso(fields.staged)) warnings.push(`${label}: staged timestamp missing or invalid`);
    else if (fields && shape === 'folder' && /^\d{4}-\d{2}-\d{2} /.test(entry.name)
      && entry.name.slice(0, 10) !== fields.staged.slice(0, 10)) {
      warnings.push(`${label}: folder date ${entry.name.slice(0, 10)} differs from staged=${fields.staged}`);
    }

    items.push({
      name: entry.name,
      shape,
      stem: envelope ? basename(envelope, extname(envelope)) : entry.name,
      envelope: envelope ? (shape === 'folder' ? `${entry.name}/${envelope}` : envelope) : null,
      url: fileUrl(path, { dir: shape === 'folder' }),
      class: fields?.class || null,
      staged: fields?.staged || null,
      supersedes: fields?.supersedes || null,
      sha256,
      state: 'staged',
      supersededBy: null,
    });
  }

  // A folder item is named by its folder (envelope stems may repeat across folders); a loose item by its stem.
  const byStem = new Map(items.map((item) => [item.shape === 'folder' ? item.name : item.stem, item]));
  for (const later of items) {
    if (!later.supersedes) continue;
    const earlier = byStem.get(later.supersedes);
    if (!earlier) {
      warnings.push(`${later.name}: supersedes target not found (${later.supersedes})`);
      continue;
    }
    const laterTime = Date.parse(later.staged || '');
    const earlierTime = Date.parse(earlier.staged || '');
    if (!Number.isFinite(laterTime) || !Number.isFinite(earlierTime) || laterTime <= earlierTime) {
      warnings.push(`${later.name}: supersedes target is not earlier by staged timestamp`);
      continue;
    }
    earlier.state = 'superseded';
    earlier.supersededBy = later.shape === 'folder' ? later.name : later.stem;
  }

  for (const item of items) {
    if (item.state !== 'superseded' && item.sha256 && conveyed.has(item.sha256)) item.state = 'conveyed';
  }

  return {
    counts: {
      staged: items.filter((item) => item.state === 'staged').length,
      conveyed: items.filter((item) => item.state === 'conveyed').length,
      superseded: items.filter((item) => item.state === 'superseded').length,
    },
    items,
    warnings,
  };
}

export function presenceLine(projectRoot) {
  try {
    const inbox = deriveInboxState(projectRoot);
    const outbox = deriveOutboxState(projectRoot);
    if (inbox.count === 0 && outbox.counts.staged === 0) return null;
    const inboxPart = inbox.count > 0
      ? `inbox: ${inbox.count} open ${inbox.count === 1 ? 'item' : 'items'} (oldest sent=${inbox.oldestSent})`
      : 'inbox: 0 open items';
    return `${inboxPart} · outbox: ${outbox.counts.staged} staged`;
  } catch {
    return null;
  }
}

function option(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const projectRoot = resolve(option('--root') || process.cwd());
  const result = {
    projectRoot,
    inbox: deriveInboxState(projectRoot),
    outbox: deriveOutboxState(projectRoot),
    presence: presenceLine(projectRoot),
  };
  if (process.argv.includes('--json')) process.stdout.write(JSON.stringify(result) + '\n');
  else {
    if (result.presence) process.stdout.write(result.presence + '\n');
    for (const item of result.outbox.items) process.stdout.write(`${item.state}\t${item.name}\t${item.url}\n`);
    for (const warning of result.outbox.warnings) process.stderr.write(`warning: ${warning}\n`);
  }
}
