// Dart representation: {n, m}
//   n = 1..20, 25 = bull, 0 = miss
//   m = 1 single, 2 double, 3 treble, 0 miss   (outer bull = {25,1}, bull's eye = {25,2})

export const MISS = Object.freeze({ n: 0, m: 0 });

export const dart = (n, m) => (n === 0 || m === 0 ? { n: 0, m: 0 } : { n, m });
export const score = (d) => d.n * d.m;
export const isDouble = (d) => d.m === 2;          // includes bull's eye
export const isTreble = (d) => d.m === 3;
export const isMiss = (d) => !d.m;

export function label(d) {
  if (!d || !d.m) return 'Miss';
  if (d.n === 25) return d.m === 2 ? 'Bull' : '25';
  return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;
}

/** Parse "T20", "D16", "S5", "5", "25", "Bull", "BULL", "50", "Miss", "0" -> dart */
export function parse(s) {
  s = String(s).trim().toUpperCase();
  if (s === 'MISS' || s === '0' || s === 'M') return { ...MISS };
  if (s === 'BULL' || s === 'DB' || s === '50' || s === 'BE') return { n: 25, m: 2 };
  if (s === '25' || s === 'SB' || s === 'OB') return { n: 25, m: 1 };
  const m = { S: 1, D: 2, T: 3 }[s[0]];
  const n = parseInt(m ? s.slice(1) : s, 10);
  if (!(n >= 1 && n <= 20)) throw new Error('bad dart ' + s);
  return { n, m: m || 1 };
}

// ------------------------------------------------------------ checkout suggestions
// Preference order for set-up darts and finishing darts.
const SETUP = [
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10].map((n) => ({ n, m: 3 })),
  { n: 25, m: 1 }, { n: 25, m: 2 },
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => ({ n, m: 1 })),
  ...[9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => ({ n, m: 3 })),
  ...[20, 18, 16, 14, 12, 10, 8, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map((n) => ({ n, m: 2 })),
];
const DOUBLE_PREF = [20, 16, 18, 12, 10, 8, 19, 17, 15, 14, 13, 11, 9, 7, 6, 5, 4, 3, 2, 1, 25];
const FINISH = {
  double: DOUBLE_PREF.map((n) => ({ n, m: 2 })),
  master: [...DOUBLE_PREF.map((n) => ({ n, m: 2 })), ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => ({ n, m: 3 }))],
  straight: [...SETUP],
};

const cache = new Map();

/**
 * Best finishing route for `rem` with at most `darts` darts.
 * outMode: 'double' | 'master' | 'straight'. Returns array of darts or null.
 */
export function checkout(rem, darts = 3, outMode = 'double') {
  const key = `${rem}|${darts}|${outMode}`;
  if (cache.has(key)) return cache.get(key);
  const finals = FINISH[outMode] || FINISH.double;
  let best = null, cost = Infinity;
  const consider = (route, c) => { if (c < cost) { cost = c; best = route; } };
  // fewest darts first, then preferred set-up / finishing darts
  finals.forEach((f, fi) => { if (score(f) === rem) consider([f], fi); });
  if (!best && darts >= 2) {
    SETUP.forEach((a, ai) => finals.forEach((f, fi) => {
      if (score(a) + score(f) === rem) consider([a, f], ai * 3 + fi);
    }));
  }
  if (!best && darts >= 3) {
    SETUP.forEach((a, ai) => {
      const r = rem - score(a);
      if (r <= 0) return;
      SETUP.forEach((b, bi) => {
        const r2 = r - score(b);
        if (r2 <= 0) return;
        finals.forEach((f, fi) => { if (score(f) === r2) consider([a, b, f], ai * 50 + bi * 3 + fi); });
      });
    });
  }
  cache.set(key, best);
  return best;
}

// ------------------------------------------------------------ set-up shots
// When the darts left in a visit cannot finish, they should leave a good finish for the next
// visit: a favourite double (D20, D16, …) for one dart, else a two-dart finish, else as few points
// as possible – and never a bust or a bogey number (159, 162, …). Every aimed dart is also judged
// by where it lands when it misses a little: a treble that lands in its single. The plan maximises
// the expected value of the leave (60 % intended, 40 % the near miss). The bull's eye is no set-up
// target (far harder to hit than the model would think); the 25 is.
const SETUP_AIMS = [
  ...Array.from({ length: 20 }, (_, k) => ({ n: k + 1, m: 3 })),
  ...Array.from({ length: 20 }, (_, k) => ({ n: k + 1, m: 1 })),
  { n: 25, m: 1 },
];
const nearMiss = (d) => (d.m === 3 ? { n: d.n, m: 1 } : d);
const HIT = 0.6;

/** how good it is to start the next visit on `left` */
function leaveValue(left, outMode) {
  if (oneDartFinish(left, outMode)) {
    if (outMode !== 'double') return 100;
    const k = DOUBLE_PREF.indexOf(left === 50 ? 25 : left / 2);
    return left === 50 ? 80 : 100 - k;
  }
  if (checkout(left, 2, outMode)) return 70 - left / 20;
  if (checkout(left, 3, outMode)) return 50 - left / 20;
  return (left <= 170 ? 15 : 30) - left / 10;             // bogey numbers are worse than a bit more to go
}

const setupCache = new Map();
/** expected value of standing on `rem` with `k` darts left in the visit, and the best aim */
function setupValue(rem, k, outMode) {
  const key = `${rem}|${k}|${outMode}`;
  if (setupCache.has(key)) return setupCache.get(key);
  let res;
  if (k === 0) res = { v: leaveValue(rem, outMode), aim: null };
  else if (checkout(rem, k, outMode)) res = { v: 120 + 10 * k, aim: null };    // a finish is on: go for it
  else {
    const after = (d) => {
      const r = rem - score(d);
      if (r < 0 || (outMode !== 'straight' && r <= 1)) return -50;              // bust: the visit is wasted
      return setupValue(r, k - 1, outMode).v;
    };
    res = { v: -Infinity, aim: null };
    for (const a of SETUP_AIMS) {
      const m = nearMiss(a);
      const v = m === a ? after(a) : HIT * after(a) + (1 - HIT) * after(m);
      if (v > res.v + 1e-9) res = { v, aim: a };
    }
  }
  setupCache.set(key, res);
  return res;
}

/**
 * Set-up plan when `rem` cannot be finished with the `darts` left: the darts to aim at (as far as
 * this visit goes) and what they leave if they hit. null if a checkout is possible or nothing helps.
 * { darts: [{n, m}, …], leave }
 */
export function setupShot(rem, darts = 3, outMode = 'double') {
  if (darts < 1 || rem < 2 || checkout(rem, darts, outMode)) return null;
  const out = [];
  let r = rem;
  for (let k = darts; k > 0; k--) {
    if (checkout(r, k, outMode)) { out.push(...checkout(r, k, outMode)); r = 0; break; }
    const { aim } = setupValue(r, k, outMode);
    if (!aim) break;
    out.push(aim);
    r -= score(aim);
  }
  return out.length ? { darts: out, leave: r } : null;
}

/** True if `rem` can be finished with one dart under outMode. */
export function oneDartFinish(rem, outMode = 'double') {
  if (outMode === 'straight') return (rem >= 1 && rem <= 20) || rem === 25 || rem === 50 || (rem <= 60 && (rem % 3 === 0 || (rem % 2 === 0 && rem <= 40)));
  if (outMode === 'master') return (rem <= 40 && rem % 2 === 0) || rem === 50 || (rem <= 60 && rem % 3 === 0);
  return (rem >= 2 && rem <= 40 && rem % 2 === 0) || rem === 50;
}

/** Checkout values that are possible with 3 darts and double out (2..170, excl. bogeys). */
export function finishable(rem, outMode = 'double') {
  return checkout(rem, 3, outMode) !== null;
}

export function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ------------------------------------------------------------ where a dart landed
// Board positions are in mm from the bull, x right, y DOWN (as drawn in the SVG board).
const RING_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

/** bed at a board position, as a hit-map key: 'T20', 'S5', 'D3', '25', 'Bull' or 'Miss' */
export function bedAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= 6.35) return 'Bull';
  if (r <= 15.9) return '25';
  if (r > 170) return 'Miss';
  const a = ((((Math.atan2(y, x) * 180) / Math.PI + 99) % 360) + 360) % 360;
  return (r >= 99 && r <= 107 ? 'T' : r >= 162 ? 'D' : 'S') + RING_ORDER[Math.floor(a / 18) % 20];
}

/**
 * Autodarts board coordinates -> board position in mm (or null). The board manager reports
 * x/y normalised to the outer edge of the double ring (1 = 170 mm), y up.
 */
export function boardPos(d) {
  if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return null;
  return [Math.round(d.x * 170 * 2) / 2, Math.round(-d.y * 170 * 2) / 2];    // 0.5 mm is plenty
}

/** true if (x, y) lies in bed `key`, allowing 1.5 mm for darts right on a wire */
export function posFits(x, y, key) {
  return [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dy]) => bedAt(x + dx, y + dy) === key);
}
