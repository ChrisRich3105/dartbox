// Skill model for the personal trainer: how good is a player, objectively and with an honest
// error bar?
//
// The computer opponents throw with "aim point + a normal spread of sigma mm" (bots.js). Here
// the same model is used the other way round: from what a player hit, estimate their sigma.
// sigma is one number that is comparable across drills (doubles practice, Bob's 27, X01, …),
// maps onto the bot levels (Beginner sigma 70 … World class 7.5) and onto an "equivalent
// 3-dart average" (what the model scores aiming at T20).
//
// Two skill areas get their own sigma: scoring (points aiming at the trebles) and doubles (hits
// on doubles and bull). Only results whose aim is known count; checkout practice and the 121
// ladder depend on their range and limits and are left out.
//
// Estimate: weighted maximum likelihood on a sigma grid – binomial for hits, normal for points,
// and for darts whose spot the board measured (precision drills) the normal spread itself.
// Newer sessions weigh more (half-life HALF_LIFE days, window WINDOW days); the skill check
// counts double. Interval: 95 % from the likelihood ratio, widened by Kish's correction for the
// weights, so weighting never pretends to more certainty than the darts give.
import { bedAt, parse, score } from './darts.js';
import { aimPoint, BOT_LEVELS } from './bots.js';

export const DAY = 86400;
export const HALF_LIFE = 30;            // days
export const WINDOW = 120;              // days
export const MIN_DARTS = { scoring: 60, doubles: 45 };
export const CHECK_WEIGHT = 2;

// ------------------------------------------------------------------ model tables
const SIGMAS = Array.from({ length: 48 }, (_, k) => 3 * (200 / 3) ** (k / 47));      // 3 … 200 mm, log spaced
const U = 4, H = 0.1;                                                                // standard-normal grid ±4, step 0.1
const NODES = [];
for (let u = -U; u <= U + 1e-9; u += H) for (let v = -U; v <= U + 1e-9; v += H) {
  const w = Math.exp(-(u * u + v * v) / 2);
  if (w > 1e-7) NODES.push([u, v, w]);
}
const WSUM = NODES.reduce((a, n) => a + n[2], 0);

/** aim spec: 'T20' | 'T19' | … (points), 'D' (any double, aiming at its centre), 'Bull', 'S' (fat single), 'N' (any bed of the number) */
const AIMS = {
  D: { aim: () => aimPoint({ n: 20, m: 2 }), hit: (k) => k === 'D20' },
  Bull: { aim: () => aimPoint({ n: 25, m: 2 }), hit: (k) => k === 'Bull' },
  T: { aim: () => aimPoint({ n: 20, m: 3 }), hit: (k) => k === 'T20' },
  S: { aim: () => aimPoint({ n: 20, m: 1 }), hit: (k) => k === 'S20' },
  N: { aim: () => aimPoint({ n: 20, m: 1 }), hit: (k) => /^[SDT]20$/.test(k) },
};
const pointsOf = (k) => (k === 'Miss' ? 0 : score(parse(k)));

const cache = new Map();
/** per sigma of the grid: { p: hit probability, m: points per dart, v: variance of points per dart } */
function table(spec) {
  if (cache.has(spec)) return cache.get(spec);
  const def = AIMS[spec] || { aim: () => aimPoint(parse(spec)), hit: (k) => k === spec };
  const [ax, ay] = def.aim();
  const rows = SIGMAS.map((s) => {
    let p = 0, m = 0, m2 = 0;
    for (const [u, v, w] of NODES) {
      const k = bedAt(ax + s * u, ay + s * v);
      if (def.hit(k)) p += w;
      const pts = pointsOf(k);
      m += w * pts; m2 += w * pts * pts;
    }
    p /= WSUM; m /= WSUM; m2 /= WSUM;
    return { p: Math.min(Math.max(p, 1e-6), 1 - 1e-6), m, v: Math.max(m2 - m * m, 1) };
  });
  cache.set(spec, rows);
  return rows;
}

/** model value at any sigma (interpolated in log sigma) */
function at(spec, sigma, key) {
  const t = table(spec), ls = Math.log(sigma);
  const x = (ls - Math.log(SIGMAS[0])) / (Math.log(SIGMAS[SIGMAS.length - 1]) - Math.log(SIGMAS[0])) * (SIGMAS.length - 1);
  const i = Math.min(Math.max(Math.floor(x), 0), SIGMAS.length - 2), f = Math.min(Math.max(x - i, 0), 1);
  return t[i][key] * (1 - f) + t[i + 1][key] * f;
}
/** probability to hit the target of aim spec (see AIMS) with spread sigma */
export const pHit = (spec, sigma) => at(spec, sigma, 'p');
/** expected points per dart aiming at a target ('T20', …) */
export const ppd = (spec, sigma) => at(spec, sigma, 'm');
/** the model's 3-dart average aiming at T20 */
export const avgOf = (sigma) => 3 * ppd('T20', sigma);

// ------------------------------------------------------------------ levels (the bot scale)
/** level of a sigma: the nearest bot level (boundaries at the geometric middle between two bots) */
export function levelOf(sigma) {
  const lv = [...BOT_LEVELS].sort((a, b) => b.sigma - a.sigma);
  for (let k = 0; k < lv.length - 1; k++) if (sigma >= Math.sqrt(lv[k].sigma * lv[k + 1].sigma)) return lv[k];
  return lv[lv.length - 1];
}
export const levelIndex = (id) => [...BOT_LEVELS].sort((a, b) => b.sigma - a.sigma).findIndex((l) => l.id === id);

// ------------------------------------------------------------------ observations from the history
// { area, kind: 'hit'|'pts'|'dist', spec, n, h (hits) | sum (points) | s2 (sum of squared distances, mm²), ts, w (extra weight) }
const TREBLE_AIM = /^T(1[5-9]|20)$/;

/** what one history record says about player pid's spread */
export function observations(rec, pid) {
  const st = rec.stats && rec.stats[pid];
  if (!st || rec.partial && !rec.training) return [];
  const out = [], ts = rec.ts || 0;
  const pts = (spec, sum, n) => { if (n > 0) out.push({ area: 'scoring', kind: 'pts', spec, n, sum, ts }); };
  const hits = (spec, h, n) => { if (n > 0) out.push({ area: 'doubles', kind: 'hit', spec, n, h: Math.min(h, n), ts }); };
  const perDoubles = (per) => {
    let h = 0, n = 0;
    for (const [t, [a, b]] of Object.entries(per || {})) if (t === '25') hits('Bull', a, b); else { h += a; n += b; }
    hits('D', h, n);
  };
  switch (rec.stype) {
    case 'x01':
      if ((+st.start || +(rec.cfg && rec.cfg.start) || 501) >= 301) pts('T20', +st.f9points || 0, +st.f9darts || 0);
      hits('D', +st.coHits || 0, +st.coAttempts || 0);
      break;
    case 'countup': pts('T20', +st.points || 0, +st.darts || 0); break;
    case 'bobs27': case 'doubles': perDoubles(st.per); break;
    case 'jdc': hits('D', +st.doubles || 0, 21); break;
    case 'target': {
      const tg = String(st.target || '');
      if (TREBLE_AIM.test(tg)) pts(tg, +st.points || 0, +st.darts || 0);
      else if (/^D\d+$/.test(tg)) hits('D', +st.exact || 0, +st.darts || 0);
      else if (tg === 'Bull') hits('Bull', +st.exact || 0, +st.darts || 0);
      break;
    }
    case 'precision':                    // measured distances from the aim spot, per area
      for (const [area, [n, s2]] of Object.entries(st.dist || {})) if (n > 0 && (area === 'scoring' || area === 'doubles')) out.push({ area, kind: 'dist', n, s2: +s2, ts });
      break;
    case 'skillcheck':
      pts('T20', +st.p1points || 0, +st.p1darts || 0);
      hits('D', (+st.p2hits || 0) - (+st.p2bullHits || 0) + (+st.p3hits || 0), (+st.p2darts || 0) - (+st.p2bullDarts || 0) + (+st.p3darts || 0));
      hits('Bull', +st.p2bullHits || 0, +st.p2bullDarts || 0);
      for (const o of out) o.w = CHECK_WEIGHT;
      break;
    default: break;
  }
  return out;
}

// ------------------------------------------------------------------ estimation
function logLik(obs, sigma) {
  let ll = 0;
  for (const o of obs) {
    if (o.kind === 'dist') {
      // a normal spread sigma in x and y: density 1/(2πσ²) · exp(-r²/2σ²) per dart
      ll += o.wt * (-o.s2 / (2 * sigma * sigma) - 2 * o.n * Math.log(sigma));
    } else if (o.kind === 'hit') {
      const p = pHit(o.spec, sigma);
      ll += o.wt * (o.h * Math.log(p) + (o.n - o.h) * Math.log(1 - p));
    } else {
      const m = ppd(o.spec, sigma) * o.n, v = at(o.spec, sigma, 'v') * o.n;
      ll += o.wt * (-((o.sum - m) ** 2) / (2 * v) - 0.5 * Math.log(v));
    }
  }
  return ll;
}

/**
 * sigma estimate from observations with weights (o.wt): { sigma, lo, hi, darts } or null without data.
 * darts = the weighted number of darts it rests on (what the minimums check), thrown = the real number.
 */
export function estimate(obs) {
  obs = obs.filter((o) => o.wt > 0 && o.n > 0);
  if (!obs.length) return null;
  const ls = SIGMAS.map(Math.log);
  const ll = SIGMAS.map((s) => logLik(obs, s));
  let k = ll.indexOf(Math.max(...ll));
  // refine: parabola through the best grid point and its neighbours (in log sigma)
  let best = ls[k], top = ll[k];
  if (k > 0 && k < ll.length - 1) {
    const [a, b, c] = [ll[k - 1], ll[k], ll[k + 1]], d = a - 2 * b + c;
    if (d < 0) { const off = (0.5 * (a - c)) / d; best = ls[k] + off * (ls[k + 1] - ls[k]); top = b - 0.25 * (a - c) * off; }
  }
  // Kish: the interval of a weighted likelihood is wider by sum(w^2 n) / sum(w n)
  const swn = obs.reduce((a, o) => a + o.wt * o.n, 0), sw2n = obs.reduce((a, o) => a + o.wt * o.wt * o.n, 0);
  const cut = top - 1.92 * (sw2n / swn);
  const cross = (dir) => {
    for (let j = k; j >= 0 && j < ll.length; j += dir) {
      const nx = j + dir;
      if (nx < 0 || nx >= ll.length) return ls[j];
      if (ll[nx] < cut) return ls[j] + ((ll[j] - cut) / (ll[j] - ll[nx])) * (ls[nx] - ls[j]);
    }
    return ls[k];
  };
  return { sigma: Math.exp(best), lo: Math.exp(cross(-1)), hi: Math.exp(cross(1)), darts: Math.round(swn), thrown: obs.reduce((a, o) => a + o.n, 0) };
}

/** a full estimate as shown to the player */
function describe(est, min) {
  if (!est) return { enough: false, darts: 0 };
  const lv = levelOf(est.sigma);
  return { ...est, enough: est.darts >= min, level: lv.id, levelName: lv.name, avgEq: avgOf(est.sigma), avgLo: avgOf(est.hi), avgHi: avgOf(est.lo) };
}

/** observations of pid with recency weights as of time `now` (records after `now` are ignored) */
export function weighted(history, pid, now, { halfLife = HALF_LIFE, window = WINDOW, from = -Infinity } = {}) {
  const out = [];
  for (const r of history) {
    const age = (now - (r.ts || 0)) / DAY;
    if (age < 0 || age > window || (r.ts || 0) < from) continue;
    const w = halfLife ? 0.5 ** (age / halfLife) : 1;
    for (const o of observations(r, pid)) out.push({ ...o, wt: w * (o.w || 1) });
  }
  return out;
}

/**
 * The player's level now: { overall, scoring, doubles } (see describe), the skill checks
 * [{ts, score}] and the last one's time.
 */
export function assess(history, pid, now = Date.now() / 1000) {
  const obs = weighted(history, pid, now);
  const scoring = describe(estimate(obs.filter((o) => o.area === 'scoring')), MIN_DARTS.scoring);
  const doubles = describe(estimate(obs.filter((o) => o.area === 'doubles')), MIN_DARTS.doubles);
  const overall = describe(estimate(obs), Math.min(MIN_DARTS.scoring, MIN_DARTS.doubles));
  overall.enough = scoring.enough || doubles.enough;
  const checks = history.filter((r) => r.stype === 'skillcheck' && r.stats && r.stats[pid] && !r.partial)
    .map((r) => ({ ts: r.ts, score: r.stats[pid].score })).sort((a, b) => a.ts - b.ts);
  return { overall, scoring, doubles, checks, lastCheck: checks.length ? checks[checks.length - 1].ts : null };
}

/**
 * Level over time: an estimate at the end of every `days`-day block from the first record
 * on (only blocks with enough darts). [{ ts, sigma, lo, hi, avgEq, avgLo, avgHi }]
 */
export function progress(history, pid, now = Date.now() / 1000, days = 14) {
  const ts = history.filter((r) => observations(r, pid).length).map((r) => r.ts || 0);
  if (!ts.length) return [];
  const out = [];
  for (let end = Math.min(...ts) + days * DAY; ; end += days * DAY) {
    const e = Math.min(end, now);
    const est = estimate(weighted(history, pid, e));
    if (est && est.darts >= MIN_DARTS.doubles) out.push({ ts: e, ...describe(est, 0) });
    if (end >= now) break;
  }
  return out;
}

/**
 * Has the player really changed? The first `days` days of data against the last `days` days,
 * unweighted and not overlapping. { from, to, change (avg points), z, verdict:
 * 'better'|'worse'|'same'|'early' }. 'same' = within normal variation (|z| <= 2).
 */
export function improvement(history, pid, now = Date.now() / 1000, days = 28) {
  const ts = history.filter((r) => observations(r, pid).length).map((r) => r.ts || 0);
  if (!ts.length) return { verdict: 'early' };
  const first = Math.min(...ts);
  if (now - first < 2 * days * DAY) return { verdict: 'early' };
  const a = estimate(weighted(history, pid, first + days * DAY, { halfLife: 0, window: days, from: first }));
  const b = estimate(weighted(history, pid, now, { halfLife: 0, window: days }));
  if (!a || !b || a.darts < MIN_DARTS.doubles || b.darts < MIN_DARTS.doubles) return { verdict: 'early' };
  const se = (e) => (Math.log(e.hi) - Math.log(e.lo)) / 3.92;
  const z = (Math.log(a.sigma) - Math.log(b.sigma)) / Math.hypot(se(a), se(b));
  return { from: describe(a, 0), to: describe(b, 0), change: avgOf(b.sigma) - avgOf(a.sigma), z,
    verdict: z > 2 ? 'better' : z < -2 ? 'worse' : 'same' };
}
