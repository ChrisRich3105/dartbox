// Dartbox Playroom – UI, game hosting, Autodarts board input, phone remote.
import { GAMES } from './games.js';
import { TRAININGS, SC_DOUBLES, SC_FINISHES } from './training.js';
import { label, score, boardPos } from './darts.js';
import { playerStats } from './stats.js';
import { getSettings, setSetting, resetSettings, DESCRIPTIONS, onSettings } from './settings.js';
import { play, call, unlockAudio, loadServerVoices, hasNaturalVoice, boxVoices, deviceVoices, resolveVoice, sayUrl } from './sound.js';
import { t, tr, setLang, getLang, resolveLang, LANG_CHOICES } from './i18n.js';
import { callerParts, prewarmList } from './caller.js';
import { celebrate, tween } from './fx.js';
import { boardSVG, VIRIDIS_CSS, groupingSVG } from './dartboard.js';
import { grouping, biasOf, bedShape, RANDOM } from './precision.js';
import { hitSummary, hitDetail, collectHits, filterHistory, PERIODS, KINDS } from './hits.js';
import { lineChart, PLAYER_COLORS } from './charts.js';
import { BOT_LEVELS, botPlayer, botDart, aimPoint } from './bots.js';
import { aimMap, aimAdvice } from './aim.js';
import { averageOf, fairStarts } from './handicap.js';
import { RECORDS, RECORD_BY_ID, personalBests, recordValues, newBests, activity } from './records.js';
import { openPlace } from './engine.js';
import { assess, progress, improvement, pHit, avgOf, levelOf, MIN_DARTS } from './skill.js';
import { nextDrill, allDrills, rateDrill, prefsOf, goalProgress, LEVELS, MINUTES, FOCUS, CHECK_EVERY, DAILY_GOALS } from './trainer.js';
import { computeLeague, lineup, stakes, monthStats, leagueMonths, nextFour, LEAGUE_TYPES, START, NEW_GAMES } from './league.js';

import { FORMATS, LIMITS, MAX_PLAYERS, formatOk, defaultFormat, tournamentState, playable, roundName } from './tournament.js';
import { idleSlides, SLIDE_MS, IDLE_CHOICES } from './idle.js';
import { Host } from './host.js';
import { historyRecord } from './record.js';
import { csvText, csvFormat, gameRows, GAME_COLUMNS, tournamentRows, MATCH_COLUMNS, PLACE_COLUMNS } from './csv.js';

const ALL = [...GAMES, ...TRAININGS];
const BY_ID = Object.fromEntries(ALL.map((G) => [G.id, G]));
const $app = document.getElementById('app');
// Identity of this browser tab; survives reloads and navigating away and back (sessionStorage)
const TAB = (() => {
  const fresh = Math.random().toString(36).slice(2);
  try {
    let t = sessionStorage.getItem('pr.tab');
    if (!t) { t = fresh; sessionStorage.setItem('pr.tab', t); }
    return t;
  } catch { return fresh; }
})();
// Identity of this device (browser profile); survives closing the browser (localStorage). The box
// plays a game's sounds on the device that started it – a tab id would be lost with the browser.
const DEVICE = (() => {
  try {
    let d = localStorage.getItem('pr.device');
    if (!d) { d = 'd' + Math.random().toString(36).slice(2); localStorage.setItem('pr.device', d); }
    return d;
  } catch { return TAB; }
})();
const isKiosk = ['localhost', '127.0.0.1'].includes(location.hostname);

// ------------------------------------------------------------------ utils
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('pr.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pr.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const api = {
  async get(p) { const r = await fetch('/api/' + p, { cache: 'no-store' }); return r.json(); },
  async send(method, p, body) {
    const r = await fetch('/api/' + p, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return r.json().catch(() => ({}));
  },
};
const fmtDate = (ts) => new Date(ts * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

let toastTimer = null;
function toast(text, kind = 'info', ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = text; t.className = kind; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

document.getElementById('hublink').href = `http://${location.hostname}/`;

// ------------------------------------------------------------------ the running game
// The box runs the game (dartbox-game with host.js): this screen shows a copy of it, rebuilt
// from every revision the box publishes, and sends its input there – so darts count, bots throw
// and results are saved while no screen is open. When that service is missing (an install
// without it, a failed update) this tab hosts the game itself with the same Host, the way every
// game ran before 1.15, and other screens join it as remote keypads.
let mode = 'tab';           // 'box' | 'tab' – decided at start
let host = null;            // the Host when this tab runs the game
let game = null;            // the running game as this screen sees it (read it, never change it)
let gid = null;             // its id: a new id is a new game
let view = { rev: null, boot: null, leader: null, board: true, kiosk: false };   // the box's game as last seen
let sel = null;             // dart slot selected for correction
let mod = 1;                // keypad multiplier for the next number
let lastMsgT = 0;
let lastHistoryId = null;
let savePending = Promise.resolve();       // tab host: the results screen waits for the record
let page = 'home';

const botTurn = () => !!(game && !game.s.matchOver && game.s.legWinner === null && game.botOf());

function restoreGame(data) {
  const G = data && BY_ID[data.type];
  if (!G) return null;
  return new G(data.cfg, [], data);
}

/** start game g: on the box, or (fallback) in this tab */
async function hostGame(g) {
  closeBriefing();
  sel = null; mod = 1;
  if (mode === 'tab') {
    remoteIn.since = null;
    tabHost().start(g, { board: board.on, leader: TAB });
    return;
  }
  game = g; gid = null;                       // shows at once; the box's copy replaces it
  let r = null;
  try { r = await api.send('POST', 'game/start', { game: g.toJSON(), board: board.on, client: TAB, leader: DEVICE, kiosk: isKiosk }); } catch { /* no connection */ }
  if (!r || !r.gid) {
    toast(t('The box did not start the game – try again'), 'bad');
    game = null;
    if (page === 'game') location.hash = '#/';
    return;
  }
  applySnapshot(r);
}

/** a screen's input: {action: 'dart' | 'next' | 'undo' | 'correct' | 'playon' | 'stopplayon' | 'end' | 'close' | 'board', …} */
async function send(a) {
  let r = null;
  if (mode === 'tab') {
    if (!host) return { ok: false };
    r = await host.action(a);
  } else {
    try { r = await api.send('POST', 'game/action', { ...a, client: TAB, kiosk: isKiosk, since: view.rev }); } catch { /* no connection */ }
    if (!r || typeof r.rev !== 'number') { toast(t('No connection to the box'), 'bad'); return { ok: false }; }
    applySnapshot(r);
  }
  if (r.error === 'bot' && game) toast(t('{name} is throwing', { name: game.throwerName() }));
  return r;
}

function tabHost() {
  if (host) return host;
  host = new Host({
    hostId: TAB, send: (m, p, b) => api.send(m, p, b), restore: restoreGame,
    later: (fn, ms) => setTimeout(fn, ms), cancel: (h) => clearTimeout(h), now: () => Date.now(),
    botsAllowed: () => page === 'game',                  // bots only play while the game page is open
    onChange: ({ events, silent }) => {
      const fresh = host.gid !== gid;
      game = host.game; gid = host.gid; lastHistoryId = host.hid; savePending = host.saving;
      if (fresh) newGame();
      showChange(fresh ? [] : [{ events, silent }]);
    },
  });
  setInterval(() => { if (host.game) host.saveNow(); }, 3000);     // heartbeat for remote keypads
  return host;
}

/** a revision of the box's game (from a long-poll or an action's answer) */
function applySnapshot(sn, { boot = false } = {}) {
  if (!sn || typeof sn.rev !== 'number') return;
  const restarted = sn.boot !== view.boot;
  if (!restarted && view.rev !== null && sn.rev <= view.rev) return;          // seen already
  const catchUp = !restarted && view.rev !== null && Array.isArray(sn.events) ? sn.events : [];
  view = { rev: sn.rev, boot: sn.boot, leader: sn.leader || null, board: sn.board !== false, kiosk: !!sn.kiosk };
  const fresh = (sn.gid || null) !== gid;
  game = sn.game ? restoreGame(sn.game) : null;
  gid = sn.gid || null;
  lastHistoryId = sn.hid || null;
  if (fresh) newGame({ boot });
  showChange(fresh ? [] : catchUp);
}

/** the box's game, as it changes (long-poll) */
let serviceDown = false;
async function pollGame() {
  let wait = 0;
  try {
    const r = await fetch(`/api/game?client=${TAB}&kiosk=${isKiosk ? 1 : 0}${view.rev !== null ? '&since=' + view.rev : ''}`, { cache: 'no-store' });
    if (r.ok) {
      if (serviceDown) { serviceDown = false; toast(t('The box runs the game again'), 'info'); }
      applySnapshot(await r.json());
    } else {
      wait = 3000;
      if (!serviceDown && game) toast(t('The box\'s game service is restarting …'), 'bad', 4000);
      serviceDown = true;
    }
  } catch { wait = 2000; }
  setTimeout(pollGame, wait);
}

/** a different game (or none) from now on */
function newGame({ boot = false } = {}) {
  briefSeen = new Set(); closeBriefing();
  sel = null; mod = 1;
  lastMsgT = game && game.s.msg ? game.s.msg.t : 0;
  if (game) loadBests(game, gid);
  // the box's screen follows a game started on a phone
  if (mode === 'box' && isKiosk && game && !game.s.matchOver && page !== 'game' && (!boot || !location.hash || location.hash === '#/')) {
    stopIdle();
    location.hash = '#/game';
  }
}

/** after a change: sounds, effects and the caller for what happened, then the screen */
function showChange(entries) {
  const loud = entries.filter((e) => !e.silent);
  const shown = loud.length ? handleEvents(loud.flatMap((e) => e.events || [])) : false;
  if (loud.length) announceBests(shown);
  const s = game && game.s;
  if (s && s.msg && s.msg.t > lastMsgT) { lastMsgT = s.msg.t; if (!shown) toast(tr(s.msg.text), s.msg.kind); }
  if (page === 'game') renderGame();
}

/**
 * Sounds and the caller of a game play on the screen that hosts it (fallback), or – when the box
 * runs it – on the box's own screen, and on the device that started it while the box's screen is off.
 * Effects show everywhere. The setting "Game sounds on this screen" overrides it.
 */
function soundHere() {
  const pref = getSettings().gameSound;
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  if (mode === 'tab') return !!(host && host.game);
  return isKiosk || (view.leader === DEVICE && !view.kiosk);
}
// A page opened without a tap (e.g. after reopening the browser mid-game) may not play sound yet:
// say so once instead of staying silent. The kiosk's browser allows sound without a tap.
let soundHint = false;
function soundBlocked() {
  if (isKiosk || soundHint || !getSettings().sound) return;
  const ua = navigator.userActivation;
  if (ua && !ua.hasBeenActive) { soundHint = true; toast(t('Tap the screen to hear the game'), 'info'); }
}
const sfx = (...a) => { if (soundHere()) { soundBlocked(); play(...a); } };
const say = (...a) => { if (soundHere()) { soundBlocked(); call(...a); } };

// ------------------------------------------------------------------ events -> sounds, effects, caller
const PRIORITY = ['match', 'place', 'leg', 'bulloff', 'checkout', '180', 'shanghai', 'whitehorse', 'killer', 'gotcha', 'out',
  'bust', 'halved', 'fail', 'marks', 'score', 'hit'];

/** Returns true if a big on-screen effect was shown (then the plain toast is skipped). */
function handleEvents(evts) {
  if (!evts.length || !game) return false;
  const G = game.constructor, nm = (i) => game.name(i), x01 = G.stype === 'x01';
  for (const e of evts) if (e.type === 'dart') sfx('dart', e.d);
  const top = PRIORITY.map((t) => evts.find((e) => e.type === t)).find(Boolean);
  let shown = false;
  if (top) {
    switch (top.type) {
      case 'match':
        sfx('match');
        shown = celebrate(G.training ? t('Session complete') : t(game.teamMode ? '{name} win!' : '{name} wins!', { name: nm(top.i) }), 'win', { confetti: !G.training, sub: tr(G.title), ms: 2800 });
        say(callerParts('match', nm(top.i), x01, !!G.training));
        break;
      case 'place':
        sfx('leg');
        shown = celebrate(t('{name} – place {n}', { name: nm(top.i), n: top.place }), 'win', { ms: 2400 });
        break;
      case 'leg':
        sfx('leg');
        shown = celebrate(t(game.teamMode ? '{name} win the leg' : '{name} wins the leg', { name: nm(top.i) }), 'win', { ms: 2200 });
        say(callerParts('leg', nm(top.i), x01));
        break;
      case 'bulloff':
        sfx('leg');
        shown = celebrate(t('{name} throws first', { name: nm(top.i) }), 'good', { sub: t('Bull-off'), ms: 2000 });
        say(callerParts('bulloff', nm(top.i)));
        break;
      case 'checkout': sfx('checkout'); shown = celebrate(t('Checkout {n}', { n: top.value }), 'great'); say(callerParts('checkout')); break;
      case '180': sfx('oneEighty'); shown = celebrate('180', 'great', { confetti: true, sub: t('ONE HUNDRED AND EIGHTY') }); say(callerParts('oneEighty')); break;
      case 'shanghai': sfx('special'); shown = celebrate('Shanghai!', 'great', { confetti: true }); say(callerParts('shanghai')); break;
      case 'whitehorse': sfx('special'); shown = celebrate(t('White horse'), 'great', { sub: t('9 marks') }); say(callerParts('whitehorse')); break;
      case 'killer': sfx('special'); shown = celebrate(t('{name} is a killer', { name: nm(top.i) }), 'great'); say(callerParts('killer', nm(top.i))); break;
      case 'gotcha': sfx('special'); shown = celebrate('Gotcha!', 'great', { sub: t('{name} back to zero', { name: nm(top.victim) }) }); break;
      case 'out': sfx('out'); shown = celebrate(t('{name} is out', { name: nm(top.i) }), 'bad', { ms: 1500 }); say(callerParts('out', nm(top.i))); break;
      case 'bust': sfx('bust'); shown = celebrate(t('Bust'), 'bad', { ms: 1300 }); say(callerParts('bust')); break;
      case 'halved': sfx('fail'); shown = celebrate(t('Halved!'), 'bad', { ms: 1300 }); break;
      case 'fail': sfx('fail'); break;
      case 'marks': sfx('big'); shown = celebrate(t('{n} marks', { n: top.marks }), 'good', { ms: 1300 }); break;
      case 'score':
        if (top.points >= 100) { sfx('big'); shown = celebrate(String(top.points), 'good', { ms: 1300, sub: top.points >= 140 ? t('TON FORTY PLUS') : t('TON PLUS') }); }
        say(callerParts('score', top.points));
        break;
      case 'hit': sfx('hit'); break;
      default: break;
    }
  }
  const turn = evts.filter((e) => e.type === 'turn').pop();
  if (turn && turn.call) {
    const m = /, you require (\d+)$/.exec(turn.call);       // engine says "Name, you require N"
    if (m) say(callerParts('require', turn.who || nm(turn.i), +m[1]), { interrupt: false });
    const tg = /^target (\S+)$/.exec(turn.call);              // precision: the next random target
    if (tg) say(callerParts('target', tg[1]), { interrupt: false });
  }
  return shown;
}

// ------------------------------------------------------------------ personal bests (records.js)
// The bests of every person before this game; a live record they beat (highest visit, checkout,
// best 501 leg) is celebrated once per game, the rest show on the results screen.
const pb = { gid: null, base: {}, shown: {} };
async function loadBests(g, id) {
  pb.gid = id; pb.base = {}; pb.shown = {};
  await Promise.all(g.people.filter((p) => !p.bot).map(async (p) => {
    let h = [];
    try { h = await api.get('history?player=' + encodeURIComponent(p.id)); } catch { /* offline */ }
    if (pb.gid === id) pb.base[p.id] = personalBests(h, p.id);
  }));
}

/** new bests of this game per person: [{name, pid, id, v, prev}] (only = 'live' while it runs) */
function gameBests(only) {
  if (!game || !gid || pb.gid !== gid) return [];
  const out = [];
  game.people.forEach((p, k) => {
    if (p.bot || !pb.base[p.id]) return;
    const vals = recordValues(game.constructor.stype, game.summary(k), { cfg: game.cfg });
    for (const nb of newBests(pb.base[p.id], vals, only)) out.push({ name: p.name, pid: p.id, ...nb });
  });
  return out;
}

function announceBests(shownAlready) {
  const fresh = gameBests('live').filter((b) => {
    const seen = pb.shown[b.pid] || (pb.shown[b.pid] = {});
    if (seen[b.id]) return false;
    seen[b.id] = true;
    return true;
  });
  if (!fresh.length) return;
  const b = fresh[0];
  setTimeout(() => {
    sfx('special');
    celebrate(t('Personal best!'), 'great', { confetti: true, sub: `${b.name} · ${t(RECORD_BY_ID[b.id].label)}: ${b.v}`, ms: 2600 });
    say(callerParts('pb', b.name), { interrupt: false });
  }, shownAlready ? 2300 : 300);
}

const fmtRecord = (id, v) => (id === 'avg' || id === 'mpr' ? (+v).toFixed(2) : String(v));
function bestsBox() {
  const list = gameBests('');
  if (!list.length) return '';
  return `<div class="card pb-box" style="max-width:760px;margin:12px auto 0"><h3>🏆 ${t('New personal bests')}</h3><ul class="pb-list">${list.map((b) =>
    `<li><b>${esc(b.name)}</b> – ${esc(t(RECORD_BY_ID[b.id].label))}: <b>${fmtRecord(b.id, b.v)}</b> <span class="mut">(${t('before: {v}', { v: fmtRecord(b.id, b.prev) })})</span></li>`).join('')}</ul></div>`;
}

function inputDart(d) {
  closeBriefing();
  if (sel !== null) { const i = sel; sel = null; send({ action: 'correct', index: i, dart: d }); }
  else if (botTurn()) toast(t('{name} is throwing', { name: game.throwerName() }));
  else send({ action: 'dart', dart: d });
}
function undoAction() { sel = null; send({ action: 'undo' }); }
function nextAction() { sel = null; if (botTurn()) toast(t('{name} is throwing', { name: game.throwerName() })); else send({ action: 'next' }); }

// ------------------------------------------------------------------ Autodarts board input
const board = { on: store.get('board', true), st: null, seq: null, health: null, takeoutSince: 0 };
const TAKEOUT_STUCK_MS = 20000;
const isTakeout = (st) => !!(st && st.status && st.status.startsWith('takeout'));
const takeoutStuck = () => board.takeoutSince > 0 && Date.now() - board.takeoutSince > TAKEOUT_STUCK_MS;

function boardChip() {
  const c = document.getElementById('boardchip');
  if (!boardCounts()) { c.className = 'chip'; c.textContent = t('Board off'); return; }
  const st = board.st, h = board.health;
  if (!st) { c.className = 'chip wait'; c.textContent = t('Board …'); return; }
  if (!st.ok) { c.className = 'chip err'; c.textContent = t('Board offline'); return; }
  if (h && h.ok && h.calibrating) { c.className = 'chip wait'; c.textContent = t('Board: calibrating …'); return; }
  if (h && h.ok && h.calibrated === false) { c.className = 'chip err'; c.textContent = t('Board: not calibrated'); return; }
  const cam = boardWarning(h, 'camera');
  if (cam) { c.className = 'chip err'; c.textContent = t('Board: camera {n} not working', { n: cam.cam }); return; }
  if (boardWarning(h, 'hand')) { c.className = 'chip err'; c.textContent = t('Board sees a hand – tap'); return; }
  if (st.running === false) { c.className = 'chip wait'; c.textContent = t('Board: stopped'); return; }
  if (isTakeout(st)) {
    const stuck = takeoutStuck();
    c.className = 'chip ' + (stuck ? 'err' : 'wait');
    c.textContent = stuck ? t('Takeout stuck? Tap') : t('Board: takeout');
    return;
  }
  if (boardWarning(h, 'recalibrate') && !st.throws.length) { c.className = 'chip wait'; c.textContent = t('Board: calibration advised'); return; }
  c.className = 'chip on';
  c.textContent = t('Board on · {n} in board', { n: st.throws.length });
}

/** a warning of the box's board watch (camera, hand, recalibrate), or undefined */
const boardWarning = (h, kind) => (h && h.ok && Array.isArray(h.warnings) ? h.warnings.find((w) => w.kind === kind) : undefined);

document.getElementById('boardchip').onclick = () => openBoardPanel();

// The slower health check (calibration, cameras) feeds the chip even while the panel is closed.
async function pollBoardHealth() {
  try {
    if (boardCounts() && !boardPanel.open) board.health = await api.get('board/status');
  } catch { board.health = null; } finally {
    boardChip();
    setTimeout(pollBoardHealth, 6000);
  }
}

// ------------------------------------------------------------------ board panel (status, reset, calibrate)
const boardPanel = { open: false, timer: null, imgTimer: null, busy: '', lastSrc: '' };

function openBoardPanel() {
  let el = document.getElementById('boardpanel');
  if (!el) {
    el = document.createElement('div');
    el.id = 'boardpanel';
    el.innerHTML = '<div class="bp-sheet" role="dialog" aria-modal="true"></div>';
    el.onclick = (e) => { if (e.target === el) closeBoardPanel(); };
    document.body.appendChild(el);
  }
  el.hidden = false;
  boardPanel.open = true;
  renderBoardSheet(board.health);
  refreshBoardPanel();
  refreshBoardImage();
}

function closeBoardPanel() {
  boardPanel.open = false;
  clearTimeout(boardPanel.timer); clearTimeout(boardPanel.imgTimer);
  const el = document.getElementById('boardpanel');
  if (el) el.hidden = true;
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && boardPanel.open) closeBoardPanel(); });

async function refreshBoardPanel() {
  clearTimeout(boardPanel.timer);
  if (!boardPanel.open) return;
  try { board.health = await api.get('board/status'); } catch { board.health = { ok: false }; }
  if (!boardPanel.open) return;
  renderBoardSheet(board.health);
  boardChip();
  boardPanel.timer = setTimeout(refreshBoardPanel, board.health && board.health.calibrating ? 1000 : 2000);
}

// Camera picture: loaded off-screen and swapped in, so it never flickers
function refreshBoardImage() {
  clearTimeout(boardPanel.imgTimer);
  if (!boardPanel.open) return;
  const next = new Image();
  next.onload = () => {
    boardPanel.lastSrc = next.src;
    const box = document.querySelector('#boardpanel .bp-cam');
    if (box) { box.querySelector('img').src = next.src; box.classList.remove('nocam'); }
    boardPanel.imgTimer = setTimeout(refreshBoardImage, 1500);
  };
  next.onerror = () => {
    boardPanel.lastSrc = '';
    const box = document.querySelector('#boardpanel .bp-cam');
    if (box) box.classList.add('nocam');
    boardPanel.imgTimer = setTimeout(refreshBoardImage, 4000);
  };
  next.src = 'api/board/image?t=' + Date.now();
}

function boardHeadline(h) {
  if (!h) return ['wait', '…', t('Checking the board …'), ''];
  if (!h.ok) return ['err', '⚠', t('Board manager not reachable'), t('Is Autodarts running on the box? A restart of the box usually helps.')];
  if (h.calibrating) return ['wait', '🎯', t('Calibrating …'), t('Keep the board empty until it is finished.')];
  if (h.calibrated === false) return ['err', '⚠', t('Not calibrated'), t('Take all darts out of the board and press Calibrate.')];
  const cam = boardWarning(h, 'camera');
  if (cam) return ['err', '📷', t('Camera {n} delivers no picture', { n: cam.cam }), t('Check its USB cable, then press Restart cameras.')];
  const hand = boardWarning(h, 'hand');
  if (hand) {
    return ['err', '✋', t('The board keeps seeing a hand'), hand.restarted
      ? t('The box restarted the detection, but the board still sees one. A light shining on the board can cause this – switch it off, or press Restart detection.')
      : t('Nothing in front of the board? Press Restart detection. A light shining on the board can cause this.')];
  }
  if (h.running === false) return ['wait', '⏸', t('Detection is stopped'), t('Press Start to detect darts again.')];
  if (isTakeout(h)) {
    return takeoutStuck()
      ? ['err', '✋', t('Takeout seems stuck'), t('All darts out of the board? Then press Reset.')]
      : ['wait', '✋', t('Takeout – pull the darts'), t('Detection continues once the board is empty.')];
  }
  return ['ok', '✓', t('Ready – throw!'), h.throws && h.throws.length ? t('{n} darts in the board', { n: h.throws.length }) : t('Board is empty.')];
}

function renderBoardSheet(h) {
  const sheet = document.querySelector('#boardpanel .bp-sheet');
  if (!sheet) return;
  const [kind, icon, title, sub] = boardHeadline(h);
  const ok = !!(h && h.ok);
  const busy = boardPanel.busy;
  const yes = (b) => (b ? `<span class="good">${t('yes')}</span>` : `<span class="bad">${t('no')}</span>`);
  const cams = ok && h.cams && h.cams.length ? h.cams.map((c, i) => {
    const cls = c.failed || !c.calibrated ? 'bad' : c.calibrating ? 'wait' : 'good';
    const what = c.calibrating ? t('calibrating') : c.failed ? t('failed') : c.calibrated ? '✓' : t('not calibrated');
    const err = c.calibrated && c.error_px !== null && c.error_px !== undefined ? ` · ${c.error_px} px` : '';
    return `<span class="bp-camchip ${cls}" title="${esc(t('Calibration error (lower is better)'))}">${t('Cam {n}', { n: i + 1 })}: ${what}${err}${c.fps ? ` · ${c.fps} fps` : ''}</span>`;
  }).join('') : '';
  const inBoard = ok && h.throws && h.throws.length ? h.throws.map((d) => esc(label(d))).join(' · ') : '';
  const recal = boardWarning(h, 'recalibrate');
  const fixed = ok && Array.isArray(h.fixes) && h.fixes.length ? h.fixes.slice(-3).reverse().map((f) => {
    const when = new Date(f.t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `${when} ${esc(f.what === 'hand' ? t('detection restarted (hand seen)') : t('stuck takeout reset'))}${f.ok ? '' : ' ' + esc(t('(failed)'))}`;
  }).join(' · ') : '';
  const dis = (cond) => (cond ? '' : 'disabled');
  sheet.innerHTML = `
    <div class="bp-head"><h2>${t('Autodarts board')}</h2><button class="ghost bp-x" data-bp="close" aria-label="${esc(t('Close'))}">✕</button></div>
    <div class="bp-status ${kind}"><span class="bp-icon">${icon}</span><div><b>${esc(title)}</b>${sub ? `<div class="mut">${esc(sub)}</div>` : ''}</div></div>
    <div class="bp-cam ${boardPanel.lastSrc ? '' : 'nocam'}"><img alt="${esc(t('Live camera picture'))}" ${boardPanel.lastSrc ? `src="${boardPanel.lastSrc}"` : ''}><span class="mut">${t('No camera picture')}</span></div>
    ${ok ? `<div class="bp-facts">
      <div>${t('Detection')}: ${h.running === false ? `<span class="wait">${t('stopped')}</span>` : `<span class="good">${t('running')}</span>`}</div>
      <div>${t('Calibrated')}: ${h.calibrated === null || h.calibrated === undefined ? '–' : yes(h.calibrated)}</div>
      ${inBoard ? `<div>${t('In the board')}: ${inBoard}</div>` : ''}
      ${h.version ? `<div class="mut">${t('Board manager')} ${esc(h.version)}${h.cpu !== null && h.cpu !== undefined ? ` · CPU ${h.cpu}%` : ''}</div>` : ''}
    </div>` : ''}
    ${cams ? `<div class="bp-cams">${cams}</div>` : ''}
    ${recal ? `<p class="bp-note">⚠ ${esc(t('{rate} % of the last {n} darts the board saw had to be corrected by hand. Calibrating usually helps.', { rate: recal.rate, n: recal.darts }))}</p>` : ''}
    ${fixed ? `<p class="mut"><small>${t('Fixed by the box')}: ${fixed}</small></p>` : ''}
    <div class="bp-actions">
      ${boardWarning(h, 'hand') ? `<button class="primary" data-bp="redetect" ${dis(!busy)}>${busy === 'redetect' ? '…' : t('⟳ Restart detection')}<small>${t('stop and start')}</small></button>` : ''}
      <button class="primary" data-bp="reset" ${dis(ok && !busy)}>${busy === 'reset' ? '…' : t('↺ Reset')}<small>${t('stuck takeout, wrong darts')}</small></button>
      <button data-bp="calibrate" ${dis(ok && !busy && !h.calibrating)}>${busy === 'calibrate' ? '…' : t('🎯 Calibrate')}<small>${t('board must be empty')}</small></button>
      ${ok && h.running === false
        ? `<button data-bp="start" ${dis(!busy)}>${busy === 'start' ? '…' : t('▶ Start detection')}</button>`
        : `<button data-bp="stop" ${dis(ok && !busy)}>${busy === 'stop' ? '…' : t('⏸ Stop detection')}</button>`}
      <button class="ghost" data-bp="restart" ${dis(ok && !busy)}>${busy === 'restart' ? '…' : t('⟳ Restart cameras')}</button>
    </div>
    <label class="setrow"><div><b>${t('Use the board in the playroom')}</b><div class="mut">${t('Off: enter darts by hand (this device only).')}</div></div>
      <input type="checkbox" class="switch" data-bp="toggle" ${boardCounts() ? 'checked' : ''}></label>
    <p class="mut bp-foot"><a href="http://${location.hostname}:3180/" target="_blank" rel="noopener">${t('Open the full board manager')} ↗</a></p>`;
  sheet.querySelectorAll('[data-bp]').forEach((b) => {
    const a = b.dataset.bp;
    if (a === 'toggle') b.onchange = () => setBoardOn(b.checked);
    else b.onclick = () => boardAction(a);
  });
}

const BOARD_CONFIRM = {
  calibrate: 'Calibrate the board now? Take all darts out first – it takes a few seconds.',
  restart: 'Restart the cameras? Detection pauses for a moment.',
  stop: 'Stop dart detection? Darts are then not recognised until you press Start.',
};

async function boardAction(a) {
  if (a === 'close') { closeBoardPanel(); return; }
  if (BOARD_CONFIRM[a] && !confirm(t(BOARD_CONFIRM[a]))) return;
  boardPanel.busy = a; renderBoardSheet(board.health);
  let r;
  try { r = await api.send('POST', 'board/' + a); } catch { r = { ok: false }; }
  boardPanel.busy = '';
  if (r.ok) {
    if (a === 'reset') { board.takeoutSince = 0; board.seen = null; }
    toast({ reset: t('Board reset'), calibrate: t('Calibration started'), start: t('Detection started'),
            stop: t('Detection stopped'), restart: t('Cameras restarting …'), redetect: t('Detection restarted') }[a], 'ok');
  } else {
    toast(t('The board manager did not accept that ({error})', { error: r.error || '?' }), 'err', 4000);
  }
  refreshBoardPanel();
}

/** do board darts count? For a running game on the box that is the game's switch, otherwise this device's */
const boardCounts = () => (mode === 'box' && game ? view.board : board.on);

function setBoardOn(on) {
  board.on = on; board.st = null;
  store.set('board', board.on);
  if (game) send({ action: 'board', on });                  // the running game follows (on the box: for every screen)
  boardChip();
  toast(board.on ? t('Automatic detection on') : t('Automatic detection off – enter darts manually'), 'info');
}

// While the box has a live connection to the board manager (its websocket), /api/board?since=N
// answers the moment something changes, so a dart shows at once; otherwise it is polled. Here it
// feeds the board chip and the idle screen – and the game when this tab hosts it (the box reads
// the board itself).
async function pollBoard() {
  let wait = 350;
  try {
    if (!boardCounts()) { board.seq = null; return; }
    let st;
    try {
      st = await api.get('board' + (board.seq !== null ? '?since=' + board.seq : ''));
    } catch { st = { ok: false, throws: [] }; wait = 1000; }
    board.seq = st.live && Number.isFinite(st.seq) ? st.seq : null;
    if (st.live) wait = 0;
    board.st = st;
    idleBoard(st);
    if (isTakeout(st)) { if (!board.takeoutSince) board.takeoutSince = Date.now(); } else board.takeoutSince = 0;
    if (mode === 'tab') tabHost().boardInput(st);                   // also between games: see Host.resetBoard
  } finally {
    boardChip();
    setTimeout(pollBoard, wait);
  }
}

// ------------------------------------------------------------------ phone remote: host side (when this tab hosts)
const remoteIn = { since: null };
async function pollRemote() {
  try {
    if (!host || !host.game) return;
    const r = await api.get('input?since=' + (remoteIn.since ?? 0));
    if (remoteIn.since === null) { remoteIn.since = r.seq; return; }
    for (const it of r.items) {
      remoteIn.since = Math.max(remoteIn.since, it.seq);
      if (it.action === 'dart' && it.dart) { if (!botTurn()) await host.action({ action: 'dart', dart: it.dart }); }
      else if (it.action === 'correct' && it.dart) await host.action({ action: 'correct', index: it.index, dart: it.dart });
      else if (it.action === 'undo') await host.action({ action: 'undo' });
      else if (it.action === 'next') { if (!botTurn()) await host.action({ action: 'next' }); }
    }
  } catch { /* server restarting */ } finally {
    setTimeout(pollRemote, 600);
  }
}

// ------------------------------------------------------------------ router
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  page = parts[0] || 'home';
  if (host) host.scheduleBot();                           // a tab host's bots only play while the game page is open
  remoteLast = ''; lastGameHTML = '';
  translateStatic();
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active',
    a.dataset.nav === page || (a.dataset.nav === 'home' && ['home', 'setup', 'game', 'remote', 'tournament'].includes(page))));
  $app.className = page === 'game' || page === 'remote' ? 'full' : '';
  ({ home: renderHome, setup: () => renderSetup(parts[1]), game: renderGame, remote: renderRemote,
     stats: () => renderStats(parts[1]), league: () => renderLeague(parts[1]), tournament: () => renderTournaments(parts[1]), trainer: () => renderTrainer(parts[1]), players: renderPlayers, settings: renderSettings }[page] || renderHome)();
}
window.addEventListener('hashchange', route);

// ------------------------------------------------------------------ home
async function renderHome() {
  let active = null;
  if (!game) { try { active = await api.get('active'); } catch { /* ignore */ } }
  const fresh = active && active.hostId !== TAB && Date.now() - active.beat < 8000;
  let banner = '';
  if (game) {
    const what = { game: `<b>${esc(tr(game.constructor.title))}</b>` };
    banner = `<div class="card resume"><div class="grow">${game.s.matchOver ? t('{game} is over – the result is open', what) : mode === 'box' ? t('{game} is running', what) : t('{game} is running here', what)}<br><span class="mut">${esc(tr(game.liveView().info))}</span></div>
      <a href="#/game"><button class="primary">${t('Back to game')}</button></a></div>`;
  } else if (active && active.game && !active.matchOver && (active.hostId !== 'box' || mode === 'tab')) {
    // a game a screen hosted (or, in a tab without the box's game service, one the box had run)
    banner = `<div class="card resume"><div class="grow"><b>${esc(tr(active.title))}</b> ${fresh ? t('is running on another screen') : t('was not finished')}<br>
      <span class="mut">${esc(tr(active.view && active.view.info))}</span></div>
      ${fresh ? `<a href="#/remote"><button class="primary">${t('Remote keypad')}</button></a>` : ''}
      <button id="takeover" class="${fresh ? '' : 'primary'}">${fresh ? t('Take over here') : t('Resume')}</button>
      ${fresh ? '' : `<button id="discard" class="ghost">${t('Discard')}</button>`}</div>`;
  }
  const hint = appHintText();
  if (hint !== null) banner += `<div class="card resume" id="apphint"><div class="grow">📲 <b>${t('Put the playroom on your home screen')}</b>${hint ? `<br><span class="mut">${esc(hint)}</span>` : ''}</div>
    ${installEvt ? `<button id="apphint-install" class="primary">${t('Install')}</button>` : ''}<button id="apphint-close" class="ghost" aria-label="${t('Close')}">✕</button></div>`;
  const tiles = (list) => list.map((G) => `<a class="tile" href="#/setup/${G.id}"><b>${esc(tr(G.title))}</b><span>${esc(tr(G.desc))}</span></a>`).join('');
  $app.innerHTML = `${banner}<div id="hometour"></div>
    <h2>${t('Games')}</h2><div class="grid">${tiles(GAMES)}<a class="tile tourtile" href="#/tournament"><b>🏆 ${t('Tournament')}</b><span>${t('Knockout, round robin or groups for 3 to 32 players – the box keeps the bracket.')}</span></a></div>
    <h2>${t('Training')}</h2><div class="grid">${tiles(TRAININGS)}</div>
    <footer class="about" id="about"></footer>`;
  renderAbout();
  homeTournaments();
  const tk = document.getElementById('takeover');
  if (tk) tk.onclick = () => { const g = restoreGame(active.game); if (g) { hostGame(g); location.hash = '#/game'; } };
  const hc = document.getElementById('apphint-close');
  if (hc) hc.onclick = () => { store.set('apphint', 'off'); document.getElementById('apphint').remove(); };
  const hi = document.getElementById('apphint-install');
  if (hi) hi.onclick = async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; store.set('apphint', 'off'); renderHome(); };
  const dc = document.getElementById('discard');
  if (dc) dc.onclick = async () => { if (confirm(t('Discard the unfinished game?'))) { await api.send('DELETE', 'active'); renderHome(); } };
}

// "Add to home screen" hint on phones (the box serves plain http, so browsers only offer a shortcut;
// iPhones open it full screen). Returns the how-to text, '' when a real install button exists, or null.
const UA = navigator.userAgent;
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/.test(UA);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (page === 'home') renderHome(); });
function appHintText() {
  if (STANDALONE || isKiosk || store.get('apphint', '') === 'off' || !(IS_IOS || IS_ANDROID || installEvt)) return null;
  if (installEvt) return '';
  return IS_IOS ? t('Safari: tap Share (the square with the arrow) → "Add to Home Screen". It then opens like an app.')
    : t('Chrome: tap ⋮ at the top right → "Add to Home screen".');
}

async function renderAbout() {
  let a;
  try { a = await api.get('about'); } catch { return; }
  const el = document.getElementById('about');
  if (!el) return;
  const hub = `http://${location.hostname}/#system`;
  el.innerHTML = [
    a.version ? `Dartbox ${esc(a.version)}` : '',
    a.update_available ? `<a href="${hub}">⬆️ ${t('Update {tag} available', { tag: esc(a.update_tag) })}</a>` : '',
    a.support_url ? `<a class="coffee" href="${esc(a.support_url)}" target="_blank" rel="noopener">${t('☕ Buy me a coffee')}</a>` : '',
  ].filter(Boolean).join(' · ');
}

// ------------------------------------------------------------------ setup
async function renderSetup(id) {
  const G = BY_ID[id];
  if (!G) { location.hash = '#/'; return; }
  let players = [];
  try { players = await api.get('players'); } catch { /* offline */ }
  const known = new Map(players.map((p) => [p.id, p]));
  const who = (pid) => known.get(pid) || botPlayer(pid, t);          // a remembered player or a bot ('bot:club:1')
  let chosen = store.get('lastPlayers.' + id, store.get('lastPlayers', [])).filter((pid) => who(pid));
  const cfg = { ...Object.fromEntries(G.settings.map((s) => [s.key, s.default])), ...store.get('cfg.' + id, {}) };
  const fromLeague = sessionStorage.getItem('leagueNext') === id;
  sessionStorage.removeItem('leagueNext');
  let leagueOn = fromLeague || store.get('leagueOn.' + id, false);
  let trainerExtra = null;                       // a trainer drill opened here to change its settings
  try { const tn = JSON.parse(sessionStorage.getItem('trainerNext') || 'null'); if (tn && tn.id === id) trainerExtra = tn.extra; } catch { /* ignore */ }
  sessionStorage.removeItem('trainerNext');
  // optional extras, off unless switched on (remembered per game): bull-off, fair start (X01)
  let bullOn = store.get('bullOff.' + id, false);
  let hcpOn = store.get('hcp.' + id, false);
  const avgs = new Map();                        // pid -> 3-dart average for the fair start (null = unknown)
  const hcpEdit = {};                            // start scores changed by hand
  let avgLoading = false;
  const loadAvgs = async () => {
    const missing = chosen.filter((pid) => !avgs.has(pid));
    if (!missing.length || avgLoading) return;
    avgLoading = true;
    await Promise.all(missing.map(async (pid) => {
      let h = [];
      if (known.has(pid)) { try { h = await api.get('history?player=' + encodeURIComponent(pid)); } catch { /* offline */ } }
      avgs.set(pid, averageOf(pid, h));
    }));
    avgLoading = false;
    draw();
  };
  const handicapStarts = () => {
    const start = +cfg.start;
    const fair = fairStarts(start, Object.fromEntries(chosen.map((pid) => [pid, avgs.get(pid) ?? null])));
    for (const [pid, v] of Object.entries(hcpEdit)) if (pid in fair) fair[pid] = Math.min(start, Math.max(2, v));
    return fair;
  };

  const draw = () => {
    const pool = players.filter((p) => !chosen.includes(p.id));
    const count = chosen.length;
    const teams = G.teams ? +cfg.teams || 0 : 0;
    const okCount = count >= Math.max(G.minPlayers, teams) && count <= G.maxPlayers;
    // league: any match game, people only, at least two sides
    const lgOk = !G.training && count >= 2 && chosen.every((pid) => known.has(pid));
    const bullOk = !G.training && (teams >= 2 ? Math.min(teams, count) : count) >= 2;
    const hcpOk = G.stype === 'x01' && !G.training && teams < 2 && count >= 2 && !(lgOk && leagueOn);
    const hcp = hcpOk && hcpOn ? handicapStarts() : null;
    if (hcp) loadAvgs();
    const hcpCell = (pid) => {
      if (!hcp) return '';
      const a = avgs.get(pid);
      return `<span class="hcp"><input type="number" inputmode="numeric" data-hcp="${esc(pid)}" min="2" max="${+cfg.start}" value="${hcp[pid]}" aria-label="${esc(t('Start score'))}">
        <small class="mut">${avgs.has(pid) ? (a ? `⌀ ${Math.round(a)}` : t('no average yet')) : '…'}</small></span>`;
    };
    const teamTag = (k) => (teams >= 2 ? `<span class="chip team t${k % teams}">${t('Team {n}', { n: (k % teams) + 1 })}</span>` : '');
    $app.innerHTML = `
      <h1>${esc(tr(G.title))} ${G.training ? `<span class="chip">${t('Training')}</span>` : ''}</h1>
      <p class="mut" style="margin-top:-8px">${esc(tr(G.desc))}</p>
      <div class="setup">
        <div class="card">
          <h3>${t('Players')} <span class="mut">(${G.minPlayers === G.maxPlayers ? G.minPlayers : `${G.minPlayers}–${G.maxPlayers}`})</span></h3>
          ${teams >= 2 ? `<p class="mut" style="margin:0 0 6px">${t('Players are dealt into teams in list order and throw in that order – use ↑ ↓ to change teams.')}</p>` : ''}
          <ul class="plist">${chosen.map((pid, k) => `<li><span class="mut">${k + 1}.</span><span class="nm">${esc(who(pid).name)}</span>${teamTag(k)}${hcpCell(pid)}
            <button data-up="${k}" ${k ? '' : 'disabled'}>↑</button><button data-dn="${k}" ${k < count - 1 ? '' : 'disabled'}>↓</button><button data-rm="${k}">✕</button></li>`).join('')
            || `<li class="mut">${t('Tap names below to add players')}</li>`}</ul>
          <div class="row" style="margin-top:8px"><button id="shuffle" ${count > 1 ? '' : 'disabled'}>${t('🔀 Shuffle order')}</button></div>
          <div class="pchips">${pool.map((p) => `<button class="pchip" data-add="${p.id}">+ ${esc(p.name)}</button>`).join('')}</div>
          <form id="newp" class="row"><input type="text" id="newname" placeholder="${t('New player name')}" maxlength="24" autocomplete="off" style="flex:1"><button>${t('Add')}</button></form>
          <h4 class="bothead">${t('Computer opponents')}</h4>
          <div class="pchips">${BOT_LEVELS.map((l) => `<button class="pchip bot" data-bot="${l.id}">+ ${esc(t(l.name))} <small>⌀ ${l.avg}</small></button>`).join('')}</div>
        </div>
        <div class="card">
          <h3>${t('Settings')}</h3>
          ${G.settings.map((s) => `<div class="setting"><label>${esc(tr(s.label))}</label><select data-set="${s.key}">${
            s.options.map(([v, l], k) => `<option value="${k}" ${String(v) === String(cfg[s.key]) ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></div>`).join('')
            || `<p class="mut">${t('No settings.')}</p>`}
          ${lgOk ? `<label class="setrow lgtoggle"><div><b>🏅 ${t('League game')}</b><div class="mut">${t('Counts for the league table.')} <a href="#/league">${t('Table')}</a></div></div>
            <input type="checkbox" class="switch" id="lgon" ${leagueOn ? 'checked' : ''}></label>` : ''}
          ${hcpOk ? `<label class="setrow"><div><b>${t('Handicap (fair start)')}</b><div class="mut">${t('Weaker players start lower, by their measured 3-dart averages. Every start score can be changed in the player list.')}</div></div>
            <input type="checkbox" class="switch" id="hcpon" ${hcpOn ? 'checked' : ''}></label>` : ''}
          ${G.stype === 'x01' && !G.training && hcpOn && lgOk && leagueOn ? `<p class="mut">${t('League games are played without handicap.')}</p>` : ''}
          ${bullOk ? `<label class="setrow"><div><b>🎯 ${t('Bull-off')}</b><div class="mut">${t('Before the first leg everyone throws one dart at the bull – the closest starts.')}</div></div>
            <input type="checkbox" class="switch" id="bullon" ${bullOn ? 'checked' : ''}></label>` : ''}
          <button id="start" class="primary" style="width:100%;margin-top:6px" ${okCount ? '' : 'disabled'}>${t('Start {game}', { game: esc(tr(G.title)) })}</button>
          ${okCount ? '' : `<p class="mut">${t('Choose {n} player(s).', { n: `${Math.max(G.minPlayers, teams)}${G.maxPlayers > Math.max(G.minPlayers, teams) ? `–${G.maxPlayers}` : ''}` })}</p>`}
        </div>
      </div>`;
    $app.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { if (chosen.length < G.maxPlayers) { chosen.push(b.dataset.add); draw(); } });
    $app.querySelectorAll('[data-bot]').forEach((b) => b.onclick = () => {
      if (chosen.length >= G.maxPlayers) return;
      let n = 1;
      while (chosen.includes(`bot:${b.dataset.bot}:${n}`)) n++;
      chosen.push(`bot:${b.dataset.bot}:${n}`);
      draw();
    });
    $app.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { chosen.splice(+b.dataset.rm, 1); draw(); });
    $app.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => { const k = +b.dataset.up; [chosen[k - 1], chosen[k]] = [chosen[k], chosen[k - 1]]; draw(); });
    $app.querySelectorAll('[data-dn]').forEach((b) => b.onclick = () => { const k = +b.dataset.dn; [chosen[k + 1], chosen[k]] = [chosen[k], chosen[k + 1]]; draw(); });
    $app.querySelectorAll('[data-set]').forEach((el) => el.onchange = () => {
      const s = G.settings.find((x) => x.key === el.dataset.set);
      cfg[s.key] = s.options[+el.value][0];
      if (s.key === 'teams' || s.key === 'start') draw();
    });
    const lgon = document.getElementById('lgon');
    if (lgon) lgon.onchange = () => { leagueOn = lgon.checked; draw(); };
    const hcpon = document.getElementById('hcpon');
    if (hcpon) hcpon.onchange = () => { hcpOn = hcpon.checked; draw(); };
    const bullon = document.getElementById('bullon');
    if (bullon) bullon.onchange = () => { bullOn = bullon.checked; };
    $app.querySelectorAll('[data-hcp]').forEach((el) => el.onchange = () => {
      const v = Math.round(+el.value);
      if (Number.isFinite(v) && v >= 2) hcpEdit[el.dataset.hcp] = v; else delete hcpEdit[el.dataset.hcp];
      draw();
    });
    document.getElementById('shuffle').onclick = () => { chosen.sort(() => Math.random() - 0.5); draw(); };
    document.getElementById('newp').onsubmit = async (e) => {
      e.preventDefault();
      const name = document.getElementById('newname').value.trim();
      if (!name) return;
      const p = await api.send('POST', 'players', { name });
      if (!p.id) { toast(p.error || t('Could not add player'), 'bad'); return; }
      if (!known.has(p.id)) { players.unshift(p); known.set(p.id, p); }
      if (!chosen.includes(p.id) && chosen.length < G.maxPlayers) chosen.push(p.id);
      draw();
      document.getElementById('newname').focus();
    };
    document.getElementById('start').onclick = async () => {
      store.set('cfg.' + id, cfg);
      store.set('lastPlayers.' + id, chosen);
      store.set('lastPlayers', chosen);
      api.send('POST', 'players/touch', { ids: chosen.filter((pid) => known.has(pid)) });
      if (game && !game.s.matchOver && !confirm(t('A game is running here. Replace it?'))) return;
      store.set('leagueOn.' + id, leagueOn);
      store.set('bullOff.' + id, bullOn);
      store.set('hcp.' + id, hcpOn);
      hostGame(new G({ ...cfg, ...(lgOk && leagueOn ? { league: true } : {}), ...(trainerExtra && chosen.length === 1 ? trainerExtra : {}),
        ...(bullOk && bullOn ? { bullOff: true } : {}), ...(hcp ? { starts: hcp } : {}) }, chosen.map(who)));
      prefetchNames();
      location.hash = '#/game';
    };
  };
  draw();
}

// ------------------------------------------------------------------ scoreboard (shared by host and remote)
function scoreboardHTML(v, visit, opts = {}) {
  const cols = v.cols.map((c) => `<div class="pcol ${c.active ? 'active' : ''} ${c.out ? 'out' : ''} ${c.winner ? 'winner' : ''}">
      ${c.legs || c.sets ? `<div class="legs">${c.sets ? `S ${c.sets} · ` : ''}L ${c.legs}</div>` : ''}
      <div class="nm">${esc(c.name)}</div>${c.place ? `<div class="sub tag">${t('Place {n}', { n: c.place })}</div>` : ''}${c.up ? `<div class="up">🎯 ${esc(c.up)}</div>` : ''}<div class="big">${esc(c.big)}</div>
      ${c.sub.filter(Boolean).map((x) => `<div class="sub ${x === 'KILLER' ? 'tag' : ''}">${esc(tr(x))}</div>`).join('')}</div>`).join('');
  let grid = '';
  if (v.grid) {
    const act = v.cols.findIndex((c) => c.active);
    grid = `<table class="cgrid"><tr><th></th>${v.cols.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>
      ${v.grid.rows.map((r) => `<tr class="${r.dead ? 'dead' : ''}"><td class="lbl">${esc(r.label)}</td>${
        r.cells.map((x, i) => `<td class="${i === act ? 'curc' : ''}">${esc(x)}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  const slots = [0, 1, 2].map((k) => {
    const d = visit[k];
    return `<div class="slot ${d ? '' : 'empty'} ${opts.sel === k ? 'sel' : ''}" data-slot="${k}">${d ? esc(label(d)) : '–'}</div>`;
  }).join('');
  const sum = visit.reduce((a, d) => a + score(d), 0);
  return `<div class="board">${cols}</div>${grid}
    <div class="visitbar">${slots}<div class="visitsum">${visit.length ? sum : ''}</div><div class="hint">${esc(tr(v.hint || ''))}</div></div>`;
}

function keypadHTML() {
  const nums = Array.from({ length: 20 }, (_, k) => k + 1);
  return `<div class="keypad">
    ${nums.map((n) => `<button data-n="${n}">${n}</button>`).join('')}
    <button data-n="25" data-m="1">25</button><button data-n="25" data-m="2">Bull</button>
    <button class="mod" data-mod="2">${t('Double')}</button>
    <button class="mod" data-mod="3">${t('Treble')}</button>
    <button class="miss" data-n="0">${t('Miss')}</button>
    <button data-undo="1">${t('↶ Undo')}</button>
    <button class="next wide2" data-next="1">${t('Next ▶')}</button>
  </div>`;
}

/** update keypad labels for the current modifier without rebuilding it (taps never get lost) */
function refreshKeypad() {
  const pre = mod === 3 ? 'T' : mod === 2 ? 'D' : '';    // T/D are understood in German darts too
  $app.querySelectorAll('.keypad [data-n]').forEach((b) => {
    const n = +b.dataset.n;
    if (n >= 1 && n <= 20) b.textContent = pre + n;
  });
  $app.querySelectorAll('.keypad [data-mod]').forEach((b) => b.classList.toggle('on', +b.dataset.mod === mod));
}

function bindKeypad(send) {
  $app.querySelectorAll('[data-mod]').forEach((b) => b.onclick = () => { mod = mod === +b.dataset.mod ? 1 : +b.dataset.mod; refreshKeypad(); });
  $app.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => {
    const n = +b.dataset.n;
    let d;
    if (n === 0) d = { n: 0, m: 0 };
    else if (n === 25) d = { n: 25, m: mod === 2 ? 2 : +b.dataset.m };
    else d = { n, m: mod };
    mod = 1; refreshKeypad();
    send({ dart: d });
  });
  $app.querySelector('[data-undo]').onclick = () => { mod = 1; refreshKeypad(); send({ undo: true }); };
  $app.querySelector('[data-next]').onclick = () => { mod = 1; refreshKeypad(); send({ next: true }); };
  refreshKeypad();
}

function statusLine(s) {
  if (s.matchOver) return '';
  if (botTurn()) return t('{name} is throwing …', { name: game.throwerName() });
  if (s.legWinner !== null && s.legWinner !== undefined) return boardCounts() ? t('Leg over – pull the darts (or press Next) to start the next leg') : t('Leg over – press Next to start the next leg');
  if (s.visitClosed) return boardCounts() ? t('Pull the darts (or press Next)') : t('Press Next for the next player');
  return '';
}

// ------------------------------------------------------------------ game page (host)
let lastGameHTML = '';
async function renderGame() {
  if (!game && mode === 'tab') {
    let active = null;
    try { active = await api.get('active'); } catch { /* ignore */ }
    if (active && active.game && active.hostId !== TAB && Date.now() - active.beat < 8000) { location.hash = '#/remote'; return; }
    if (active && active.game && !active.matchOver) { const g = restoreGame(active.game); if (g) { hostGame(g); } }
  }
  if (!game) { location.hash = '#/'; return; }
  const G = game.constructor, s = game.s, v = game.liveView();
  if (s.matchOver) { lastGameHTML = ''; renderResults(); return; }
  if (!document.getElementById('gamepage')) {
    lastGameHTML = '';
    $app.innerHTML = `<div id="gamepage">
      <div class="gamehead"><span class="title" id="gtitle"></span><span class="info" id="ginfo"></span>
        <button id="briefbtn" class="ghost" hidden aria-label="${t('What to do')}">?</button><button id="endgame" class="ghost">${t('End')}</button></div>
      <div class="gamegrid" id="ggrid"><div class="gmain"><div id="sb"></div><div class="waiting" id="st"></div>${keypadHTML()}</div>
      <div class="gboard" id="gboard"></div></div></div>`;
    lastBoardHTML = '';
    bindKeypad((x) => {
      if (x.dart) inputDart(x.dart);
      else if (x.undo) undoAction();
      else if (x.next) nextAction();
    });
    document.getElementById('endgame').onclick = endGame;
    document.getElementById('briefbtn').onclick = () => { const b = briefingOf(game); if (b) showBriefing(b); };
  }
  const brief = briefingOf(game);
  document.getElementById('briefbtn').hidden = !brief;
  if (brief && !briefSeen.has(brief.key)) { briefSeen.add(brief.key); showBriefing(brief); }
  if (sel !== null && sel >= s.visit.length) sel = null;
  const html = scoreboardHTML(v, s.visit, { sel });
  document.getElementById('gtitle').textContent = tr(G.title);
  document.getElementById('ginfo').textContent = tr(v.info);
  document.getElementById('st').textContent = sel !== null ? t('Correcting dart {n} – choose the right segment', { n: sel + 1 }) : statusLine(s);
  if (html !== lastGameHTML) {
    const before = [...document.querySelectorAll('#sb .pcol .big')].map((e) => e.textContent);
    const visitBefore = document.querySelectorAll('#sb .slot:not(.empty)').length;
    lastGameHTML = html;
    document.getElementById('sb').innerHTML = html;
    document.querySelectorAll('#sb [data-slot]').forEach((el) => el.onclick = () => {
      const k = +el.dataset.slot;
      if (k < game.s.visit.length) { sel = sel === k ? null : k; renderGame(); }
    });
    // animated score change + "pop" for a new dart
    document.querySelectorAll('#sb .pcol .big').forEach((el, i) => {
      const a = before[i], b = el.textContent;
      if (a !== undefined && a !== b && /^\d+$/.test(a) && /^\d+$/.test(b)) tween(el, +a, +b);
    });
    if (getSettings().animations && s.visit.length > visitBefore && s.visit.length) {
      const slot = document.querySelector(`#sb [data-slot="${s.visit.length - 1}"]`);
      if (slot) slot.classList.add('pop');
    }
  }
  renderBoardPanel(s);
}

let lastBoardHTML = '';
function renderBoardPanel(s) {
  const st = getSettings(), grid = document.getElementById('ggrid'), panel = document.getElementById('gboard');
  if (!grid || !panel) return;
  const wide = innerWidth >= 1000;
  const show = st.boardView && (wide || st.boardOnSmall);
  grid.classList.toggle('withboard', show);
  panel.hidden = !show;
  if (!show) return;
  const html = boardSVG({
    hits: s.visit,
    targets: st.showTargets && game.canThrow() ? game.liveTargets() : [],
    animate: st.animations,
  });
  if (html !== lastBoardHTML) { lastBoardHTML = html; panel.innerHTML = html; }
}
addEventListener('resize', () => { if (page === 'game' && game) renderBoardPanel(game.s); });

async function endGame() {
  const G = game.constructor;
  if (game.s.playOn) {                  // playing on: stop, the places reached so far are saved
    if (!confirm(t('Stop playing on? The places decided so far are saved.'))) return;
    send({ action: 'stopplayon' });
    return;
  }
  const thrown = game.s.ps.some((p) => p.darts > 0 || p.attempts > 0);
  if (G.training && thrown) {
    if (!confirm(t('End the training session? The darts thrown so far are saved to your statistics.'))) return;
  } else if (!confirm(t('End this game without a result?'))) return;
  await send({ action: 'end' });       // a training session keeps its darts (see host.js)
  game = null;
  location.hash = '#/';
}

function renderResults() {
  const G = game.constructor, s = game.s, v = game.view();
  const order = s.ranking || [...Array(game.n).keys()];
  const pl = s.places || [], open = pl.filter((p) => p === null).length;
  const placeTxt = (i, k) => (G.training && game.n === 1 ? '' : !s.places ? k + 1 : pl[i] ?? '–');
  const nextPlace = openPlace(pl);
  $app.innerHTML = `
    <div class="card" style="max-width:760px;margin:0 auto">
      <h1>${G.training ? '🏆 ' + esc(t('Session complete')) : s.winner === null ? esc(t('Draw')) : '🏆 ' + esc(t(game.teamMode ? '{name} win!' : '{name} wins!', { name: game.name(s.winner) }))}</h1>
      <p class="mut">${esc(tr(G.title))} · ${esc(tr(v.info))}</p>
      <ul class="rank">${order.map((i, k) => {
        const c = v.cols[i];
        const lines = game.teamMode ? s.players[i].members.map((m) => `${game.people[m].name}: ${resultLine(m)}`) : [resultLine(i)];
        return `<li><span class="pos">${placeTxt(i, k)}</span><span class="grow"><b>${esc(c.name)}</b><br>
          ${lines.map((l) => `<span class="mut">${esc(l)}</span>`).join('<br>')}</span><b style="font-size:24px">${esc(c.big)}</b></li>`;
      }).join('')}</ul>
      <div class="row" style="margin-top:14px">
        ${game.canPlayOn() ? `<button id="playon" class="primary">${t('Play on for place {n}', { n: nextPlace })}</button>` : ''}
        ${game.cfg.tournament ? '' : `<button id="rematch" class="primary">${G.training ? t('Again') : t('Rematch')}</button>
        <a href="#/setup/${G.id}"><button>${t('Change settings')}</button></a>`}
        <button id="undoLast" class="ghost">${t('↶ Undo last dart')}</button>
        <button id="home" class="ghost">${t('Done')}</button>
      </div>
      ${open >= 2 ? `<p class="mut">${t('Places marked – are not played out. Play on to decide them, or leave them open: in the league only the decided places count.')}</p>` : ''}
      <p class="mut">${t('Results are saved to the statistics.')}</p>
    </div>
    ${game.cfg.tournament ? `<div id="tourbox" class="card tour-box" style="max-width:760px;margin:12px auto 0"></div>` : ''}
    ${bestsBox()}
    ${game.cfg.trainer ? `<div id="trainerbox" class="card tr-box" style="max-width:760px;margin:12px auto 0"></div>` : ''}
    ${game.cfg.league ? `<div id="leaguebox" class="card lg-box">${leagueBox.id === lastHistoryId && lastHistoryId ? leagueBox.html : ''}</div>` : ''}
    ${precisionBox()}
    ${resultsVisuals()}`;
  const rm = document.getElementById('rematch');
  if (rm) rm.onclick = () => {
    let players = s.players.length > 1 && !G.training ? [...s.players.slice(1), s.players[0]] : s.players;
    if (game.teamMode) {           // same teams, the next team starts
      const T = s.players.length;
      players = game.people.map((p) => ({ ...p, team: (s.players.findIndex((x) => x.team === p.team) + T - 1) % T }));
    }
    hostGame(new G({ ...game.cfg }, players));
    renderGame();
  };
  document.getElementById('undoLast').onclick = undoAction;
  const po = document.getElementById('playon');
  if (po) po.onclick = () => send({ action: 'playon' });
  hitMap(document.getElementById('reshits'), 'res-' + gid, resultScopes());
  if (game.cfg.league) fillLeagueBox();
  if (game.cfg.trainer) fillTrainerBox();
  if (game.cfg.tournament) fillTourBox();
  document.getElementById('home').onclick = async () => { await send({ action: 'close' }); game = null; location.hash = '#/'; };
}

const TRACE_LABEL = { x01: 'Points left (last leg)', cricket: 'Score (last leg)', atc: 'Targets done', killer: 'Lives',
  doubles: 'Hit % (running)', target: 'Hit % (running)', checkout: 'Successful finishes', bobs27: 'Score',
  golf: 'Strokes', scram: 'Score (last leg)', ninelives: 'Targets done', ladder121: 'Finish', jdc: 'Score', precision: 'Average distance (mm)' };

// ---- precision drills: the grouping of every player (precision.js)
const DRIFT = { out: 'too far out', in: 'too far in, towards the bull', cw: 'clockwise', ccw: 'anticlockwise', up: 'too high', down: 'too low', right: 'to the right', left: 'to the left' };
function precisionBox() {
  if (game.constructor.id !== 'precision') return '';
  const c = game.cfg, s = game.s, random = !!RANDOM[c.target];
  const bullFrame = c.target === 'Bull' || c.target === '25';
  const shape = c.target === 'rb' ? null : bedShape(c.target === 'rt' ? 'T20' : c.target === 'rd' ? 'D20' : c.target);
  const num = (v) => (getLang() === 'de' ? String(v).replace('.', ',') : String(v));
  const cells = game.people.map((person, i) => {
    const st = s.ps[i], g = grouping(st.offs || []);
    const lines = [`<p><b>${esc(person.name)}</b> · ${t('{p} of {max} points', { p: st.points, max: st.darts * 10 })}</p>`];
    if (!g) lines.push(`<p class="mut">${t('No dart measured – with the board off, typed darts count by the middle of their bed.')}</p>`);
    else {
      lines.push(`<p>${t('⌀ {d} mm from the spot', { d: num(g.avgDist.toFixed(1)) })} · ${t('{h} of {n} on the target', { h: st.hits, n: st.darts })}</p>`);
      if (g.n >= 6) lines.push(`<p>${t('Half your darts land within {r} mm of their middle.', { r: Math.max(1, Math.round(g.half)) })}</p>`);
      const drift = biasOf(g, bullFrame);
      if (drift.length) lines.push(`<p>${t('The middle of your darts lies {list}.', { list: drift.map((b) => t('{mm} mm {dir}', { mm: b.mm, dir: t(DRIFT[b.dir]) })).join(t(' and ')) })}</p>`);
      else if (g.n >= 6) lines.push(`<p class="mut">${t('No clear drift – your darts centre on the spot.')}</p>`);
      if (g.n >= 15) { const lv = levelOf(g.sigma); lines.push(`<p class="mut">${t('That spread equals {level} (≈ {avg} 3-dart average).', { level: esc(levelName(lv.id)), avg: Math.round(avgOf(g.sigma)) })}</p>`); }
      if (st.measured < st.darts) lines.push(`<p class="mut"><small>${t('{m} of {n} darts measured by the board; the others count by the middle of their bed.', { m: st.measured, n: st.darts })}</small></p>`);
    }
    return `<div class="prec-cell">${g ? groupingSVG({ offs: st.offs, g, shape }) : ''}<div class="txt">${lines.join('')}</div></div>`;
  });
  const frame = bullFrame ? t('Seen from the front: up is up.') : random ? t('All targets turned so that up is away from the bull and right is clockwise.') : t('Up is away from the bull, right is clockwise.');
  return `<div class="card" style="max-width:760px;margin:12px auto 0"><h3>${t('Your grouping')}</h3><div class="prec-grid">${cells.join('')}</div>
    <p class="mut"><small>${t('Yellow: your darts. Red cross: their middle. Dashed: half your darts lie inside. The rings around the spot you aimed at are numbered in mm.')} ${frame}</small></p></div>`;
}

function resultsVisuals() {
  const s = game.s, G = game.constructor;
  const series = s.players.map((p, i) => ({ name: p.name, values: (s.trace && s.trace[i]) || [], color: PLAYER_COLORS[i] }))
    .filter((x) => x.values.length > 1);
  const chart = lineChart(series, { label: t(TRACE_LABEL[G.stype] || 'Score'), xTitle: t('Visit'), decimals: 1 });
  const boards = resultScopes().length > 0;
  if (!chart && !boards) return '';
  return `<div class="card" style="max-width:760px;margin:12px auto 0">${chart}${boards ? `<h3 style="margin-top:14px">${t('Where the darts landed')}</h3><div id="reshits"></div>` : ''}</div>`;
}

/** the hit map's scopes on the results screen: the whole game (several players), then each player */
function resultScopes() {
  const s = game.s;
  const per = (s.hist || []).map((h, i) => ({ id: 'p' + i, label: game.people[i] ? game.people[i].name : '', heat: h, pos: (s.pos && s.pos[i]) || [],
    mark: s.lastDart && s.lastDart.i === i ? s.lastDart : null })).filter((x) => Object.keys(x.heat).length);
  if (per.length < 2) return per;
  const heat = {};
  for (const x of per) for (const [k, v] of Object.entries(x.heat)) heat[k] = (heat[k] || 0) + v;
  return [{ id: 'all', label: t(game.constructor.training ? 'Session' : 'Game'), heat, pos: per.flatMap((x) => x.pos) }, ...per];
}

function topSegments(h) {
  const total = Object.values(h).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([k, v]) => `${k.replace(/^S/, '')} ${Math.round((v / total) * 100)}%`).join(' · ');
}

function resultLine(i) {
  const r = game.summary(i);
  const bits = [];
  if (r.avg !== undefined) bits.push(`⌀ ${r.avg}`);
  if (r.first9) bits.push(`${t('first 9')} ⌀ ${r.first9}`);
  if (r.coPct !== undefined && r.coAttempts) bits.push(`${t('checkout')} ${r.coPct}% (${r.coHits}/${r.coAttempts})`);
  if (r.mpr !== undefined) bits.push(`MPR ${r.mpr}`);
  if (r.hitPct !== undefined) bits.push(`${t('hit')} ${r.hitPct}%`);
  if (r.successPct !== undefined) bits.push(`${t('success')} ${r.successPct}% (${r.success}/${r.attempts})`);
  if (r.exactPct !== undefined) bits.push(`${r.exact}/${r.darts} = ${r.exactPct}%, ⌀ ${r.ppv}/${t('visit')}`);
  if (r.finishDarts) bits.push(`${r.finishDarts} ${t('darts')}`);
  if (r.perHole !== undefined) bits.push(`⌀ ${r.perHole} ${t('per hole')}`);
  if (r.aces) bits.push(`${r.aces}× ${t('hole in one')}`);
  if (r.ppv !== undefined && r.scoreDarts !== undefined) bits.push(`⌀ ${r.ppv}/${t('visit')} ${t('as scorer')}`);
  if (r.best !== undefined && r.top !== undefined) bits.push(`${t('best finish')} ${r.best || '–'}`);
  if (r.part1 !== undefined) bits.push(`${r.part1} · ${r.part2} · ${r.part3}`, `${t('doubles')} ${r.doubles}/21`);
  if (r.t180) bits.push(`${r.t180}×180`);
  if (r.darts !== undefined && !r.exactPct && r.exactPct !== 0) bits.push(`${r.darts} ${t('darts')}`);
  return bits.join(' · ');
}

// ------------------------------------------------------------------ remote keypad (phone)
let remoteTimer = null, remoteLast = '', remoteVisitLen = 0;
async function renderRemote() {
  clearTimeout(remoteTimer);
  if (page !== 'remote') return;
  if (mode === 'box' && game) { location.hash = '#/game'; return; }   // the box runs it: the game page is the keypad
  let a = null;
  try { a = await api.get('active'); } catch { /* ignore */ }
  if (page !== 'remote') return;
  const live = a && a.game && a.hostId !== TAB && Date.now() - a.beat <= 8000;
  if (!live) {
    const key = a && a.game ? 'dead:' + a.title : 'none';
    if (key === remoteLast) { remoteTimer = setTimeout(renderRemote, 1500); return; }   // don't rebuild under the user's finger
    remoteLast = key;
    if (!a || !a.game) {
      $app.innerHTML = `<div class="card">${t('No game is running.')} <a href="#/">${t('Start one')}</a></div>`;
    } else {
      $app.innerHTML = `<div class="card">${t('The screen running {game} is not responding.', { game: `<b>${esc(tr(a.title))}</b>` })}
        <button id="take" class="primary">${t('Continue the game here')}</button></div>`;
      document.getElementById('take').onclick = () => { const g = restoreGame(a.game); if (g) { hostGame(g); location.hash = '#/game'; } };
    }
  } else {
    if (!document.getElementById('remotepage') || remoteLast.startsWith('dead:') || remoteLast === 'none') {
      remoteLast = '';
      $app.innerHTML = `<div id="remotepage">
        <div class="gamehead"><span class="title" id="rtitle"></span><span class="info" id="rinfo"></span></div>
        <div id="sb"></div><div class="waiting" id="st"></div><div id="kp">${keypadHTML()}</div></div>`;
      bindKeypad(async (x) => {
        let body;
        if (x.dart) body = sel !== null ? { action: 'correct', index: sel, dart: x.dart } : { action: 'dart', dart: x.dart };
        else body = { action: x.undo ? 'undo' : 'next' };
        sel = null;
        await api.send('POST', 'input', body);
        setTimeout(renderRemote, 500);
      });
    }
    const visit = a.visit || [];
    remoteVisitLen = visit.length;
    if (sel !== null && sel >= visit.length) sel = null;
    const html = scoreboardHTML(a.view, visit, { sel });
    document.getElementById('rtitle').textContent = tr(a.title);
    document.getElementById('rinfo').textContent = t('Remote keypad · {info}', { info: tr(a.view.info) });
    document.getElementById('st').textContent = a.matchOver ? t('Game over – see the screen')
      : sel !== null ? t('Correcting dart {n} – choose the right segment', { n: sel + 1 }) : statusLine(a);
    document.getElementById('kp').hidden = !!a.matchOver;
    if (html !== remoteLast) {
      remoteLast = html;
      document.getElementById('sb').innerHTML = html;
      document.querySelectorAll('#sb [data-slot]').forEach((el) => el.onclick = () => {
        const k = +el.dataset.slot;
        if (k < remoteVisitLen) { sel = sel === k ? null : k; renderRemote(); }
      });
    }
  }
  remoteTimer = setTimeout(renderRemote, 1500);
}

// ------------------------------------------------------------------ players
async function renderPlayers() {
  const players = await api.get('players');
  $app.innerHTML = `<h1>${t('Players')}</h1>
    <div class="card"><form id="newp" class="row"><input type="text" id="newname" placeholder="${t('New player name')}" maxlength="24" style="flex:1"><button class="primary">${t('Add')}</button></form></div>
    <div class="card"><ul class="plist">${players.map((p) => `<li><span class="nm">${esc(p.name)}</span>
      <a href="#/trainer/${p.id}"><button>${t('Trainer')}</button></a><a href="#/stats/${p.id}"><button>${t('Stats')}</button></a><button data-ren="${p.id}">${t('Rename')}</button><button data-del="${p.id}" class="danger">${t('Remove')}</button></li>`).join('')
      || `<li class="mut">${t('No players yet.')}</li>`}</ul></div>`;
  document.getElementById('newp').onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('newname').value.trim();
    if (name) { await api.send('POST', 'players', { name }); renderPlayers(); }
  };
  $app.querySelectorAll('[data-ren]').forEach((b) => b.onclick = async () => {
    const p = players.find((x) => x.id === b.dataset.ren);
    const name = prompt(t('New name'), p.name);
    if (name && name.trim()) { const r = await api.send('PUT', 'players/' + p.id, { name }); if (r.error) toast(r.error, 'bad'); renderPlayers(); }
  });
  $app.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    const p = players.find((x) => x.id === b.dataset.del);
    if (confirm(t('Remove {name} from the name list? Their statistics stay saved.', { name: p.name }))) { await api.send('DELETE', 'players/' + p.id); renderPlayers(); }
  });
}

// ------------------------------------------------------------------ statistics
// one chart per game type: the value of every session, oldest -> newest (last 40)
function trendChart(series, label) {
  const pts = series.slice(-40);
  if (pts.length < 2) return `<p class="mut">${t('Play more sessions to see a trend.')}</p>`;
  const day = (ts) => new Date(ts * 1000).toLocaleDateString(getLang() === 'de' ? 'de-DE' : 'en-GB', { day: 'numeric', month: 'numeric' });
  return lineChart([{ name: label, values: pts.map((p) => p.v), color: PLAYER_COLORS[0] }],
    { label, xLabels: pts.map((p) => day(p.ts)), decimals: 1 });
}

function doublesGrid(per) {
  const keys = [...Array.from({ length: 20 }, (_, k) => String(k + 1)), '25'].filter((k) => per[k]);
  if (!keys.length) return '';
  return `<div class="dgrid">${keys.map((k) => {
    const [h, a] = per[k], p = a ? h / a : 0;
    return `<div style="background:hsl(${Math.round(p * 120)} 55% 22%)"><b>${k === '25' ? 'Bull' : 'D' + k}</b>${Math.round(p * 100)}%<br><span class="mut">${h}/${a}</span></div>`;
  }).join('')}</div>`;
}

async function renderStats(pid) {
  const players = await api.get('players');
  if (!pid && players.length) { location.hash = '#/stats/' + players[0].id; return; }
  const chips = players.map((p) => `<a href="#/stats/${p.id}"><button class="pchip" style="${p.id === pid ? 'background:var(--acc);color:#001425' : ''}">${esc(p.name)}</button></a>`).join('');
  if (!pid) { $app.innerHTML = `<h1>${t('Statistics')}</h1><p class="mut">${t('No players yet – play a game or training first.')}</p>`; return; }
  const all = await api.get('history?player=' + encodeURIComponent(pid));
  // the filter (period, games or training) applies to everything below it but the personal bests
  const filt = { period: 'all', kind: 'all', ...store.get('stats.filter', {}) };
  const hist = filterHistory(all, filt);
  const groups = playerStats(hist, pid);
  const name = (players.find((p) => p.id === pid) || {}).name || t('Player');
  const { heat, pos } = collectHits(hist, pid);
  const darts = Object.values(heat).reduce((a, b) => a + b, 0);
  const scoring = assess(all, pid, Date.now() / 1000).scoring;
  const heatCard = darts || scoring.darts ? `<div class="card"><div class="row spread"><h3>${t('Hit map')}</h3><span class="mut">${t('{n} darts in {m} sessions', { n: darts, m: hist.filter((r) => r.hist && r.hist[pid]).length })}</span></div>
    <div id="hitmap"></div></div>` : '';
  const fchips = (list, key) => `<div class="segs">${list.map(([v, l]) => `<button data-f${key}="${v}" class="${filt[key] === v ? 'on' : ''}">${esc(t(l))}</button>`).join('')}</div>`;
  const filterBar = all.length ? `<div class="hm-bar statfilter">${fchips(PERIODS, 'period')}${fchips(KINDS, 'kind')}</div>` : '';
  const bests = personalBests(all, pid);
  const day = (ts) => new Date(ts * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
  const bestCard = Object.keys(bests).length ? `<div class="card"><h3>🏆 ${t('Personal bests')}</h3><table class="lg-table">${RECORDS.filter((r) => bests[r.id]).map((r) =>
    `<tr><td>${esc(t(r.label))}</td><td class="num"><b>${fmtRecord(r.id, bests[r.id].v)}</b></td><td class="mut">${day(bests[r.id].ts)}</td></tr>`).join('')}</table></div>` : '';
  $app.innerHTML = `<h1>${t('Statistics')}</h1><div class="pchips">${chips}</div>
    <h2>${esc(name)}</h2>
    ${bestCard}
    ${filterBar}
    ${heatCard}
    ${groups.map((g) => `<div class="card">
      <div class="row spread"><h3>${esc(tr(g.title))}</h3><span class="mut">${t(g.count === 1 ? '{n} session' : '{n} sessions', { n: g.count })}${g.multi ? ` · ${t('{w} won of {m}', { w: g.wins, m: g.multi })}` : ''}</span></div>
      ${g.cards.length ? `<div class="kv">${g.cards.map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(t(k))}</span></div>`).join('')}</div>` : ''}
      ${g.series ? trendChart(g.series, t('{label} per session', { label: t(g.seriesLabel) })) : ''}
      ${g.doubles ? doublesGrid(g.doubles) : ''}
    </div>`).join('') || `<p class="mut">${t(all.length ? 'Nothing in this selection.' : 'No games or training sessions recorded yet.')}</p>`}
    ${hist.length ? `<h2>${t('Recent sessions')}</h2><div class="card"><table class="hist">${hist.slice(-25).reverse().map((r) => `<tr>
      <td>${fmtDate(r.ts)}</td><td><b>${esc(tr(r.title))}</b>${r.partial ? ` <span class="mut">${t('(stopped early)')}</span>` : ''}</td>
      <td class="mut">${esc(r.teams ? r.teams.map((tm) => tm.map((id) => (r.players.find((p) => p.id === id) || {}).name).join(' & ')).join(' vs ') : r.players.map((p) => p.name).join(', '))}</td>
      <td>${(r.winners ? r.winners.includes(pid) : r.winner === pid) && r.players.length > 1 ? '🏆' : ''}</td>
      <td><button class="ghost" data-delh="${r.id}" title="${t('Delete this record')}">✕</button></td></tr>`).join('')}</table></div>` : ''}
    <div class="card"><h3>${t('Download as a spreadsheet')}</h3><p class="mut" style="margin-top:0">${t('A CSV file for Excel, Numbers or LibreOffice: one row per player and game, with the date, the result and the numbers.')}</p>
      <div class="row"><button id="csvme" ${all.length ? '' : 'disabled'}>⬇ ${t('Games of {name}', { name: esc(name) })}</button><button id="csvall">⬇ ${t('All games')}</button></div></div>`;
  hitMap(document.getElementById('hitmap'), 'stats', [{ id: pid, label: name, heat, pos, aim: scoring.darts ? scoring : null }]);
  $app.querySelectorAll('[data-fperiod],[data-fkind]').forEach((b) => b.onclick = () => {
    store.set('stats.filter', { ...filt, ...(b.dataset.fperiod ? { period: b.dataset.fperiod } : { kind: b.dataset.fkind }) });
    renderStats(pid);
  });
  document.getElementById('csvme').onclick = () => exportGames(pid, name);
  document.getElementById('csvall').onclick = () => exportGames(null, t('all'));
  $app.querySelectorAll('[data-delh]').forEach((b) => b.onclick = async () => {
    if (confirm(t('Delete this session from the statistics (for all its players)?'))) { await api.send('DELETE', 'history/' + b.dataset.delh); renderStats(pid); }
  });
}

// ------------------------------------------------------------------ CSV export (csv.js)
const slug = (x) => String(x).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'dartbox';
function downloadCSV(filename, rows) {
  const blob = new Blob([csvText(rows, csvFormat(getLang()))], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
/** the games of one player (pid) or of everyone as a CSV file */
async function exportGames(pid, who) {
  let hist = [], tours = [];
  try {
    [hist, tours] = await Promise.all([api.get(pid ? 'history?player=' + encodeURIComponent(pid) : 'history'), api.get('tournaments')]);
  } catch { toast(t('No connection to the box'), 'bad'); return; }
  const tn = Object.fromEntries((Array.isArray(tours) ? tours : []).map((x) => [x.id, x.name]));
  const rows = gameRows(hist, { pid, t, title: (type, ttl) => tr((BY_ID[type] || {}).title || ttl || type), tourName: (id) => tn[id] || '' });
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  downloadCSV(`dartbox-${slug(who)}-${day}.csv`, [GAME_COLUMNS.map((c) => t(c)), ...rows]);
}

// ------------------------------------------------------------------ personal trainer
const LEVEL_LABEL = { beginner: 'Beginner level', casual: 'Casual level', club: 'Club level', league: 'League level', pro: 'Pro level', world: 'World class' };
const levelName = (id) => t(LEVEL_LABEL[id] || id);
const AREA_LABEL = { auto: 'Automatic', scoring: 'Scoring power', doubles: 'Doubles', finishing: 'Finishing', basics: 'Basics', check: 'Skill check' };
const areaName = (a) => t(AREA_LABEL[a] || a);
const reasonText = ([key, vars]) => t(key, { ...vars, ...(vars.d ? { d: levelName(vars.d) } : {}), ...(vars.s ? { s: levelName(vars.s) } : {}), ...(vars.area ? { area: areaName(vars.area) } : {}) });
const goalText = (g) => (g ? t(g.text, { v: g.value }) : '');
// the level scale: spread 100 mm (left) … 5 mm (right), log
const scalePos = (sigma) => Math.min(100, Math.max(0, ((Math.log(100) - Math.log(sigma)) / (Math.log(100) - Math.log(5))) * 100));

/** "Doubles practice: Order D1 → D20 · Darts per double 6 darts" */
function drillSettings(G, cfg) {
  return G.settings.filter((st) => cfg[st.key] !== undefined).map((st) => {
    const o = st.options.find(([v]) => String(v) === String(cfg[st.key]));
    return `${tr(st.label)}: ${o ? tr(o[1]) : cfg[st.key]}`;
  }).join(' · ');
}

function levelBar(e) {
  const l = scalePos(e.hi), r = scalePos(e.lo), m = scalePos(e.sigma);
  const ticks = LEVELS.slice(0, -1).map((lv, k) => scalePos(Math.sqrt(lv.sigma * LEVELS[k + 1].sigma)));
  return `<div class="tr-scale" role="img" aria-label="${esc(levelName(e.level))}">
    ${ticks.map((x) => `<i class="tick" style="left:${x}%"></i>`).join('')}
    <i class="band" style="left:${l}%;width:${Math.max(1, r - l)}%"></i><i class="dot" style="left:${m}%"></i></div>`;
}

function startDrill(nd, player) {
  const G = BY_ID[nd.type];
  if (!G) return;
  if (game && !game.s.matchOver && !confirm(t('A game is running here. Replace it?'))) return;
  hostGame(new G(nd.cfg, [{ id: player.id, name: player.name }]));
  location.hash = '#/game';
  if (page === 'game') renderGame();
}

// ---- briefing: what a drill is about, shown when it starts (and at each part of the skill check)
let briefSeen = new Set();
const dl = (n) => (n === 25 ? 'Bull' : 'D' + n);

/** { key, title, steps: [what to do], counts: what the trainer measures, goal } for a trainer drill / the skill check, or null */
function briefingOf(g) {
  if (!g || g.s.matchOver) return null;
  const G = g.constructor, c = g.cfg;
  const miss = t('Darts you do not throw count as misses – press Next only when the visit is done.');
  if (G.id === 'skillcheck') {
    const part = g.part();
    if (part === 1) return { key: 'sc1', title: t('Skill check · part 1 of 3: scoring'),
      steps: [t('10 visits. Aim every dart at the treble 20 – also when T20 is blocked or you would usually switch to T19.')],
      counts: t('Every point counts as scored (a single 20 = 20, a 5 = 5). The trainer measures how close your darts land to T20 – so the target matters, not just the score.'), note: miss };
    if (part === 2) return { key: 'sc2', title: t('Skill check · part 2 of 3: doubles'),
      steps: [t('Three darts at each double, in this order: {list}. The current one is shown on the screen.', { list: SC_DOUBLES.map(dl).join(', ') })],
      counts: t('A hit on the double counts, anything else is a miss. +40 points per hit. This measures your doubles.'), note: miss };
    return { key: 'sc3', title: t('Skill check · part 3 of 3: finishes'),
      steps: [t('Six finishes, one visit each: {list}. Each is one double – check it out with up to three darts.', { list: SC_FINISHES.map((f) => `${f} (${dl(f === 50 ? 25 : f / 2)})`).join(', ') })],
      counts: t('Hit the double and the visit ends (+60). Every dart at the double counts for your doubles.'), note: miss };
  }
  if (!c.trainer) return null;
  const goal = c.goal ? goalText(c.goal) : '';
  const common = (steps, counts) => ({ key: 'drill', title: t('Trainer drill: {name}', { name: tr(G.title) }), steps, counts, goal, note: miss });
  switch (G.id) {
    case 'target': return common([t('Throw {n} darts, every one aimed at {target}.', { n: c.darts, target: c.target })],
      t('Points per visit and how often you hit {target}. Every dart feeds your scoring level.', { target: c.target }));
    case 'x01-training': return common([t('Play {n} leg(s) of {start} on your own, {out}.', { n: c.legs, start: c.start, out: tr(c.outMode === 'straight' ? 'Straight out' : 'Double out').toLowerCase() })],
      t('Your 3-dart average. The first nine darts of each leg go into your scoring level – aim at T20 there.'));
    case 'doubles': return common([t('Go through the doubles in the order shown, aiming every dart at the double on the screen. {per}', { per: c.per === 'hit' ? t('Move on once you hit it (at most 9 darts).') : t('{n} darts at each.', { n: c.per }) })],
      t('Your hit rate. Every dart feeds your doubles level.'));
    case 'bobs27': return common([t('Start with 27 points. Three darts at each double from D1 to D20, then bull.'), t('Every hit adds the double; no hit at all takes it off.') + (String(c.stop) === 'true' ? ' ' + t('Below zero the drill is over.') : '')],
      t('Your final score. Every dart feeds your doubles level.'));
    case 'atc-training': return common([t('Hit the numbers in order ({mode}), from 1 to 20{bull}.', { mode: tr({ any: 'Any (S/D/T)', single: 'Singles only', double: 'Doubles only', treble: 'Trebles only' }[c.hit] || ''), bull: String(c.bull) === 'true' ? t(' and bull') : '' })],
      t('How many darts you need.'));
    case 'checkout': return common([t('{n} random finishes between {range}, {limit} darts for each.', { n: c.attempts, range: c.range, limit: c.limit })],
      t('How many you check out. Finishes do not change your level – they set your benchmark for next time.'));
    case 'precision': {
      const what = RANDOM[c.target] ? t({ rt: 'a new random treble every visit', rd: 'a new random double (or the bull) every visit', rb: 'a new random bed every visit – single, double or treble' }[c.target]) : c.target;
      return common([t('Throw {n} darts at {target}. Aim at the middle of the bed: that is the spot every dart is measured from.', { n: c.darts, target: what }),
        t('10 points within 5 mm of the spot, one less for every further 5 mm.')],
        t('How many millimetres your darts land from the spot, how tight they group and where they drift. The measured distances feed your level directly – the most exact measure the trainer has.'));
    }
    case 'jdc': return common([t('Shanghai on 10 to 15, one dart at every double from D1 to D20 and the bull, then Shanghai on 15 to 20.')],
      t('Your score (at most 3380). It sets your benchmark and feeds your doubles level.'));
    case 'ladder121': return common([t('Check out 121 within {limit} darts. Done: the next one is one higher. Missed: one down.', { limit: c.limit })],
      t('The highest finish you reach. It sets your benchmark; it does not change your level.'));
    default: return common([], '');
  }
}

function showBriefing(b) {
  closeBriefing();
  const el = document.createElement('div');
  el.id = 'brief';
  el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="brieft"><h3 id="brieft">🎯 ${esc(b.title)}</h3>
    ${b.steps.map((x) => `<p>${esc(x)}</p>`).join('')}
    ${b.counts ? `<p class="brief-counts"><b>${t('How it counts')}</b><br>${esc(b.counts)}</p>` : ''}
    ${b.goal ? `<p class="tr-goal">${t('Goal')}: ${esc(b.goal)}</p>` : ''}
    ${b.note ? `<p class="mut"><small>${esc(b.note)}</small></p>` : ''}
    <button class="primary" id="briefok">${t("Got it – let's go")}</button></div>`;
  document.body.appendChild(el);
  el.onclick = (e) => { if (e.target === el) closeBriefing(); };
  document.getElementById('briefok').onclick = closeBriefing;
  document.getElementById('briefok').focus();
}
function closeBriefing() { const el = document.getElementById('brief'); if (el) el.remove(); }

// ------------------------------------------------------------------ interactive hit map (hits.js)
// One board with four views – Beds and Numbers coloured by darts, Positions (one dot per dart) and
// Aim (the aim map of the player's spread) – and, when there are several, a scope per player.
// Tap a bed or a number for its numbers; tap it again to go back to the summary.
const HM_VIEWS = [['beds', 'Beds'], ['numbers', 'Numbers'], ['positions', 'Positions'], ['aim', 'Aim']];
const hmState = {};                                  // card id -> { view, scope, sel }

const bedName = (k) => k === 'Bull' ? t('Bull') : k === '25' ? '25' : k === 'Miss' ? t('Miss')
  : t({ S: 'Single {n}', D: 'Double {n}', T: 'Treble {n}' }[k[0]] || '{n}', { n: k.slice(1) });
const pctTxt = (v) => `${String(v).replace('.', getLang() === 'de' ? ',' : '.')} %`;

function hitDetailHTML(heat, key) {
  const d = hitDetail(heat, key);
  if (!d) return '';
  if (key === 'Miss') return `<b>${t('Miss')}</b> · ${t('{n} darts', { n: d.n })} · ${pctTxt(d.pct)}`;
  const split = d.number === 25
    ? `25: ${pctTxt(d.split.S)} · ${t('Bull')}: ${pctTxt(d.split.D)}`
    : `${t('single')} ${pctTxt(d.split.S)} · ${t('double')} ${pctTxt(d.split.D)} · ${t('treble')} ${pctTxt(d.split.T)}`;
  const numName = d.number === 25 ? t('Bull') : String(d.number);
  if (key[0] === 'N') {
    return `<b>${esc(numName)}</b> · ${t('{n} darts', { n: d.n })} · ${pctTxt(d.pct)}${d.rank ? ` · ${t('#{r} most hit', { r: d.rank })}` : ''}
      ${d.n ? `<br><span class="mut">${split}</span>` : ''}`;
  }
  return `<b>${esc(bedName(key))}</b> · ${t('{n} darts', { n: d.n })} · ${pctTxt(d.pct)}${d.rank ? ` · ${t('#{r} most hit', { r: d.rank })}` : ''}
    ${d.numTotal ? `<br><span class="mut">${t('{what} overall: {n} darts ({p})', { what: esc(numName), n: d.numTotal, p: pctTxt(d.numPct) })} – ${split}</span>` : ''}`;
}

/**
 * Mount the hit map in el. scopes: [{ id, label, heat, pos, mark?, aim? }]; aim (a measured spread,
 * as assess() returns it) adds the Aim view. The view is remembered on this device.
 */
function hitMap(el, id, scopes) {
  if (!el || !scopes.length) return;
  const st = (hmState[id] = hmState[id] || { view: store.get('hitview', 'beds'), scope: scopes[0].id, sel: null });
  const draw = () => {
    if (!scopes.some((x) => x.id === st.scope)) st.scope = scopes[0].id;
    const sc = scopes.find((x) => x.id === st.scope);
    const views = HM_VIEWS.filter(([v]) => v !== 'aim' || sc.aim);
    if (!views.some(([v]) => v === st.view)) st.view = 'beds';
    if (st.sel && (st.view === 'numbers') !== (st.sel[0] === 'N')) st.sel = null;      // a bed in Numbers, a number in Beds
    const sum = hitSummary(sc.heat);
    const seg = (list, attr, cur) => `<div class="segs">${list.map(([v, l]) => `<button ${attr}="${esc(v)}" class="${v === cur ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
    let board = '', side = '';
    if (st.view === 'aim') {
      if (sc.aim.enough) {
        const a = aimParts(sc.aim);
        board = a.svg;
        side = `<p><b>${esc(a.where)}</b></p><p class="mut">${a.worth}</p>${aimScale()}`;
      } else side = `<p class="mut">${aimWaiting(sc.aim)}</p>`;
    } else if (!sum.darts) {
      side = `<p class="mut">${t('No darts in this selection.')}</p>`;
    } else {
      const by = st.view === 'numbers' ? 'numbers' : 'beds';
      board = st.view === 'positions'
        ? boardSVG({ scatter: sc.heat, pos: sc.pos || [], scatterMode: 'density', mark: sc.mark || null, pick: 'beds', sel: st.sel })
        : boardSVG({ fill: { heat: sc.heat, by }, pick: by, sel: st.sel });
      const [lo, hi] = by === 'numbers' ? sum.numbers : sum.beds;
      const scale = st.view === 'positions' ? ''
        : `<div class="hm-scale"><span>${lo}</span><i style="background:${VIRIDIS_CSS}"></i><span>${hi}</span></div><p class="mut hm-unit">${t(by === 'numbers' ? 'darts per number' : 'darts per bed')}</p>`;
      const info = st.sel ? hitDetailHTML(sc.heat, st.sel)
        : `${t('{n} darts', { n: sum.darts })} · ${t('Miss')} ${pctTxt(sum.darts ? Math.round((1000 * sum.misses) / sum.darts) / 10 : 0)}<br><span class="mut">${esc(topSegments(sc.heat))}</span>`;
      const exact = (sc.pos || []).length;
      const note = st.view !== 'positions' ? `<p class="mut hm-hint">${t('Tap a bed or a number for its numbers.')}</p>`
        : `<p class="mut hm-hint">${exact >= sum.darts ? t('One dot per dart, where the board saw it.')
          : t('One dot per dart: {p} of {n} where the board saw them, the others (typed in or corrected) at a random spot in the bed they hit.', { p: exact, n: sum.darts })}</p>`;
      side = `${scale}<div class="hm-info">${info}</div>${note}`;
    }
    el.innerHTML = `<div class="hm-bar">${seg(views.map(([v, l]) => [v, t(l)]), 'data-hv', st.view)}${scopes.length > 1 ? seg(scopes.map((x) => [x.id, x.label]), 'data-hs', st.scope) : ''}</div>
      <div class="hm-body">${board ? `<div class="hm-board">${board}</div>` : ''}<div class="hm-side">${side}</div></div>`;
  };
  el.onclick = (e) => {
    const v = e.target.closest('[data-hv]'), sc = e.target.closest('[data-hs]'), k = e.target.closest('[data-k]');
    if (v) { st.view = v.dataset.hv; store.set('hitview', st.view); }
    else if (sc) { st.scope = sc.dataset.hs; }
    else if (k) { st.sel = st.sel === k.dataset.k ? null : k.dataset.k; }
    else return;
    draw();
  };
  draw();
}

// ---- where to aim (aim.js): a heat map of points per dart for the player's spread
const AIM_RAMP = [[0, [12, 24, 52]], [0.4, [38, 78, 150]], [0.65, [32, 170, 160]], [0.85, [245, 211, 94]], [1, [255, 77, 46]]];
function aimColor(f) {
  for (let k = 1; k < AIM_RAMP.length; k++) {
    const [b, cb] = AIM_RAMP[k], [a, ca] = AIM_RAMP[k - 1];
    if (f <= b) { const u = (f - a) / (b - a); return ca.map((c, i) => Math.round(c + (cb[i] - c) * u)); }
  }
  return AIM_RAMP[AIM_RAMP.length - 1][1];
}
function aimImage(m) {
  const c = document.createElement('canvas');
  c.width = c.height = m.size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(m.size, m.size);
  for (let j = 0; j < m.size; j++) for (let i = 0; i < m.size; i++) {
    if (Math.hypot(i - m.half, j - m.half) * m.cell > 171) continue;
    const f = Math.min(Math.max((m.values[j * m.size + i] - m.min) / (m.max - m.min || 1), 0), 1);
    const [r, g, b] = aimColor(f), o = 4 * (j * m.size + i);
    img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** the aim map of a measured scoring spread S: { svg, where (what to do), worth (points per visit) } */
function aimParts(S) {
  const m = aimMap(S.sigma), adv = aimAdvice(S.sigma), b = adv.best;
  const [tx, ty] = aimPoint({ n: 20, m: 3 });
  const visit = (ppd) => Math.round(3 * ppd);
  const where = adv.stay ? t('Stay on T20.')
    : /^T/.test(b.key) ? t('Aim at {target}.', { target: b.key })
      : b.key === '25' || b.key === 'Bull' ? t('Aim at the bull.')
        : t('Aim at the marked spot: in the {n}, {mm} mm from the centre.', { n: b.key.slice(1), mm: Math.round(Math.hypot(b.x, b.y)) });
  const svg = boardSVG({ overlay: { href: aimImage(m), half: (m.half + 0.5) * m.cell, marks: [
    { x: tx, y: ty, kind: 'ref', title: 'T20' },
    ...(adv.stay ? [] : [{ x: b.x, y: b.y, kind: 'best', title: esc(t('Best spot for you')) }]),
  ] } });
  const worth = `${t('Aiming at T20 (dashed ring) you score ≈ {a} points per visit.', { a: visit(adv.t20) })}
      ${adv.stay ? t('No other spot gives you a point per visit or more.') : t('At the marked spot ≈ {b}, that is {g} more.', { b: visit(b.ppd), g: adv.gain.toFixed(1) })}`;
  return { svg, where, worth };
}
const aimScale = () => `<div class="aimscale"><span>${t('fewer points')}</span><i style="background:linear-gradient(90deg, ${AIM_RAMP.map(([f, c]) => `rgb(${c}) ${f * 100}%`).join(', ')})"></i><span>${t('more')}</span></div>`;
const aimWaiting = (S) => t('Shown once the trainer has measured your scoring ({n} of {min} darts).', { n: Math.round(S.darts), min: MIN_DARTS.scoring });

function aimCard(S) {
  const head = `<h3>${t('Where to aim')}</h3>`;
  if (!S.darts) return '';
  if (!S.enough) return `<div class="card">${head}<p class="mut">${aimWaiting(S)}</p></div>`;
  const { svg, where, worth } = aimParts(S);
  return `<div class="card">${head}<div class="aimbox">${svg}<div class="aimtext">
    <p><b>${esc(where)}</b></p>
    <p>${worth}</p>
    ${aimScale()}
    <p class="mut"><small>${t('For scoring, when the game does not ask for a number. Worked out from your scoring spread (≈ {s} mm) – the model assumes your darts scatter the same in every direction. The tighter your darts, the more T20 pays; with a wider spread T19 or the area around the bull score more, because a miss there still lands on big numbers.', { s: Math.round(S.sigma) })}</small></p>
  </div></div></div>`;
}

/** today's darts against the daily goal, and the streak of days with darts */
function todayCard(hist, pid, now, prefs) {
  const a = activity(hist, pid, now), goal = +prefs.daily || 0;
  if (!a.today && !a.streak && !goal) return '';
  const done = goal && a.today >= goal;
  const bar = goal ? `<div class="tr-goalbar"><span>${t('{n} of {g} darts', { n: a.today, g: goal })}</span><div class="lg-prob"><i style="width:${Math.min(100, (a.today / goal) * 100).toFixed(0)}%;background:${done ? 'var(--ok)' : PLAYER_COLORS[2]}"></i><i></i></div><span class="mut">${done ? '✓' : Math.round((a.today / goal) * 100) + ' %'}</span></div>` : `<p>${t('{n} darts', { n: a.today })}</p>`;
  const streak = a.streak ? (a.active ? t('{n}-day streak – keep it going tomorrow.', { n: a.streak }) : t('{n}-day streak – throw today to keep it.', { n: a.streak })) : t('No streak yet – throw today to start one.');
  return `<div class="card"><h3>${t('Today')}</h3>${bar}<p>🎯 ${esc(streak)}${a.best > a.streak ? ` <span class="mut">${t('(longest: {n} days)', { n: a.best })}</span>` : ''}</p></div>`;
}

async function trainerData(pid) {
  const [hist, all] = await Promise.all([api.get('history?player=' + encodeURIComponent(pid)), api.get('trainer')]);
  const now = Date.now() / 1000, A = assess(hist, pid, now);
  let saved = (all && all[pid]) || {};
  if (A.overall.enough && !saved.startSigma) saved = await api.send('PUT', 'trainer/' + pid, { startSigma: A.overall.sigma });
  const prefs = prefsOf({ [pid]: saved }, pid);
  return { hist, now, A, saved, prefs, nd: nextDrill(A, prefs, hist, pid, now, { board: boardCounts() }) };
}

async function renderTrainer(pid) {
  const players = await api.get('players');
  const remembered = store.get('trainer.pid', '');
  if (!pid && players.length) { location.hash = '#/trainer/' + (players.some((p) => p.id === remembered) ? remembered : players[0].id); return; }
  const chips = players.map((p) => `<a href="#/trainer/${p.id}"><button class="pchip" style="${p.id === pid ? 'background:var(--acc);color:#001425' : ''}">${esc(p.name)}</button></a>`).join('');
  const player = players.find((p) => p.id === pid);
  if (!player) { $app.innerHTML = `<h1>${t('Trainer')}</h1><p class="mut">${t('No players yet.')} <a href="#/players">${t('Players')}</a></p>`; return; }
  store.set('trainer.pid', pid);
  const { hist, now, A, saved, prefs, nd } = await trainerData(pid);
  const G = BY_ID[nd.type];
  const O = A.overall;

  // ---- level
  const areaRow = (key, e) => {
    if (!e.darts) return `<tr><td>${areaName(key)}</td><td colspan="2" class="mut">${t('No data yet')}</td></tr>`;
    const val = key === 'scoring' ? t('≈ {v} average', { v: Math.round(e.avgEq) }) : t('≈ {v} % on doubles', { v: Math.round(100 * pHit('D', e.sigma)) });
    const weak = A.scoring.enough && A.doubles.enough && e.sigma > 1.15 * Math.min(A.scoring.sigma, A.doubles.sigma);
    return `<tr><td>${areaName(key)}${weak ? ` <span class="chip tr-weak">${t('focus')}</span>` : ''}</td><td><b>${esc(levelName(e.level))}</b> <span class="mut">${esc(val)}${e.enough ? '' : ' · ' + t('few darts')}</span></td><td class="tr-barcell">${levelBar(e)}</td></tr>`;
  };
  const levelCard = O.darts ? `<div class="card">
      <div class="row spread"><h3>${t('Your level')}</h3><span class="mut">${t('{n} darts, last {d} days', { n: O.thrown, d: 120 })}</span></div>
      <div class="tr-level"><b>${esc(levelName(O.level))}</b><span>${t('≈ {avg} 3-dart average', { avg: Math.round(O.avgEq) })} <span class="mut">(${t('95 %: {lo}–{hi}', { lo: Math.round(O.avgLo), hi: Math.round(O.avgHi) })})</span></span></div>
      ${levelBar(O)}
      <div class="tr-scalelabels">${LEVELS.map((l, k) => {
        const a = k ? scalePos(Math.sqrt(LEVELS[k - 1].sigma * l.sigma)) : 0, b = k < LEVELS.length - 1 ? scalePos(Math.sqrt(l.sigma * LEVELS[k + 1].sigma)) : 100;
        return `<span style="left:${(a + b) / 2}%">${esc(levelName(l.id))}</span>`;
      }).join('')}</div>
      <table class="lg-table" style="margin-top:12px">${areaRow('scoring', A.scoring)}${areaRow('doubles', A.doubles)}</table>
      <p class="mut"><small>${t('Measured from every dart with a known target – skill checks, trainings and games – on the same scale as the computer opponents. The bar shows where your level is with 95 % certainty; newer darts count more. It narrows the more you throw.')}</small></p>
    </div>` : `<div class="card"><h3>${t('Your level')}</h3><p class="mut">${t('Not measured yet. Start with the skill check above – about ten minutes.')}</p></div>`;

  // ---- next drill
  const drillCard = `<div class="card tr-next"><h3>${t('Next drill')}</h3>
    <div class="tr-drill"><b>${esc(tr(G.title))}</b> <span class="chip">${esc(areaName(nd.area))}</span>
      <div class="mut">${esc(drillSettings(G, nd.cfg))}</div></div>
    <p>${esc(reasonText(nd.reason))}</p>
    ${nd.goal ? `<p class="tr-goal">🎯 ${esc(goalText(nd.goal))}</p>` : ''}
    <div class="row"><button id="trstart" class="primary">${t('Start')}</button>${G.settings.length ? `<button id="trchange" class="ghost">${t('Change settings')}</button>` : ''}</div></div>`;

  // ---- every drill, to pick one yourself
  const drills = allDrills(A, prefs, hist, pid);
  const allCard = `<div class="card"><details${store.get('trainer.all', false) ? ' open' : ''} id="trall"><summary><h3 style="display:inline">${t('All drills')}</h3>
      <span class="mut"> · ${t('pick one yourself')}</span></summary>
    <table class="lg-table tr-all">${drills.map((d, k) => {
      const DG = BY_ID[d.type], notes = [];
      if (d.board && !boardCounts()) notes.push(t('best with the board – typed darts only count by their bed'));
      if (!d.fits) notes.push(t('set for another level'));
      return `<tr><td><b>${esc(tr(DG.title))}</b> <span class="chip">${esc(areaName(d.area))}</span><br>
        <span class="mut">${[esc(drillSettings(DG, d.cfg)), d.goal ? `🎯 ${esc(goalText(d.goal))}` : ''].filter(Boolean).join(' · ')}${notes.length ? `<br>${esc(notes.join(' · '))}` : ''}</span></td>
        <td class="num"><button data-drill="${k}" class="${d.id === nd.id ? 'primary' : ''}">${t('Start')}</button></td></tr>`;
    }).join('')}</table></details></div>`;

  // ---- progress
  const day = (ts) => new Date(ts * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric' });
  const prog = progress(hist, pid, now), imp = improvement(hist, pid, now);
  const chart = prog.length >= 2 ? lineChart([
    { name: t('Level (as average)'), values: prog.map((p) => Math.round(p.avgEq)), color: PLAYER_COLORS[0] },
    { name: t('95 % range, top'), values: prog.map((p) => Math.round(p.avgHi)), color: '#5b6b80' },
    { name: t('95 % range, bottom'), values: prog.map((p) => Math.round(p.avgLo)), color: '#5b6b80' },
  ], { label: t('Your level over time'), xLabels: prog.map((p) => day(p.ts)), decimals: 0 }) : `<p class="mut">${t('The chart starts after two weeks of training.')}</p>`;
  const verdict = {
    better: t('You have improved: {d} points of average since your first four weeks – more than normal ups and downs.', { d: imp.change ? '+' + Math.round(imp.change) : '' }),
    worse: t('Your level is {d} points below your first four weeks – more than normal ups and downs.', { d: imp.change ? Math.round(imp.change) : '' }),
    same: t('No change beyond normal ups and downs yet ({d} points against your first four weeks).', { d: imp.change !== undefined ? signed(imp.change) : '' }),
    early: t('Too early to tell. The trainer compares your first four weeks with your latest four – it needs eight weeks of darts.'),
  }[imp.verdict];
  const goalLv = LEVELS.find((l) => l.id === prefs.goal);
  const gp = goalProgress(A, prefs, saved.startSigma);
  const progressCard = `<div class="card"><h3>${t('Progress')}</h3>${chart}<p>${esc(verdict)}</p>
    ${goalLv && gp !== null ? `<div class="tr-goalbar"><span>${t('Goal: {level}', { level: esc(levelName(goalLv.id)) })}</span><div class="lg-prob"><i style="width:${(gp * 100).toFixed(0)}%;background:${PLAYER_COLORS[2]}"></i><i></i></div><span class="mut">${Math.round(gp * 100)} %</span></div>` : ''}
    ${A.checks.length ? `<h4>${t('Skill checks')}</h4><table class="lg-table">${A.checks.slice(-6).reverse().map((c) => `<tr><td class="mut">${fmtDate(c.ts)}</td><td class="num"><b>${c.score}</b></td></tr>`).join('')}</table>
      <p class="mut"><small>${t('The trainer asks for a new skill check every {n} days.', { n: CHECK_EVERY })}</small></p>` : ''}</div>`;

  // ---- settings
  const sel = (id, opts, val) => `<select id="${id}" style="width:auto">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const settingsCard = `<div class="card"><h3>${t('Trainer settings')}</h3>
    <div class="setting"><label>${t('Minutes per drill')}</label>${sel('trmin', MINUTES.map((m) => [m, t('{n} minutes', { n: m })]), prefs.minutes)}</div>
    <div class="setting"><label>${t('Focus')}</label>${sel('trfocus', FOCUS.map((f) => [f, areaName(f)]), prefs.focus)}</div>
    <div class="setting"><label>${t('Goal')}</label>${sel('trgoal', [['', t('none')], ...LEVELS.map((l) => [l.id, levelName(l.id)])], prefs.goal)}</div>
    <div class="setting"><label>${t('Daily goal')}</label>${sel('trdaily', DAILY_GOALS.map((n) => [n, n ? t('{n} darts', { n }) : t('none')]), prefs.daily)}</div>
    <p class="mut"><small>${t('Saved on the box for {name}.', { name: esc(player.name) })}</small></p></div>`;

  $app.innerHTML = `<h1>${t('Trainer')}</h1><div class="pchips">${chips}</div><h2>${esc(player.name)}</h2>
    ${todayCard(hist, pid, now, prefs)}${drillCard}${allCard}${levelCard}${aimCard(A.scoring)}${progressCard}${settingsCard}`;
  document.getElementById('trstart').onclick = () => startDrill(nd, player);
  document.getElementById('trall').ontoggle = (e) => store.set('trainer.all', e.target.open);
  $app.querySelectorAll('[data-drill]').forEach((b) => b.onclick = () => startDrill(drills[+b.dataset.drill], player));
  const ch = document.getElementById('trchange');
  if (ch) ch.onclick = () => {
    const { trainer, drill, goal, ...plain } = nd.cfg;
    store.set('cfg.' + nd.type, { ...store.get('cfg.' + nd.type, {}), ...plain });
    store.set('lastPlayers.' + nd.type, [pid]);
    sessionStorage.setItem('trainerNext', JSON.stringify({ id: nd.type, extra: { trainer, drill, goal } }));
    location.hash = '#/setup/' + nd.type;
  };
  const save = async (k, v) => { await api.send('PUT', 'trainer/' + pid, { [k]: v }); renderTrainer(pid); };
  document.getElementById('trmin').onchange = (e) => save('minutes', +e.target.value);
  document.getElementById('trfocus').onchange = (e) => save('focus', e.target.value);
  document.getElementById('trgoal').onchange = (e) => save('goal', e.target.value);
  document.getElementById('trdaily').onchange = (e) => save('daily', +e.target.value);
}

/** after a trainer drill: the result against its goal, and the next drill */
async function fillTrainerBox() {
  await savePending;
  if (mode === 'box' && !lastHistoryId) return;               // the box is still saving: the next revision fills it
  const el = () => document.getElementById('trainerbox');
  if (!el() || game.people.length !== 1) { if (el()) el().remove(); return; }
  const g = game, id = gid, person = g.people[0];
  const rec = { stats: { [person.id]: g.summary(0) } };
  const r = rateDrill(rec, person.id, g.cfg.goal);
  const { A, nd } = await trainerData(person.id);
  if (!el() || gid !== id) return;
  const res = !r ? '' : r.met === true ? `✓ ${t('Goal reached: {v} (goal {g}).', { v: r.value, g: r.goal })}`
    : r.met === false ? `${t('Goal {g} – this time {v}. It is set just above your level: keep at it.', { v: r.value ?? '–', g: r.goal })}`
      : r.value !== null && r.value !== undefined ? t('Result: {v}. That is your benchmark for next time.', { v: r.value }) : '';
  const lvl = A.overall.darts ? t('Your level: {level} (≈ {avg} 3-dart average).', { level: levelName(A.overall.level), avg: Math.round(A.overall.avgEq) }) : '';
  el().innerHTML = `<h3>🎯 ${t('Trainer')}</h3>${res ? `<p>${esc(res)}</p>` : ''}${lvl ? `<p class="mut">${esc(lvl)}</p>` : ''}
    <p>${t('Next: {drill}', { drill: `<b>${esc(tr(BY_ID[nd.type].title))}</b>` })} <span class="mut">– ${esc(reasonText(nd.reason))}</span></p>
    <div class="row"><button id="trnext" class="primary">${t('Next drill')}</button><a href="#/trainer/${person.id}"><button class="ghost">${t('Back to the trainer')}</button></a></div>`;
  document.getElementById('trnext').onclick = () => startDrill(nd, person);
}

// ------------------------------------------------------------------ tournaments (tournament.js)
// Every match is a normal 1 v 1 game with cfg.tournament = {id, match}; the bracket and the tables
// are worked out from the history each time a page shows them.
const TOUR_GAMES = () => GAMES.filter((G) => !G.training && G.minPlayers <= 2 && G.maxPlayers >= 2);
const FORMAT_LABEL = { ko: 'Knockout', rr: 'Round robin', groups: 'Groups + knockout' };
const FORMAT_DESC = {
  ko: 'Lose once and you are out. When the numbers do not fit, the top seeds go straight into round 2.',
  rr: 'Everyone plays everyone. A win is worth 2 points, a draw 1; then the legs decide.',
  groups: 'Groups where everyone plays everyone, then the top two of each group play a knockout.',
};
const groupLetter = (gi) => String.fromCharCode(65 + gi);

/** the game's settings as one line: "Start score: 501 · Check-out: Double out · …" */
function cfgText(G, cfg) {
  return G.settings.filter((st) => st.key !== 'teams').map((st) => {
    const v = cfg[st.key] ?? st.default;
    if ((st.key === 'sets' && +v <= 1) || (st.key === 'maxRounds' && !+v)) return '';     // nothing to tell
    const o = st.options.find(([x]) => String(x) === String(v));
    return o ? `${tr(st.label)}: ${tr(o[1])}` : '';
  }).filter(Boolean).join(' · ');
}

async function tourData() {
  const [list, hist] = await Promise.all([api.get('tournaments'), api.get('history')]);
  return { list: Array.isArray(list) ? list.filter((T) => BY_ID[T.type]) : [], hist: Array.isArray(hist) ? hist : [] };
}

function tourPlayer(T, pid) {
  const p = T.players.find((x) => x.id === pid) || { id: pid, name: '?' };
  return pid.startsWith('bot:') ? { ...botPlayer(pid, t), name: p.name } : { id: p.id, name: p.name };
}
const bothBots = (m) => m.a.startsWith('bot:') && m.b.startsWith('bot:');

function tourGame(T, m) {
  const G = BY_ID[T.type];
  return new G({ ...T.cfg, teams: 0, tournament: { id: T.id, match: m.key }, ...(T.bullOff ? { bullOff: true } : {}) },
    [m.a, m.b].map((pid) => tourPlayer(T, pid)));
}

function playMatch(T, m) {
  if (game && !game.s.matchOver && !confirm(t('A game is running here. Replace it?'))) return;
  api.send('POST', 'players/touch', { ids: [m.a, m.b].filter((pid) => !pid.startsWith('bot:')) });
  hostGame(tourGame(T, m));
  prefetchNames();
  if (location.hash === '#/game') route(); else location.hash = '#/game';     // from a results screen: same page, new game
}

/** two computer players: the whole match at once, saved like a played one */
async function quickMatch(T, m) {
  const g = tourGame(T, m);
  for (let k = 0; !g.s.matchOver && k < 100000; k++) {
    const s = g.s;
    g.events = [];
    if (s.legWinner !== null || s.visitClosed || (s.visit.length && g.botStop())) g.next();
    else g.dart(botDart(g, g.botOf()));
  }
  if (!g.s.matchOver) { toast(t('Could not finish the match'), 'bad'); return; }
  await api.send('POST', 'history', historyRecord(g, false));
}

/** name of a match side: a player, a group place ("A1") or "–" while open */
function sideName(T, id, lab) {
  if (id) return esc((T.players.find((p) => p.id === id) || {}).name || '?');
  if (lab) return esc(t(lab[1] === '1' ? 'Winner group {g}' : 'Runner-up group {g}', { g: lab[0] }));
  return '–';
}
const scoreText = (m) => (m.result && m.result.score ? `${m.result.score[0]}–${m.result.score[1]}` : m.result ? (m.result.winner ? '✓' : t('draw')) : '');

/** one match as a line: names, score, a play button while it is open */
function matchLine(T, m, buttons) {
  const w = m.winner, open = playable(m);
  const nm = (id, lab) => `<span class="${w && w === id ? 'win' : w ? 'lost' : ''}">${sideName(T, id, lab)}</span>`;
  const drawKo = m.group === undefined && m.result && !m.winner;
  return `<div class="t-match ${open ? 'open' : ''} ${m.bye ? 'bye' : ''}">
    <div class="t-names">${nm(m.a, m.la)}<span class="t-score">${m.bye ? t('bye') : esc(scoreText(m)) || 'vs'}</span>${m.bye ? '' : nm(m.b, m.lb)}</div>
    ${drawKo ? `<div class="mut"><small>${t('Draw – play it again')}</small></div>` : ''}
    ${buttons && open ? `<div class="row"><button class="primary" data-tplay="${esc(m.key)}">${t('Play')}</button>${bothBots(m) ? `<button data-tquick="${esc(m.key)}">${t('Quick result')}</button>` : ''}</div>` : ''}
  </div>`;
}

function groupTableHTML(T, g) {
  return `<table class="lg-table t-table"><tr><th class="num">#</th><th>${t('Player')}</th><th class="num">${t('Games')}</th><th class="num">${t('W–L')}</th><th class="num opt">${t('Legs')}</th><th class="num">${t('Pts')}</th></tr>
    ${g.table.map((r, k) => `<tr class="${g.done && k < 2 && T.format === 'groups' ? 'through' : ''}"><td class="num">${r.tied ? '' : k + 1}</td><td><b>${sideName(T, r.id)}</b></td>
      <td class="num">${r.played}</td><td class="num">${r.won}–${r.lost}${r.drawn ? `–${r.drawn}` : ''}</td><td class="num opt">${r.lf}:${r.la}</td><td class="num"><b>${r.pts}</b></td></tr>`).join('')}</table>`;
}

function bracketHTML(T, st, buttons) {
  const R = st.rounds;
  return `<div class="t-bracket">${R.map((round, r) => `<div class="t-round"><h4>${t(roundName(r, R.length).replace(/\d+/, '{n}'), { n: r + 1 })}</h4>
    ${round.map((m) => matchLine(T, m, buttons)).join('')}</div>`).join('')}</div>`;
}

const placesHTML = (T, st) => `<ol class="t-places">${st.places.map((p) => `<li><span class="pos">${p.place}.</span> ${p.ids.map((id) => `<b>${sideName(T, id)}</b>`).join(', ')}</li>`).join('')}</ol>`;

async function renderTournaments(id) {
  if (id === 'new') return renderTourNew();
  if (id) return renderTour(id);
  let D;
  try { D = await tourData(); } catch { D = { list: [], hist: [] }; }
  const rows = D.list.map((T) => ({ T, st: tournamentState(T, D.hist) })).reverse();
  const item = ({ T, st }) => `<a class="card t-item" href="#/tournament/${T.id}"><div class="grow"><b>${esc(T.name)}</b>
      <div class="mut">${esc(tr(BY_ID[T.type].title))} · ${t(FORMAT_LABEL[T.format])} · ${t('{n} players', { n: T.players.length })}</div></div>
      <div class="mut">${st.done ? `🏆 ${sideName(T, st.champion)}` : t('{p} of {n} matches', { p: st.played, n: st.total })}</div></a>`;
  const running = rows.filter((x) => !x.st.done), done = rows.filter((x) => x.st.done);
  $app.innerHTML = `<div class="row spread"><h1>🏆 ${t('Tournaments')}</h1><a href="#/tournament/new"><button class="primary">${t('New tournament')}</button></a></div>
    ${running.length ? running.map(item).join('') : `<p class="mut">${t('No tournament running. Start one for 3 to 32 players – knockout, round robin or groups with a knockout.')}</p>`}
    ${done.length ? `<h2>${t('Finished')}</h2>${done.map(item).join('')}` : ''}`;
}

async function renderTourNew() {
  let players = [];
  try { players = await api.get('players'); } catch { /* offline */ }
  const known = new Map(players.map((p) => [p.id, p]));
  const who = (pid) => known.get(pid) || botPlayer(pid, t);
  const games = TOUR_GAMES();
  let type = store.get('tour.type', 'x01');
  if (!games.some((G) => G.id === type)) type = games[0].id;
  let chosen = store.get('tour.players', []).filter((pid) => known.has(pid) || pid.startsWith('bot:'));
  let format = null, name = '', bullOn = store.get('tour.bull', false);
  const cfgs = {};
  const cfgOf = (G) => cfgs[G.id] || (cfgs[G.id] = { ...Object.fromEntries(G.settings.map((st) => [st.key, st.default])), ...store.get('tour.cfg.' + G.id, {}) });

  const draw = () => {
    const G = BY_ID[type], cfg = cfgOf(G), n = chosen.length;
    const fmts = FORMATS.filter((f) => formatOk(f, n));
    if (!fmts.includes(format)) format = fmts.includes(defaultFormat(n)) ? defaultFormat(n) : fmts[0] || (n < 3 ? 'ko' : 'groups');
    const fmtOk = fmts.includes(format);
    const pool = players.filter((p) => !chosen.includes(p.id));
    let plan = '';
    if (fmtOk) {
      const st = tournamentState({ id: '', format, players: chosen.map((id) => ({ id })) }, []);
      const gs = st.groups && format === 'groups' ? t('{g} groups of {a}–{b}', { g: st.groups.length, a: Math.min(...st.groups.map((g) => g.ids.length)), b: Math.max(...st.groups.map((g) => g.ids.length)) }).replace(/(\d+)–\1\b/, '$1') + ' · ' : '';
      plan = `<p class="mut">${gs}${t('{n} matches', { n: st.total })}</p>`;
    }
    $app.innerHTML = `<h1>🏆 ${t('New tournament')}</h1>
      <div class="setup">
        <div class="card">
          <h3>${t('Players')} <span class="mut">(3–${MAX_PLAYERS})</span></h3>
          <p class="mut" style="margin:0 0 6px">${t('The order is the seeding: number 1 and 2 can only meet in the final. Draw lots to mix it up.')}</p>
          <ul class="plist">${chosen.map((pid, k) => `<li><span class="mut">${k + 1}.</span><span class="nm">${esc(who(pid).name)}</span>
            <button data-up="${k}" ${k ? '' : 'disabled'}>↑</button><button data-dn="${k}" ${k < n - 1 ? '' : 'disabled'}>↓</button><button data-rm="${k}">✕</button></li>`).join('')
            || `<li class="mut">${t('Tap names below to add players')}</li>`}</ul>
          <div class="row" style="margin-top:8px"><button id="shuffle" ${n > 1 ? '' : 'disabled'}>${t('🔀 Draw lots')}</button></div>
          <div class="pchips">${pool.map((p) => `<button class="pchip" data-add="${p.id}">+ ${esc(p.name)}</button>`).join('')}</div>
          <form id="newp" class="row"><input type="text" id="newname" placeholder="${t('New player name')}" maxlength="24" autocomplete="off" style="flex:1"><button>${t('Add')}</button></form>
          <h4 class="bothead">${t('Computer opponents')}</h4>
          <div class="pchips">${BOT_LEVELS.map((l) => `<button class="pchip bot" data-bot="${l.id}">+ ${esc(t(l.name))} <small>⌀ ${l.avg}</small></button>`).join('')}</div>
        </div>
        <div class="card">
          <h3>${t('Tournament')}</h3>
          <div class="setting"><label>${t('Name')}</label><input type="text" id="tname" maxlength="40" value="${esc(name)}" placeholder="${esc(t('Tournament {d}', { d: new Date().toLocaleDateString(locale()) }))}"></div>
          <div class="setting"><label>${t('Format')}</label><select id="tformat">${FORMATS.map((f) => `<option value="${f}" ${f === format ? 'selected' : ''} ${fmts.includes(f) ? '' : 'disabled'}>${t(FORMAT_LABEL[f])} (${LIMITS[f][0]}–${LIMITS[f][1]})</option>`).join('')}</select></div>
          <p class="mut">${t(FORMAT_DESC[format])}</p>${plan}
          <div class="setting"><label>${t('Game')}</label><select id="tgame">${games.map((g) => `<option value="${g.id}" ${g.id === type ? 'selected' : ''}>${esc(tr(g.title))}</option>`).join('')}</select></div>
          ${G.settings.filter((st) => st.key !== 'teams').map((st) => `<div class="setting"><label>${esc(tr(st.label))}</label><select data-set="${st.key}">${
            st.options.map(([v, l], k) => `<option value="${k}" ${String(v) === String(cfg[st.key]) ? 'selected' : ''}>${esc(tr(l))}</option>`).join('')}</select></div>`).join('')}
          <label class="setrow"><div><b>🎯 ${t('Bull-off')}</b><div class="mut">${t('Before every match both throw one dart at the bull – the closest starts. Otherwise the higher seed starts.')}</div></div>
            <input type="checkbox" class="switch" id="bullon" ${bullOn ? 'checked' : ''}></label>
          <button id="create" class="primary" style="width:100%;margin-top:6px" ${fmtOk ? '' : 'disabled'}>${t('Start tournament')}</button>
          ${fmtOk ? '' : `<p class="mut">${t('Choose {n} player(s).', { n: LIMITS[format].join('–') })}</p>`}
        </div>
      </div>`;
    $app.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { if (chosen.length < MAX_PLAYERS) { chosen.push(b.dataset.add); draw(); } });
    $app.querySelectorAll('[data-bot]').forEach((b) => b.onclick = () => {
      if (chosen.length >= MAX_PLAYERS) return;
      let k = 1;
      while (chosen.includes(`bot:${b.dataset.bot}:${k}`)) k++;
      chosen.push(`bot:${b.dataset.bot}:${k}`);
      draw();
    });
    $app.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { chosen.splice(+b.dataset.rm, 1); draw(); });
    $app.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => { const k = +b.dataset.up; [chosen[k - 1], chosen[k]] = [chosen[k], chosen[k - 1]]; draw(); });
    $app.querySelectorAll('[data-dn]').forEach((b) => b.onclick = () => { const k = +b.dataset.dn; [chosen[k + 1], chosen[k]] = [chosen[k], chosen[k + 1]]; draw(); });
    $app.querySelectorAll('[data-set]').forEach((el) => el.onchange = () => {
      const st = G.settings.find((x) => x.key === el.dataset.set);
      cfg[st.key] = st.options[+el.value][0];
    });
    document.getElementById('tname').oninput = (e) => { name = e.target.value; };
    document.getElementById('tformat').onchange = (e) => { format = e.target.value; draw(); };
    document.getElementById('tgame').onchange = (e) => { type = e.target.value; draw(); };
    document.getElementById('bullon').onchange = (e) => { bullOn = e.target.checked; };
    document.getElementById('shuffle').onclick = () => {
      for (let k = chosen.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [chosen[k], chosen[j]] = [chosen[j], chosen[k]]; }
      draw();
    };
    document.getElementById('newp').onsubmit = async (e) => {
      e.preventDefault();
      const nm = document.getElementById('newname').value.trim();
      if (!nm) return;
      const p = await api.send('POST', 'players', { name: nm });
      if (!p.id) { toast(p.error || t('Could not add player'), 'bad'); return; }
      if (!known.has(p.id)) { players.unshift(p); known.set(p.id, p); }
      if (!chosen.includes(p.id) && chosen.length < MAX_PLAYERS) chosen.push(p.id);
      draw();
      document.getElementById('newname').focus();
    };
    document.getElementById('create').onclick = async () => {
      store.set('tour.type', type); store.set('tour.cfg.' + type, cfg); store.set('tour.players', chosen); store.set('tour.bull', bullOn);
      const r = await api.send('POST', 'tournaments', { name: name.trim(), type, cfg, format, bullOff: bullOn,
        players: chosen.map((pid) => ({ id: pid, name: who(pid).name })) });
      if (!r.id) { toast(r.error || t('Could not start the tournament'), 'bad'); return; }
      location.hash = '#/tournament/' + r.id;
    };
  };
  draw();
}

async function renderTour(id) {
  let D;
  try { D = await tourData(); } catch { toast(t('No connection to the box'), 'bad'); return; }
  const T = D.list.find((x) => x.id === id);
  if (!T) { location.hash = '#/tournament'; return; }
  const G = BY_ID[T.type], st = tournamentState(T, D.hist);
  const nx = st.next;
  const nextCard = st.done
    ? `<div class="card t-champ"><h2>🏆 ${t('{name} wins the tournament!', { name: sideName(T, st.champion) })}</h2>${placesHTML(T, st)}</div>`
    : nx ? `<div class="card t-next"><h3>${t('Next match')}</h3>
        <div class="t-vs"><b>${sideName(T, nx.a)}</b><span class="mut">vs</span><b>${sideName(T, nx.b)}</b></div>
        <p class="mut">${nx.group !== undefined && T.format === 'groups' ? t('Group {g}', { g: groupLetter(nx.group) }) : nx.group === undefined ? t(roundName(nx.round, st.rounds.length).replace(/\d+/, '{n}'), { n: nx.round + 1 }) : ''}</p>
        <div class="row"><button class="primary" data-tplay="${esc(nx.key)}">${t('Play')}</button>${bothBots(nx) ? `<button data-tquick="${esc(nx.key)}">${t('Quick result')}</button>` : ''}</div></div>`
      : `<div class="card"><p class="mut" style="margin:0">${t('Waiting for the group games.')}</p></div>`;
  const groups = st.groups ? st.groups.map((g, gi) => `<div class="card"><h3>${T.format === 'groups' ? t('Group {g}', { g: groupLetter(gi) }) : t('Table')}</h3>
      ${groupTableHTML(T, g)}
      <details ${g.done ? '' : 'open'}><summary class="mut">${t('Matches')} (${g.matches.filter((m) => m.result).length}/${g.matches.length})</summary>
        <div class="t-list">${g.matches.map((m) => matchLine(T, m, true)).join('')}</div></details></div>`).join('') : '';
  const bracket = st.rounds ? `<div class="card"><h3>${t('Knockout')}</h3>${bracketHTML(T, st, true)}</div>` : '';
  $app.innerHTML = `<div class="row spread"><h1>🏆 ${esc(T.name)}</h1><a href="#/tournament"><button class="ghost">${t('All tournaments')}</button></a></div>
    <p class="mut" style="margin-top:-8px">${esc(tr(G.title))} · ${esc(cfgText(G, T.cfg))}<br>${t(FORMAT_LABEL[T.format])} · ${t('{n} players', { n: T.players.length })}${T.bullOff ? ' · ' + t('Bull-off') : ''} · ${t('{p} of {n} matches', { p: st.played, n: st.total })}</p>
    ${nextCard}
    <div class="t-grid">${groups}</div>
    ${bracket}
    <div class="row" style="margin-top:14px"><button id="tcsv" class="ghost">⬇ ${t('Download (CSV)')}</button><button id="trename" class="ghost">${t('Rename')}</button><button id="tdelete" class="ghost">${t('Delete tournament')}</button></div>
    <p class="mut"><small>${t('The matches are saved in the statistics like any game. Undo a match there (or with ↶ on its results screen) and the tournament follows.')}</small></p>`;
  const byKey = Object.fromEntries(st.matches.map((m) => [m.key, m]));
  $app.querySelectorAll('[data-tplay]').forEach((b) => b.onclick = () => playMatch(T, byKey[b.dataset.tplay]));
  $app.querySelectorAll('[data-tquick]').forEach((b) => b.onclick = async () => { b.disabled = true; await quickMatch(T, byKey[b.dataset.tquick]); renderTour(id); });
  document.getElementById('tcsv').onclick = () => {
    const stage = (m) => (m.group !== undefined ? (T.format === 'groups' ? t('Group {g}', { g: groupLetter(m.group) }) : t('Round {n}', { n: m.round + 1 }))
      : t(roundName(m.round, st.rounds.length).replace(/\d+/, '{n}'), { n: m.round + 1 }));
    const { matches, places } = tournamentRows(T, st, { t, stage, history: D.hist });
    downloadCSV(`${slug(T.name)}.csv`, [MATCH_COLUMNS.map((c) => t(c)), ...matches, ...(places.length ? [[], PLACE_COLUMNS.map((c) => t(c)), ...places] : [])]);
  };
  document.getElementById('trename').onclick = async () => {
    const nm = prompt(t('Name'), T.name);
    if (nm === null || !nm.trim()) return;
    await api.send('PUT', 'tournaments/' + T.id, { name: nm });
    renderTour(id);
  };
  document.getElementById('tdelete').onclick = async () => {
    if (!confirm(t('Delete this tournament? Its games stay in the statistics.'))) return;
    await api.send('DELETE', 'tournaments/' + T.id);
    location.hash = '#/tournament';
  };
}

/** after a tournament match: what it means, and the way to the next one */
const tourCheered = new Set();
async function fillTourBox() {
  await savePending;
  if (mode === 'box' && !lastHistoryId) return;               // the box is still saving: the next revision fills it
  const el = () => document.getElementById('tourbox');
  if (!el() || !game || !game.cfg.tournament) return;
  const ref = game.cfg.tournament;
  let D;
  try { D = await tourData(); } catch { return; }
  const T = D.list.find((x) => x.id === ref.id);
  if (!T || !el()) { if (el()) el().hidden = true; return; }
  const st = tournamentState(T, D.hist), m = st.matches.find((x) => x.key === ref.match), nx = st.next;
  let html = `<h3>🏆 ${esc(T.name)}</h3>`;
  if (m && m.group === undefined && m.result && !m.winner) html += `<p>${t('A draw – this knockout match has to be played again.')}</p>`;
  if (st.done) {
    html += `<p><b>${t('{name} wins the tournament!', { name: sideName(T, st.champion) })}</b></p>${placesHTML(T, st)}`;
    if (!tourCheered.has(T.id) && m && m.result) {
      tourCheered.add(T.id);
      setTimeout(() => { sfx('match'); celebrate(t('{name} wins the tournament!', { name: (T.players.find((p) => p.id === st.champion) || {}).name || '' }), 'win', { confetti: true, sub: T.name, ms: 3500 }); }, 3000);
    }
  } else if (nx) {
    html += `<p>${t('Next match')}: <b>${sideName(T, nx.a)}</b> vs <b>${sideName(T, nx.b)}</b></p>`;
  } else html += `<p class="mut">${t('{p} of {n} matches', { p: st.played, n: st.total })}</p>`;
  html += `<div class="row">${!st.done && nx ? `<button class="primary" id="tnext">${t('Play next match')}</button>` : ''}<a href="#/tournament/${T.id}"><button>${t('Tournament')}</button></a></div>`;
  el().innerHTML = html;
  const b = document.getElementById('tnext');
  if (b) b.onclick = () => { if (bothBots(nx)) { location.hash = '#/tournament/' + T.id; return; } playMatch(T, nx); };
}

/** running tournaments on the home page */
async function homeTournaments() {
  const el = document.getElementById('hometour');
  if (!el) return;
  let D;
  try { D = await tourData(); } catch { return; }
  const running = D.list.map((T) => ({ T, st: tournamentState(T, D.hist) })).filter((x) => !x.st.done).reverse();
  if (!document.getElementById('hometour')) return;
  el.innerHTML = running.map(({ T, st }) => `<div class="card resume"><div class="grow">🏆 <b>${esc(T.name)}</b> · <span class="mut">${t('{p} of {n} matches', { p: st.played, n: st.total })}</span>
      ${st.next ? `<br><span class="mut">${t('Next match')}: ${sideName(T, st.next.a)} vs ${sideName(T, st.next.b)}</span>` : ''}</div>
      <a href="#/tournament/${T.id}"><button class="primary">${t('Open')}</button></a></div>`).join('');
}

// ------------------------------------------------------------------ idle screen (idle.js)
// After a few quiet minutes without a game (setting "Idle screen"; on by default on the box's own
// screen) a full-screen show cycles through the clock, a running tournament, the latest results,
// the league table, the house records and today's darts. A tap, a key or a dart ends it; the tap
// is used up by the idle screen, so nothing underneath gets pressed by it.
const idle = { on: false, last: Date.now(), slides: [], k: 0, timer: null, clock: null, loaded: 0, throws: 0 };
const IDLE_RELOAD_MS = 5 * 60000;
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
  addEventListener(ev, () => { idle.last = Date.now(); if (idle.on && ev === 'keydown') stopIdle(); }, { capture: true, passive: true });
}

function idleDue() {
  const mins = +getSettings().idle || 0;
  if (!mins || idle.on || document.hidden) return false;
  if ((game && !game.s.matchOver) || page === 'remote' || boardPanel.open) return false;
  return Date.now() - idle.last >= mins * 60000;
}
setInterval(() => { if (idleDue()) startIdle(); }, 5000);

/** a dart in the board wakes the screen (pulling darts out does not) */
function idleBoard(st) {
  if (!idle.on) return;
  const n = (st && st.throws ? st.throws.length : 0);
  if (n > idle.throws) stopIdle(); else idle.throws = n;
}

async function idleLoad() {
  let players = [], hist = [], lg = null, tours = [];
  try {
    [players, hist, lg, tours] = await Promise.all([api.get('players'), api.get('history'), api.get('league'), api.get('tournaments')]);
  } catch { /* offline: the clock still runs */ }
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
  let league = null;
  try {
    const seasons = (lg && lg.seasons) || [{ id: 's1', name: '', start: 0, end: null }];
    league = computeLeague(hist, seasons[seasons.length - 1], names).table
      .map((p) => ({ name: names[p.id] || p.name || '?', rating: Math.round(p.rating), games: p.games, wins: p.wins, losses: p.losses, provisional: p.provisional, rank: p.rank }));
  } catch { league = null; }
  const now = Date.now() / 1000;
  const tournaments = (Array.isArray(tours) ? tours : []).filter((T) => BY_ID[T.type])
    .map((T) => ({ T, st: tournamentState(T, hist) }))
    .filter(({ T, st }) => !st.done || (st.played && now - Math.max(...hist.filter((r) => r.cfg && r.cfg.tournament && r.cfg.tournament.id === T.id).map((r) => r.ts || 0)) < 86400))
    .slice(-2);
  idle.slides = idleSlides({ history: hist, players, now, league, tournaments });
  idle.loaded = Date.now();
}

async function startIdle() {
  idle.on = true;
  idle.k = 0;
  idle.throws = board.st && board.st.throws ? board.st.throws.length : 0;
  let el = document.getElementById('idle');
  if (!el) {
    el = document.createElement('div');
    el.id = 'idle';
    el.onclick = () => stopIdle();
    document.body.appendChild(el);
  }
  el.className = '';
  el.hidden = false;
  el.innerHTML = `<div class="idle-slide">${idleSlideHTML({ kind: 'clock', darts: 0, players: 0 })}</div>`;
  await idleLoad();
  if (!idle.on) return;
  showIdleSlide();
  clearInterval(idle.clock);
  idle.clock = setInterval(() => { document.querySelectorAll('#idle [data-now]').forEach((x) => { x.textContent = clockText(x.dataset.now); }); }, 10000);
}

function stopIdle() {
  if (!idle.on) return;
  idle.on = false;
  idle.last = Date.now();
  clearTimeout(idle.timer); clearInterval(idle.clock);
  const el = document.getElementById('idle');
  if (!el) return;
  el.className = 'leave';                      // fades out; still on top, so the tap ends here
  setTimeout(() => { if (!idle.on) { el.hidden = true; el.innerHTML = ''; } }, 400);
}

async function showIdleSlide() {
  clearTimeout(idle.timer);
  if (!idle.on) return;
  if (idle.k >= idle.slides.length) {
    idle.k = 0;
    if (Date.now() - idle.loaded > IDLE_RELOAD_MS) { await idleLoad(); if (!idle.on) return; }
  }
  const el = document.getElementById('idle'), sl = idle.slides[idle.k] || { kind: 'clock', darts: 0, players: 0 };
  el.innerHTML = `${sl.kind === 'clock' ? '' : `<div class="idle-top"><span>🎯 Playroom</span><span data-now="time">${clockText('time')}</span></div>`}
    <div class="idle-slide in">${idleSlideHTML(sl)}</div>
    <div class="idle-foot"><span>${t('Tap the screen or throw a dart to play')}</span>
      ${idle.slides.length > 1 ? `<span class="idle-dots">${idle.slides.map((_, k) => `<i class="${k === idle.k ? 'on' : ''}"></i>`).join('')}</span>` : ''}</div>`;
  idle.k++;
  idle.timer = setTimeout(showIdleSlide, SLIDE_MS);
}

function clockText(kind) {
  const d = new Date();
  return kind === 'date' ? d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
    : d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}

function idleSlideHTML(sl) {
  const when = (ts) => {
    const d = new Date(ts * 1000), today = new Date().toDateString() === d.toDateString();
    return today ? d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric' });
  };
  switch (sl.kind) {
    case 'clock':
      return `<div class="idle-clock" data-now="time">${clockText('time')}</div><div class="idle-date" data-now="date">${esc(clockText('date'))}</div>
        ${sl.darts ? `<p class="idle-sub">${t(sl.players === 1 ? 'Today: {n} darts from 1 player' : 'Today: {n} darts from {p} players', { n: sl.darts, p: sl.players })}</p>` : ''}
        <p class="idle-brand">🎯 Playroom</p>`;
    case 'tournament': {
      const { T, st } = sl, G = BY_ID[T.type];
      let body;
      if (st.done) body = `<h3>🏆 ${t('{name} wins the tournament!', { name: sideName(T, st.champion) })}</h3>${placesHTML(T, st)}`;
      else {
        const nx = st.next;
        const inGroups = st.groups && st.groups.some((g) => !g.done);
        body = `${nx ? `<div class="idle-next">${t('Next match')}: <b>${sideName(T, nx.a)}</b> vs <b>${sideName(T, nx.b)}</b></div>` : ''}
          ${inGroups || T.format === 'rr' ? `<div class="idle-groups">${st.groups.map((g, gi) => `<div>${T.format === 'groups' ? `<h4>${t('Group {g}', { g: groupLetter(gi) })}</h4>` : ''}${groupTableHTML(T, g)}</div>`).join('')}</div>`
            : bracketHTML(T, st, false)}`;
      }
      return `<h2>🏆 ${esc(T.name)}</h2><p class="idle-sub">${esc(tr(G.title))} · ${t('{p} of {n} matches', { p: st.played, n: st.total })}</p>${body}`;
    }
    case 'results':
      return `<h2>${t('Latest results')}</h2><table class="idle-table">${sl.items.map((r) => `<tr>
        <td class="mut">${when(r.ts)}</td><td>${esc(tr(r.title))}${r.league ? ' 🏅' : ''}${r.tournament ? ' 🏆' : ''}</td>
        <td>${r.names.map((n) => (n === r.winner ? `<b>${esc(n)}</b>` : esc(n))).join(' · ')}</td><td class="num">${esc(r.score)}</td></tr>`).join('')}</table>`;
    case 'league':
      return `<h2>🏅 ${t('League')}</h2><table class="idle-table">${sl.rows.map((p, k) => `<tr class="${p.provisional ? 'mut' : ''}">
        <td class="num">${p.provisional ? '' : p.rank ?? k + 1}</td><td><b>${esc(p.name)}</b></td><td class="num"><b>${p.rating}</b></td><td class="num mut">${p.wins}–${p.losses}</td></tr>`).join('')}</table>`;
    case 'records':
      return `<h2>🏆 ${t('House records')}</h2><div class="idle-records">${sl.items.map((r) => `<div><span>${esc(t(r.label))}</span>
        <b>${fmtRecord(r.id, r.v)}</b><span>${esc(r.name)} · ${new Date(r.ts * 1000).toLocaleDateString(locale())}</span></div>`).join('')}</div>`;
    case 'today':
      return `<h2>${t('Today at the board')}</h2><table class="idle-table">${sl.items.map((r) => `<tr><td><b>${esc(r.name)}</b></td>
        <td class="num">${r.today ? t('{n} darts', { n: r.today }) : ''}</td><td class="num">${r.streak >= 2 ? `❤ ${t('{n} days in a row', { n: r.streak })}` : ''}</td></tr>`).join('')}</table>`;
    default: return '';
  }
}

// ------------------------------------------------------------------ league
const locale = () => (getLang() === 'de' ? 'de-DE' : 'en-GB');
const signed = (d) => `${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d))}`;
const deltaSpan = (d) => `<span class="${Math.round(d) >= 0 ? 'up' : 'down'}">${signed(d)}</span>`;
const dayLabel = (ts) => new Date(ts * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric' });
const monthLabel = (m) => { const [y, mo] = m.split('-'); return new Date(+y, +mo - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }); };
const seasonName = (se, k) => se.name || t('Season {n}', { n: k + 1 });
const formChips = (form) => `<span class="lg-form">${form.map((r) => `<b class="${r}">${t(r === 'W' ? 'W' : r === 'L' ? 'L' : 'D')}</b>`).join('')}</span>`;

async function leagueData() {
  const [players, hist, lg] = await Promise.all([api.get('players'), api.get('history'), api.get('league')]);
  const seasons = (lg && lg.seasons) || [{ id: 's1', name: '', start: 0, end: null }];
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
  const results = seasons.map((se) => computeLeague(hist, se, names));
  return { players, hist, seasons, names, results, byId: Object.fromEntries(hist.map((r) => [r.id, r])) };
}

let leagueMonth = null;
async function renderLeague(sid) {
  const D = await leagueData();
  const { players, seasons, results, byId, names } = D;
  const cur = seasons.length - 1;
  let si = seasons.findIndex((se) => se.id === sid);
  if (si < 0) si = cur;
  const season = seasons[si], L = results[si], live = results[cur];
  const liveMap = new Map(live.table.map((p) => [p.id, p]));
  const nameOf = (id) => names[id] || (L.table.find((p) => p.id === id) || {}).name || '?';
  const ratingOf = (id) => (liveMap.has(id) ? liveMap.get(id).rating : START);
  const gamesOf = (id) => (liveMap.has(id) ? liveMap.get(id).games : 0);

  // ---- who is at the board → line-up from the running season's table
  let present = store.get('league.present', []).filter((id) => names[id]);
  const today = new Date().toDateString();
  const todayGames = {};
  for (const m of live.matches) if (new Date(m.ts * 1000).toDateString() === today) for (const id of m.sides.flat()) todayGames[id] = (todayGames[id] || 0) + 1;
  const lastPlayed = Object.fromEntries(live.table.map((p) => [p.id, p.last]));

  const matchCard = () => {
    const picks = present.length > 4 ? nextFour(present, todayGames, lastPlayed) : present;
    const lu = lineup(picks, ratingOf);
    const out = present.filter((id) => !picks.includes(id));
    let body;
    if (!lu) {
      body = `<p class="mut">${present.length ? t('Pick 2 players for a single or 4 for doubles.') : t('Tap who is at the board.')}</p>`;
    } else {
      const st = stakes(lu.sides, ratingOf, gamesOf);
      const side = (ids, k) => {
        const p = k === 0 ? lu.p0 : 1 - lu.p0;
        return `<div class="lg-side t${k}">
          <div class="lg-names">${ids.map((id) => esc(nameOf(id))).join(' & ')}</div>
          <div class="lg-pct">${Math.round(p * 100)} %</div>
          ${ids.map((id) => `<div class="mut lg-stake">${esc(nameOf(id))} ${Math.round(ratingOf(id))} · ${t('win')} ${deltaSpan((k === 0 ? st.win0 : st.win1)[id])} · ${t('loss')} ${deltaSpan((k === 0 ? st.win1 : st.win0)[id])}</div>`).join('')}
        </div>`;
      };
      body = `<div class="lg-match">${side(lu.sides[0], 0)}<div class="lg-vs">vs</div>${side(lu.sides[1], 1)}</div>
        <div class="lg-prob" role="img" aria-label="${t('Win chance')} ${Math.round(lu.p0 * 100)} % – ${Math.round((1 - lu.p0) * 100)} %">
          <i style="width:${(lu.p0 * 100).toFixed(1)}%;background:${PLAYER_COLORS[0]}"></i><i style="background:${PLAYER_COLORS[1]}"></i></div>
        <p class="mut" style="margin:6px 0 10px">${lu.sides[0].length === 2 ? t('1st & 4th against 2nd & 3rd. The lower rated side throws first.') : t('The lower rated player throws first.')}
          ${out.length ? ' ' + t('Sitting out: {names} (played most today).', { names: out.map((id) => esc(nameOf(id))).join(', ') }) : ''}</p>
        <div class="row">${LEAGUE_TYPES.map((id) => BY_ID[id]).filter(Boolean).map((G) => `<button class="primary" data-lgstart="${G.id}">${t('Set up {game}', { game: esc(tr(G.title)) })}</button>`).join('')}</div>`;
    }
    return `<div class="card" id="lgmatch"><h3>${t('Next game')}</h3>
      <div class="pchips">${players.map((p) => `<button class="pchip ${present.includes(p.id) ? 'on' : ''}" data-present="${p.id}" aria-pressed="${present.includes(p.id)}">${esc(p.name)}${liveMap.has(p.id) ? ` <small>${Math.round(ratingOf(p.id))}</small>` : ''}</button>`).join('')
        || `<span class="mut">${t('No players yet.')} <a href="#/players">${t('Players')}</a></span>`}</div>
      ${body}</div>`;
  };

  // ---- table
  const tableRows = L.table.map((p) => {
    const lastM = [...L.matches].reverse().find((m) => m.delta[p.id] !== undefined);
    return `<tr class="${p.provisional ? 'prov' : ''}">
      <td class="num">${p.provisional ? '' : p.rank}</td>
      <td><b>${esc(nameOf(p.id))}</b>${p.provisional ? ` <span class="chip lg-new" title="${t('Provisional until {n} games', { n: NEW_GAMES })}">${t('new')}</span>` : ''}${
        p.streak >= 3 ? ` <span title="${t('{n} wins in a row', { n: p.streak })}">🔥${p.streak}</span>` : ''}</td>
      <td class="num"><b>${Math.round(p.rating)}</b> ${lastM ? `<small>${deltaSpan(lastM.delta[p.id])}</small>` : ''}</td>
      <td class="num">${p.games}</td>
      <td class="num">${p.wins}–${p.losses}${p.draws ? `–${p.draws}` : ''}</td>
      <td class="num opt">${Math.round((p.wins / p.games) * 100)} %</td>
      <td class="opt">${formChips(p.form)}</td>
      <td class="num opt">${p.avg ?? '–'}</td></tr>`;
  }).join('');
  const champion = (R) => R.table.find((p) => !p.provisional) || R.table[0];

  // ---- rating chart: one line per player (up to 8, most games), value after every league game
  const shown = [...L.table].sort((a, b) => b.games - a.games).slice(0, PLAYER_COLORS.length)
    .sort((a, b) => L.matches.findIndex((m) => m.delta[a.id] !== undefined) - L.matches.findIndex((m) => m.delta[b.id] !== undefined));
  const ratingSeries = shown.map((p, k) => {
    let r = null;
    return { name: nameOf(p.id), color: PLAYER_COLORS[k],
      values: L.matches.map((m) => (m.delta[p.id] !== undefined ? (r = m.before[p.id] + m.delta[p.id]) : r)).map((v) => (v === null ? null : Math.round(v))) };
  });
  const chart = L.matches.length >= 2 ? lineChart(ratingSeries, { label: t('Rating after each league game'), xLabels: L.matches.map((m) => dayLabel(m.ts)), xTitle: t('Games'), decimals: 0 }) : '';

  // ---- rivalries and duos
  const rivals = [];
  for (const p of L.table) for (const [o, v] of Object.entries(p.vs)) if (p.id < o) rivals.push({ a: p.id, b: o, games: v.games, wa: v.wins, wb: ((L.table.find((x) => x.id === o) || { vs: {} }).vs[p.id] || {}).wins || 0 });
  rivals.sort((x, y) => y.games - x.games);
  const duos = L.pairs.map((d) => ({ ...d, pct: d.wins / d.games })).sort((a, b) => b.pct - a.pct || b.games - a.games);

  // ---- month
  const months = leagueMonths(results);
  if (!months.includes(leagueMonth)) leagueMonth = months[0] || null;
  const monthCard = () => {
    if (!leagueMonth) return '';
    const M = monthStats(results, leagueMonth, byId, names);
    const A = M.awards;
    const tile = (icon, title, who, value) => (who ? `<div><span>${icon} ${t(title)}</span><b>${esc(who)}</b><span class="mut">${value}</span></div>` : '');
    return `<div class="card"><div class="row spread"><h3>${t('Month')}</h3>
        <select id="lgmonth" style="width:auto">${months.map((m) => `<option value="${m}" ${m === leagueMonth ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}</select></div>
      <p class="mut" style="margin-top:0">${t('{n} league games', { n: M.games })}</p>
      <div class="kv lg-awards">
        ${tile('👑', 'Player of the month', A.climber && A.climber.name, A.climber && t('{d} rating', { d: signed(A.climber.value) }))}
        ${tile('🎯', 'Best average', A.average && A.average.name, A.average && `⌀ ${A.average.value}`)}
        ${tile('💯', 'Most 180s', A.t180 && A.t180.name, A.t180 && `${A.t180.value} × 180`)}
        ${tile('✅', 'Highest checkout', A.checkout && A.checkout.name, A.checkout && A.checkout.value)}
        ${tile('🏋', 'Iron man', A.ironman && A.ironman.name, A.ironman && t('{n} games', { n: A.ironman.value }))}
        ${tile('🤝', 'Best duo', A.duo && A.duo.ids.map(nameOf).join(' & '), A.duo && t('{w} of {n} won', { w: A.duo.wins, n: A.duo.games }))}
      </div>
      <table class="lg-table" style="margin-top:10px"><tr><th>${t('Player')}</th><th class="num">${t('Games')}</th><th class="num">${t('Won')}</th><th class="num">${t('Rating')}</th><th class="num">⌀</th><th class="num opt">180</th></tr>
        ${M.players.map((p) => `<tr><td><b>${esc(nameOf(p.id))}</b></td><td class="num">${p.games}</td><td class="num">${p.wins}</td><td class="num">${deltaSpan(p.delta)}</td><td class="num">${p.avg ?? '–'}</td><td class="num opt">${p.t180 || ''}</td></tr>`).join('')}</table>
      <p class="mut"><small>${t('Player of the month: most rating gained, at least 3 games. Best average: X01, at least 15 visits.')}</small></p></div>`;
  };

  const recent = [...L.matches].reverse().slice(0, 10);
  const span = (se, k = si) => `${new Date((se.start || (results[k].matches[0] || {}).ts || Date.now() / 1000) * 1000).toLocaleDateString(locale())} – ${se.end ? new Date(se.end * 1000).toLocaleDateString(locale()) : t('today')}`;

  $app.innerHTML = `<div class="row spread"><h1>🏅 ${t('League')}</h1>
      <select id="lgseason" style="width:auto">${seasons.map((se, k) => `<option value="${se.id}" ${k === si ? 'selected' : ''}>${esc(seasonName(se, k))}${k === cur ? '' : ' ✓'}</option>`).join('')}</select></div>
    ${si === cur ? matchCard() : `<div class="card"><p class="mut" style="margin:0">${t('A finished season. The current table and the line-up are in {s}.', { s: esc(seasonName(seasons[cur], cur)) })}</p></div>`}
    <div class="card"><div class="row spread"><h3>${t('Table')} · ${esc(seasonName(season, si))}</h3><span class="mut">${esc(span(season))}</span></div>
      ${L.table.length ? `<table class="lg-table"><tr><th class="num">#</th><th>${t('Player')}</th><th class="num">${t('Rating')}</th><th class="num">${t('Games')}</th><th class="num">${t('W–L')}</th><th class="num opt">${t('Win %')}</th><th class="opt">${t('Form')}</th><th class="num opt">⌀</th></tr>${tableRows}</table>
        <p class="mut"><small>${t('Elo rating, everyone starts at {s}. Doubles use the team average; both partners win or lose the same. New players count as provisional for their first {n} games and are listed below the others.', { s: START, n: NEW_GAMES })}
          ${t('With more than two players or teams, a game counts as a duel between every two of them by finishing place, divided by the number of opponents. Places that were not played out do not count against each other. Only 1st place counts as a win.')}</small></p>`
        : `<p class="mut">${t('No league games yet. Choose who is at the board above, or switch on "League game" when setting up a game for two or more people.')}</p>`}
    </div>
    ${chart ? `<div class="card">${chart}</div>` : ''}
    ${monthCard()}
    ${duos.length || rivals.length ? `<div class="card lg-two">
      ${duos.length ? `<div><h3>${t('Duos')}</h3><table class="lg-table">${duos.slice(0, 8).map((d) => `<tr><td>${d.ids.map((id) => esc(nameOf(id))).join(' & ')}</td><td class="num">${d.wins}/${d.games}</td><td class="num">${Math.round(d.pct * 100)} %</td></tr>`).join('')}</table></div>` : ''}
      ${rivals.length ? `<div><h3>${t('Rivalries')}</h3><table class="lg-table">${rivals.slice(0, 8).map((r) => `<tr><td class="${r.wa > r.wb ? 'lead' : ''}">${esc(nameOf(r.a))}</td><td class="num"><b>${r.wa} : ${r.wb}</b></td><td class="${r.wb > r.wa ? 'lead' : ''}">${esc(nameOf(r.b))}</td></tr>`).join('')}</table></div>` : ''}
    </div>` : ''}
    ${recent.length ? `<div class="card"><h3>${t('Recent league games')}</h3><table class="lg-table">${recent.map((m) => {
      const sideTxt = (k) => m.sides[k].map((id) => `${esc(nameOf(id))} ${deltaSpan(m.delta[id])}`).join(' & ');
      const won = (k) => m.result[k] === 'W';
      const head = `<td class="mut">${fmtDate(m.ts)}</td><td>${esc(tr(m.title || ''))}</td>`;
      if (m.sides.length === 2) return `<tr>${head}<td class="${won(0) ? 'lead' : ''}">${sideTxt(0)}</td><td class="mut">vs</td><td class="${won(1) ? 'lead' : ''}">${sideTxt(1)}</td></tr>`;
      // more sides: in finishing order, undecided ones share the open place (shown as –)
      const open = openPlace(m.places), eff = (k) => m.places[k] ?? open;
      const ks = m.sides.map((_, k) => k).sort((a, b) => eff(a) - eff(b));
      return `<tr>${head}<td colspan="3">${ks.map((k) => `<span class="${won(k) ? 'lead' : ''}"><span class="mut">${m.places[k] ?? '–'}.</span> ${sideTxt(k)}</span>`).join(' · ')}</td></tr>`;
    }).join('')}</table></div>` : ''}
    <div class="card"><h3>${t('Seasons')}</h3>
      <table class="lg-table">${seasons.map((se, k) => { const c = champion(results[k]); return `<tr><td><a href="#/league/${se.id}">${esc(seasonName(se, k))}</a></td><td class="mut">${esc(span(se, k))}</td>
        <td class="num">${t('{n} games', { n: results[k].matches.length })}</td><td>${k === cur ? `<span class="mut">${t('running')}</span>` : c ? `🏆 ${esc(nameOf(c.id))}` : ''}</td></tr>`; }).join('')}</table>
      <div class="row" style="margin-top:10px"><button id="lgrename" class="ghost">${t('Rename')}</button><button id="lgnew" class="danger">${t('Start a new season')}</button></div>
      <p class="mut"><small>${t('A new season resets every rating to {s}. Past seasons stay viewable here, and all games stay in the statistics.', { s: START })}</small></p>
    </div>`;

  // ---- events
  const redrawMatch = () => { document.getElementById('lgmatch').outerHTML = matchCard(); bindMatch(); };
  const bindMatch = () => {
    $app.querySelectorAll('[data-present]').forEach((b) => b.onclick = () => {
      const id = b.dataset.present;
      present = present.includes(id) ? present.filter((x) => x !== id) : [...present, id];
      store.set('league.present', present);
      redrawMatch();
    });
    $app.querySelectorAll('[data-lgstart]').forEach((b) => b.onclick = () => {
      const id = b.dataset.lgstart;
      const picks = present.length > 4 ? nextFour(present, todayGames, lastPlayed) : present;
      const lu = lineup(picks, ratingOf);
      if (!lu) return;
      store.set('cfg.' + id, { ...store.get('cfg.' + id, {}), teams: lu.order.length === 4 ? 2 : 0 });
      store.set('lastPlayers.' + id, lu.order);
      sessionStorage.setItem('leagueNext', id);
      location.hash = '#/setup/' + id;
    });
  };
  if (si === cur) bindMatch();
  document.getElementById('lgseason').onchange = (e) => { location.hash = '#/league/' + e.target.value; };
  const ms = document.getElementById('lgmonth');
  if (ms) ms.onchange = () => { leagueMonth = ms.value; renderLeague(sid); };
  document.getElementById('lgnew').onclick = async () => {
    const name = prompt(t('Name of the new season'), t('Season {n}', { n: seasons.length + 1 }));
    if (name === null) return;
    if (!confirm(t('Start "{name}"? Every rating starts again at {s}. {old} is closed and stays viewable.', { name: name || t('Season {n}', { n: seasons.length + 1 }), s: START, old: seasonName(seasons[cur], cur) }))) return;
    await api.send('POST', 'league/season', { name });
    location.hash = '#/league';
    renderLeague();
  };
  document.getElementById('lgrename').onclick = async () => {
    const name = prompt(t('New name'), seasonName(season, si));
    if (name === null) return;
    await api.send('PUT', 'league/season/' + season.id, { name });
    renderLeague(sid);
  };
}

/** after a league game: rating changes on the results screen */
let leagueBox = { id: null, html: '' };
async function fillLeagueBox() {
  await savePending;
  const el = () => document.getElementById('leaguebox');
  const id = lastHistoryId;
  if (!id || !el()) return;
  if (leagueBox.id !== id) {
    const D = await leagueData();
    const L = D.results[D.results.length - 1];
    const m = L.matches.find((x) => x.id === id);
    if (!m) return;
    const byP = new Map(L.table.map((p) => [p.id, p]));
    leagueBox = { id, html: `<h3>🏅 ${t('League')}</h3><ul class="lg-deltas">${m.sides.flat().map((pid) => {
      const p = byP.get(pid);
      return `<li><b>${esc(D.names[pid] || p.name)}</b><span class="mut">${Math.round(m.before[pid])} → ${Math.round(m.before[pid] + m.delta[pid])}</span>${deltaSpan(m.delta[pid])}<span class="mut">${p.provisional ? t('new') : '#' + p.rank}</span></li>`;
    }).join('')}</ul><a href="#/league">${t('Open the league table')}</a>` };
  }
  if (el()) el().innerHTML = leagueBox.html;
}

// ------------------------------------------------------------------ settings (per device)
function renderSettings() {
  const st = getSettings();
  const row = ([key, labelText, desc, kind]) => {
    if (kind === 'lang') {
      return `<div class="setrow"><div><b>${t(labelText)}</b><div class="mut">${t(desc)}</div></div>
        <select data-lang="1">${LANG_CHOICES.map(([v, l]) => `<option value="${v}" ${st.lang === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>`;
    }
    if (kind === 'callervoice') return callerVoiceRow(st);
    if (kind === 'gamesound') {
      return `<div class="setrow"><div><b>${t(labelText)}</b><div class="mut">${esc(t(desc))}</div></div>
        <select data-gsound="1" style="width:auto">${[['auto', 'Automatic'], ['on', 'Always'], ['off', 'Never']].map(([v, l]) => `<option value="${v}" ${st.gameSound === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>`;
    }
    if (kind === 'idle') {
      return `<div class="setrow"><div><b>${t(labelText)}</b><div class="mut">${esc(t(desc))}</div></div>
        <div class="voicepick"><select data-idle="1">${IDLE_CHOICES.map((m) => `<option value="${m}" ${+st.idle === m ? 'selected' : ''}>${m ? t('After {n} min', { n: m }) : t('Off')}</option>`).join('')}</select>
        <button id="t-idle">${t('▶ Show now')}</button></div></div>`;
    }
    if (kind === 'range') {
      return `<div class="setrow"><div><b>${t(labelText)}</b></div>
        <input type="range" min="0" max="1" step="0.05" value="${st[key]}" data-range="${key}"></div>`;
    }
    return `<label class="setrow"><div><b>${t(labelText)}</b><div class="mut">${esc(t(desc))}</div></div>
      <input type="checkbox" class="switch" data-key="${key}" ${st[key] ? 'checked' : ''}></label>`;
  };
  $app.innerHTML = `<h1>${t('Settings')}</h1>
    <p class="mut" style="margin-top:-8px">${t('Saved on this device only – the box\'s screen and your phone can be set up differently.')}</p>
    ${DESCRIPTIONS.map(([title, rows]) => `<div class="card"><h3>${t(title)}</h3>${rows.map(row).join('')}</div>`).join('')}
    <div class="row"><button id="t-sound">${t('▶ Test sounds')}</button><button id="t-fx">${t('▶ Test effects')}</button>
      <button id="t-reset" class="ghost">${t('Reset to defaults')}</button></div>`;
  $app.querySelectorAll('[data-key]').forEach((el) => el.onchange = () => { setSetting(el.dataset.key, el.checked); unlockAudio(); });
  $app.querySelectorAll('[data-range]').forEach((el) => el.oninput = () => setSetting(el.dataset.range, +el.value));
  const gsel = $app.querySelector('[data-gsound]');
  if (gsel) gsel.onchange = () => setSetting('gameSound', gsel.value);
  const isel = $app.querySelector('[data-idle]');
  if (isel) isel.onchange = () => setSetting('idle', +isel.value);
  document.getElementById('t-idle').onclick = (e) => { e.stopPropagation(); setTimeout(startIdle, 300); };
  const lsel = $app.querySelector('[data-lang]');
  if (lsel) lsel.onchange = () => { setSetting('lang', lsel.value); applyLang(); renderSettings(); };
  const vsel = $app.querySelector('[data-voice]');
  if (vsel) vsel.onchange = () => {
    setSetting('callerVoice', { ...(getSettings().callerVoice || {}), [getLang()]: vsel.value });
    renderSettings();
    testVoice();
  };
  const vt = document.getElementById('t-voice');
  if (vt) vt.onclick = () => testVoice();
  document.getElementById('t-sound').onclick = () => { unlockAudio(); play('dart', { n: 20, m: 3 }); setTimeout(() => play('hit'), 400); setTimeout(() => play('oneEighty'), 900); };
  document.getElementById('t-fx').onclick = () => { if (!celebrate('180', 'great', { confetti: true, sub: t('ONE HUNDRED AND EIGHTY') })) toast(t('Celebrations are switched off'), 'info'); };
  document.getElementById('t-reset').onclick = () => { resetSettings(); renderSettings(); };
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { if (page === 'settings') renderSettings(); };

// One select for the caller voice: the box's natural voices first, then this device's own voices.
function callerVoiceRow(st) {
  const lang = getLang();
  const choice = (st.callerVoice || {})[lang] || 'auto';
  const box = boxVoices(lang), dev = deviceVoices(lang), cur = resolveVoice(lang);
  const q = { x_low: t('basic quality'), low: t('basic quality'), medium: '', high: t('high quality') };
  const boxLabel = (v) => [v.label, v.styles ? t('excited for 180s & checkouts') : '', q[v.quality] || '', v.default ? t('box default') : '']
    .filter(Boolean).join(' · ');
  const opt = (val, text) => `<option value="${esc(val)}" ${choice === val ? 'selected' : ''}>${esc(text)}</option>`;
  const autoText = cur.kind === 'box' ? t('Automatic – {v}', { v: cur.label }) : cur.kind === 'dev' ? t('Automatic – {v}', { v: cur.name }) : t('Automatic');
  const help = cur.kind === 'box'
    ? t('Natural voice: generated on the box, sounds human, works on every device that opens the playroom.')
    : cur.kind === 'dev'
      ? (box.length ? t('Voice of this device (browser/operating system) – usually sounds more robotic than the box voices.')
        : t('No natural voice installed on the box for this language – the voice of this device is used.'))
      : t('No voice available for this language on this device.');
  return `<div class="setrow voicerow"><div><b>${t('Voice')}</b><div class="mut">${help}</div></div>
    <div class="voicepick"><select data-voice="1">
      ${opt('auto', autoText)}
      ${box.length ? `<optgroup label="${esc(t('Natural voices (box)'))}">${box.map((v) => opt('box:' + v.id, boxLabel(v))).join('')}</optgroup>` : ''}
      ${dev.length ? `<optgroup label="${esc(t('Voices of this device'))}">${dev.map((v) => opt('dev:' + v.name, v.name)).join('')}</optgroup>` : ''}
    </select><button id="t-voice" ${cur.kind === 'none' ? 'disabled' : ''}>${t('▶ Listen')}</button></div></div>`;
}

// Plays a short sample with the selected voice – also when the caller is switched off.
function testVoice() {
  unlockAudio();
  const names = { de: 'Anna', en: 'Anna' };
  const samples = [callerParts('oneEighty'), callerParts('require', names[getLang()] || 'Anna', 32)];
  call(samples[0], { force: true });
  call(samples[1], { force: true, interrupt: false });
}
// browsers only allow sound after the first tap / key press
['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, unlockAudio, { passive: true }));

// ------------------------------------------------------------------ language
let serverLang = 'auto';
function applyLang() {
  setLang(resolveLang(getSettings().lang, serverLang));
  translateStatic();
}
function translateStatic() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  boardChip();
}
onSettings(() => { /* language / voice changes take effect on the next render */ });

// The box renders all fixed caller phrases once in the background, so calls are instant later.
async function prewarmVoice() {
  const lang = getLang(), key = 'pr.prewarmed.' + lang;
  if (!isKiosk || !getSettings().caller || !hasNaturalVoice(lang)) return;
  try { if (localStorage.getItem(key)) return; } catch { /* ignore */ }
  for (const p of prewarmList(lang)) {
    if (getLang() !== lang) return;
    try { await fetch(sayUrl(lang, p.s, p.t), { method: 'HEAD' }); } catch { return; }
  }
  try { localStorage.setItem(key, '1'); } catch { /* ignore */ }
}
/** player names are spoken separately – render them when a game starts */
function prefetchNames() {
  if (!game || !soundHere() || !getSettings().caller || !hasNaturalVoice()) return;
  const lang = getLang();
  game.s.players.forEach((p) => ['calm', 'hype'].forEach((s) =>
    fetch(sayUrl(lang, s, p.name), { method: 'HEAD' }).catch(() => {})));
}

// ------------------------------------------------------------------ keyboard (kiosk with a keyboard)
document.addEventListener('keydown', (e) => {
  if (page !== 'game' || !game || e.target.tagName === 'INPUT') return;
  if (e.key === 'Enter') { e.preventDefault(); nextAction(); }
  else if (e.key === 'Backspace') { e.preventDefault(); undoAction(); }
  else if (e.key === 'd' || e.key === 'D') { mod = mod === 2 ? 1 : 2; refreshKeypad(); }
  else if (e.key === 't' || e.key === 'T') { mod = mod === 3 ? 1 : 3; refreshKeypad(); }
  else if (e.key === 'm' || e.key === 'M') inputDart({ n: 0, m: 0 });
});

// ------------------------------------------------------------------ start
async function start() {
  try { serverLang = (await api.get('about')).language || 'auto'; } catch { /* ignore */ }
  applyLang();
  await loadServerVoices();
  // The box runs the game when its game service answers; otherwise this tab hosts (as before 1.15).
  let r = null;
  try { r = await fetch(`/api/game?client=${TAB}&kiosk=${isKiosk ? 1 : 0}`, { cache: 'no-store' }); } catch { /* not reachable */ }
  if (r && r.ok) {
    mode = 'box';
    try { applySnapshot(await r.json(), { boot: true }); } catch { /* answered nonsense: the next poll tries again */ }
    pollGame();
  } else {
    mode = 'tab';
    // resume a game this screen was hosting before a reload (e.g. browser restarted)
    try {
      const a = await api.get('active');
      if (a && a.game && !a.matchOver && (a.hostId === TAB || (isKiosk && Date.now() - a.beat > 8000))) {
        const g = restoreGame(a.game);
        if (g) { hostGame(g); if (!location.hash || location.hash === '#/') location.hash = '#/game'; }
      }
    } catch { /* server not reachable yet */ }
    pollRemote();
  }
  route();
  setTimeout(prewarmVoice, 8000);
  boardChip();
  pollBoard();
  pollBoardHealth();
}
start();

// exposed for tests / debugging
window.__playroom = { BY_ID, get game() { return game; }, get mode() { return mode; } };
