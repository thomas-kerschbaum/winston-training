#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HUB_MARKER = 'BOSUN-COORDINATOR-HUB';
const ENTRY_MARKER = 'BOSUN-COORDINATOR-ENTRY';

function versions(body, marker) {
  return [...body.matchAll(new RegExp(`${marker} (v\\d+)\\b`, 'g'))].map((match) => match[1]);
}

function result(state, scope, detail, missing = []) {
  return { state, scope, detail, missing };
}

export function coordinatorState(projectRoot, { host = 'generic' } = {}) {
  const root = resolve(projectRoot);
  const paths = {
    manifest: join(root, 'BOSUN_ADOPTION.json'), hub: join(root, 'bosunhub.md'),
    entry: join(root, 'AGENTS.md'), override: join(root, 'AGENTS.override.md'),
  };
  const signals = Object.values(paths).some(existsSync);
  if (!signals) return result('missing', 'unknown', 'no coordinator or adoption surfaces found');
  let hub; let entry;
  try { hub = readFileSync(paths.hub, 'utf8'); entry = readFileSync(paths.entry, 'utf8'); }
  catch {
    const missing = ['bosunhub.md', 'AGENTS.md'].filter((name) => !existsSync(join(root, name)));
    return result(missing.length ? 'missing' : 'unreadable', 'unknown', missing.length ?
      'required coordinator surface missing' : 'coordinator surface unreadable', missing);
  }
  const home = /BOSUN-COORDINATOR-HUB v\d+ \| scope=home \| native_floor=retained/.test(hub);
  if (home && !existsSync(paths.manifest)) {
    const hubVersions = versions(hub, HUB_MARKER); const entryVersions = versions(entry, ENTRY_MARKER);
    const current = hubVersions.length === 1 && entryVersions.length === 1 && hubVersions[0] === entryVersions[0];
    return result(current ? 'current' : 'stale', 'home', current ?
      `home coordinator ${hubVersions[0]}` : 'home coordinator markers conflict');
  }
  if (!existsSync(paths.manifest)) return result('missing', 'adopter', 'BOSUN_ADOPTION.json missing', ['BOSUN_ADOPTION.json']);
  if (host === 'codex' && existsSync(paths.override)) return result('override', 'adopter',
    'AGENTS.override.md is the effective same-directory Codex entry');
  let manifest;
  try { manifest = JSON.parse(readFileSync(paths.manifest, 'utf8')); }
  catch { return result('unreadable', 'adopter', 'BOSUN_ADOPTION.json is unreadable or invalid JSON'); }
  if (manifest.schema !== 'bosun-adoption-kit/v1' || manifest.scope !== 'project-root' || manifest.nativeFloor !== 'retained')
    return result('stale', 'adopter', 'adoption manifest schema, scope, or native floor is incompatible');
  const expected = manifest.coordinatorContract?.match(/\/(v\d+)$/)?.[1] || null;
  const hubVersions = versions(hub, HUB_MARKER); const entryVersions = versions(entry, ENTRY_MARKER);
  const missing = [...(manifest.requiredDirectories || []), ...(manifest.requiredFiles || [])]
    .filter((name) => !existsSync(join(root, name)));
  const current = expected && hubVersions.length === 1 && entryVersions.length === 1 &&
    hubVersions[0] === expected && entryVersions[0] === expected && missing.length === 0;
  return result(current ? 'current' : 'stale', 'adopter', current ? `adopter coordinator ${expected}` :
    `coordinator or adoption-kit drift${missing.length ? `; missing ${missing.join(', ')}` : ''}`, missing);
}

export function coordinatorNote(projectRoot, options = {}) {
  const observed = coordinatorState(projectRoot, options);
  if (observed.state === 'missing' && observed.scope === 'unknown') return null;
  return `Bosun coordinator: ${observed.state} (${observed.scope}) — ${observed.detail}. ` +
    'This is advisory source state, not host pickup or write authority.';
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(process.argv[2] || process.cwd());
  const host = process.argv.includes('--codex') ? 'codex' : process.argv.includes('--claude') ? 'claude' : 'generic';
  process.stdout.write(`${JSON.stringify(coordinatorState(root, { host }))}\n`);
}
