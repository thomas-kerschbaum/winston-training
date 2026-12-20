/* =========================================================================
   Winston Training — push reminder Worker (Cloudflare Workers)
   -------------------------------------------------------------------------
   Stage 2 of specs/training-cadence.md. Runs on a 1-minute cron. Reads each
   family room's plan + per-device notification settings from Firebase Realtime
   Database (service-account auth), works out which planning / training-slot
   reminders are due, and sends standards Web Push (VAPID + aes128gcm) — the
   only way to notify an installed iOS PWA while it is closed.

   The app writes `committedAt` (plan set) and `startedSessionId` (slot started)
   back to the DB; that is what stops the re-nag. Throttle state lives at
   rooms/<room>/push/<deviceId>. No app data leaves Firebase + the push service.

   Secrets (wrangler secret put):  FIREBASE_SA  VAPID_PRIVATE_JWK  [TRIGGER_KEY]
   Vars (wrangler.toml):           FIREBASE_DB_URL  VAPID_PUBLIC  VAPID_SUBJECT
   ========================================================================= */

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env).catch((e) => console.error('run failed:', e && e.stack || e)));
  },
  // Manual triggers for testing (both need ?key=<TRIGGER_KEY>):
  //   GET /run                       — run the real schedule now, send anything due
  //   GET /test?room=<code>&type=…   — fire a SAMPLE of each notification type now
  //         type = plan | slot | all (default all); bypasses the due/throttle gate.
  async fetch(req, env) {
    const url = new URL(req.url);
    const authed = env.TRIGGER_KEY && url.searchParams.get('key') === env.TRIGGER_KEY;

    if (url.pathname === '/run') {
      if (!authed) return new Response('forbidden', { status: 403 });
      try { return Response.json(await run(env)); }
      catch (e) { return new Response('error: ' + (e && e.message || e), { status: 500 }); }
    }

    if (url.pathname === '/test') {
      if (!authed) return new Response('forbidden', { status: 403 });
      const room = url.searchParams.get('room');
      const type = (url.searchParams.get('type') || 'all').toLowerCase();
      if (!room) return new Response('missing ?room=<family code>', { status: 400 });
      if (!['plan', 'slot', 'all'].includes(type)) return new Response('type must be plan|slot|all', { status: 400 });
      try { return Response.json(await runTest(env, room, type)); }
      catch (e) { return new Response('error: ' + (e && e.message || e), { status: 500 }); }
    }

    return new Response('Winston Training push worker — ok', { status: 200 });
  },
};

/* --------------------------------------------------------------- test fire */

// Sample payloads mirroring the real nudges computeNudges() builds.
function testPayloads(type) {
  const plan = { title: '🐾 Plan Winston’s week', body: '[test] Set this week’s training plan.', url: '/?plan=1', tag: 'winston-plan' };
  const slot = { title: '⏰ Time to train Sit', body: '[test] Start your 10-min session: Sit.', url: '/?slot=test', tag: 'winston-slot-test' };
  if (type === 'plan') return [plan];
  if (type === 'slot') return [slot];
  return [plan, slot]; // all
}

// Fire a sample of each requested type to every subscription in a room, now,
// ignoring the plan state / re-nag throttle. For on-demand notification testing.
async function runTest(env, room, type) {
  const base = env.FIREBASE_DB_URL.replace(/\/$/, '');
  const token = await getAccessToken(env);
  const subs = await rtdbGet(base, `/rooms/${room}/subscriptions`, token);
  const payloads = testPayloads(type);
  let devices = 0, sent = 0, cleaned = 0;
  const errors = [];
  for (const [deviceId, rec] of Object.entries(subs || {})) {
    if (!rec || !rec.subscription) continue;
    devices++;
    for (const payload of payloads) {
      try { await sendPush(rec.subscription, payload, env); sent++; }
      catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          await rtdbDelete(base, `/rooms/${room}/subscriptions/${deviceId}`, token);
          await rtdbDelete(base, `/rooms/${room}/push/${deviceId}`, token);
          cleaned++;
          break; // device gone; skip its remaining payloads
        }
        errors.push(`${deviceId}: ${e.statusCode || ''} ${e.message || e}`);
      }
    }
  }
  return { ok: true, room, type, devices, sent, cleaned, errors, at: new Date().toISOString() };
}

/* ----------------------------------------------------------------- driver */

async function run(env) {
  const base = env.FIREBASE_DB_URL.replace(/\/$/, '');
  const token = await getAccessToken(env);
  const now = Date.now();

  const rooms = await rtdbGet(base, '/rooms', token, { shallow: true });
  let sent = 0, checked = 0, cleaned = 0;

  for (const room of Object.keys(rooms || {})) {
    const [plans, subs, skills, pushState] = await Promise.all([
      rtdbGet(base, `/rooms/${room}/plans`, token),
      rtdbGet(base, `/rooms/${room}/subscriptions`, token),
      rtdbGet(base, `/rooms/${room}/skills`, token),
      rtdbGet(base, `/rooms/${room}/push`, token),
    ]);
    if (!subs) continue;
    const titleOf = buildTitleMap(skills);

    for (const [deviceId, rec] of Object.entries(subs)) {
      checked++;
      if (!rec || !rec.subscription || !rec.notify || !rec.notify.enabled) continue;
      const state = (pushState && pushState[deviceId]) || {};
      const nudges = computeNudges(plans, rec.notify, state, titleOf, now);

      for (const nudge of nudges) {
        try {
          await sendPush(rec.subscription, nudge.payload, env);
          sent++;
          await recordSent(base, room, deviceId, nudge, now, token);
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) {
            await rtdbDelete(base, `/rooms/${room}/subscriptions/${deviceId}`, token);
            await rtdbDelete(base, `/rooms/${room}/push/${deviceId}`, token);
            cleaned++;
            break; // this device is gone; skip its remaining nudges
          } else {
            console.error('push error', e.statusCode, e.message);
          }
        }
      }
    }
  }
  return { ok: true, sent, checked, cleaned, at: new Date(now).toISOString() };
}

function buildTitleMap(skills) {
  const m = {};
  if (skills) for (const id of Object.keys(skills)) m[id] = skills[id] && skills[id].title || '';
  return m;
}

/* -------------------------------------------------------- nudge decisions */

function computeNudges(plans, notify, state, titleOf, now) {
  const tz = notify.tz || 'UTC';
  const L = localParts(tz, now);
  const wk = sundayKey(L);
  const plan = plans && plans[wk];
  const out = [];

  // 1) Weekly planning nudge — until the week's plan is committed.
  if (!plan || !plan.committedAt) {
    const planMoment = planDayMoment(L, notify.planDay, notify.planTime);
    if (now >= planMoment) {
      const last = state.plan || 0;
      if (now - last >= hours(notify.planRenagHours || 2)) {
        out.push({
          field: 'plan',
          payload: { title: '🐾 Plan Winston’s week', body: 'Set this week’s training plan.', url: '/?plan=1', tag: 'winston-plan' },
        });
      }
    }
  }

  // 2) Training-slot nudges — each due slot, until a session is started.
  if (plan && Array.isArray(plan.slots)) {
    for (const sl of plan.slots) {
      if (sl.status !== 'scheduled' || sl.startedSessionId) continue;
      if (sl.start > now || sl.start < L.startOfTodayMs) continue; // due, and today only
      const last = (state.slot && state.slot[sl.id]) || 0;
      if (now - last >= mins(notify.slotRenagMin || 5)) {
        const names = (sl.skillIds || []).map((id) => titleOf[id]).filter(Boolean).join(', ') || 'training';
        out.push({
          field: 'slot', slotId: sl.id,
          payload: { title: '⏰ Time to train ' + (names.length > 24 ? 'Winston' : names === 'training' ? 'Winston' : names),
                     body: 'Start your ' + (sl.plannedMin ? sl.plannedMin + '-min ' : '') + 'session: ' + names + '.',
                     url: '/?slot=' + sl.id, tag: 'winston-slot-' + sl.id },
        });
      }
    }
  }
  return out;
}

async function recordSent(base, room, deviceId, nudge, now, token) {
  if (nudge.field === 'plan') {
    await rtdbPatch(base, `/rooms/${room}/push/${deviceId}`, token, { plan: now });
  } else {
    await rtdbPatch(base, `/rooms/${room}/push/${deviceId}/slot`, token, { [nudge.slotId]: now });
  }
}

/* ----------------------------------------------------------- time helpers */

const hours = (h) => h * 3600000;
const mins = (m) => m * 60000;
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Wall-clock parts in a given IANA tz, plus the UTC ms of local midnight today.
function localParts(tz, nowMs) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false, weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = Object.fromEntries(dtf.formatToParts(new Date(nowMs)).map((x) => [x.type, x.value]));
  const year = +p.year, month = +p.month, day = +p.day;
  let hour = +p.hour; if (hour === 24) hour = 0;
  const minute = +p.minute, second = +p.second, dow = DOW[p.weekday];
  // offset so that: localWallClockAsUTC = nowMs + offset
  const offset = Date.UTC(year, month - 1, day, hour, minute, second) - nowMs;
  const startOfTodayMs = Date.UTC(year, month - 1, day, 0, 0, 0) - offset;
  return { year, month, day, hour, minute, second, dow, offset, startOfTodayMs };
}

// UTC ms of this week's planDay at planTime ("HH:MM"), week starting Sunday.
function planDayMoment(L, planDay, planTime) {
  const [ph, pm] = String(planTime || '18:00').split(':').map(Number);
  const sundayMidMs = L.startOfTodayMs - L.dow * 86400000;
  return sundayMidMs + (planDay || 0) * 86400000 + ((ph || 0) * 60 + (pm || 0)) * 60000;
}

// Local date of this week's Sunday, "YYYY-MM-DD" — matches the client's weekKey()
// (weeks run Sunday–Saturday). Pure calendar math off the local Y/M/D + weekday.
function sundayKey(L) {
  const d = new Date(Date.UTC(L.year, L.month - 1, L.day));
  d.setUTCDate(d.getUTCDate() - L.dow);        // dow: Sun=0 … Sat=6
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/* ---------------------------------------------------- Firebase (REST+auth) */

async function getAccessToken(env) {
  const sa = JSON.parse(env.FIREBASE_SA);
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600,
  };
  const unsigned = b64urlStr(JSON.stringify(header)) + '.' + b64urlStr(JSON.stringify(claim));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, key, utf8(unsigned));
  const jwt = unsigned + '.' + b64urlBuf(sig);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + jwt,
  });
  const j = await res.json();
  if (!j.access_token) throw new Error('token exchange failed: ' + JSON.stringify(j));
  return j.access_token;
}

async function rtdbGet(base, path, token, opts = {}) {
  let url = `${base}${path}.json?access_token=${token}`;
  if (opts.shallow) url += '&shallow=true';
  const r = await fetch(url);
  if (!r.ok) throw new Error(`rtdb GET ${path}: ${r.status}`);
  return r.json();
}
async function rtdbPatch(base, path, token, data) {
  const r = await fetch(`${base}${path}.json?access_token=${token}`, { method: 'PATCH', body: JSON.stringify(data) });
  if (!r.ok) throw new Error(`rtdb PATCH ${path}: ${r.status}`);
}
async function rtdbDelete(base, path, token) {
  await fetch(`${base}${path}.json?access_token=${token}`, { method: 'DELETE' });
}

/* ------------------------------------------------- Web Push (RFC 8291/8188) */

async function sendPush(subscription, payloadObj, env) {
  const { endpoint, keys } = subscription;
  const uaPublic = b64urlToBuf(keys.p256dh); // 65 bytes
  const authSecret = b64urlToBuf(keys.auth); // 16 bytes
  const payload = utf8(JSON.stringify(payloadObj));

  // Ephemeral (application-server) ECDH keypair.
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey)); // 65 bytes
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));

  // RFC 8291: IKM = HKDF(auth, ecdh, "WebPush: info"||0x00||ua||as, 32)
  const keyInfo = concat(utf8('WebPush: info'), U8([0]), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdh, keyInfo, 32);

  // RFC 8188 aes128gcm content keys.
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);

  const plaintext = concat(payload, U8([2])); // single record → 0x02 delimiter
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext));

  // Header: salt(16) | rs(4, BE) | idlen(1)=65 | keyid(asPublic, 65)
  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = 65;
  header.set(asPublic, 21);
  const body = concat(header, ct);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'TTL': '3600',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'Authorization': await vapidAuth(endpoint, env),
    },
    body,
  });
  if (!res.ok) { const e = new Error('push ' + res.status); e.statusCode = res.status; throw e; }
}

async function vapidAuth(endpoint, env) {
  const aud = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);
  const header = { typ: 'JWT', alg: 'ES256' };
  const claim = { aud, exp: now + 12 * 3600, sub: env.VAPID_SUBJECT };
  const unsigned = b64urlStr(JSON.stringify(header)) + '.' + b64urlStr(JSON.stringify(claim));
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(unsigned)); // raw r||s
  return `vapid t=${unsigned}.${b64urlBuf(sig)}, k=${env.VAPID_PUBLIC}`;
}

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

/* ------------------------------------------------------------- byte utils */

function utf8(s) { return new TextEncoder().encode(s); }
function U8(a) { return new Uint8Array(a); }
function concat(...arrs) {
  let n = 0; for (const a of arrs) n += a.length;
  const out = new Uint8Array(n); let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}
function b64urlBuf(buf) {
  const a = new Uint8Array(buf); let s = '';
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlStr(str) { return b64urlBuf(utf8(str)); }
function b64urlToBuf(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
function pemToDer(pem) {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
