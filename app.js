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

/* Daily-care data: potty events + duration timers (crate/park) */
// Colors chosen to read intuitively: pee = yellow, poop = brown; indoor
// accidents shift to warm alert tones (orange / red).
const POTTY_COLOR = {
  'pee-out': '#E6B82E',   // yellow
  'poop-out': '#7A4B27',  // brown
  'pee-in': '#E87B33',    // orange (accident)
  'poop-in': '#C0392B',   // red (accident)
};
const POTTY_LABEL = {
  'pee-out': 'Pee',
  'poop-out': 'Poop',
  'pee-in': 'Pee (inside)',
  'poop-in': 'Poop (inside)',
};
const POTTY_KEYS = ['pee-out', 'poop-out', 'pee-in', 'poop-in'];
function pottyKey(p) { return p.kind + (p.inside ? '-in' : '-out'); }

const DUR_COLOR = { crate: '#6B4D39', park: '#5B8C7B' };
const DUR_LABEL = { crate: 'Crate', park: 'Park' };

/* ---------------------------------------------------------------- storage */

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

const DEFAULT_SKILLS = [
  ['Name recognition', 'Winston looks at you when he hears his name.', 'Say his name in a happy tone; mark & reward eye contact. Start in quiet rooms.'],
  ['Sit', 'Puppy sits on cue.', 'Lure with a treat over the head; mark the moment his rear touches the floor, then add the verbal cue.'],
  ['Potty training', 'Reliable elimination outside / on pad.', 'Frequent scheduled trips outside, reward immediately after going, supervise closely indoors.'],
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
    version: 1,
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
    potty: [],                // { id, kind:'pee'|'poop', inside:bool, ts }
    durations: [],            // { id, kind:'crate'|'park', start, end|null }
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
    parsed.potty = parsed.potty || [];
    parsed.durations = parsed.durations || [];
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
  const potty = {}; state.potty.forEach((p) => { potty[p.id] = p; });
  const durations = {}; state.durations.forEach((d) => { durations[d.id] = d; });
  return SYNC.roomRef.set({ skills, sessions, potty, durations, meta: { suggestSeed: state.suggestSeed } });
}

function applyRoomSnapshot(val) {
  state.skills = val.skills ? Object.values(val.skills) : [];
  state.sessions = val.sessions ? Object.values(val.sessions) : [];
  state.potty = val.potty ? Object.values(val.potty) : [];
  state.durations = val.durations ? Object.values(val.durations) : [];
  if (val.meta && typeof val.meta.suggestSeed === 'number') state.suggestSeed = val.meta.suggestSeed;
  save(); // refresh local offline cache (does not push back to cloud)
  // Avoid yanking the UI out from under an in-progress form.
  const editingViews = ['newSession', 'skillForm', 'pottyEdit', 'durationEdit'];
  if (editingViews.includes(currentView.name)) updateSyncBadge();
  else render();
}

// Per-record pushes. No-ops when not connected, so all call sites are safe.
const remote = {
  skill(s) { if (SYNC.connected && SYNC.roomRef && s) SYNC.roomRef.child('skills/' + s.id).set(s); },
  skillRemove(id) { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('skills/' + id).remove(); },
  session(s) { if (SYNC.connected && SYNC.roomRef && s) SYNC.roomRef.child('sessions/' + s.id).set(s); },
  sessionRemove(id) { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('sessions/' + id).remove(); },
  potty(p) { if (SYNC.connected && SYNC.roomRef && p) SYNC.roomRef.child('potty/' + p.id).set(p); },
  pottyRemove(id) { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('potty/' + id).remove(); },
  duration(d) { if (SYNC.connected && SYNC.roomRef && d) SYNC.roomRef.child('durations/' + d.id).set(d); },
  durationRemove(id) { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('durations/' + id).remove(); },
  meta() { if (SYNC.connected && SYNC.roomRef) SYNC.roomRef.child('meta/suggestSeed').set(state.suggestSeed); },
};

function genRoomCode() {
  const grp = () => Math.random().toString(36).slice(2, 6);
  return 'winston-' + grp() + '-' + grp() + '-' + grp();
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
  if (totalDays < 0) return { weeks: 0, days: 0, totalDays: 0, future: true };
  return { weeks: Math.floor(totalDays / 7), days: totalDays % 7, totalDays, future: false };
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
  save();

  // sync: push the new session, each affected skill, and the seed
  remote.session(session);
  new Set(session.entries.map((e) => e.skillId)).forEach((id) => remote.skill(skillById(id)));
  remote.meta();

  return { learnedCandidates, celebrations };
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
  stopTicker();
  const v = currentView.name;
  if (v === 'dashboard') return renderDashboard();
  if (v === 'newSession') return renderNewSession();
  if (v === 'log') return renderLog();
  if (v === 'skills') return renderSkills();
  if (v === 'skillForm') return renderSkillForm(currentView.skillId);
  if (v === 'sync') return renderSync();
  if (v === 'record') return renderRecord();
  if (v === 'viewData') return renderViewData();
  if (v === 'pottyEdit') return renderPottyEdit(currentView.id);
  if (v === 'durationEdit') return renderDurationEdit(currentView.id);
  return renderDashboard();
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
    : `${a.weeks} week${a.weeks === 1 ? '' : 's'}, ${a.days} day${a.days === 1 ? '' : 's'}`;
  const ageSub = a.future
    ? `Born ${BIRTHDATE.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`
    : `${a.totalDays} days old · born ${BIRTHDATE.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;

  const suggestions = getSuggestions();
  const sessionCount = state.sessions.length;

  const suggestHtml = suggestions.length ? suggestions.map((s) => `
    <div class="suggest-item">
      <span class="s-dot" style="background:${STATUS_COLOR[s.status]}"></span>
      <div class="s-body">
        <div class="s-title">${esc(s.title)}</div>
        <div class="s-meta">${STATUS_LABEL[s.status]} · trained ${s.trainCount}×${suggestReason(s)}</div>
      </div>
      <button class="btn btn-primary btn-sm" data-act="train-skill" data-id="${s.id}">Train</button>
    </div>`).join('') : `<p class="muted small" style="margin:8px 0 0">Add some skills to get training suggestions.</p>`;

  app.innerHTML = `
    ${topbar(`${DOG_NAME}`, false, `<button class="back" data-act="go-sync" aria-label="Sync settings" style="font-size:18px">⚙️</button>`)}

    <div class="card age-widget">
      <div class="paw-badge"><img src="winston.png" alt="${esc(DOG_NAME)}" onerror="this.parentNode.textContent='🐾'"></div>
      <div>
        <div class="age-name">${esc(DOG_NAME)} is</div>
        <div class="age-big">${ageMain}</div>
        <div class="age-sub">${ageSub}</div>
      </div>
      <div class="paw-deco">🐾</div>
    </div>

    ${runningBannerHtml()}

    <div class="section-label">Daily care</div>
    <div class="action-grid">
      <button class="btn btn-amber full btn-lg" data-act="go-record">
        <span class="ico">⏱️</span> Record data
      </button>
      <button class="btn full" data-act="go-viewData">
        <span class="ico">📊</span> View / edit data
      </button>
    </div>

    <div class="section-label">Training</div>
    <div class="card">
      <div class="row-between">
        <h2>Suggested for today</h2>
        <button class="link-btn" data-act="refresh-suggest">↻ Shuffle</button>
      </div>
      ${suggestHtml}
    </div>

    <div class="action-grid">
      <button class="btn btn-primary full btn-lg" data-act="go-newSession">
        <span class="ico">📝</span> New training session
      </button>
      <button class="btn" data-act="go-log">
        <span class="ico">📚</span> Past sessions
      </button>
      <button class="btn" data-act="go-skills">
        <span class="ico">🎯</span> View skills
      </button>
      <button class="btn full" data-act="go-newSkill">
        <span class="ico">➕</span> New skill
      </button>
    </div>

    <p class="center muted small mt">${sessionCount} session${sessionCount === 1 ? '' : 's'} logged · ${state.skills.length} skills</p>
    <p class="center mt">${syncBadgeHtml()}</p>
  `;

  bindDashboard();
  startTicker();
}

function runningBannerHtml() {
  const running = state.durations.filter((d) => !d.end);
  if (!running.length) return '';
  return running.map((d) => `
    <div class="card running-banner" data-act="go-record">
      <span class="rb-pulse" style="background:${DUR_COLOR[d.kind]}"></span>
      <div>
        <div class="rb-title">${DUR_LABEL[d.kind]} timer running</div>
        <div class="rb-time"><span data-elapsed-start="${d.start}">0:00:00</span> · tap to stop</div>
      </div>
    </div>`).join('');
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
      else if (act === 'go-record') go('record');
      else if (act === 'go-viewData') go('viewData');
      else if (act === 'train-skill') go('newSession', { preselect: el.dataset.id });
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
  if (!draft) {
    draft = { blocks: [newBlock(currentView.preselect || '')] };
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

  app.innerHTML = `
    ${topbar('New session', true)}
    <p class="muted small" style="margin:-4px 2px 14px">Timestamped ${fmtDate(Date.now())} · ${fmtTime(Date.now())}. Add a block for each skill you worked on.</p>
    ${blocksHtml}
    <button class="btn btn-block" data-act="add-block">➕ Add another skill</button>
    <button class="btn btn-primary btn-block btn-lg mt" data-act="save-session">Save session</button>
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
  const session = {
    id: uid(),
    timestamp: Date.now(),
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

    html += `<div class="log-entry">
      <div class="row-between">
        <div class="le-time">${esc(fmtTime(sess.timestamp))} · ${sess.entries.length} skill${sess.entries.length === 1 ? '' : 's'}</div>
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

/* ===================================================================
   DAILY CARE — potty events + crate/park timers
   =================================================================== */

/* ---- live elapsed ticker (updates any [data-elapsed-start] element) ---- */
let tickInterval = null;
function startTicker() {
  stopTicker();
  const tick = () => {
    const els = document.querySelectorAll('[data-elapsed-start]');
    els.forEach((el) => { el.textContent = fmtClock(Date.now() - (+el.dataset.elapsedStart)); });
  };
  if (document.querySelector('[data-elapsed-start]')) { tick(); tickInterval = setInterval(tick, 1000); }
}
function stopTicker() { if (tickInterval) { clearInterval(tickInterval); tickInterval = null; } }

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}
function fmtDurShort(ms) {
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  if (h && m) return h + 'h ' + m + 'm';
  if (h) return h + 'h';
  return m + 'm';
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

/* ---- time windows ---- */
const WINDOWS = [
  ['today', 'Today'], ['week', 'Week'], ['month', 'Month'],
  ['3mo', '3 mo'], ['6mo', '6 mo'], ['year', 'Year'], ['custom', 'Custom'],
];
const DAY_MS = 86400000;
function rangeFor(win, from, to) {
  const now = Date.now();
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  if (win === 'today') return { start: midnight.getTime(), end: now, days: 1 };
  if (win === 'week') return { start: now - 7 * DAY_MS, end: now, days: 7 };
  if (win === 'month') return { start: now - 30 * DAY_MS, end: now, days: 30 };
  if (win === '3mo') return { start: now - 90 * DAY_MS, end: now, days: 90 };
  if (win === '6mo') return { start: now - 180 * DAY_MS, end: now, days: 180 };
  if (win === 'year') return { start: now - 365 * DAY_MS, end: now, days: 365 };
  if (win === 'custom') {
    if (!from || !to) return null;
    const s = new Date(from + 'T00:00:00');
    const e = new Date(to + 'T00:00:00'); e.setDate(e.getDate() + 1); // inclusive of end day
    if (isNaN(s) || isNaN(e) || e <= s) return null;
    return { start: s.getTime(), end: e.getTime(), days: Math.max(1, Math.round((e - s) / DAY_MS)) };
  }
  return null;
}

/* ---- data mutations ---- */
function logPotty(kind, inside) {
  const p = { id: uid(), kind, inside: !!inside, ts: Date.now() };
  state.potty.push(p);
  save(); remote.potty(p);
  return p;
}
// Successful (outside) potties in a row since the most recent accident, plus
// the longest such run ever recorded (personal best).
function pottyStreak() {
  const events = state.potty.slice().sort((a, b) => a.ts - b.ts);
  let run = 0, best = 0, lastAccidentTs = null, everAccident = false;
  events.forEach((p) => {
    if (p.inside) { everAccident = true; lastAccidentTs = p.ts; run = 0; }
    else { run += 1; if (run > best) best = run; }
  });
  return {
    total: events.length,
    count: run,               // current clean-streak length
    best,                     // longest clean-streak ever
    isRecord: run > 0 && run === best,
    lastAccidentTs,
    everAccident,
  };
}
function daysAgo(ts) {
  const d = Math.floor((Date.now() - ts) / DAY_MS);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return d + ' days ago';
}
function streakCardHtml() {
  const s = pottyStreak();
  if (!s.total) return '';
  const sub = s.everAccident
    ? `Last accident ${daysAgo(s.lastAccidentTs)}`
    : (s.count > 0 ? 'No accidents yet — great job! 🎉' : 'Log a potty to start the streak');
  const emoji = s.count >= 15 ? '🏆' : (s.count >= 5 ? '🌟' : '🐾');
  const best = s.best > 0
    ? (s.isRecord && s.best > 1
        ? `<div class="streak-best record">🏅 New personal best!</div>`
        : `<div class="streak-best">Personal best: <strong>${s.best}</strong></div>`)
    : '';
  return `<div class="card streak-card">
    <div class="streak-num">${s.count}</div>
    <div class="streak-body">
      <div class="streak-title">clean pott${s.count === 1 ? 'y' : 'ies'} in a row</div>
      <div class="streak-sub">${sub}</div>
      ${best}
    </div>
    <div class="streak-emoji">${emoji}</div>
  </div>`;
}

function runningTimer(kind) { return state.durations.find((d) => d.kind === kind && !d.end); }
function toggleTimer(kind) {
  const open = runningTimer(kind);
  if (open) { open.end = Date.now(); save(); remote.duration(open); return false; }
  const d = { id: uid(), kind, start: Date.now(), end: null };
  state.durations.push(d);
  save(); remote.duration(d);
  return true;
}

/* ------------------------------------------------------------- RECORD */

function renderRecord() {
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const todays = state.potty.filter((p) => p.ts >= midnight.getTime()).sort((a, b) => b.ts - a.ts);
  const crateOpen = runningTimer('crate'), parkOpen = runningTimer('park');

  const pbtn = (kind, inside, emoji) => {
    const k = kind + (inside ? '-in' : '-out');
    return `<button class="potty-btn" data-act="potty" data-kind="${kind}" data-inside="${inside ? 1 : 0}" style="--c:${POTTY_COLOR[k]}">
      <span class="pb-emoji">${emoji}</span><span class="pb-label">${POTTY_LABEL[k]}</span></button>`;
  };
  const tbtn = (kind, open, emoji) => `
    <button class="timer-btn ${open ? 'on' : ''}" data-act="timer" data-kind="${kind}" style="--c:${DUR_COLOR[kind]}">
      <span class="t-label">${emoji} ${DUR_LABEL[kind]}</span>
      <span class="t-val">${open ? `<span data-elapsed-start="${open.start}">0:00:00</span>` : 'Tap to start'}</span>
      ${open ? '<span class="t-hint">tap to stop</span>' : ''}
    </button>`;

  app.innerHTML = `
    ${topbar('Record data', true)}

    ${streakCardHtml()}

    <div class="card">
      <h2>Potty</h2>
      <p class="muted small" style="margin:4px 0 0">Tap when it happens — the time is saved automatically.</p>
      <div class="potty-grid">
        ${pbtn('pee', false, '💛')}
        ${pbtn('poop', false, '💩')}
        ${pbtn('pee', true, '⚠️')}
        ${pbtn('poop', true, '⚠️')}
      </div>
    </div>

    <div class="card">
      <h2>Timers</h2>
      <p class="muted small" style="margin:4px 0 0">Tap once to start, again to stop. The elapsed time keeps counting even if you close the app.</p>
      <div class="timer-row">
        ${tbtn('crate', crateOpen, '📦')}
        ${tbtn('park', parkOpen, '🌳')}
      </div>
    </div>

    <div class="card">
      <div class="row-between"><h2>Today so far</h2><button class="link-btn" data-act="add-potty">+ Add past entry</button></div>
      ${todays.length ? todays.map(pottyRowHtml).join('') : '<p class="muted small" style="margin-top:8px">No potty events logged today yet.</p>'}
    </div>
    <div style="height:8px"></div>
  `;

  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go('dashboard');
      else if (act === 'potty') {
        const p = logPotty(el.dataset.kind, el.dataset.inside === '1');
        toast(POTTY_LABEL[pottyKey(p)] + ' · ' + fmtTime(p.ts));
        renderRecord();
      } else if (act === 'timer') {
        const started = toggleTimer(el.dataset.kind);
        toast(DUR_LABEL[el.dataset.kind] + (started ? ' timer started' : ' timer stopped'));
        renderRecord();
      } else if (act === 'add-potty') go('pottyEdit', { id: null, from: 'record' });
      else if (act === 'edit-potty') go('pottyEdit', { id: el.dataset.id, from: 'record' });
    });
  });
  startTicker();
}

function pottyRowHtml(p) {
  const k = pottyKey(p);
  return `<div class="data-row">
    <span class="s-dot" style="background:${POTTY_COLOR[k]}"></span>
    <div class="s-main"><div class="s-title">${POTTY_LABEL[k]}</div><div class="small muted">${fmtTime(p.ts)}</div></div>
    <button class="link-btn" data-act="edit-potty" data-id="${p.id}">Edit</button>
  </div>`;
}

/* ------------------------------------------------------------- VIEW DATA */

let viewTab = 'bathroom';
let viewWindow = 'week';
let viewFrom = '', viewTo = '';

function renderViewData() {
  const range = rangeFor(viewWindow, viewFrom, viewTo);

  const tabs = `
    <div class="filter-row" style="margin-bottom:4px">
      <span class="chip ${viewTab === 'bathroom' ? 'on' : ''}" data-act="tab" data-t="bathroom">🚽 Bathroom</span>
      <span class="chip ${viewTab === 'cratepark' ? 'on' : ''}" data-act="tab" data-t="cratepark">📦 Crate &amp; Park</span>
    </div>`;

  const windowChips = `
    <div class="filter-row">
      ${WINDOWS.map(([k, label]) => `<span class="chip ${viewWindow === k ? 'on' : ''}" data-act="win" data-w="${k}">${label}</span>`).join('')}
    </div>
    ${viewWindow === 'custom' ? `
      <div style="display:flex;gap:8px;margin:2px 2px 10px">
        <label class="field" style="margin:0;flex:1"><span class="lab">From</span><input type="date" id="cFrom" value="${viewFrom}"></label>
        <label class="field" style="margin:0;flex:1"><span class="lab">To</span><input type="date" id="cTo" value="${viewTo}"></label>
      </div>` : ''}`;

  let content;
  if (!range) {
    content = `<div class="card"><p class="muted small">Pick a valid start and end date.</p></div>`;
  } else if (viewTab === 'bathroom') {
    content = bathroomView(range);
  } else {
    content = crateParkView(range);
  }

  app.innerHTML = `${topbar('View / edit data', true)}${tabs}${windowChips}${content}<div style="height:10px"></div>`;
  bindViewData(range);
}

function bathroomView(range) {
  const events = state.potty.filter((p) => p.ts >= range.start && p.ts < range.end).sort((a, b) => b.ts - a.ts);
  const total = events.length;
  const accidents = events.filter((p) => p.inside).length;
  const pct = total ? Math.round((accidents / total) * 100) : 0;

  const legend = POTTY_KEYS.map((k) =>
    `<span class="lg-item"><span class="s-dot" style="background:${POTTY_COLOR[k]}"></span>${POTTY_LABEL[k]}</span>`).join('');

  const entries = events.length
    ? events.map(pottyRowHtml).join('')
    : '<p class="muted small" style="margin-top:8px">No potty events in this window.</p>';

  return `
    <div class="card">
      <div class="stat-row">
        <div class="stat"><div class="stat-num">${total}</div><div class="stat-lab">Potties</div></div>
        <div class="stat"><div class="stat-num">${accidents}</div><div class="stat-lab">Accidents</div></div>
        <div class="stat"><div class="stat-num">${pct}%</div><div class="stat-lab">Accident rate</div></div>
      </div>
      ${streakLineHtml()}
    </div>

    <div class="card">
      <h2 class="small">Times of day</h2>
      ${total ? bathroomScatterSVG(events, range) : '<p class="muted small" style="margin-top:8px">No data to plot yet.</p>'}
      ${total ? `<div class="hm-title small muted">Frequency by hour</div>${hourHeatmap(events)}` : ''}
      <div class="legend">${legend}</div>
    </div>

    <div class="card">
      <div class="row-between"><h2 class="small">Entries</h2><button class="link-btn" data-act="add-potty">+ Add entry</button></div>
      ${entries}
    </div>`;
}

function streakLineHtml() {
  const s = pottyStreak();
  if (!s.total) return '';
  const tail = s.everAccident ? ` · last accident ${daysAgo(s.lastAccidentTs)}` : ' · no accidents yet 🎉';
  const best = s.best > 0 ? ` · best ${s.best}` : '';
  return `<div class="streak-line">🎯 <strong>${s.count}</strong> clean pott${s.count === 1 ? 'y' : 'ies'} in a row${best}${tail}</div>`;
}

function bathroomScatterSVG(events, range) {
  const W = 340, H = 190, ml = 26, mr = 10, mt = 12, mb = 22;
  const plotW = W - ml - mr, plotH = H - mt - mb;
  const tod = (ts) => { const d = new Date(ts); return (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
  const span = Math.max(1, range.end - range.start);
  const singleDay = range.days <= 1;

  const grid = [0, 6, 12, 18, 24].map((h) => {
    const x = ml + (h / 24) * plotW;
    return `<line x1="${x}" y1="${mt}" x2="${x}" y2="${mt + plotH}" stroke="var(--line)" stroke-width="1"/>
      <text x="${x}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--ink-soft)">${h === 0 ? '12a' : h === 12 ? '12p' : h === 24 ? '12a' : (h < 12 ? h + 'a' : (h - 12) + 'p')}</text>`;
  }).join('');

  const dots = events.map((p, i) => {
    const x = ml + tod(p.ts) * plotW;
    // y by date within the window (newest near top); for single-day, jitter to spread overlaps
    const frac = singleDay ? (0.15 + 0.7 * hashSeed('' + p.id)) : (1 - (p.ts - range.start) / span);
    const y = mt + frac * plotH;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${POTTY_COLOR[pottyKey(p)]}" fill-opacity="0.85" stroke="#00000022"/>`;
  }).join('');

  return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Potty times of day">
    ${grid}${dots}
  </svg></div>`;
}

function hourHeatmap(events) {
  const counts = new Array(24).fill(0);
  events.forEach((p) => { counts[new Date(p.ts).getHours()]++; });
  const max = Math.max(1, ...counts);
  const cells = counts.map((c, h) => {
    const alpha = c === 0 ? 0 : 0.18 + 0.82 * (c / max);
    const bg = c ? `rgba(184,125,79,${alpha.toFixed(2)})` : 'var(--bg)';
    return `<div class="hm-cell" title="${h}:00 — ${c}" style="background:${bg}"></div>`;
  }).join('');
  return `<div class="heatmap">${cells}</div>
    <div class="hm-axis"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>11p</span></div>`;
}

function crateParkView(range) {
  const block = (kind, emoji) => {
    const items = state.durations
      .filter((d) => d.kind === kind && d.end && d.start >= range.start && d.start < range.end)
      .sort((a, b) => b.start - a.start);
    const totalMs = items.reduce((a, d) => a + (d.end - d.start), 0);
    const avg = totalMs / range.days;
    const rows = items.length
      ? items.map(durationRowHtml).join('')
      : '<p class="muted small" style="margin-top:8px">No entries in this window.</p>';
    return `
      <div class="card">
        <div class="row-between"><h2 class="small">${emoji} ${DUR_LABEL[kind]}</h2>
          <button class="link-btn" data-act="add-duration" data-kind="${kind}">+ Add entry</button></div>
        <div class="stat-row" style="margin-top:10px">
          <div class="stat"><div class="stat-num">${fmtDurShort(totalMs)}</div><div class="stat-lab">Total</div></div>
          <div class="stat"><div class="stat-num">${fmtDurShort(avg)}</div><div class="stat-lab">Avg / day</div></div>
          <div class="stat"><div class="stat-num">${items.length}</div><div class="stat-lab">Sessions</div></div>
        </div>
        <div style="margin-top:10px">${rows}</div>
      </div>`;
  };
  return block('crate', '📦') + block('park', '🌳');
}

function durationRowHtml(d) {
  const dur = d.end ? fmtDurShort(d.end - d.start) : 'running';
  return `<div class="data-row">
    <span class="s-dot" style="background:${DUR_COLOR[d.kind]}"></span>
    <div class="s-main"><div class="s-title">${DUR_LABEL[d.kind]} · ${dur}</div>
      <div class="small muted">${fmtDate(d.start)} · ${fmtTime(d.start)}${d.end ? ' – ' + fmtTime(d.end) : ''}</div></div>
    <button class="link-btn" data-act="edit-duration" data-id="${d.id}">Edit</button>
  </div>`;
}

function bindViewData(range) {
  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go('dashboard');
      else if (act === 'tab') { viewTab = el.dataset.t; renderViewData(); }
      else if (act === 'win') { viewWindow = el.dataset.w; renderViewData(); }
      else if (act === 'add-potty') go('pottyEdit', { id: null, from: 'viewData' });
      else if (act === 'edit-potty') go('pottyEdit', { id: el.dataset.id, from: 'viewData' });
      else if (act === 'add-duration') go('durationEdit', { id: null, kind: el.dataset.kind, from: 'viewData' });
      else if (act === 'edit-duration') go('durationEdit', { id: el.dataset.id, from: 'viewData' });
    });
  });
  const cFrom = document.getElementById('cFrom'), cTo = document.getElementById('cTo');
  if (cFrom) cFrom.addEventListener('change', () => { viewFrom = cFrom.value; renderViewData(); });
  if (cTo) cTo.addEventListener('change', () => { viewTo = cTo.value; renderViewData(); });
}

/* ------------------------------------------------- POTTY / DURATION EDIT */

function dateInputVal(ts) { const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function timeInputVal(ts) { const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; }

function renderPottyEdit(id) {
  const editing = !!id;
  const p = editing ? state.potty.find((x) => x.id === id) : null;
  if (editing && !p) { go('viewData'); return; }
  const back = currentView.from || 'viewData';
  const ts = p ? p.ts : Date.now();
  const kind = p ? p.kind : 'pee';
  const inside = p ? p.inside : false;

  app.innerHTML = `
    ${topbar(editing ? 'Edit potty entry' : 'Add potty entry', true)}
    <div class="card">
      <label class="field"><span class="lab">Type</span>
        <select id="p-kind">
          <option value="pee" ${kind === 'pee' ? 'selected' : ''}>Pee</option>
          <option value="poop" ${kind === 'poop' ? 'selected' : ''}>Poop</option>
        </select>
      </label>
      <label class="field"><span class="lab">Where</span>
        <select id="p-loc">
          <option value="out" ${!inside ? 'selected' : ''}>Outside (normal)</option>
          <option value="in" ${inside ? 'selected' : ''}>Inside (accident)</option>
        </select>
      </label>
      <div style="display:flex;gap:8px">
        <label class="field" style="flex:1"><span class="lab">Date</span><input type="date" id="p-date" value="${dateInputVal(ts)}"></label>
        <label class="field" style="flex:1"><span class="lab">Time</span><input type="time" id="p-time" value="${timeInputVal(ts)}"></label>
      </div>
    </div>
    <button class="btn btn-primary btn-block btn-lg" data-act="save">${editing ? 'Save changes' : 'Add entry'}</button>
    ${editing ? `<button class="btn btn-danger btn-block mt" data-act="delete">Delete entry</button>` : ''}
    <div style="height:10px"></div>
  `;

  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go(back);
      else if (act === 'save') {
        const k = $('#p-kind').value;
        const inS = $('#p-loc').value === 'in';
        const dtVal = new Date($('#p-date').value + 'T' + ($('#p-time').value || '00:00'));
        if (isNaN(dtVal)) { alert('Please enter a valid date and time.'); return; }
        if (editing) {
          p.kind = k; p.inside = inS; p.ts = dtVal.getTime();
          save(); remote.potty(p);
        } else {
          const np = { id: uid(), kind: k, inside: inS, ts: dtVal.getTime() };
          state.potty.push(np); save(); remote.potty(np);
        }
        go(back);
      } else if (act === 'delete') {
        if (confirm('Delete this potty entry?')) {
          state.potty = state.potty.filter((x) => x.id !== id);
          save(); remote.pottyRemove(id);
          go(back);
        }
      }
    });
  });
}

function renderDurationEdit(id) {
  const editing = !!id;
  const d = editing ? state.durations.find((x) => x.id === id) : null;
  if (editing && !d) { go('viewData'); return; }
  const back = currentView.from || 'viewData';
  const kind = d ? d.kind : (currentView.kind || 'crate');
  const start = d ? d.start : Date.now();
  const end = d ? d.end : null;
  const running = editing && !d.end;

  app.innerHTML = `
    ${topbar(editing ? 'Edit ' + DUR_LABEL[kind] + ' entry' : 'Add ' + DUR_LABEL[kind] + ' entry', true)}
    <div class="card">
      <label class="field"><span class="lab">Type</span>
        <select id="d-kind">
          <option value="crate" ${kind === 'crate' ? 'selected' : ''}>Crate</option>
          <option value="park" ${kind === 'park' ? 'selected' : ''}>Park</option>
        </select>
      </label>
      <div style="display:flex;gap:8px">
        <label class="field" style="flex:1"><span class="lab">Start date</span><input type="date" id="d-sdate" value="${dateInputVal(start)}"></label>
        <label class="field" style="flex:1"><span class="lab">Start time</span><input type="time" id="d-stime" value="${timeInputVal(start)}"></label>
      </div>
      <label class="field" style="margin-top:14px;display:flex;flex-direction:row;align-items:center;gap:10px">
        <input type="checkbox" id="d-running" ${running ? 'checked' : ''} style="width:auto">
        <span class="lab" style="margin:0">Still running (no end time yet)</span>
      </label>
      <div id="endWrap" style="display:${running ? 'none' : 'flex'};gap:8px">
        <label class="field" style="flex:1"><span class="lab">End date</span><input type="date" id="d-edate" value="${dateInputVal(end || start)}"></label>
        <label class="field" style="flex:1"><span class="lab">End time</span><input type="time" id="d-etime" value="${timeInputVal(end || Date.now())}"></label>
      </div>
      <div class="hintline">Duration is calculated from start to end.</div>
    </div>
    <button class="btn btn-primary btn-block btn-lg" data-act="save">${editing ? 'Save changes' : 'Add entry'}</button>
    ${editing ? `<button class="btn btn-danger btn-block mt" data-act="delete">Delete entry</button>` : ''}
    <div style="height:10px"></div>
  `;

  const runningBox = $('#d-running');
  runningBox.addEventListener('change', () => { $('#endWrap').style.display = runningBox.checked ? 'none' : 'flex'; });

  app.querySelectorAll('[data-act]').forEach((el) => {
    const act = el.dataset.act;
    el.addEventListener('click', () => {
      if (act === 'back') go(back);
      else if (act === 'save') {
        const k = $('#d-kind').value;
        const sVal = new Date($('#d-sdate').value + 'T' + ($('#d-stime').value || '00:00'));
        if (isNaN(sVal)) { alert('Please enter a valid start date and time.'); return; }
        let endTs = null;
        if (!runningBox.checked) {
          const eVal = new Date($('#d-edate').value + 'T' + ($('#d-etime').value || '00:00'));
          if (isNaN(eVal)) { alert('Please enter a valid end date and time.'); return; }
          if (eVal.getTime() <= sVal.getTime()) { alert('End time must be after start time.'); return; }
          endTs = eVal.getTime();
        }
        if (editing) {
          d.kind = k; d.start = sVal.getTime(); d.end = endTs;
          save(); remote.duration(d);
        } else {
          const nd = { id: uid(), kind: k, start: sVal.getTime(), end: endTs };
          state.durations.push(nd); save(); remote.duration(nd);
        }
        go(back);
      } else if (act === 'delete') {
        if (confirm('Delete this entry?')) {
          state.durations = state.durations.filter((x) => x.id !== id);
          save(); remote.durationRemove(id);
          go(back);
        }
      }
    });
  });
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

render();
initSync();
