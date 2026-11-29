#!/usr/bin/env node
// Link builder (specs/link-delivery.md §3). Prints working file:// links for local files and folders,
// container folder first, so an agent pastes a link instead of composing one. Part of bosun core.
// Shared byte-identically by the home, both packages and the adopter template.

import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// encodeURIComponent leaves ( ) ! * ' bare. An unbalanced parenthesis ends a markdown link early, and
// Bosun file names carry them, so they are encoded too. Both forms open on macOS (link-delivery §8a).
const segment = (s) => encodeURIComponent(s).replace(/[()!*']/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function fileUrl(absolutePath, { dir = false, platform = process.platform } = {}) {
  let p = absolutePath;
  let drive = '';
  if (platform === 'win32') {
    p = p.replace(/\\/g, '/');
    const m = /^([A-Za-z]:)(\/.*)?$/.exec(p);
    if (m) { drive = '/' + m[1].toUpperCase(); p = m[2] || '/'; }
  }
  const body = p.split('/').map(segment).join('/');
  const url = 'file://' + drive + body;
  return dir && !url.endsWith('/') ? url + '/' : url;
}

function gitTop(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

// Relative paths resolve against --base, then CLAUDE_PROJECT_DIR, then the Git top level of the working
// directory, then the working directory. Absolute paths need none of these, which is the point.
export function defaultBase(env = process.env, cwd = process.cwd()) {
  return env.CLAUDE_PROJECT_DIR || gitTop(cwd) || cwd;
}

const label = (s) => s.replace(/([\\[\]])/g, '\\$1');
const name = (p) => basename(p) || p.split(sep).filter(Boolean).pop() || p;

// A link record (specs/bottom-of-chat.md §2, §4): the §5 resolver record plus its rendered markdown link,
// computed once here. The share summary and the bottom request both paste this string; neither renders a
// link of its own.
export function resolveObjects(paths, { base = defaultBase(), platform = process.platform } = {}) {
  const found = [];
  const missing = [];
  for (const raw of paths) {
    const abs = isAbsolute(raw) ? resolve(raw) : resolve(base, raw);
    if (!existsSync(abs)) { missing.push(raw); continue; }
    const kind = statSync(abs).isDirectory() ? 'folder' : 'file';
    const container = kind === 'folder' ? abs : dirname(abs);
    const url = fileUrl(abs, { dir: kind === 'folder', platform });
    found.push({
      object: abs,
      kind,
      container,
      links: [{ surface: 'local', platform, url }],
      markdown: `[${kind === 'folder' ? '📁 ' : ''}${label(name(abs))}](${url})`,
    });
  }
  return { found, missing };
}

// Container first, then its items in the order given. A folder named on its own heads its own group.
export function group(records, platform = process.platform) {
  const groups = new Map();
  for (const r of records) {
    if (!groups.has(r.container)) {
      const named = records.find((x) => x.kind === 'folder' && x.object === r.container);
      const url = named ? named.links[0].url : fileUrl(r.container, { dir: true, platform });
      groups.set(r.container, { folder: r.container, url, markdown: named ? named.markdown : `[📁 ${label(name(r.container))}](${url})`, items: [] });
    }
    if (r.kind === 'file') {
      const g = groups.get(r.container);
      if (!g.items.some((i) => i.object === r.object)) g.items.push(r);
    }
  }
  return [...groups.values()];
}

// The share summary (link-delivery §2): folder first, then its items.
export function render(groups) {
  const lines = [];
  for (const g of groups) {
    lines.push(`- ${g.markdown}`);
    for (const i of g.items) lines.push(`  - ${i.markdown}`);
  }
  return lines.join('\n');
}

// The turn ending (bottom-of-chat §3, 2026-11-19), every build and flavor: an "Important files" heading line over
// the folder-first listing, then a "Your turn" heading line, then the request in ordinary text. The request links
// only the document(s) it asks the person to use, in place where it names them, never the whole listing.
// `{1}`, `{2}`… in the action are the paths in the order given (`refs`). A path the action names by file name is
// linked there. A path in `must` (--open) that the action does not name is added inside the request; several from
// one folder are pointed at by that folder. With neither, the first file is the recommended document. `form` follows the §3 surface table.
const HEADS = {
  heading: { files: '## Important files', turn: '## Your turn' },
  bold: { files: '**Important files**', turn: '**Your turn**' },
  plain: { files: 'IMPORTANT FILES', turn: 'YOUR TURN' },
};
const heads = (form) => HEADS[form] || HEADS.heading;

export function renderRequest(must, action, { form = 'heading', refs = must, groups = [] } = {}) {
  // The listing's own string: never recompute it here (bottom-of-chat §4).
  const inline = (r) => (form === 'plain' ? `${label(name(r.object))} <${r.links[0].url}>` : r.markdown);
  const used = new Set();
  let text = String(action).replace(/\{(\d+)\}/g, (m, n) => {
    const r = refs[Number(n) - 1];
    if (!r) return m;
    used.add(r);
    return inline(r);
  });
  for (const r of refs) {
    if (used.has(r)) continue;
    const base = name(r.object);
    const at = base ? text.indexOf(base) : -1;
    if (at < 0 || /\[[^\]]*$/.test(text.slice(0, at))) continue;
    text = text.slice(0, at) + inline(r) + text.slice(at + base.length);
    used.add(r);
  }
  let extra = must.filter((r) => !used.has(r));
  if (!used.size && !extra.length) extra = refs.filter((r) => r.kind === 'file').slice(0, 1);
  if (!used.size && !extra.length) extra = refs.slice(0, 1);
  // Several documents to use from one folder: point at the folder (operator, 2026-11-19), with the listing's string.
  const holder = extra.length > 1 && extra.every((r) => r.container === extra[0].container) && groups.find((g) => g.folder === extra[0].container);
  const pieces = holder ? [form === 'plain' ? `${label(name(holder.folder))} <${holder.url}>` : holder.markdown] : extra.map(inline);
  if (pieces.length) text = `${text.replace(/\s+$/, '')}${/[.!?]$/.test(text.trim()) ? '' : '.'} Open ${pieces.join(' and ')}.`;
  return `${heads(form).turn}\n\n${text}`;
}

// One builder call for the turn ending: listing and request render from the same records.
// `open` names what the person must open; without it, the request links what it names.
export function turnEnding(paths, { action, open, form, base = defaultBase(), platform = process.platform } = {}) {
  const all = [...paths, ...(open || []).filter((p) => !paths.includes(p))];
  const { found, missing } = resolveObjects(all, { base, platform });
  const groups = group(found, platform);
  const openAbs = new Set((open || []).map((p) => (isAbsolute(p) ? resolve(p) : resolve(base, p))));
  const must = found.filter((r) => openAbs.has(r.object));
  const listing = render(groups);
  return {
    groups,
    missing,
    summary: action && listing ? `${heads(form).files}\n\n${listing}` : listing,
    request: action ? renderRequest(must, action, { form, refs: found, groups }) : null,
  };
}

function main(argv) {
  const flags = new Set(['--json']);
  const valued = new Set(['--base', '--request', '--form', '--open']);
  const opts = { open: [] };
  const paths = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) opts[a.slice(2)] = true;
    else if (valued.has(a)) { const v = argv[++i]; if (a === '--open') opts.open.push(v); else opts[a.slice(2)] = v; }
    else paths.push(a);
  }
  if (!paths.length && !opts.open.length) {
    process.stderr.write('usage: bosun-link.mjs [--json] [--base <dir>] [--request "<action>" [--open <path>]… [--form heading|bold|plain]] <path>…\n');
    return 2;
  }
  const out = turnEnding(paths, { action: opts.request, open: opts.open.length ? opts.open : undefined, form: opts.form, ...(opts.base ? { base: resolve(opts.base) } : {}) });
  for (const m of out.missing) process.stderr.write(`bosun-link: not found, no link given: ${m}\n`);
  if (out.groups.length) {
    const text = opts.json
      ? JSON.stringify(opts.request ? out : { groups: out.groups, missing: out.missing }, null, 2)
      : [out.summary, ...(out.request ? ['', out.request] : [])].join('\n');
    process.stdout.write(text + '\n');
  }
  return out.missing.length ? 1 : 0;
}

const self = (() => { try { return realpathSync(process.argv[1] || ''); } catch { return null; } })();
if (self && import.meta.url === pathToFileURL(self).href) process.exitCode = main(process.argv.slice(2));
