// Personal trainer: picks one drill at a time from the training modes, with settings that fit the
// player's level (skill.js), sized by the minutes they want to spend, aimed at their weaker
// area – and judges the result against what their level predicts. Pure functions; the only
// stored data are the player's preferences (minutes, focus, goal), everything else comes from
// the history.
import { pHit, ppd, avgOf, levelIndex, levelOf, DAY } from './skill.js';
import { BOT_LEVELS } from './bots.js';
import { expectedDist } from './precision.js';

export const DEFAULT_PREFS = { minutes: 20, focus: 'auto', goal: '', daily: 0 };
export const DAILY_GOALS = [0, 50, 100, 200, 300, 500];       // darts a day (0 = none)
export const MINUTES = [10, 20, 30];
export const FOCUS = ['auto', 'scoring', 'doubles', 'finishing'];
export const CHECK_EVERY = 21;              // days between skill checks
const STRETCH = 0.93;                        // a goal = what a 7 % tighter spread would do
const DARTS_PER_MIN = 6;
/** levels from weakest to best */
export const LEVELS = [...BOT_LEVELS].sort((a, b) => b.sigma - a.sigma);

export const prefsOf = (all, pid) => ({ ...DEFAULT_PREFS, ...((all && all[pid]) || {}) });
const nearest = (opts, v) => opts.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const round5 = (v) => Math.round(v / 5) * 5;

/** expected Bob's 27 score with double hit chance p per dart (21 doubles incl. bull, no game over) */
export function bobsExpected(pD, pBull) {
  let e = 27;
  for (let t = 1; t <= 21; t++) {
    const v = t === 21 ? 25 : t, p = t === 21 ? pBull : pD;
    e += 2 * v * 3 * p - 2 * v * (1 - p) ** 3;
  }
  return e;
}

// ------------------------------------------------------------------ the drills
// Each drill: id (unique), type (game id), area, cfg(level, minutes), goal(sig) -> { metric, value, better: 'up'|'down', text }
// lv: level index 0 (beginner) … 5 (world class); sig: { scoring, doubles } sigmas.
// board: true = needs the board's measured spots (precision); hist: a goal from the player's own
// results ({ metric, step, text, first }) where the model has no prediction.
const precDarts = (min) => nearest([15, 30, 45, 60, 90], min * DARTS_PER_MIN);
const precGoal = (area) => (sig) => ({ metric: 'avgDist', value: Math.round(expectedDist(sig[area] * STRETCH)), better: 'down', text: 'Average distance: {v} mm or less' });
const DRILLS = [
  { id: 'precT20', type: 'precision', area: 'scoring', board: true, cfg: (lv, min) => ({ target: 'T20', darts: precDarts(min) }), goal: precGoal('scoring') },
  { id: 'precRT', type: 'precision', area: 'scoring', board: true, minLevel: 2, cfg: (lv, min) => ({ target: 'rt', darts: precDarts(min) }), goal: precGoal('scoring') },
  { id: 'precRD', type: 'precision', area: 'doubles', board: true, minLevel: 1, cfg: (lv, min) => ({ target: 'rd', darts: precDarts(min) }), goal: precGoal('doubles') },
  { id: 'precBull', type: 'precision', area: 'doubles', board: true, minLevel: 2, cfg: (lv, min) => ({ target: 'Bull', darts: precDarts(min) }), goal: precGoal('doubles') },
  { id: 'precRB', type: 'precision', area: 'basics', board: true, maxLevel: 2, cfg: (lv, min) => ({ target: 'rb', darts: precDarts(min) }), goal: precGoal('scoring') },
  { id: 'jdc', type: 'jdc', area: 'doubles', minLevel: 2, cfg: () => ({}), goal: null,
    hist: { metric: 'score', step: 50, text: 'Score: {v} or more', first: 'Score as much as you can – this sets your benchmark' } },
  { id: 't20', type: 'target', area: 'scoring', cfg: (lv, min) => ({ target: 'T20', darts: nearest([30, 45, 60, 90, 99, 150], min * DARTS_PER_MIN) }),
    goal: (sig) => ({ metric: 'ppv', value: Math.round(3 * ppd('T20', sig.scoring * STRETCH)), better: 'up', text: 'Points per visit: {v} or more' }) },
  { id: 't19', type: 'target', area: 'scoring', minLevel: 2, cfg: (lv, min) => ({ target: 'T19', darts: nearest([30, 45, 60, 90, 99, 150], min * DARTS_PER_MIN) }),
    goal: (sig) => ({ metric: 'ppv', value: Math.round(3 * ppd('T19', sig.scoring * STRETCH)), better: 'up', text: 'Points per visit: {v} or more' }) },
  { id: 'x01', type: 'x01-training', area: 'scoring', minLevel: 1,
    cfg: (lv, min, sig) => {
      const start = lv <= 1 ? 301 : 501, dartsPerLeg = start / (avgOf(sig.scoring) / 3) + 6;
      return { start, inMode: 'straight', outMode: lv === 0 ? 'straight' : 'double', legs: Math.max(1, Math.min(11, Math.round((min * DARTS_PER_MIN) / dartsPerLeg))) };
    },
    goal: (sig) => ({ metric: 'avg', value: Math.round(avgOf(sig.scoring * STRETCH)), better: 'up', text: '3-dart average: {v} or more' }) },
  { id: 'doubles', type: 'doubles', area: 'doubles',
    cfg: (lv, min) => (min <= 10 ? { order: 'favs', bull: true, per: lv <= 1 ? 'hit' : 6 } : { order: lv <= 2 ? 'asc' : 'random', bull: true, per: lv <= 1 ? 'hit' : min >= 30 ? 9 : 6 }),
    goal: (sig) => ({ metric: 'hitPct', value: Math.round(100 * pHit('D', sig.doubles * STRETCH)), better: 'up', text: 'Hit rate: {v} % or more' }) },
  { id: 'bobs27', type: 'bobs27', area: 'doubles', minLevel: 1, cfg: (lv) => ({ bull: true, stop: lv >= 3 }),
    goal: (sig) => ({ metric: 'score', value: round5(bobsExpected(pHit('D', sig.doubles * STRETCH), pHit('Bull', sig.doubles * STRETCH))), better: 'up', text: 'Score: {v} or more' }) },
  { id: 'atcD', type: 'atc-training', area: 'doubles', minLevel: 2, maxLevel: 3, cfg: () => ({ order: 'asc', hit: 'double', skip: false, bull: false }),
    goal: (sig) => ({ metric: 'finishDarts', value: Math.round(20 / pHit('D', sig.doubles * STRETCH)), better: 'down', text: 'Round the doubles in {v} darts or fewer' }) },
  { id: 'checkout', type: 'checkout', area: 'finishing',
    cfg: (lv, min) => {
      const limit = lv <= 1 ? 9 : lv <= 3 ? 6 : 3;
      return { range: ['2-40', '2-40', '41-80', '61-100', '81-120', '101-170'][lv], limit, outMode: 'double',
        attempts: nearest([5, 10, 15, 20, 30], (min * DARTS_PER_MIN) / (limit * 0.8)) };
    },
    goal: null },
  { id: 'ladder', type: 'ladder121', area: 'finishing', minLevel: 3, cfg: (lv, min) => ({ start: 121, limit: 9, onFail: 'down', outMode: 'double', attempts: nearest([10, 15, 20, 30], min) }), goal: null },
  { id: 'atc', type: 'atc-training', area: 'basics', maxLevel: 1, cfg: (lv) => ({ order: 'asc', hit: lv === 0 ? 'any' : 'single', skip: false, bull: true }),
    goal: (sig, lv) => ({ metric: 'finishDarts', value: Math.round(21 / pHit(lv === 0 ? 'N' : 'S', sig.scoring * STRETCH)), better: 'down', text: 'Round the clock in {v} darts or fewer' }) },
];
export const drillById = (id) => DRILLS.find((d) => d.id === id) || null;

/** the value of a drill's goal metric in a finished record */
export function metricOf(rec, pid, metric) {
  const st = rec && rec.stats && rec.stats[pid];
  if (!st) return null;
  if (metric === 'finishDarts') return st.finished ? st.finishDarts : null;
  const v = st[metric];
  return v === undefined || v === null ? null : +v;
}

/** goal for a drill without a model prediction: the player's own last results there, a bit better */
function goalFromHistory(drill, history, pid, cfg) {
  if (drill.hist) {
    const { metric, step, text, first } = drill.hist;
    const same = history.filter((r) => r.type === drill.type && r.stats && r.stats[pid] && !r.partial).slice(-5);
    if (!same.length) return { metric, value: null, better: 'up', text: first };
    const avg = same.reduce((a, r) => a + (metricOf(r, pid, metric) || 0), 0) / same.length;
    return { metric, value: Math.ceil((avg + step / 2) / step) * step, better: 'up', text };
  }
  const metric = drill.type === 'ladder121' ? 'best' : 'successPct';
  const same = history.filter((r) => r.type === drill.type && r.stats && r.stats[pid] && (drill.type !== 'checkout' || r.cfg.range === cfg.range)).slice(-5);
  if (!same.length) return { metric, value: null, better: 'up', text: metric === 'best' ? 'Climb as high as you can – this sets your benchmark' : 'Check out as many as you can – this sets your benchmark' };
  const avg = same.reduce((a, r) => a + (metricOf(r, pid, metric) || 0), 0) / same.length;
  return metric === 'best'
    ? { metric, value: Math.round(avg) + 3, better: 'up', text: 'Highest finish: {v} or more' }
    : { metric, value: Math.min(100, Math.round(avg) + 5), better: 'up', text: 'Success rate: {v} % or more' };
}

const trainerRecs = (history, pid) => history.filter((r) => r.cfg && r.cfg.trainer && r.stats && r.stats[pid]).sort((a, b) => a.ts - b.ts);

/**
 * The next drill for player pid: { id, type, cfg, area, reason: [text, vars], goal } where
 * goal = { metric, value, better, text } (text has {v}) or null. cfg carries trainer: true and
 * drill: id, so the finished record can be matched.
 */
export function nextDrill(A, prefs, history, pid, now = Date.now() / 1000, { board = true } = {}) {
  prefs = { ...DEFAULT_PREFS, ...prefs };
  const noCheck = !A.lastCheck, stale = A.lastCheck && now - A.lastCheck > CHECK_EVERY * DAY;
  if (noCheck || stale || !A.overall.enough) {
    return { id: 'check', type: 'skillcheck', cfg: { trainer: true, drill: 'check' }, area: 'check', goal: null,
      reason: noCheck ? ['First a skill check, so the trainer knows where you stand.', {}]
        : stale ? ['Your last skill check is more than {n} days old – time for a new one.', { n: CHECK_EVERY }]
          : ['Not enough darts yet for a reliable level – a skill check gives the trainer the basics.', {}] };
  }
  const sig = { scoring: A.scoring.sigma || A.overall.sigma, doubles: A.doubles.sigma || A.overall.sigma };
  const lv = Math.max(0, levelIndex(A.overall.level));
  const recs = trainerRecs(history, pid);
  const lastIds = recs.slice(-2).map((r) => r.cfg.drill);

  // area: the player's choice, or the weaker one (doubles and finishing go together)
  let area = prefs.focus, reason;
  if (area !== 'auto') reason = ['Your chosen focus: {area}.', { area }];
  else {
    const ratio = sig.doubles / sig.scoring;
    if (lv === 0 && recs.filter((r) => r.cfg.drill === 'atc').length < 3) { area = 'basics'; reason = ['Hitting what you aim at comes first – the basics.', {}]; }
    else if (ratio > 1.15) {
      area = recs.slice(-1).map((r) => drillById(r.cfg.drill)).filter(Boolean).some((d) => d.area === 'doubles') ? 'finishing' : 'doubles';
      reason = ['Your doubles ({d}) are behind your scoring ({s}) – that is where the points are.', { d: levelOf(sig.doubles).id, s: levelOf(sig.scoring).id }];
    } else if (ratio < 1 / 1.15) {
      area = 'scoring';
      reason = ['Your scoring ({s}) is behind your doubles ({d}).', { d: levelOf(sig.doubles).id, s: levelOf(sig.scoring).id }];
    } else {
      // balanced: the area trained least recently
      const lastOf = (a) => Math.max(0, ...recs.filter((r) => (drillById(r.cfg.drill) || {}).area === a).map((r) => r.ts));
      area = ['scoring', 'doubles', 'finishing'].sort((a, b) => lastOf(a) - lastOf(b))[0];
      reason = ['Scoring and doubles are level – keep both going. {area} is up next.', { area }];
    }
  }
  const usable = (d) => board || !d.board;
  const fits = (d) => d.area === area && usable(d) && lv >= (d.minLevel ?? 0) && lv <= (d.maxLevel ?? 5);
  let pool = DRILLS.filter(fits);
  if (!pool.length) pool = DRILLS.filter((d) => d.area === area && usable(d));
  // never the same drill three times in a row; otherwise the one done least recently
  if (pool.length > 1 && lastIds.length === 2 && lastIds[0] === lastIds[1]) pool = pool.filter((d) => d.id !== lastIds[1]);
  const lastTs = (d) => Math.max(0, ...recs.filter((r) => r.cfg.drill === d.id).map((r) => r.ts));
  const drill = [...pool].sort((a, b) => lastTs(a) - lastTs(b))[0];
  return { ...makeDrill(drill, lv, sig, prefs, history, pid), reason };
}

/** a drill set up for a player: { id, type, cfg, area, goal } (cfg carries trainer, drill and goal) */
function makeDrill(drill, lv, sig, prefs, history, pid) {
  const lvSig = { scoring: LEVELS[lv].sigma, doubles: LEVELS[lv].sigma };          // settings before a level is measured
  const cfg = { ...drill.cfg(lv, prefs.minutes, sig || lvSig), trainer: true, drill: drill.id };
  const goal = drill.goal ? (sig ? drill.goal(sig, lv) : null) : goalFromHistory(drill, history, pid, cfg);
  cfg.goal = goal;                             // saved with the record: the results screen rates the drill
  return { id: drill.id, type: drill.type, cfg, area: drill.area, goal };
}

/**
 * Every drill, set up for the player's level (the player picks one): [{ id, type, cfg, area, goal,
 * board (needs the board), fits (suits the level) }], by area. Without a measured level the
 * drills use beginner-to-club settings and have no goal.
 */
export function allDrills(A, prefs, history, pid) {
  prefs = { ...DEFAULT_PREFS, ...prefs };
  const known = A.overall.enough;
  const sig = known ? { scoring: A.scoring.sigma || A.overall.sigma, doubles: A.doubles.sigma || A.overall.sigma } : null;
  const lv = known ? Math.max(0, levelIndex(A.overall.level)) : 1;
  const order = ['scoring', 'doubles', 'finishing', 'basics'];
  return DRILLS.map((d) => ({ ...makeDrill(d, lv, sig, prefs, history, pid), board: !!d.board, fits: lv >= (d.minLevel ?? 0) && lv <= (d.maxLevel ?? 5) }))
    .sort((a, b) => order.indexOf(a.area) - order.indexOf(b.area));
}

/** a finished drill against its goal: { value, goal, met: true|false|null } */
export function rateDrill(rec, pid, goal) {
  if (!goal) return null;
  const value = metricOf(rec, pid, goal.metric);
  const met = value === null || goal.value === null ? null : goal.better === 'down' ? value <= goal.value : value >= goal.value;
  return { value, goal: goal.value, met };
}

/** how far from the start level to the goal level the player is now (0 … 1), or null */
export function goalProgress(A, prefs, startSigma) {
  const g = LEVELS.find((l) => l.id === prefs.goal);
  if (!g || !A.overall.sigma || !startSigma) return null;
  const a = Math.log(startSigma), b = Math.log(g.sigma), x = Math.log(A.overall.sigma);
  if (a <= b) return x <= b ? 1 : 0;
  return Math.min(1, Math.max(0, (a - x) / (a - b)));
}
