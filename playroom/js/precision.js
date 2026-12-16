// Precision: how far a dart lands from the spot it was aimed at. Pure, no DOM.
//
// The aim spot of a target is the middle of its bed, the same spot the computer opponents aim at
// (bots.js aimPoint): T20 in the middle of the treble, D16 in the middle of the double, the single
// in its fat outer part. A dart the board saw has its exact spot (mm, x right, y down, centre = bull);
// its offset is measured in the target's own frame: v = away from the bull (outward), u = clockwise.
// Around the bull there is no "outward": there v = up and u = right.
//
// Points per dart: 10 within 5 mm of the spot, one less for every further 5 mm, 0 from 50 mm on.
import { aimPoint } from './bots.js';
import { parse } from './darts.js';

export const BAND = 5;                                    // mm per point
export const dartPoints = (dist) => Math.max(0, 10 - Math.floor(dist / BAND));

/** the random target kinds and the fixed targets offered */
export const RANDOM = { rt: 'Random trebles', rd: 'Random doubles', rb: 'Random beds' };
export const FIXED = ['T20', 'T19', 'T18', 'D20', 'D16', 'D8', 'Bull', 'S20'];

const NUMS = Array.from({ length: 20 }, (_, k) => k + 1);
const POOLS = {
  rt: NUMS.map((n) => 'T' + n),
  rd: [...NUMS.map((n) => 'D' + n), 'Bull'],
  rb: [...NUMS.flatMap((n) => ['S' + n, 'D' + n, 'T' + n]), 'Bull'],
};

/** n random targets of kind rt / rd / rb, never the same one twice in a row */
export function randomTargets(kind, n, rand = Math.random) {
  const pool = POOLS[kind] || POOLS.rt, out = [];
  while (out.length < n) {
    let t = pool[Math.floor(rand() * pool.length)];
    if (t === out[out.length - 1]) t = pool[(pool.indexOf(t) + 1 + Math.floor(rand() * (pool.length - 1))) % pool.length];   // the next one instead
    out.push(t);
  }
  return out;
}

/** {n, m} of a target ('T20', 'D16', 'S20', 'Bull', '25') */
const specOf = (target) => (target === 'Bull' ? { n: 25, m: 2 } : target === '25' ? { n: 25, m: 1 } : parse(target));
/** the aim spot [x, y] mm of a target */
export function aimSpot(target) {
  const t = specOf(target);
  return aimPoint({ n: t.n, m: t.m || 1 }, 999);         // sigma 999: a single means the fat single
}
/** the skill area a target trains: trebles and singles = scoring, doubles and bull = doubles */
export const areaOf = (target) => (/^D|^Bull$/.test(target) ? 'doubles' : 'scoring');
const isBull = (target) => target === 'Bull' || target === '25';

/** offset of the spot (x, y) from the target's aim spot: { dist, u (clockwise / right), v (outward / up) } in mm */
export function offset(target, x, y) {
  const [ax, ay] = aimSpot(target), dx = x - ax, dy = y - ay;
  const dist = Math.hypot(dx, dy);
  if (isBull(target) || Math.hypot(ax, ay) < 20) return { dist, u: dx, v: -dy };
  const r = Math.hypot(ax, ay), ox = ax / r, oy = ay / r;      // outward unit vector
  return { dist, u: -oy * dx + ox * dy, v: ox * dx + oy * dy };
}

/**
 * For a dart without a spot (typed in, corrected): the distance from the aim spot to the middle of
 * the bed it hit (0 when it hit the target), or null for a miss. Only an estimate, so it counts
 * for the points but never for the measured distance or the level.
 */
export function estDist(target, key) {
  if (!key || key === 'Miss') return null;
  const t = specOf(target), hit = specOf(key);
  if (hit.n === t.n && hit.m === t.m) return 0;
  const [ax, ay] = aimSpot(target), r = Math.hypot(ax, ay);
  if (hit.n === 25) return hit.m === 2 ? r : Math.abs(r - 11);          // bull, or the nearest middle of the 25 ring
  const spots = hit.m === 1 ? [aimPoint({ n: hit.n, m: 1 }), inner(hit.n)] : [aimPoint({ n: hit.n, m: hit.m })];
  return Math.min(...spots.map(([x, y]) => Math.hypot(x - ax, y - ay)));
}
const inner = (n) => { const [x, y] = aimPoint({ n, m: 1 }), r = Math.hypot(x, y); return [(x * 57) / r, (y * 57) / r]; };

/**
 * A group of measured offsets [[u, v], …]: { n, avgDist, mean: [u, v], bias (mm from the target),
 * spread (sigma around the group's own middle), half (radius around the middle with half the darts),
 * sigma (spread around the target, the trainer's measure: sqrt(sum r² / 2n)) } or null when empty.
 */
export function grouping(offs) {
  const n = offs.length;
  if (!n) return null;
  let su = 0, sv = 0, sr = 0, s2 = 0;
  for (const [u, v] of offs) { su += u; sv += v; sr += Math.hypot(u, v); s2 += u * u + v * v; }
  const mu = su / n, mv = sv / n;
  let c2 = 0;
  for (const [u, v] of offs) c2 += (u - mu) ** 2 + (v - mv) ** 2;
  const spread = n > 1 ? Math.sqrt(c2 / (2 * (n - 1))) : 0;
  return { n, avgDist: sr / n, mean: [mu, mv], bias: Math.hypot(mu, mv), spread, half: spread * 1.1774, sigma: Math.sqrt(s2 / (2 * n)) };
}

/**
 * Where the group's middle lies, if clearly off (more than 2 mm and twice its standard error):
 * [{ axis: 'v'|'u', mm, dir }] with dir 'out'|'in'|'cw'|'ccw' (around the board) or 'up'|'down'|'right'|'left' (bull).
 */
export function biasOf(g, bullFrame = false) {
  if (!g || g.n < 6) return [];
  const se = g.spread / Math.sqrt(g.n), out = [];
  const [mu, mv] = g.mean;
  if (Math.abs(mv) > 2 && Math.abs(mv) > 2 * se) out.push({ axis: 'v', mm: Math.round(Math.abs(mv)), dir: bullFrame ? (mv > 0 ? 'up' : 'down') : (mv > 0 ? 'out' : 'in') });
  if (Math.abs(mu) > 2 && Math.abs(mu) > 2 * se) out.push({ axis: 'u', mm: Math.round(Math.abs(mu)), dir: bullFrame ? (mu > 0 ? 'right' : 'left') : (mu > 0 ? 'cw' : 'ccw') });
  return out;
}

/** the expected average distance for a spread sigma (a normal spread in two directions: sigma·√(π/2)) */
export const expectedDist = (sigma) => sigma * Math.sqrt(Math.PI / 2);

/** the bed of a target in its own frame, for the grouping picture: { kind: 'rect', u: [a, b], v: [a, b] } | { kind: 'circle', r } */
export function bedShape(target) {
  if (target === 'Bull') return { kind: 'circle', r: 6.35 };
  if (target === '25') return { kind: 'circle', r: 15.9 };
  const t = specOf(target), [lo, hi] = { 1: [107, 162], 2: [162, 170], 3: [99, 107] }[t.m] || [107, 162];
  const [ax, ay] = aimSpot(target), r = Math.hypot(ax, ay), half = (rr) => rr * Math.tan(Math.PI / 20);
  return { kind: 'wedge', v: [lo - r, hi - r], u: [half(lo), half(hi)] };   // u: half widths at the inner and outer edge
}
