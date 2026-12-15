// Personal bests, the daily dart count and the training streak – all worked out from the history.
//
// A record is one number per player and game (highest visit, best 501 leg, best Bob's 27, …).
// A value counts only where it is comparable: a best leg from a full 501 start (no handicap, no
// team), an average from a match of at least MIN_AVG_DARTS darts, Around the Clock in its plain
// form. live records can be beaten during a game (the playroom celebrates at once); the others
// are judged when the game is over.

export const MIN_AVG_DARTS = 30;

const num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null);
const plainAtc = (rec) => !rec.cfg || (String(rec.cfg.skip) !== 'true' && (rec.cfg.order || 'asc') !== 'random');

/** { id, label, stype, up (higher is better), live, get(stats, record) -> value | null } */
export const RECORDS = [
  { id: 'visit', label: 'Highest visit', stype: 'x01', up: true, live: true, get: (st) => num(st.highVisit) },
  { id: 'checkout', label: 'Highest checkout', stype: 'x01', up: true, live: true, get: (st) => num(st.highCo) },
  { id: 'leg501', label: 'Best 501 leg (darts)', stype: 'x01', up: false, live: true,
    get: (st) => (+st.start === 501 && !st.team && !st.handicap ? num(st.bestLeg) : null) },
  { id: 'avg', label: 'Best match average', stype: 'x01', up: true, get: (st) => (+st.darts >= MIN_AVG_DARTS ? num(st.avg) : null) },
  { id: 'mpr', label: 'Best Cricket MPR', stype: 'cricket', up: true, get: (st) => (+st.darts >= MIN_AVG_DARTS && !st.team ? num(st.mpr) : null) },
  { id: 'bobs27', label: "Best Bob's 27", stype: 'bobs27', up: true, get: (st) => (Number.isFinite(+st.score) ? +st.score : null) },
  { id: 'atc', label: 'Fastest Around the Clock (darts)', stype: 'atc', up: false,
    get: (st, rec) => (st.finished && (st.mode || 'any') === 'any' && plainAtc(rec) ? num(st.finishDarts) : null) },
  { id: 'jdc', label: 'Best JDC Challenge', stype: 'jdc', up: true, get: (st) => num(st.score) },
  { id: 'ladder121', label: 'Highest 121 ladder finish', stype: 'ladder121', up: true, get: (st) => num(st.best) },
  { id: 'skillcheck', label: 'Best skill check', stype: 'skillcheck', up: true, get: (st) => num(st.score) },
  { id: 'countup', label: 'Best Count Up', stype: 'countup', up: true, get: (st) => num(st.total) },
];
export const RECORD_BY_ID = Object.fromEntries(RECORDS.map((r) => [r.id, r]));

const better = (r, a, b) => (b === null || b === undefined ? true : r.up ? a > b : a < b);

/** values of one game's stats for a player: {id: value} */
export function recordValues(stype, st, rec = {}) {
  const out = {};
  if (!st) return out;
  for (const r of RECORDS) {
    if (r.stype !== stype) continue;
    const v = r.get(st, rec);
    if (v !== null && v !== undefined) out[r.id] = v;
  }
  return out;
}

/** a player's personal bests: {id: {v, ts}} (the first time a value was reached) */
export function personalBests(history, pid) {
  const out = {};
  for (const rec of [...history].sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
    const st = rec.stats && rec.stats[pid];
    for (const [id, v] of Object.entries(recordValues(rec.stype, st, rec))) {
      if (better(RECORD_BY_ID[id], v, out[id] && out[id].v)) out[id] = { v, ts: rec.ts || 0 };
    }
  }
  return out;
}

/**
 * New bests in this game's values against the bests before it: [{id, v, prev}]. A first value
 * (nothing to beat yet) is no new best. only = 'live' looks at the records a game can break as it goes.
 */
export function newBests(before, values, only = '') {
  const out = [];
  for (const [id, v] of Object.entries(values)) {
    const r = RECORD_BY_ID[id], prev = before[id] && before[id].v;
    if (!r || (only === 'live' && !r.live) || prev === null || prev === undefined) continue;
    if (better(r, v, prev) && v !== prev) out.push({ id, v, prev });
  }
  return out;
}

// ------------------------------------------------------------------ daily darts and the streak
const dayKey = (ts) => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** darts a player threw in one game or session (bull-off and padding not included) */
export function dartsOf(rec, pid) {
  const h = rec.hist && rec.hist[pid];
  const n = h ? Object.values(h).reduce((a, b) => a + (+b || 0), 0) : 0;
  return n || +((rec.stats && rec.stats[pid] && rec.stats[pid].darts) || 0);
}

/**
 * { today: darts thrown today, streak: days in a row with darts (today, or up to yesterday while
 *   today is still open), active: darts thrown today, best: longest streak }
 */
export function activity(history, pid, now = Date.now() / 1000) {
  const days = new Map();
  for (const rec of history) {
    if (!rec.stats || !rec.stats[pid]) continue;
    const n = dartsOf(rec, pid);
    if (n > 0) days.set(dayKey(rec.ts || 0), (days.get(dayKey(rec.ts || 0)) || 0) + n);
  }
  const today = days.get(dayKey(now)) || 0;
  const back = (k) => { const d = new Date(now * 1000); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - k); return dayKey(d.getTime() / 1000); };
  let streak = 0;
  for (let k = today ? 0 : 1; days.has(back(k)); k++) streak++;
  // longest streak: walk the days in order
  const sorted = [...days.keys()].map((k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); }).sort((a, b) => a - b);
  let best = 0, run = 0, last = null;
  for (const t of sorted) {
    run = last !== null && Math.round((t - last) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    last = t;
  }
  return { today, streak, active: today > 0, best };
}
