/* =========================================================================
   Winston Training — puppy training tracker
   Vanilla JS single-page app. State persisted in localStorage.
   ========================================================================= */

'use strict';

const BIRTHDATE = new Date(2026, 4, 15); // May 15, 2026 (month is 0-indexed)
const DOG_NAME = 'Winston';
const STORE_KEY = 'winston-training-v1';

const STATUS = ['not-started', 'introduced', 'in-process', 'learned', 'mastered'];
const STATUS_LABEL = {
  'not-started': 'Not started',
  'introduced': 'Introduced',
  'in-process': 'In process',
  'learned': 'Learned',
  'mastered': 'Mastered',
};
const STATUS_COLOR = {
  'not-started': 'var(--s-notstarted)',
  'introduced': 'var(--s-introduced)',
  'in-process': 'var(--s-inprocess)',
  'learned': 'var(--s-learned)',
  'mastered': 'var(--s-mastered)',
};
// Readable text color for a badge filled with each status color (works in both themes).
const STATUS_TEXT = {
  'not-started': '#3D2A1B',
  'introduced': '#3D2A1B',
  'in-process': '#3D2A1B',
  'learned': '#FFFFFF',
  'mastered': '#FFFFFF',
};
const REINFORCERS = ['Treats', 'Toy', 'Praise', 'Affection', 'Playtime', 'Clicker'];
const MASTERY_TARGET = 15;   // D-complete sessions after "learned" -> mastered
const INPROCESS_AT = 3;      // train count that promotes introduced -> in-process

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Public VAPID key for Web Push (Stage 2). Must match the push Worker's VAPID_PUBLIC.
// Not a secret — this is the application-server *public* key.
const PUSH_VAPID_PUBLIC = 'BJAcZygVPYE0RSoTuwGYzGTgXFfPINMamf9fqNX5GnviMXuLTjXYmX7_Ni4_ycO5EPKTyFg0vWOM1lQxfGhO3TQ';

// Notification settings defaults. Delivery (while the app is closed) is Stage 2;
// Stage 1 stores these and surfaces due items while the app is open.
function defaultNotify() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* older engines */ }
  return {
    enabled: false,
    permission: 'default',   // mirror of Notification.permission
    planDay: 0,              // Sunday
    planTime: '18:00',       // local HH:MM
    planRenagHours: 2,       // re-nag cadence until the week's plan is set
    slotRenagMin: 5,         // re-nag cadence until a slot's session starts
    subscription: null,      // Stage 2: FCM token / Web Push subscription
    tz,
  };
}

/* ---------------------------------------------------------------- storage */

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

const DEFAULT_SKILLS = [
  ['Name recognition', 'Winston looks at you when he hears his name.', 'Say his name in a happy tone; mark & reward eye contact. Start in quiet rooms.'],
  ['Sit', 'Puppy sits on cue.', 'Lure with a treat over the head; mark the moment his rear touches the floor, then add the verbal cue.'],
  ['Crate comfort', 'Settles calmly in the crate.', 'Feed meals in the crate, toss treats in, build duration slowly with the door open then closed.'],
  ['Down', 'Puppy lies down on cue.', 'Lure from a sit down to the floor; mark elbows-down; fade the lure into a hand signal.'],
  ['Leash manners', 'Walks without pulling.', 'Reward position at your side; stop when he pulls, reward when the leash is loose.'],
  ['Recall (come)', 'Comes when called.', 'Start close with a happy cue + reward. Never call for anything unpleasant. Build distance gradually.'],
  ['Stay', 'Holds position until released.', 'Reward duration in tiny increments; add a release word. Then add distance, then distraction.'],
  ['Leave it', 'Disengages from a tempting item.', 'Cover a treat; reward when he backs off; progress to open hand, then floor, then real-world items.'],
  ['Place / settle', 'Goes to a mat and settles.', 'Reward any interaction with the mat, shape into lying down, then build duration.'],
];

function seedState() {
  const now = Date.now();
  return {
    version: 2,
    skills: DEFAULT_SKILLS.map(([title, description, plan], i) => ({
      id: uid(),
      title,
      description,
      plan,
      status: 'not-started',
      priority: i,            // lower = higher priority (top of list)
      trainCount: 0,          // total training sessions this skill appeared in
      masteryCount: 0,        // D-complete sessions counted after "learned"
      createdAt: now + i,
    })),
    sessions: [],             // newest handling done at read time
    suggestSeed: 0,
    plans: {},                // weekKey -> Plan (see §4 of specs/training-cadence.md)
    notify: defaultNotify(),
    live: null,               // in-progress timed session: { startedAt, slotId, skillIds }
  };
}

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.skills)) return seedState();
    parsed.sessions = parsed.sessions || [];
    if (typeof parsed.suggestSeed !== 'number') parsed.suggestSeed = 0;
    // daily-care (potty + crate/park timers) removed — drop any legacy data.
    delete parsed.potty;
    delete parsed.durations;
    // v2 soft migration: weekly plans, notification settings, session timing.
    if (!parsed.plans || typeof parsed.plans !== 'object') parsed.plans = {};
    migratePlanKeys(parsed);
    parsed.notify = Object.assign(defaultNotify(), parsed.notify || {});
    if (!('live' in parsed)) parsed.live = null;
    parsed.sessions.forEach((s) => {
      if (typeof s.startedAt !== 'number') s.startedAt = s.timestamp;
      if (!('endedAt' in s)) s.endedAt = s.timestamp;
      if (typeof s.durationMin !== 'number') {
        s.durationMin = Math.max(0, Math.round(((s.endedAt || s.timestamp) - (s.startedAt || s.timestamp)) / 60000));
      }
      if (!('slotId' in s)) s.slotId = null;
    });
    parsed.version = 2;
    return parsed;
  } catch (e) {
    return seedState();
  }
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {
    alert('Could not save data — device storage may be full or blocked.');
  }
}

/* ---------------------------------------------------------- cloud sync
   Optional real-time sync via Firebase Realtime Database. The app is fully
   functional without it (local-only). When a "family code" (room) is set and
   configured, skills/sessions sync per-record so concurrent editors on
   different devices don't overwrite each other. localStorage stays as the
   offline cache. See firebase-config.js for setup.                          */

const SYNC = {
  enabled: false,      // Firebase SDK loaded + config filled in
  connected: false,    // actively subscribed to a room
  room: localStorage.getItem('winston-room') || '',
  db: null, auth: null, roomRef: null, uid: null,
  status: 'local',     // local | connecting | connected | error
  statusMsg: '',
};

function firebaseReady() {
  return typeof firebase !== 'undefined'
    && window.WINSTON_FIREBASE
    && window.WINSTON_FIREBASE.apiKey
    && !String(window.WINSTON_FIREBASE.apiKey).includes('PASTE');
}

function initSync() {
  if (!firebaseReady()) { SYNC.enabled = false; return; }
  try {
    if (!firebase.apps.length) firebase.initializeApp(window.WINSTON_FIREBASE);
    SYNC.db = firebase.database();
    SYNC.auth = firebase.auth();
    SYNC.enabled = true;
    if (SYNC.room) connectRoom(SYNC.room, { silent: true });
  } catch (e) {
    SYNC.enabled = false;
  }
}

function setSyncStatus(s, msg) {
  SYNC.status = s;
  SYNC.statusMsg = msg || '';
  if (currentView.name === 'sync') renderSync();
  else if (currentView.name === 'dashboard') updateSyncBadge();
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(
      () => reject(new Error((label || 'Operation') + ' timed out — check the databaseURL in firebase-config.js and that the Realtime Database exists.')),
      ms)),
  ]);
}

async function connectRoom(room, opts) {
  opts = opts || {};
  if (!SYNC.enabled) return;
  room = (room || '').trim();
  if (!room) return;
  setSyncStatus('connecting');
  try {
    const cred = await SYNC.auth.signInAnonymously();
    SYNC.uid = (cred.user || SYNC.auth.currentUser || {}).uid;
  } catch (e) {
    setSyncStatus('error', 'Sign-in failed — is Anonymous auth enabled? (' + e.code + ')');
    return;
  }
  try {
    if (SYNC.roomRef) SYNC.roomRef.off();
    const ref = SYNC.db.ref('rooms/' + room);
    const snap = await withTimeout(ref.get(), 12000, 'Connecting to the database');
    const populated = snap.exists() && snap.hasChild('skills');
    if (populated && !opts.silent && state.sessions.length > 0) {
      const ok = confirm('Joining this code replaces THIS device\'s current log with the shared one. Your local log will be discarded. Continue?');
      if (!ok) { setSyncStatus(SYNC.connected ? 'connected' : 'local'); return; }
    }
    SYNC.room = room;
    SYNC.roomRef = ref;
    localStorage.setItem('winston-room', room);
    if (!populated) {
      await withTimeout(uploadLocalToRoom(), 12000, 'Uploading to the database');   // fresh room → seed from this device
    }
  } catch (e) {
    setSyncStatus('error', 'Database error: ' + e.message);
    return;
  }
  SYNC.roomRef.on('value',
    (snap) => applyRoomSnapshot(snap.val() || {}),
    (err) => setSyncStatus('error', 'Sync error: ' + err.message));
  SYNC.connected = true;
  setSyncStatus('connected');
  maybeAutoSubscribe();
}

function disconnectRoom() {
  if (SYNC.roomRef) SYNC.roomRef.off();
  SYNC.roomRef = null;
  SYNC.connected = false;
  SYNC.room = '';
  localStorage.removeItem('winston-room');
  setSyncStatus('local');
}

function uploadLocalToRoom() {
  const skills = {}; state.skills.forEach((s) => { skills[s.id] = s; });
  const sessions = {}; state.sessions.forEach((s) => { sessions[s.id] = s; });
  return SYNC.roomRef.set({ skills, sessions, plans: state.plans || {}, meta: { suggestSeed: state.suggestSeed } });
}

function applyRoomSnapshot(val) {
  state.skills = val.skills ? Object.values(val.skills) : [];
  state.sessions = val.sessions ? Object.values(val.sessions) : [];
  state.plans = val.plans && typeof val.plans === 'object' ? val.plans : {};
  if (val.meta && typeof val.meta.suggestSeed === 'number') state.suggestSeed = val.meta.suggestSeed;
  save(); // refresh local offline cache (does not push back to cloud)
  // Avoid yanking the UI out from under an in-progress form.
  const editingViews = ['newSession', 'skillForm'];
  if (editingViews.includes(currentView.name)) updateSyncBadge();
  else render();
}

// Per-record pushes. No-ops when not connected, so all call sites are safe.
const remote = {
  skill(s) { if (SYNC.connected && SYNC.roomRef && s) SYNC.roomRef.child('skills/' + s.id).set(s); },
  skillRemove(id) { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('skills/' + id).remove(); },
  session(s) { if (SYNC.connected && SYNC.roomRef && s) SYNC.roomRef.child('sessions/' + s.id).set(s); },
  sessionRemove(id) { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('sessions/' + id).remove(); },
  plan(p) { if (SYNC.connected && SYNC.roomRef && p) SYNC.roomRef.child('plans/' + p.weekKey).set(p); },
  meta() { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('meta/suggestSeed').set(state.suggestSeed); },
};

function genRoomCode() {
  const grp = () => Math.random().toString(36).slice(2, 6);
  return 'winston-' + grp() + '-' + grp() + '-' + grp();
}

/* ---------------------------------------------------- push notifications
   Stage 2: register a Web Push subscription and write it (with this device's
   reminder settings) to the family room. The Cloudflare Worker reads these and
   sends the actual pushes. Requires an active room (the server needs a shared
   place to read the schedule and store the subscription).                    */

function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
}

function deviceId() {
  let id = localStorage.getItem('winston-device');
  if (!id) { id = uid() + uid(); localStorage.setItem('winston-device', id); }
  return id;
}

function urlB64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const s = (b64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function notifyForPush() {
  const n = state.notify;
  return { enabled: n.enabled, planDay: n.planDay, planTime: n.planTime, planRenagHours: n.planRenagHours, slotRenagMin: n.slotRenagMin, tz: n.tz };
}

function writeSubscription(sub) {
  if (!SYNC.connected || !SYNC.roomRef) return Promise.resolve();
  return SYNC.roomRef.child('subscriptions/' + deviceId()).set({
    subscription: sub.toJSON(),
    notify: notifyForPush(),
    updatedAt: Date.now(),
  });
}

// Subscribe this device (needs permission granted + a room). Returns the subscription.
async function subscribePush() {
  if (!pushSupported()) throw new Error('unsupported');
  if (!SYNC.connected || !SYNC.roomRef) throw new Error('no-room');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToU8(PUSH_VAPID_PUBLIC) });
  }
  await writeSubscription(sub);
  return sub;
}

// Push the latest reminder settings to an existing subscription record (no-op if none).
async function refreshSubscription() {
  if (!pushSupported() || !SYNC.connected) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await writeSubscription(sub);
  } catch (e) { /* best-effort */ }
}

async function unsubscribePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) { /* ignore */ }
  if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('subscriptions/' + deviceId()).remove();
}

function updateSyncBadge() {
  const el = document.getElementById('syncBadge');
  if (el) el.outerHTML = syncBadgeHtml();
}

function syncBadgeHtml() {
  let icon = '○', text = 'Local only', cls = 'muted';
  if (!SYNC.enabled) { icon = '○'; text = 'Local only'; }
  else if (SYNC.status === 'connecting') { icon = '◍'; text = 'Connecting…'; }
  else if (SYNC.status === 'connected') { icon = '☁︎'; text = 'Synced'; cls = 'sync-on'; }
  else if (SYNC.status === 'error') { icon = '⚠︎'; text = 'Sync issue'; cls = 'sync-err'; }
  return `<button id="syncBadge" class="sync-badge ${cls}" data-act="go-sync">${icon} ${text}</button>`;
}

/* ---------------------------------------------------------------- helpers */

const $ = (sel, root = document) => root.querySelector(sel);
const app = document.getElementById('app');

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function skillById(id) { return state.skills.find((s) => s.id === id); }

function ageString() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const birth = new Date(BIRTHDATE.getFullYear(), BIRTHDATE.getMonth(), BIRTHDATE.getDate());
  const ms = today - birth;
  const totalDays = Math.floor(ms / 86400000);
  if (totalDays < 0) return { months: 0, days: 0, totalDays: 0, future: true };
  // Calendar months + remaining days.
  let months = (today.getFullYear() - birth.getFullYear()) * 12 + (today.getMonth() - birth.getMonth());
  if (today.getDate() < birth.getDate()) months--;
  const anchor = new Date(birth.getFullYear(), birth.getMonth() + months, birth.getDate());
  const days = Math.floor((today - anchor) / 86400000);
  return { months, days, totalDays, future: false };
}

function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/* seeded pseudo-random for suggestion jitter (stable within a day/seed) */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

/* ------------------------------------------------ weekly plan + timing model */

const MS_MIN = 60000;
const MS_DAY = 86400000;

// Weeks run Sunday–Saturday. weekKey = the local date of that week's Sunday,
// "YYYY-MM-DD" (sorts chronologically as a plain string).
function sundayOf(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());         // getDay(): Sun=0 … Sat=6
  return d;
}
function weekKey(ts) {
  const d = sundayOf(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function currentWeekKey() { return weekKey(Date.now()); }
// A weekKey back to the ms epoch of that week's Sunday 00:00 local.
function weekKeyToTs(wk) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(wk || '');
  if (!m) return Date.now();
  return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
}
// Shift a weekKey by n whole weeks (DST-safe: calendar-day arithmetic).
function addWeeks(wk, n) {
  const d = new Date(weekKeyToTs(wk));
  d.setDate(d.getDate() + 7 * n);
  return weekKey(d.getTime());
}

// Sunday 00:00 and the following Sunday 00:00 for the week containing ts.
function weekBounds(ts) {
  const start = sundayOf(ts);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

// One-time: re-key plans stored under the old ISO "YYYY-Www" scheme to the new
// Sunday-date key. ISO weeks are Mon–Sun; map each to the Sunday-week that
// contains that ISO week's Thursday (its natural calendar week).
function migratePlanKeys(parsed) {
  const plans = parsed.plans;
  for (const key of Object.keys(plans)) {
    const iso = /^(\d{4})-W(\d{2})$/.exec(key);
    if (!iso) continue;                          // already a Sunday-date key
    const plan = plans[key];
    delete plans[key];
    if (!plan || typeof plan !== 'object') continue;
    const newKey = weekKey(isoWeekThursday(+iso[1], +iso[2]));
    plan.weekKey = newKey;
    if (!plans[newKey] || (plan.committedAt && !plans[newKey].committedAt)) plans[newKey] = plan;
  }
}
// Local ms epoch for the Thursday of a given ISO year-week.
function isoWeekThursday(year, week) {
  const jan4 = new Date(year, 0, 4);
  const jan4Dow = (jan4.getDay() + 6) % 7;       // Mon=0 … Sun=6
  const thu = new Date(jan4);
  thu.setDate(jan4.getDate() - jan4Dow + (week - 1) * 7 + 3); // Thursday of target week
  thu.setHours(0, 0, 0, 0);
  return thu.getTime();
}

function getPlan(wk) { return state.plans[wk || currentWeekKey()] || null; }

function ensurePlan(wk) {
  wk = wk || currentWeekKey();
  if (!state.plans[wk]) {
    state.plans[wk] = { weekKey: wk, createdAt: Date.now(), committedAt: null, skillIds: [], timeBudgetMin: 0, slots: [] };
  }
  return state.plans[wk];
}

function savePlan(plan) {
  state.plans[plan.weekKey] = plan;
  save();
  remote.plan(plan);
}

function slotById(id) {
  for (const wk in state.plans) {
    const slot = (state.plans[wk].slots || []).find((s) => s.id === id);
    if (slot) return { slot, plan: state.plans[wk] };
  }
  return null;
}

// Minutes trained across sessions whose start falls in [from, to).
function minutesBetween(from, to) {
  return state.sessions.reduce((sum, s) => {
    const t = s.startedAt || s.timestamp;
    return (t >= from && t < to) ? sum + (s.durationMin || 0) : sum;
  }, 0);
}
function minutesThisWeek() {
  const { start, end } = weekBounds(Date.now());
  return minutesBetween(start, end);
}
function minutesLast7Days() {
  const now = Date.now();
  return minutesBetween(now - 7 * MS_DAY, now + 1);
}
function fmtMinutes(min) {
  min = Math.max(0, Math.round(min));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
function fmtClock(ms) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60), s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// <input type="datetime-local"> value <-> ms epoch (local time).
function toLocalInput(ms) {
  const d = new Date(ms); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fromLocalInput(str) { const t = new Date(str).getTime(); return isNaN(t) ? null : t; }

// "Dec 15 – 21" label for the week containing ts.
function weekLabel(ts) {
  const { start, end } = weekBounds(ts);
  const a = new Date(start), b = new Date(end - MS_DAY);
  const mo = (d) => d.toLocaleDateString(undefined, { month: 'short' });
  return a.getMonth() === b.getMonth()
    ? `${mo(a)} ${a.getDate()} – ${b.getDate()}`
    : `${mo(a)} ${a.getDate()} – ${mo(b)} ${b.getDate()}`;
}

// Slots for the current week whose time has arrived and that aren't done/started yet.
function dueSlots() {
  const plan = getPlan();
  if (!plan) return [];
  const now = Date.now();
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const liveSlot = state.live && state.live.slotId;
  return plan.slots
    .filter((sl) => sl.status === 'scheduled' && !sl.startedSessionId && sl.id !== liveSlot
      && sl.start <= now && sl.start >= startOfToday.getTime())
    .sort((a, b) => a.start - b.start);
}
// Upcoming scheduled slots today (not yet due).
function upcomingSlotsToday() {
  const plan = getPlan();
  if (!plan) return [];
  const now = Date.now();
  const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
  return plan.slots
    .filter((sl) => sl.status === 'scheduled' && !sl.startedSessionId && sl.start > now && sl.start <= endOfDay.getTime())
    .sort((a, b) => a.start - b.start);
}

/* ---------------------------------------------------------- suggestions */

function getSuggestions() {
  const skills = state.skills;
  if (!skills.length) return [];
  const N = skills.length;
  const today = new Date();
  const dayStamp = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
  const seedBase = dayStamp + '|' + state.suggestSeed;

  const statusWeight = {
    'not-started': 1.05,
    'introduced': 1.2,
    'in-process': 1.35,
    'learned': 1.1,
    'mastered': 0.18,   // only occasionally surfaces
  };

  const scored = skills.map((s, idx) => {
    // priority: top of the (priority-sorted) list scores highest
    const byPriority = [...skills].sort((a, b) => a.priority - b.priority);
    const rank = byPriority.indexOf(s);
    const priorityScore = (N - rank);
    const w = statusWeight[s.status] ?? 1;
    const countFactor = 1 + 1 / (1 + s.trainCount); // less-trained gets a nudge
    const jitter = 0.8 + 0.4 * hashSeed(seedBase + '|' + s.id);
    return { skill: s, score: priorityScore * w * countFactor * jitter };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((x) => x.skill);
}

/* ------------------------------------------------- session save + engine */

/*
  entries: [{ skillId, reinforcers:[], reflection, d:{duration,distance,distraction},
              dNotes:{duration,distance,distraction} }]
  timestamp: ms
  Returns { learnedCandidates:[skillId...], celebrations:[{skill,to}...] }
*/
function commitSession(session) {
  const celebrations = [];
  const learnedCandidates = [];

  session.entries.forEach((entry) => {
    const skill = skillById(entry.skillId);
    if (!skill) return;
    const allD = entry.d.duration && entry.d.distance && entry.d.distraction;

    skill.trainCount += 1;

    // --- automatic early progression -------------------------------------
    if (skill.status === 'not-started') {
      skill.status = 'introduced';
      celebrations.push({ skill, to: 'introduced' });
    }
    if (skill.status === 'introduced' && skill.trainCount >= INPROCESS_AT) {
      skill.status = 'in-process';
      celebrations.push({ skill, to: 'in-process' });
    }

    // --- learned candidacy (needs your Y/N confirmation) -----------------
    if (allD && (skill.status === 'introduced' || skill.status === 'in-process')) {
      if (!learnedCandidates.includes(skill.id)) learnedCandidates.push(skill.id);
    }

    // --- mastery counting (after learned) --------------------------------
    if (skill.status === 'learned' && allD) {
      skill.masteryCount += 1;
      if (skill.masteryCount >= MASTERY_TARGET) {
        skill.status = 'mastered';
        celebrations.push({ skill, to: 'mastered' });
      }
    }
  });

  state.sessions.push(session);
  state.suggestSeed += 1; // freshen suggestions after each session
  if (session.slotId) markSlotDone(session.slotId, session.id);
  save();

  // sync: push the new session, each affected skill, and the seed
  remote.session(session);
  new Set(session.entries.map((e) => e.skillId)).forEach((id) => remote.skill(skillById(id)));
  remote.meta();

  return { learnedCandidates, celebrations };
}

// Close out a planned slot once its session is logged.
function markSlotDone(slotId, sessionId) {
  const hit = slotById(slotId);
  if (!hit) return;
  hit.slot.startedSessionId = sessionId;
  hit.slot.status = 'done';
  savePlan(hit.plan);
}

function markLearned(skillId) {
  const skill = skillById(skillId);
  if (!skill) return null;
  if (skill.status === 'introduced' || skill.status === 'in-process') {
    skill.status = 'learned';
    save();
    remote.skill(skill);
    return { skill, to: 'learned' };
  }
  return null;
}

/* ---------------------------------------------------------------- router */

let currentView = { name: 'dashboard' };

function go(name, params) {
  currentView = { name, ...(params || {}) };
  window.scrollTo(0, 0);
  render();
}

function render() {
  const v = currentView.name;
  if (v === 'newSession') renderNewSession();
  else if (v === 'log') renderLog();
  else if (v === 'skills') renderSkills();
  else if (v === 'skillForm') renderSkillForm(currentView.skillId);
  else if (v === 'sync') renderSync();
  else if (v === 'plan') renderPlan();
  else if (v === 'slotForm') renderSlotForm(currentView);
  else if (v === 'notify') renderNotify();
  else renderDashboard();
  syncLiveTicker();
}

/* live elapsed ticker — keeps the running clock current while a timed session runs */
let liveTicker = null;
function syncLiveTicker() {
  const needed = !!state.live;
  if (needed && !liveTicker) liveTicker = setInterval(updateLiveElapsed, 1000);
  else if (!needed && liveTicker) { clearInterval(liveTicker); liveTicker = null; }
  updateLiveElapsed();
}
function updateLiveElapsed() {
  if (!state.live) return;
  const ms = Date.now() - state.live.startedAt;
  const dash = document.getElementById('dashLiveElapsed');
  if (dash) dash.textContent = fmtClock(ms);
  const ns = document.getElementById('nsElapsed');
  if (ns) ns.textContent = fmtMinutes(Math.round(ms / MS_MIN));
}

function topbar(title, showBack, rightHtml) {
  return `<div class="topbar">
    ${showBack ? `<button class="back" data-act="back" aria-label="Back">‹</button>` : ''}
    <h1>${esc(title)}</h1>
    <div class="spacer"></div>
    ${rightHtml || ''}
  </div>`;
}

/* ------------------------------------------------------------- DASHBOARD */

function renderDashboard() {
  const a = ageString();
  const ageMain = a.future
    ? 'Coming soon!'
    : `${a.months} month${a.months === 1 ? '' : 's'}, ${a.days} day${a.days === 1 ? '' : 's'}`;
  const ageSub = a.future
    ? `Born ${BIRTHDATE.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`
    : `Born ${BIRTHDATE.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;

  const suggestions = getSuggestions();
  const sessionCount = state.sessions.length;

  const suggestHtml = suggestions.length ? suggestions.map(planRowHtml).join('')
    : `<p class="muted small" style="margin:8px 0 0">Add some skills and they’ll show up here as your daily plan.</p>`;

  const weekMin = minutesThisWeek();

  app.innerHTML = `
    ${topbar(`${DOG_NAME}`, false, `<button class="back" data-act="go-sync" aria-label="Sync settings" style="font-size:18px">⚙️</button>`)}

    ${liveBannerHtml()}

    <div class="card age-widget">
      <div class="paw-badge"><img src="winston.png" alt="${esc(DOG_NAME)}" onerror="this.parentNode.textContent='🐾'"></div>
      <div>
        <div class="age-name">${esc(DOG_NAME)} is</div>
        <div class="age-big">${ageMain}</div>
        <div class="age-sub">${ageSub}</div>
      </div>
      <div class="paw-deco">🐾</div>
    </div>

    ${trainingStreakHtml()}

    ${weekPlanCardHtml()}

    ${slotsTodayHtml()}

    <div class="section-label">Today’s training</div>
    <div class="card">
      <div class="row-between">
        <h2>What to work on</h2>
        <button class="link-btn" data-act="refresh-suggest">↻ Shuffle</button>
      </div>
      <p class="muted small" style="margin:2px 0 10px">Tap ✓ to log instantly, or ▶ to time a session.</p>
      ${suggestHtml}
    </div>

    <div class="action-grid">
      <button class="btn btn-primary full btn-lg" data-act="start-free">
        <span class="ico">▶</span> Start a timed session
      </button>
      <button class="btn full" data-act="go-newSession">
        <span class="ico">📝</span> Log with detail (3 D’s)
      </button>
      <button class="btn" data-act="go-log">
        <span class="ico">📚</span> Past sessions
      </button>
      <button class="btn" data-act="go-skills">
        <span class="ico">🎯</span> Skills
      </button>
      <button class="btn" data-act="go-plan">
        <span class="ico">📋</span> Weekly plan
      </button>
      <button class="btn" data-act="go-notify">
        <span class="ico">🔔</span> Reminders
      </button>
      <button class="btn full" data-act="go-newSkill">
        <span class="ico">➕</span> New skill
      </button>
    </div>

    <p class="center muted small mt">${sessionCount} session${sessionCount === 1 ? '' : 's'} logged · ${fmtMinutes(weekMin)} this week · ${fmtMinutes(minutesLast7Days())} last 7 days</p>
    <p class="center mt">${syncBadgeHtml()}</p>
  `;

  bindDashboard();
}

/* A row in the dashboard "Today's training" plan: one tap logs a session. */
function planRowHtml(s) {
  let bar = '';
  if (s.status === 'introduced') {
    const pct = Math.min(100, (s.trainCount / INPROCESS_AT) * 100);
    bar = `<div class="progress sm"><span style="width:${pct}%"></span></div>`;
  } else if (s.status === 'learned') {
    const pct = Math.min(100, (s.masteryCount / MASTERY_TARGET) * 100);
    bar = `<div class="progress sm"><span style="width:${pct}%"></span></div>`;
  }
  return `<div class="plan-item">
    <span class="s-dot" style="background:${STATUS_COLOR[s.status]}"></span>
    <div class="s-body">
      <div class="s-title">${esc(s.title)}</div>
      <div class="s-meta">${STATUS_LABEL[s.status]}${suggestReason(s)}</div>
      ${bar}
    </div>
    <div class="plan-actions">
      <button class="btn btn-primary btn-sm" data-act="quick-log" data-id="${s.id}">✓ Trained</button>
      <button class="btn btn-sm" data-act="start-skill" data-id="${s.id}">▶ Time it</button>
      <button class="link-btn" data-act="detail-log" data-id="${s.id}">＋ detail</button>
    </div>
  </div>`;
}

/* Human habit streak: consecutive days with at least one logged session. */
function trainingStreak() {
  const days = new Set();
  state.sessions.forEach((s) => {
    const d = new Date(s.timestamp);
    const mid = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    days.add(Math.round(mid / 86400000));
  });
  const now = new Date();
  const todayNum = Math.round(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86400000);
  const trainedToday = days.has(todayNum);
  let cursor = trainedToday ? todayNum : (days.has(todayNum - 1) ? todayNum - 1 : null);
  let count = 0;
  while (cursor !== null && days.has(cursor)) { count++; cursor--; }
  return { count, trainedToday };
}

function trainingStreakHtml() {
  if (!state.sessions.length) return '';
  const s = trainingStreak();
  const emoji = s.count >= 14 ? '🏆' : (s.count >= 3 ? '🔥' : '🐾');
  const sub = s.trainedToday
    ? 'Trained today — nice! Keep the chain going.'
    : (s.count > 0 ? 'Train once today to keep your streak alive.' : 'Log a session to start a streak.');
  return `<div class="card streak-card">
    <div class="streak-num">${s.count}</div>
    <div class="streak-body">
      <div class="streak-title">day${s.count === 1 ? '' : 's'} in a row</div>
      <div class="streak-sub">${sub}</div>
    </div>
    <div class="streak-emoji">${emoji}</div>
  </div>`;
}

/* Running timed-session banner on the dashboard. */
function liveBannerHtml() {
  if (!state.live) return '';
  const names = state.live.skillIds.map((id) => { const s = skillById(id); return s ? s.title : ''; }).filter(Boolean);
  const label = names.length ? names.join(', ') : 'Training';
  return `<div class="card live-banner lg">
    <div class="live-left">
      <div class="live-row"><span class="live-dot"></span> Training now</div>
      <div class="live-skill">${esc(label)}</div>
    </div>
    <div class="live-right">
      <div class="live-elapsed big" id="dashLiveElapsed">${fmtClock(Date.now() - state.live.startedAt)}</div>
      <div class="live-actions">
        <button class="btn btn-primary btn-sm" data-act="finish-detail">Stop &amp; log</button>
        <button class="btn btn-sm" data-act="finish-quick">Quick finish</button>
        <button class="link-btn" data-act="cancel-live">Cancel</button>
      </div>
    </div>
  </div>`;
}

/* "This week" plan status card. */
function weekPlanCardHtml() {
  const plan = getPlan();
  const mins = minutesThisWeek();
  const committed = plan && plan.committedAt;
  if (!committed) {
    return `<div class="card plan-cta">
      <div class="row-between"><h2>This week's plan</h2><span class="pill warn">Not set</span></div>
      <p class="muted small" style="margin:6px 0 12px">Pick this week's focus skills, a time budget, and when you'll train — so training has a purpose, not just a moment.</p>
      <button class="btn btn-primary btn-block" data-act="go-plan">📋 Set this week's plan</button>
    </div>`;
  }
  const budget = plan.timeBudgetMin || 0;
  const pct = budget ? Math.min(100, Math.round((mins / budget) * 100)) : 0;
  const nSkills = plan.skillIds.length;
  const open = plan.slots.filter((s) => s.status === 'scheduled' && !s.startedSessionId).length;
  const done = plan.slots.filter((s) => s.status === 'done').length;
  return `<div class="card">
    <div class="row-between"><h2>This week's plan</h2><button class="link-btn" data-act="go-plan">Edit</button></div>
    <div class="week-stats">
      <div><span class="ws-num">${fmtMinutes(mins)}</span><span class="ws-lab">${budget ? 'of ' + fmtMinutes(budget) : 'trained'}</span></div>
      <div><span class="ws-num">${done}/${plan.slots.length}</span><span class="ws-lab">slots done</span></div>
      <div><span class="ws-num">${nSkills}</span><span class="ws-lab">focus skills</span></div>
    </div>
    ${budget ? `<div class="progress"><span style="width:${pct}%"></span></div>` : ''}
    ${open ? `<p class="muted small" style="margin-top:8px">${open} training slot${open === 1 ? '' : 's'} still scheduled this week.</p>` : ''}
  </div>`;
}

/* Due + upcoming slots for today. */
function slotsTodayHtml() {
  const due = dueSlots();
  const soon = upcomingSlotsToday();
  if (!due.length && !soon.length) return '';
  const row = (sl, isDue) => {
    const names = sl.skillIds.map((id) => { const s = skillById(id); return s ? s.title : ''; }).filter(Boolean).join(', ') || 'Training';
    return `<div class="slot-row ${isDue ? 'due' : ''}">
      <div class="slot-when">${isDue ? '<span class="pill warn">Now</span>' : esc(fmtTime(sl.start))}</div>
      <div class="slot-body"><div class="slot-skill">${esc(names)}</div><div class="slot-meta">${sl.plannedMin ? fmtMinutes(sl.plannedMin) + ' planned' : 'training slot'}</div></div>
      <div class="slot-actions">
        <button class="btn btn-primary btn-sm" data-act="start-slot" data-id="${sl.id}">▶ Start</button>
      </div>
    </div>`;
  };
  const dueHtml = due.map((s) => row(s, true)).join('');
  const soonHtml = soon.map((s) => row(s, false)).join('');
  return `<div class="section-label">Scheduled today</div>
    <div class="card slots-card">${dueHtml}${soonHtml}</div>`;
}

/* One-tap log: records a session for a single skill with no D's, instantly. */
function quickLog(skillId, slotId) {
  const skill = skillById(skillId);
  if (!skill) return;
  const now = Date.now();
  const session = {
    id: uid(),
    timestamp: now,
    startedAt: now,
    endedAt: now,
    durationMin: 0,
    slotId: slotId || null,
    entries: [{
      skillId,
      reinforcers: [],
      reflection: '',
      d: { duration: false, distance: false, distraction: false },
      dNotes: { duration: '', distance: '', distraction: '' },
    }],
  };
  const { celebrations } = commitSession(session);
  toast(`Logged ${skill.title} ✓`);
  render();
  if (celebrations.length) playCelebrations(celebrations);
}

/* ------------------------------------------------- live (timed) session */

// Begin a timed session. Persisted in state so it survives app close/reopen.
function startLive(skillIds, slotId) {
  state.live = { startedAt: Date.now(), slotId: slotId || null, skillIds: (skillIds || []).filter(Boolean) };
  save();
  go('dashboard');
}

function cancelLive() {
  state.live = null;
  save();
  render();
}

// Quick finish: log the elapsed time with no 3-D detail.
function finishLiveQuick() {
  if (!state.live) return;
  const live = state.live;
  const now = Date.now();
  const ids = live.skillIds.length ? live.skillIds : [];
  if (!ids.length) { // nothing chosen — just drop into the detail logger
    return go('newSession');
  }
  const durationMin = Math.max(0, Math.round((now - live.startedAt) / MS_MIN));
  const session = {
    id: uid(), timestamp: live.startedAt, startedAt: live.startedAt, endedAt: now,
    durationMin, slotId: live.slotId,
    entries: ids.map((skillId) => ({
      skillId, reinforcers: [], reflection: '',
      d: { duration: false, distance: false, distraction: false },
      dNotes: { duration: '', distance: '', distraction: '' },
    })),
  };
  state.live = null;
  const { celebrations } = commitSession(session);
  toast(`Logged ${fmtMinutes(durationMin)} ✓`);
  render();
  if (celebrations.length) playCelebrations(celebrations);
}

function suggestReason(s) {
  if (s.status === 'in-process') return ' · add the 3 D’s to advance';
  if (s.status === 'introduced') return ` · ${Math.max(0, INPROCESS_AT - s.trainCount)} more to reach “in process”`;
  if (s.status === 'not-started') return ' · not started yet';
  if (s.status === 'learned') return ` · ${s.masteryCount}/${MASTERY_TARGET} toward mastery`;
  if (s.status === 'mastered') return ' · keep it sharp';
  return '';
}

function bindDashboard() {
  app.querySelectorAll('[data-act]').forEach((el) => {
    el.addEventListener('click', () => {
      const act = el.dataset.act;
      if (act === 'go-newSession') go('newSession');
      else if (act === 'go-log') go('log');
      else if (act === 'go-skills') go('skills');
      else if (act === 'go-newSkill') go('skillForm', { skillId: null });
      else if (act === 'refresh-suggest') { state.suggestSeed += 1; save(); remote.meta(); render(); }
      else if (act === 'go-sync') go('sync');
      else if (act === 'go-plan') go('plan');
      else if (act === 'go-notify') go('notify');
      else if (act === 'quick-log') quickLog(el.dataset.id);
      else if (act === 'detail-log') go('newSession', { preselect: el.dataset.id });
      else if (act === 'train-skill') go('newSession', { preselect: el.dataset.id });
      else if (act === 'start-free') startLive([], null);
      else if (act === 'start-skill') startLive([el.dataset.id], null);
      else if (act === 'start-slot') { const h = slotById(el.dataset.id); if (h) startLive(h.slot.skillIds, h.slot.id); }
      else if (act === 'finish-detail') go('newSession');
      else if (act === 'finish-quick') finishLiveQuick();
      else if (act === 'cancel-live') { if (confirm('Cancel this timed session? Nothing will be logged.')) cancelLive(); }
    });
  });
}

/* --------------------------------------------------------- NEW SESSION */

// working draft for the session being composed
let draft = null;

function newBlock(skillId) {
  return {
    skillId: skillId || '',
    reinforcers: [],
    customReinforcer: '',
    reflection: '',
    d: { duration: false, distance: false, distraction: false },
    dNotes: { duration: '', distance: '', distraction: '' },
  };
}

function renderNewSession() {
  const live = state.live;
  if (!draft) {
    if (live && live.skillIds.length) {
      draft = { blocks: live.skillIds.map((id) => newBlock(id)) };
    } else {
      draft = { blocks: [newBlock(currentView.preselect || '')] };
    }
  }
  const trainable = state.skills.slice().sort((a, b) => a.priority - b.priority);

  const options = (selId) => trainable.map((s) =>
    `<option value="${s.id}" ${s.id === selId ? 'selected' : ''}>${esc(s.title)} — ${STATUS_LABEL[s.status]}</option>`
  ).join('');

  const blocksHtml = draft.blocks.map((b, i) => `
    <div class="skill-block" data-block="${i}">
      <div class="sb-head">
        <span class="sb-num">Skill ${i + 1}</span>
        ${draft.blocks.length > 1 ? `<button class="remove-x" data-act="remove-block" data-i="${i}" aria-label="Remove">✕</button>` : ''}
      </div>

      <label class="field">
        <span class="lab">Skill trained</span>
        <select data-field="skillId" data-i="${i}">
          <option value="">— choose a skill —</option>
          ${options(b.skillId)}
        </select>
      </label>

      <label class="field">
        <span class="lab">Reinforcing tool</span>
      </label>
      <div class="chips" data-reinf="${i}">
        ${REINFORCERS.map((r) => `<span class="chip ${b.reinforcers.includes(r) ? 'on' : ''}" data-act="toggle-reinf" data-i="${i}" data-r="${esc(r)}">${esc(r)}</span>`).join('')}
        ${b.reinforcers.filter((r) => !REINFORCERS.includes(r)).map((r) => `<span class="chip on" data-act="toggle-reinf" data-i="${i}" data-r="${esc(r)}">${esc(r)}</span>`).join('')}
      </div>
      <input type="text" placeholder="+ add custom reinforcer, press Enter" data-act="custom-reinf" data-i="${i}" style="margin-top:8px" />

      <label class="field">
        <span class="lab">Reflection</span>
        <textarea data-field="reflection" data-i="${i}" placeholder="How did it go? Energy, focus, breakthroughs, struggles…">${esc(b.reflection)}</textarea>
      </label>

      <label class="field"><span class="lab">The 3 D’s incorporated</span></label>
      <div class="dcheck">
        ${dRow(i, 'duration', 'Duration', 'Held the behavior longer', b)}
        ${dRow(i, 'distance', 'Distance', 'Worked farther away', b)}
        ${dRow(i, 'distraction', 'Distraction', 'Practiced with distractions', b)}
      </div>
    </div>
  `).join('');

  const liveBanner = live
    ? `<div class="card live-banner">
         <div><div class="live-dot"></div> Timed session · started ${fmtTime(live.startedAt)}</div>
         <div class="live-elapsed" id="nsElapsed">${fmtMinutes(Math.round((Date.now() - live.startedAt) / MS_MIN))}</div>
       </div>`
    : '';

  app.innerHTML = `
    ${topbar(live ? 'Stop & log session' : 'New session', true)}
    ${liveBanner}
    <p class="muted small" style="margin:-4px 2px 14px">Timestamped ${fmtDate(Date.now())} · ${fmtTime(Date.now())}. Add a block for each skill you worked on.</p>
    ${blocksHtml}
    <button class="btn btn-block" data-act="add-block">➕ Add another skill</button>
    <button class="btn btn-primary btn-block btn-lg mt" data-act="save-session">${live ? 'Stop & save session' : 'Save session'}</button>
    <div style="height:8px"></div>
  `;

  bindNewSession();
}

function dRow(i, key, name, hint, b) {
  const on = b.d[key];
  return `<div class="drow ${on ? 'on' : ''}" data-drow="${i}-${key}">
    <div class="dhead" data-act="toggle-d" data-i="${i}" data-k="${key}">
      <span class="dbox">${on ? '✓' : ''}</span>
      <span class="dname">${name}</span>
      <span class="dhint">${hint}</span>
    </div>
    <div class="dnote">
      <textarea data-field="dnote" data-i="${i}" data-k="${key}" placeholder="Note on ${name.toLowerCase()}…">${esc(b.dNotes[key])}</textarea>
    </div>
  </div>`;
}

function syncInputsToDraft() {
  app.querySelectorAll('[data-field]').forEach((el) => {
    const i = +el.dataset.i;
    const b = draft.blocks[i];
    if (!b) return;
    const f = el.dataset.field;
    if (f === 'skillId') b.skillId = el.value;
    else if (f === 'reflection') b.reflection = el.value;
    else if (f === 'dnote') b.dNotes[el.dataset.k] = el.value;
  });
}

function bindNewSession() {
  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    if (act === 'back') { el.addEventListener('click', () => { draft = null; go('dashboard'); }); return; }

    if (act === 'toggle-reinf') {
      el.addEventListener('click', () => {
        const i = +el.dataset.i, r = el.dataset.r;
        const b = draft.blocks[i];
        const idx = b.reinforcers.indexOf(r);
        if (idx >= 0) b.reinforcers.splice(idx, 1); else b.reinforcers.push(r);
        syncInputsToDraft();
        renderNewSession();
      });
    } else if (act === 'custom-reinf') {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const i = +el.dataset.i;
          const val = el.value.trim();
          if (val) {
            const b = draft.blocks[i];
            if (!b.reinforcers.includes(val)) b.reinforcers.push(val);
            syncInputsToDraft();
            renderNewSession();
          }
        }
      });
    } else if (act === 'toggle-d') {
      el.addEventListener('click', () => {
        const i = +el.dataset.i, k = el.dataset.k;
        syncInputsToDraft();
        draft.blocks[i].d[k] = !draft.blocks[i].d[k];
        renderNewSession();
      });
    } else if (act === 'add-block') {
      el.addEventListener('click', () => { syncInputsToDraft(); draft.blocks.push(newBlock('')); renderNewSession(); });
    } else if (act === 'remove-block') {
      el.addEventListener('click', () => { syncInputsToDraft(); draft.blocks.splice(+el.dataset.i, 1); renderNewSession(); });
    } else if (act === 'save-session') {
      el.addEventListener('click', onSaveSession);
    }
  });

  // keep draft in sync as user types (so re-renders don't lose input)
  app.querySelectorAll('[data-field]').forEach((el) => {
    el.addEventListener('input', () => {
      const i = +el.dataset.i, b = draft.blocks[i];
      const f = el.dataset.field;
      if (f === 'skillId') b.skillId = el.value;
      else if (f === 'reflection') b.reflection = el.value;
      else if (f === 'dnote') b.dNotes[el.dataset.k] = el.value;
    });
  });
}

function onSaveSession() {
  syncInputsToDraft();
  const blocks = draft.blocks.filter((b) => b.skillId);
  if (!blocks.length) {
    alert('Please choose at least one skill for this session.');
    return;
  }
  const live = state.live;
  const now = Date.now();
  const startedAt = live ? live.startedAt : now;
  const durationMin = live ? Math.max(0, Math.round((now - startedAt) / MS_MIN)) : 0;
  const slotId = live ? live.slotId : (currentView.slotId || null);

  const session = {
    id: uid(),
    timestamp: startedAt,
    startedAt,
    endedAt: now,
    durationMin,
    slotId,
    entries: blocks.map((b) => ({
      skillId: b.skillId,
      reinforcers: b.reinforcers.slice(),
      reflection: b.reflection.trim(),
      d: { ...b.d },
      dNotes: {
        duration: b.d.duration ? b.dNotes.duration.trim() : '',
        distance: b.d.distance ? b.dNotes.distance.trim() : '',
        distraction: b.d.distraction ? b.dNotes.distraction.trim() : '',
      },
    })),
  };

  state.live = null;
  const { learnedCandidates, celebrations } = commitSession(session);
  draft = null;

  // Ask the "Has X been learned?" questions in sequence, then celebrate.
  askLearnedQueue(learnedCandidates.slice(), celebrations.slice());
}

function askLearnedQueue(candidateIds, celebrations) {
  if (candidateIds.length === 0) {
    playCelebrations(celebrations, () => go('dashboard'));
    return;
  }
  const id = candidateIds.shift();
  const skill = skillById(id);
  if (!skill || !(skill.status === 'introduced' || skill.status === 'in-process')) {
    return askLearnedQueue(candidateIds, celebrations);
  }
  showModal({
    title: `Has “${skill.title}” been learned?`,
    body: `You checked all three D’s (duration, distance, distraction) for this skill. Mark it as <strong>Learned</strong>? From here, ${MASTERY_TARGET} more 3-D sessions will make it Mastered.`,
    actions: [
      { label: 'Not yet', class: 'btn-ghost', onClick: () => { closeModal(); askLearnedQueue(candidateIds, celebrations); } },
      { label: 'Yes, learned! 🎓', class: 'btn-primary', onClick: () => {
          const ev = markLearned(id);
          closeModal();
          if (ev) celebrations.push(ev);
          askLearnedQueue(candidateIds, celebrations);
        } },
    ],
  });
}

/* --------------------------------------------------------------- LOG */

function renderLog() {
  const sessions = state.sessions.slice().sort((a, b) => b.timestamp - a.timestamp);

  if (!sessions.length) {
    app.innerHTML = `${topbar('Past sessions', true)}
      <div class="empty"><div class="e-emoji">📭</div>No sessions logged yet.<br>Start training ${DOG_NAME}!</div>
      <button class="btn btn-primary btn-block" data-act="go-newSession">📝 New training session</button>`;
    bindBackAnd({ 'go-newSession': () => go('newSession') });
    return;
  }

  let html = topbar('Past sessions', true);
  let lastDay = null;
  sessions.forEach((sess) => {
    const dk = dayKey(sess.timestamp);
    if (dk !== lastDay) {
      html += `<div class="log-day-label">${esc(fmtDate(sess.timestamp))}</div>`;
      lastDay = dk;
    }
    const entriesHtml = sess.entries.map((en) => {
      const skill = skillById(en.skillId);
      const name = skill ? skill.title : '(deleted skill)';
      const reinf = en.reinforcers.length ? en.reinforcers.join(', ') : '—';
      const dtags = ['duration', 'distance', 'distraction'].filter((k) => en.d[k])
        .map((k) => `<span class="dtag">${k.charAt(0).toUpperCase() + k.slice(1)}</span>`).join('');
      const dnotes = ['duration', 'distance', 'distraction']
        .filter((k) => en.d[k] && en.dNotes[k])
        .map((k) => `<div class="le-dnote"><strong>${k.charAt(0).toUpperCase() + k.slice(1)}:</strong> ${esc(en.dNotes[k])}</div>`).join('');
      return `<div class="le-skill">
        <div class="le-sname">${esc(name)}</div>
        <div class="le-reinf">Reinforcer: ${esc(reinf)}</div>
        ${en.reflection ? `<div class="le-refl">${esc(en.reflection)}</div>` : ''}
        ${dtags ? `<div class="le-ds">${dtags}</div>` : ''}
        ${dnotes}
      </div>`;
    }).join('');

    const durTxt = sess.durationMin > 0 ? ` · ⏱ ${fmtMinutes(sess.durationMin)}` : '';
    html += `<div class="log-entry">
      <div class="row-between">
        <div class="le-time">${esc(fmtTime(sess.timestamp))} · ${sess.entries.length} skill${sess.entries.length === 1 ? '' : 's'}${durTxt}</div>
        <button class="link-btn" style="color:var(--danger)" data-act="del-session" data-id="${sess.id}">Delete</button>
      </div>
      ${entriesHtml}
    </div>`;
  });

  app.innerHTML = html;
  bindBackAnd({
    'del-session': (el) => {
      if (confirm('Delete this session? This will not undo any skill status changes.')) {
        const delId = el.dataset.id;
        state.sessions = state.sessions.filter((s) => s.id !== delId);
        save();
        remote.sessionRemove(delId);
        renderLog();
      }
    },
  });
}

/* ------------------------------------------------------------- SKILLS */

let skillFilter = 'all';

function renderSkills() {
  const counts = {};
  STATUS.forEach((s) => counts[s] = 0);
  state.skills.forEach((s) => counts[s.status]++);

  const filters = [['all', 'All']].concat(STATUS.map((s) => [s, STATUS_LABEL[s]]));
  const filterHtml = filters.map(([key, label]) => {
    const n = key === 'all' ? state.skills.length : counts[key];
    return `<span class="chip ${skillFilter === key ? 'on' : ''}" data-act="filter" data-f="${key}">${label}<span class="count">${n}</span></span>`;
  }).join('');

  let listHtml = '';
  const visibleStatuses = skillFilter === 'all' ? STATUS : [skillFilter];
  // show in status order, and within a status by priority
  visibleStatuses.forEach((st) => {
    const group = state.skills.filter((s) => s.status === st).sort((a, b) => a.priority - b.priority);
    if (!group.length) return;
    if (skillFilter === 'all') listHtml += `<div class="section-label">${STATUS_LABEL[st]} · ${group.length}</div>`;
    group.forEach((s) => { listHtml += skillCard(s); });
  });

  if (!listHtml) listHtml = `<div class="empty"><div class="e-emoji">🐕</div>No skills in this category.</div>`;

  app.innerHTML = `
    ${topbar('Skills', true)}
    <div class="filter-row">${filterHtml}</div>
    ${listHtml}
    <button class="btn btn-primary btn-block btn-lg mt" data-act="go-newSkill">➕ Add a skill</button>
    <div style="height:10px"></div>
  `;

  bindSkills();
}

function skillCard(s) {
  let progressHtml = '';
  if (s.status === 'introduced') {
    const pct = Math.min(100, (s.trainCount / INPROCESS_AT) * 100);
    progressHtml = `<div class="progress"><span style="width:${pct}%"></span></div>
      <div class="small muted" style="margin-top:4px">${s.trainCount}/${INPROCESS_AT} sessions → In process</div>`;
  } else if (s.status === 'in-process') {
    progressHtml = `<div class="small muted" style="margin-top:6px">Check all 3 D’s in a session to advance to Learned</div>`;
  } else if (s.status === 'learned') {
    const pct = Math.min(100, (s.masteryCount / MASTERY_TARGET) * 100);
    progressHtml = `<div class="progress"><span style="width:${pct}%"></span></div>
      <div class="small muted" style="margin-top:4px">${s.masteryCount}/${MASTERY_TARGET} full 3-D sessions → Mastered</div>`;
  } else if (s.status === 'mastered') {
    progressHtml = `<div class="small muted" style="margin-top:6px">⭐ Mastered — keep practicing occasionally</div>`;
  }

  return `<div class="skill-item">
    <span class="s-dot" style="background:${STATUS_COLOR[s.status]}"></span>
    <div class="s-main">
      <div class="row-between">
        <div class="s-title">${esc(s.title)}</div>
        <span class="badge-status" style="background:${STATUS_COLOR[s.status]};color:${STATUS_TEXT[s.status]}">${STATUS_LABEL[s.status]}</span>
      </div>
      ${s.description ? `<div class="s-desc">${esc(s.description)}</div>` : ''}
      <div class="s-stats">
        <span class="pill count-pill">🔁 ${s.trainCount}× trained</span>
        ${s.status === 'learned' || s.status === 'mastered' ? `<span class="pill count-pill">🎯 ${s.masteryCount} 3-D</span>` : ''}
      </div>
      ${progressHtml}
      ${s.plan ? `<details style="margin-top:8px"><summary class="small" style="color:var(--green);cursor:pointer">Training plan</summary><div class="small" style="margin-top:6px;color:var(--ink-soft);white-space:pre-wrap">${esc(s.plan)}</div></details>` : ''}
      <div style="margin-top:10px;display:flex;gap:8px">
        <button class="btn btn-sm" data-act="train-skill" data-id="${s.id}">Train</button>
        <button class="btn btn-sm btn-ghost" data-act="edit-skill" data-id="${s.id}">Edit</button>
      </div>
    </div>
  </div>`;
}

function bindSkills() {
  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go('dashboard');
      else if (act === 'filter') { skillFilter = el.dataset.f; renderSkills(); }
      else if (act === 'go-newSkill') go('skillForm', { skillId: null });
      else if (act === 'edit-skill') go('skillForm', { skillId: el.dataset.id });
      else if (act === 'train-skill') go('newSession', { preselect: el.dataset.id });
    });
  });
}

/* --------------------------------------------------------- SKILL FORM */

function renderSkillForm(skillId) {
  const editing = !!skillId;
  const s = editing ? skillById(skillId) : null;
  if (editing && !s) { go('skills'); return; }

  app.innerHTML = `
    ${topbar(editing ? 'Edit skill' : 'New skill', true)}
    <div class="card">
      <label class="field">
        <span class="lab">Title</span>
        <input type="text" id="f-title" placeholder="e.g. Roll over" value="${editing ? esc(s.title) : ''}" />
      </label>
      <label class="field">
        <span class="lab">Description</span>
        <textarea id="f-desc" placeholder="What does success look like?">${editing ? esc(s.description) : ''}</textarea>
      </label>
      <label class="field">
        <span class="lab">Training plan</span>
        <textarea id="f-plan" placeholder="How do you intend to teach it? Steps, lures, shaping…" style="min-height:110px">${editing ? esc(s.plan) : ''}</textarea>
      </label>
      ${editing ? `
      <label class="field">
        <span class="lab">Status</span>
        <select id="f-status">
          ${STATUS.map((st) => `<option value="${st}" ${s.status === st ? 'selected' : ''}>${STATUS_LABEL[st]}</option>`).join('')}
        </select>
        <div class="hintline">Status usually updates automatically as you train, but you can override it here.</div>
      </label>
      <label class="field">
        <span class="lab">Priority (lower = suggested more)</span>
        <input type="text" id="f-priority" inputmode="numeric" value="${esc(s.priority)}" />
      </label>` : `
      <label class="field">
        <span class="lab">Priority (lower = suggested more)</span>
        <input type="text" id="f-priority" inputmode="numeric" value="${state.skills.length}" />
        <div class="hintline">Top-priority skills that aren’t mastered are suggested most often.</div>
      </label>`}
    </div>

    <button class="btn btn-primary btn-block btn-lg" data-act="save-skill">${editing ? 'Save changes' : 'Add skill'}</button>
    ${editing ? `<button class="btn btn-danger btn-block mt" data-act="delete-skill">Delete skill</button>` : ''}
    <div style="height:10px"></div>
  `;

  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go(editing ? 'skills' : 'dashboard');
      else if (act === 'save-skill') saveSkillForm(skillId);
      else if (act === 'delete-skill') {
        if (confirm(`Delete “${s.title}”? Past session entries for it will show as “(deleted skill)”.`)) {
          state.skills = state.skills.filter((x) => x.id !== skillId);
          save();
          remote.skillRemove(skillId);
          go('skills');
        }
      }
    });
  });
}

function saveSkillForm(skillId) {
  const title = $('#f-title').value.trim();
  if (!title) { alert('Please give the skill a title.'); return; }
  const desc = $('#f-desc').value.trim();
  const plan = $('#f-plan').value.trim();
  let priority = parseInt($('#f-priority').value, 10);
  if (isNaN(priority)) priority = state.skills.length;

  if (skillId) {
    const s = skillById(skillId);
    s.title = title; s.description = desc; s.plan = plan; s.priority = priority;
    const newStatus = $('#f-status').value;
    s.status = newStatus;
    save();
    remote.skill(s);
    go('skills');
  } else {
    const s = {
      id: uid(), title, description: desc, plan,
      status: 'not-started', priority,
      trainCount: 0, masteryCount: 0, createdAt: Date.now(),
    };
    state.skills.push(s);
    save();
    remote.skill(s);
    go('skills');
  }
}

/* --------------------------------------------------------- WEEKLY PLAN */

// Relative label for a week vs. the current one ("This week", "Next week", …).
function weekRelLabel(wk) {
  const n = Math.round((weekKeyToTs(wk) - weekKeyToTs(currentWeekKey())) / (7 * MS_DAY));
  if (n === 0) return 'This week';
  if (n === 1) return 'Next week';
  if (n === -1) return 'Last week';
  return n > 0 ? `In ${n} weeks` : `${-n} weeks ago`;
}

// Current week + every week from now forward that has a plan, chronological.
function upcomingPlanKeys() {
  const cur = currentWeekKey();
  const keys = new Set(Object.keys(state.plans).filter((k) => k >= cur));
  keys.add(cur);
  return [...keys].sort();
}

function planHasContent(p) {
  return !!(p && (p.committedAt || p.timeBudgetMin || (p.skillIds && p.skillIds.length) || (p.slots && p.slots.length)));
}

// Jump-list of other current/upcoming weeks (excludes the one being viewed).
function otherWeeksHtml(viewedKey) {
  const rows = upcomingPlanKeys().filter((k) => k !== viewedKey).map((k) => {
    const p = state.plans[k];
    const set = p && p.committedAt;
    const nSlots = p ? (p.slots || []).length : 0;
    const meta = p ? `${set ? '✓ Set' : 'Draft'} · ${nSlots} slot${nSlots === 1 ? '' : 's'}` : 'No plan yet';
    return `<button class="week-row" data-act="goto-week" data-wk="${k}">
      <div class="wr-main"><span class="wr-label">${esc(weekLabel(weekKeyToTs(k)))}</span><span class="wr-rel">${weekRelLabel(k)}</span></div>
      <span class="wr-meta">${meta}</span>
      <span class="wr-arrow">›</span>
    </button>`;
  }).join('');
  const nextKey = addWeeks(currentWeekKey(), 1);
  return `<div class="card">
    <h2 class="small">Other weeks</h2>
    <p class="muted small" style="margin:4px 0 10px">Plan ahead or jump to another week — edit any of them anytime.</p>
    <div class="week-list">${rows}</div>
    <button class="btn btn-block mt" data-act="goto-week" data-wk="${nextKey}">➕ Plan next week</button>
  </div>`;
}

function renderPlan() {
  const wk = currentView.weekKey || currentWeekKey();
  const anchorTs = weekKeyToTs(wk);
  const offset = Math.round((anchorTs - weekKeyToTs(currentWeekKey())) / (7 * MS_DAY));
  const plan = getPlan(wk)
    || { weekKey: wk, createdAt: Date.now(), committedAt: null, skillIds: [], timeBudgetMin: 0, slots: [] };
  const committed = !!plan.committedAt;
  const { start, end } = weekBounds(anchorTs);
  const mins = minutesBetween(start, end);

  const skillsSorted = state.skills.slice().sort((a, b) => a.priority - b.priority);
  const chips = skillsSorted.map((s) =>
    `<span class="chip ${plan.skillIds.includes(s.id) ? 'on' : ''}" data-act="toggle-focus" data-id="${s.id}">${esc(s.title)}</span>`
  ).join('');

  const slots = plan.slots.slice().sort((a, b) => a.start - b.start);
  const slotsHtml = slots.length ? slots.map(slotCardHtml).join('')
    : `<p class="muted small" style="margin:8px 0 0">No training times scheduled yet. Add when you plan to train specific skills — you’ll be reminded at those times.</p>`;

  const statusLine = offset > 0
    ? `Planning ahead for ${weekLabel(anchorTs)}.`
    : `${fmtMinutes(mins)} trained so far this week${plan.timeBudgetMin ? ` of ${fmtMinutes(plan.timeBudgetMin)} planned` : ''}.`;

  app.innerHTML = `
    ${topbar('Weekly plan', true)}
    <div class="card week-switch-card">
      <div class="week-switch">
        <button class="wk-nav" data-act="week-prev" ${offset <= 0 ? 'disabled' : ''} aria-label="Previous week">‹</button>
        <div class="wk-center">
          <div class="wk-rel">${weekRelLabel(wk)}${committed ? ' · <span class="wk-set">✓ Set</span>' : ''}</div>
          <div class="wk-range">${weekLabel(anchorTs)}</div>
        </div>
        <button class="wk-nav" data-act="week-next" aria-label="Next week">›</button>
      </div>
      <p class="muted small" style="margin:10px 0 0;text-align:center">${statusLine}</p>
    </div>

    <div class="card">
      <h2 class="small">Focus skills</h2>
      <p class="muted small" style="margin:4px 0 10px">What do you want to prioritize with ${DOG_NAME} this week?</p>
      <div class="chips">${chips || '<span class="muted small">Add some skills first.</span>'}</div>
    </div>

    <div class="card">
      <h2 class="small">Time budget</h2>
      <p class="muted small" style="margin:4px 0 10px">Roughly how many minutes can you put in this week?</p>
      <div class="budget-row">
        <input type="number" id="budgetField" inputmode="numeric" min="0" step="5" value="${plan.timeBudgetMin || ''}" placeholder="e.g. 60" />
        <span class="muted small">min / week</span>
      </div>
    </div>

    <div class="card">
      <div class="row-between"><h2 class="small">Training times</h2><button class="link-btn" data-act="add-slot">➕ Add slot</button></div>
      ${slotsHtml}
    </div>

    <button class="btn btn-primary btn-block btn-lg" data-act="commit-plan">${committed ? 'Update plan' : 'Mark plan as set'}</button>

    ${otherWeeksHtml(wk)}
    <div style="height:10px"></div>
  `;

  bindPlan(plan);
}

function slotCardHtml(sl) {
  const names = sl.skillIds.map((id) => { const s = skillById(id); return s ? s.title : ''; }).filter(Boolean).join(', ') || 'Any skill';
  const done = sl.status === 'done';
  const d = new Date(sl.start);
  return `<div class="slot-card ${done ? 'done' : ''}">
    <div class="slot-when-lg">${DAY_SHORT[d.getDay()]}<br>${esc(fmtTime(sl.start))}</div>
    <div class="slot-body">
      <div class="slot-skill">${esc(names)}</div>
      <div class="slot-meta">${sl.plannedMin ? fmtMinutes(sl.plannedMin) : '—'}${done ? ' · ✓ done' : ''}</div>
    </div>
    <div class="slot-actions">
      <button class="btn btn-sm" data-act="ics-slot" data-id="${sl.id}" aria-label="Add to calendar">📅</button>
      <button class="btn btn-sm btn-ghost" data-act="edit-slot" data-id="${sl.id}">Edit</button>
    </div>
  </div>`;
}

function readBudget(plan) {
  const el = document.getElementById('budgetField');
  if (el) { const v = parseInt(el.value, 10); plan.timeBudgetMin = isNaN(v) ? 0 : Math.max(0, v); }
}

function bindPlan(plan) {
  // Persist the draft only if it holds real content (or already existed), so
  // merely browsing weeks never leaves a trail of empty plans.
  const commitDraft = () => {
    readBudget(plan);
    if (planHasContent(plan) || getPlan(plan.weekKey)) savePlan(plan);
  };
  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') { commitDraft(); go('dashboard'); }
      else if (act === 'week-prev') { commitDraft(); go('plan', { weekKey: addWeeks(plan.weekKey, -1) }); }
      else if (act === 'week-next') { commitDraft(); go('plan', { weekKey: addWeeks(plan.weekKey, 1) }); }
      else if (act === 'goto-week') { commitDraft(); go('plan', { weekKey: el.dataset.wk }); }
      else if (act === 'toggle-focus') {
        const id = el.dataset.id;
        const i = plan.skillIds.indexOf(id);
        if (i >= 0) plan.skillIds.splice(i, 1); else plan.skillIds.push(id);
        readBudget(plan); savePlan(plan); renderPlan();
      } else if (act === 'add-slot') { commitDraft(); go('slotForm', { slotId: null, weekKey: plan.weekKey }); }
      else if (act === 'edit-slot') { commitDraft(); go('slotForm', { slotId: el.dataset.id, weekKey: plan.weekKey }); }
      else if (act === 'ics-slot') { const h = slotById(el.dataset.id); if (h) downloadIcs([h.slot]); }
      else if (act === 'commit-plan') {
        readBudget(plan);
        plan.committedAt = Date.now();
        savePlan(plan);
        toast(`Plan set for ${weekLabel(weekKeyToTs(plan.weekKey))} ✓`);
        go('dashboard');
      }
    });
  });
  const budget = document.getElementById('budgetField');
  if (budget) budget.addEventListener('change', () => { readBudget(plan); if (planHasContent(plan) || getPlan(plan.weekKey)) savePlan(plan); });
}

/* --------------------------------------------------------- SLOT FORM */

// A sensible default slot time that lands inside the week being planned:
// this week → an hour from now; a future week → that week's Sunday at 6pm.
function defaultSlotStart(wk) {
  const now = Date.now();
  const { start, end } = weekBounds(weekKeyToTs(wk || currentWeekKey()));
  if (now >= start && now < end) {
    const d = new Date(); d.setHours(d.getHours() + 1, 0, 0, 0); return d.getTime();
  }
  const d = new Date(start); d.setHours(18, 0, 0, 0); return d.getTime();
}

function renderSlotForm(view) {
  const wk = view.weekKey || currentWeekKey();
  const plan = ensurePlan(wk);
  const editing = !!view.slotId;
  const slot = editing ? plan.slots.find((s) => s.id === view.slotId) : null;
  if (editing && !slot) { go('plan', { weekKey: wk }); return; }

  const defStart = slot ? slot.start : defaultSlotStart(wk);
  const chosen = slot ? slot.skillIds.slice() : plan.skillIds.slice();
  const sel = new Set(chosen);
  const skillsSorted = state.skills.slice().sort((a, b) => a.priority - b.priority);
  const chips = skillsSorted.map((s) =>
    `<span class="chip ${sel.has(s.id) ? 'on' : ''}" data-act="slot-skill" data-id="${s.id}">${esc(s.title)}</span>`
  ).join('');

  app.innerHTML = `
    ${topbar(editing ? 'Edit slot' : 'Add training slot', true)}
    <div class="card">
      <label class="field"><span class="lab">When</span>
        <input type="datetime-local" id="slotWhen" value="${toLocalInput(defStart)}" />
      </label>
      <label class="field"><span class="lab">Planned length (minutes)</span>
        <input type="number" id="slotMin" inputmode="numeric" min="0" step="5" value="${slot ? slot.plannedMin : 10}" />
      </label>
      <label class="field"><span class="lab">Skills to train</span></label>
      <div class="chips" id="slotSkills">${chips || '<span class="muted small">Add some skills first.</span>'}</div>
      <p class="hintline">You’ll get a reminder at this time (once reminders are turned on) until you start the session.</p>
    </div>
    <button class="btn btn-primary btn-block btn-lg" data-act="save-slot">${editing ? 'Save slot' : 'Add slot'}</button>
    ${editing ? `<button class="btn btn-danger btn-block mt" data-act="delete-slot">Delete slot</button>` : ''}
    <div style="height:10px"></div>
  `;

  app.querySelectorAll('[data-act=slot-skill]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.id;
      if (sel.has(id)) { sel.delete(id); el.classList.remove('on'); }
      else { sel.add(id); el.classList.add('on'); }
    });
  });

  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    if (act === 'back') el.addEventListener('click', () => go('plan', { weekKey: wk }));
    else if (act === 'save-slot') el.addEventListener('click', () => {
      const start = fromLocalInput(document.getElementById('slotWhen').value);
      if (!start) { alert('Please pick a date and time.'); return; }
      if (weekKey(start) !== wk && !confirm(`That time is in ${weekLabel(start)}, not ${weekLabel(weekKeyToTs(wk))}. Add it there anyway?`)) return;
      let mins = parseInt(document.getElementById('slotMin').value, 10);
      if (isNaN(mins) || mins < 0) mins = 0;
      const skillIds = [...sel];
      if (slot) {
        slot.start = start; slot.plannedMin = mins; slot.skillIds = skillIds;
      } else {
        plan.slots.push({ id: uid(), skillIds, start, plannedMin: mins, status: 'scheduled', startedSessionId: null });
      }
      savePlan(plan);
      go('plan', { weekKey: wk });
    });
    else if (act === 'delete-slot') el.addEventListener('click', () => {
      if (confirm('Delete this training slot?')) {
        plan.slots = plan.slots.filter((s) => s.id !== slot.id);
        savePlan(plan);
        go('plan', { weekKey: wk });
      }
    });
  });
}

/* --------------------------------------------------------- CALENDAR (.ics) */

function icsEscape(s) { return String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'); }
function icsStamp(ms) {
  const d = new Date(ms); const p = (n) => String(n).padStart(2, '0');
  // Floating local time (no Z) so it lands at the wall-clock time on the device.
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
}

function downloadIcs(slots) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Winston Training//EN', 'CALSCALE:GREGORIAN'];
  slots.forEach((sl) => {
    const names = sl.skillIds.map((id) => { const s = skillById(id); return s ? s.title : ''; }).filter(Boolean).join(', ') || 'Training';
    const end = sl.start + (sl.plannedMin || 10) * MS_MIN;
    lines.push('BEGIN:VEVENT',
      `UID:${sl.id}@winston-training`,
      `DTSTAMP:${icsStamp(Date.now())}`,
      `DTSTART:${icsStamp(sl.start)}`,
      `DTEND:${icsStamp(end)}`,
      `SUMMARY:${icsEscape('Train ' + DOG_NAME + ': ' + names)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape('Time to train ' + DOG_NAME)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  try {
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = slots.length === 1 ? 'winston-training-slot.ics' : 'winston-training-week.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    alert('Could not create calendar file: ' + e.message);
  }
}

/* --------------------------------------------------------- REMINDERS */

function notifPerm() {
  if (typeof Notification === 'undefined') return { txt: 'Not supported on this browser', cls: 'muted', can: false };
  const p = Notification.permission;
  if (p === 'granted') return { txt: 'Allowed ✓', cls: 'sync-on', can: false };
  if (p === 'denied') return { txt: 'Blocked — turn on in device settings', cls: 'sync-err', can: false };
  return { txt: 'Not yet enabled', cls: 'muted', can: true };
}

function renderNotify() {
  const n = state.notify;
  const perm = notifPerm();
  const connected = SYNC.connected;
  const supported = pushSupported();
  const dayOpts = DAY_NAMES.map((d, i) => `<option value="${i}" ${n.planDay === i ? 'selected' : ''}>${d}</option>`).join('');

  app.innerHTML = `
    ${topbar('Reminders', true)}

    <div class="card">
      <div class="row-between"><h2>Notifications</h2>
        <label class="switch"><input type="checkbox" id="notifEnabled" ${n.enabled ? 'checked' : ''}><span class="slider"></span></label>
      </div>
      <p class="muted small" style="margin:6px 0 10px">Get nudged to make your weekly plan and to train at the times you scheduled — even when the app is closed.</p>
      <div class="row-between">
        <span class="small">Permission</span><span class="pill ${perm.cls}">${perm.txt}</span>
      </div>
      ${perm.can ? `<button class="btn btn-sm mt" data-act="request-perm">Enable notifications on this device</button>` : ''}
      ${!supported ? `<p class="hintline" style="margin-top:10px">On iPhone: tap Share → <strong>Add to Home Screen</strong>, open the app from there, then enable notifications. Push doesn’t work in a normal browser tab on iOS.</p>` : ''}
      ${n.enabled && !connected ? `<div style="margin-top:10px;padding:11px;border:1px solid var(--line);border-radius:12px;background:var(--amber-soft)">
        <p class="small" style="margin:0 0 8px"><strong>Reminders need a family code.</strong> The reminder server reads your plan from your shared log, so turn on sync with a family code — a private one is fine; nothing is shared with anyone else.</p>
        <button class="btn btn-sm" data-act="go-sync-setup">Set up a family code</button>
      </div>` : ''}
      ${n.enabled && connected && perm.cls === 'sync-on' ? `<p class="hintline" style="margin-top:10px">✓ Reminders active on this device — they’ll arrive even when the app is closed.</p>` : ''}
    </div>

    <div class="card">
      <h2 class="small">Weekly planning reminder</h2>
      <p class="muted small" style="margin:4px 0 10px">When should we remind you to set ${DOG_NAME}’s plan for the week?</p>
      <div class="field-row">
        <label class="field half"><span class="lab">Day</span>
          <select id="planDay">${dayOpts}</select>
        </label>
        <label class="field half"><span class="lab">Time</span>
          <input type="time" id="planTime" value="${esc(n.planTime)}" />
        </label>
      </div>
      <label class="field"><span class="lab">Re-nag every (hours) until the plan is set</span>
        <input type="number" id="planRenag" inputmode="numeric" min="1" step="1" value="${n.planRenagHours}" />
      </label>
    </div>

    <div class="card">
      <h2 class="small">Training-time reminder</h2>
      <p class="muted small" style="margin:4px 0 10px">At each scheduled slot, how often should we nudge until you start the session?</p>
      <label class="field"><span class="lab">Re-nag every (minutes)</span>
        <input type="number" id="slotRenag" inputmode="numeric" min="1" step="1" value="${n.slotRenagMin}" />
      </label>
    </div>
    <div style="height:10px"></div>
  `;

  bindNotify();
}

function bindNotify() {
  const n = state.notify;

  const enabled = document.getElementById('notifEnabled');
  if (enabled) enabled.addEventListener('change', () => {
    n.enabled = enabled.checked;
    save();
    if (n.enabled) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        subscribePush().then(() => { toast('Reminders on ✓'); renderNotify(); })
          .catch(() => renderNotify());
      } else {
        renderNotify(); // surfaces the permission button / family-code prompt
      }
    } else {
      unsubscribePush();
      renderNotify();
    }
  });

  const bindVal = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('change', () => { fn(el.value); save(); refreshSubscription(); }); };
  bindVal('planDay', (v) => { n.planDay = parseInt(v, 10) || 0; });
  bindVal('planTime', (v) => { if (v) n.planTime = v; });
  bindVal('planRenag', (v) => { const x = parseInt(v, 10); n.planRenagHours = isNaN(x) ? 2 : Math.max(1, x); });
  bindVal('slotRenag', (v) => { const x = parseInt(v, 10); n.slotRenagMin = isNaN(x) ? 5 : Math.max(1, x); });

  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go('dashboard');
      else if (act === 'request-perm') requestNotifPerm();
      else if (act === 'go-sync-setup') go('sync');
    });
  });
}

function requestNotifPerm() {
  if (typeof Notification === 'undefined') { alert('This browser doesn’t support notifications. On iPhone, add the app to your Home Screen (Share → Add to Home Screen) and open it from there first.'); return; }
  Notification.requestPermission().then((p) => {
    state.notify.permission = p;
    if (p === 'granted') {
      state.notify.enabled = true;
      save();
      subscribePush()
        .then(() => { toast('Notifications enabled ✓'); renderNotify(); })
        .catch((e) => { if (e.message === 'no-room') toast('Now set a family code'); renderNotify(); });
    } else {
      if (p === 'denied') toast('Notifications blocked');
      save();
      renderNotify();
    }
  }).catch(() => {});
}

// After connecting a room, resume push if reminders were already on + granted.
function maybeAutoSubscribe() {
  if (state.notify && state.notify.enabled && pushSupported()
      && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    subscribePush().catch(() => {});
  }
}

/* ---- toast ---- */
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._to);
  t._to = setTimeout(() => t.classList.remove('show'), 1900);
}

/* ------------------------------------------------------------- SYNC VIEW */

function renderSync() {
  let syncCard;

  if (!SYNC.enabled) {
    syncCard = `
      <div class="card">
        <h2>Sync isn’t set up yet</h2>
        <p class="muted small" style="margin-top:6px">Right now this device keeps its own private log. To let several
        phones share one training log in real time, connect a free Firebase database (about a 5-minute one-time setup).</p>
        <ol class="small" style="color:var(--ink-soft);padding-left:18px;line-height:1.6">
          <li>Open the file <strong>firebase-config.js</strong> — it has step-by-step instructions at the top.</li>
          <li>Create a free project at <strong>console.firebase.google.com</strong>, enable <strong>Realtime Database</strong> and <strong>Anonymous</strong> sign-in.</li>
          <li>Paste your project’s config values into that file, then re-upload to GitHub.</li>
        </ol>
        <p class="muted small">The app keeps working perfectly without this — syncing is entirely optional.</p>
      </div>`;
  } else {
    const connected = SYNC.connected;
    const statusPill = connected
      ? `<span class="pill" style="background:var(--s-learned);color:#fff">☁︎ Connected</span>`
      : (SYNC.status === 'connecting'
          ? `<span class="pill">◍ Connecting…</span>`
          : (SYNC.status === 'error'
              ? `<span class="pill" style="background:var(--danger);color:#fff">⚠︎ Error</span>`
              : `<span class="pill">○ Not connected</span>`));

    syncCard = `
      <div class="card">
        <div class="row-between"><h2>Shared training log</h2>${statusPill}</div>
        ${SYNC.statusMsg ? `<p class="small" style="color:var(--danger);margin-top:8px">${esc(SYNC.statusMsg)}</p>` : ''}
        ${connected ? `
          <p class="muted small" style="margin-top:8px">This device is syncing live. Anyone who enters the same code below
          contributes to the same log.</p>
          <label class="field"><span class="lab">Your family code — share this</span>
            <input type="text" id="roomField" value="${esc(SYNC.room)}" readonly onclick="this.select()" />
          </label>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn btn-sm" data-act="copy-code">📋 Copy code</button>
            <button class="btn btn-sm btn-danger" data-act="disconnect">Disconnect this device</button>
          </div>
        ` : `
          <p class="muted small" style="margin-top:8px">Enter a code you were given to join an existing shared log, or generate
          a new one to start sharing. Everyone using the same code sees the same skills and sessions.</p>
          <label class="field"><span class="lab">Family code</span>
            <input type="text" id="roomField" value="${esc(SYNC.room)}" placeholder="e.g. winston-a1b2-c3d4-e5f6" autocapitalize="off" autocorrect="off" spellcheck="false" />
          </label>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="btn btn-primary btn-sm" data-act="connect">Connect</button>
            <button class="btn btn-sm" data-act="generate">✨ Generate new code</button>
          </div>
          <p class="hintline">Joining a code that already has data will replace this device’s current log with the shared one.
          Starting a brand-new code uploads your current log to share it.</p>
        `}
      </div>

      <div class="card">
        <h2 class="small">How it works</h2>
        <p class="muted small" style="margin-top:6px">Your data lives in a private space identified by your code — treat the
        code like a password and only share it with people you want contributing. Everything also stays cached on each device,
        so the app keeps working offline and catches up when you’re back online.</p>
      </div>`;
  }

  const backupCard = `
    <div class="card">
      <h2 class="small">Backup &amp; restore</h2>
      <p class="muted small" style="margin-top:6px">Save all skills and sessions to a file, or restore from one. Works with or
      without sync — handy before switching phones, or as a safety net.</p>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="btn btn-sm" data-act="export">⬇︎ Export backup</button>
        <button class="btn btn-sm" data-act="import">⬆︎ Import backup</button>
      </div>
      <input type="file" id="importFile" accept="application/json,.json" style="display:none" />
      <p class="hintline">Importing replaces all data on this device${SYNC.connected ? ' and pushes it to the shared log' : ''}.</p>
    </div>`;

  app.innerHTML = `${topbar('Sync & backup', true)}${syncCard}${backupCard}`;

  bindBackAnd({
    connect: () => {
      const v = ($('#roomField').value || '').trim();
      if (!v) { alert('Enter or generate a code first.'); return; }
      connectRoom(v);
    },
    generate: () => { $('#roomField').value = genRoomCode(); },
    disconnect: () => { if (confirm('Stop syncing on this device? Your log stays here locally.')) disconnectRoom(); },
    'copy-code': () => {
      const f = $('#roomField');
      f.select();
      navigator.clipboard && navigator.clipboard.writeText(f.value).catch(() => {});
    },
    export: () => exportBackup(),
    import: () => { const el = $('#importFile'); if (el) el.click(); },
  });

  const fileEl = document.getElementById('importFile');
  if (fileEl) fileEl.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importBackup(f);
    e.target.value = ''; // allow re-importing the same file later
  });
}

function exportBackup() {
  try {
    const payload = JSON.stringify({ app: 'winston-training', exportedAt: new Date().toISOString(), data: state }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `winston-training-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    alert('Could not export: ' + e.message);
  }
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(reader.result);
    } catch (e) {
      alert('That file isn’t a valid backup (couldn’t read JSON).');
      return;
    }
    // accept either the wrapped {app,data} form or a raw state object
    const incoming = (parsed && parsed.data && Array.isArray(parsed.data.skills)) ? parsed.data
      : (parsed && Array.isArray(parsed.skills)) ? parsed : null;
    if (!incoming) {
      alert('That doesn’t look like a Winston Training backup.');
      return;
    }
    const nSkills = incoming.skills.length;
    const nSessions = (incoming.sessions || []).length;
    const warn = SYNC.connected
      ? `Restore this backup? It will replace all data on this device AND overwrite the shared log for everyone (${nSkills} skills, ${nSessions} sessions).`
      : `Restore this backup? It will replace all data on this device (${nSkills} skills, ${nSessions} sessions). This can’t be undone.`;
    if (!confirm(warn)) return;

    state = incoming;
    state.skills = incoming.skills || [];
    state.sessions = incoming.sessions || [];
    if (typeof state.suggestSeed !== 'number') state.suggestSeed = 0;
    save();
    if (SYNC.connected) uploadLocalToRoom();
    go('dashboard');
    setTimeout(() => alert(`Restored ${nSkills} skills and ${nSessions} sessions.`), 60);
  };
  reader.onerror = () => alert('Could not read that file.');
  reader.readAsText(file);
}

/* --------------------------------------------------------------- MODAL */

function showModal({ title, body, actions }) {
  closeModal();
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.id = 'modalBack';
  back.innerHTML = `<div class="modal">
    <h3>${title}</h3>
    <p>${body}</p>
    <div class="modal-actions"></div>
  </div>`;
  document.body.appendChild(back);
  const actWrap = back.querySelector('.modal-actions');
  actions.forEach((a) => {
    const b = document.createElement('button');
    b.className = `btn ${a.class || ''}`;
    b.innerHTML = a.label;
    b.addEventListener('click', a.onClick);
    actWrap.appendChild(b);
  });
}
function closeModal() {
  const m = document.getElementById('modalBack');
  if (m) m.remove();
}

/* ---------------------------------------------------- CELEBRATIONS */

const CELEBRATE_COPY = {
  'introduced': ['Introduced! 👋', 'has been introduced. Great first rep!'],
  'in-process': ['Now in process! 🔄', 'reached 3 sessions and is officially in process.'],
  'learned': ['Learned! 🎓', 'is learned! Now stack up the 3 D’s toward mastery.'],
  'mastered': ['Mastered! ⭐', `hit ${MASTERY_TARGET} full 3-D sessions. A true pro!`],
};

function playCelebrations(queue, done) {
  if (!queue || queue.length === 0) { if (done) done(); return; }
  const ev = queue.shift();
  const [title, tail] = CELEBRATE_COPY[ev.to] || ['Level up!', 'advanced.'];
  const el = document.getElementById('celebrate');
  document.getElementById('celebrateTitle').textContent = title;
  document.getElementById('celebrateSub').innerHTML = `<strong>${esc(ev.skill.title)}</strong> ${esc(tail)}`;
  el.classList.remove('hidden');
  runConfetti();
  const closeBtn = document.getElementById('celebrateClose');
  const handler = () => {
    closeBtn.removeEventListener('click', handler);
    el.classList.add('hidden');
    stopConfetti();
    // brief gap then next celebration
    setTimeout(() => playCelebrations(queue, done), 180);
  };
  closeBtn.addEventListener('click', handler);
}

let confettiRAF = null;
function runConfetti() {
  const canvas = document.getElementById('confetti');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.width = window.innerWidth * dpr;
  const H = canvas.height = window.innerHeight * dpr;
  const colors = ['#513724', '#8E6548', '#B97D4F', '#DA9E6A', '#EDB98D', '#FFF4E0'];
  const pieces = [];
  const N = 130;
  for (let i = 0; i < N; i++) {
    pieces.push({
      x: Math.random() * W,
      y: Math.random() * -H * 0.4,
      w: (6 + Math.random() * 8) * dpr,
      h: (8 + Math.random() * 10) * dpr,
      vx: (Math.random() - 0.5) * 3 * dpr,
      vy: (2 + Math.random() * 4) * dpr,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      color: colors[(Math.random() * colors.length) | 0],
    });
  }
  let frames = 0;
  function frame() {
    ctx.clearRect(0, 0, W, H);
    pieces.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.04 * dpr; p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    frames++;
    confettiRAF = requestAnimationFrame(frame);
  }
  frame();
}
function stopConfetti() {
  if (confettiRAF) cancelAnimationFrame(confettiRAF);
  confettiRAF = null;
  const canvas = document.getElementById('confetti');
  if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
}

/* ------------------------------------------------------- shared binders */

function bindBackAnd(map) {
  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') { go('dashboard'); return; }
      if (map[act]) map[act](el);
    });
  });
}

/* --------------------------------------------------------------- boot */

(function boot() {
  try {
    const p = new URLSearchParams(location.search);
    if (p.get('plan')) currentView = { name: 'plan' };
    else if (p.get('slot')) currentView = { name: 'dashboard' }; // the due slot surfaces on the dashboard
    if (p.get('plan') || p.get('slot')) history.replaceState({}, '', location.pathname);
  } catch (e) { /* ignore */ }
  render();
  initSync();
})();
