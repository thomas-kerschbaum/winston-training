#!/usr/bin/env node
/* ---------------------------------------------------------------------------
   Fire a TEST push of each notification type via the Worker's /test endpoint.
   No curl needed — plain Node (18+) global fetch.

   Usage:
     node worker/test-push.mjs <plan|slot|all> <room-code>

   Config (env overrides, else sensible defaults):
     WORKER_URL   default https://winston-push.winston-training.workers.dev
     TRIGGER_KEY  else read from worker/.dev.vars  (line: TRIGGER_KEY=...)
     ROOM         default room code if the 2nd arg is omitted

   The target room must have at least one subscribed device (reminders enabled
   on an installed PWA). iOS only shows the push on an installed Home-Screen PWA.
--------------------------------------------------------------------------- */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const type = (process.argv[2] || 'all').toLowerCase();
const room = process.argv[3] || process.env.ROOM;
const workerUrl = (process.env.WORKER_URL || 'https://winston-push.winston-training.workers.dev').replace(/\/+$/, '');

if (!['plan', 'slot', 'all'].includes(type)) {
  console.error('type must be plan | slot | all'); process.exit(1);
}
if (!room) {
  console.error('usage: node worker/test-push.mjs <plan|slot|all> <room-code>'); process.exit(1);
}

let key = process.env.TRIGGER_KEY;
if (!key) {
  try {
    const m = readFileSync(join(here, '.dev.vars'), 'utf8').match(/^TRIGGER_KEY=(.*)$/m);
    if (m) key = m[1].trim().replace(/^["']|["']$/g, '');
  } catch { /* no .dev.vars — fall through */ }
}
if (!key) {
  console.error('No TRIGGER_KEY. Set it in worker/.dev.vars (TRIGGER_KEY=...) or export TRIGGER_KEY=...');
  process.exit(1);
}

const u = new URL(workerUrl + '/test');
u.searchParams.set('key', key);
u.searchParams.set('room', room);
u.searchParams.set('type', type);

console.log(`→ ${workerUrl}/test  room=${room}  type=${type}`);
const res = await fetch(u);
const text = await res.text();
console.log(`HTTP ${res.status}`);
console.log(text);
process.exit(res.ok ? 0 : 1);
