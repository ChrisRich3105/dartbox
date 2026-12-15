// Where should a player aim? The trainer's skill model (skill.js) describes a player as "aim
// point + a normal spread of sigma mm". The points a dart scores on average when aimed at a spot
// are then the board's points around that spot, weighted with that spread – the board blurred
// with a Gaussian of width sigma (the idea of Tibshirani, Price & Taylor, "A statistician plays
// darts", 2011). The best spot is the maximum of that map: T20 for a tight spread, T19 when the
// 1 and 5 next to the 20 start to hurt, and towards the bull (a little left of it) for a wide one.
//
// The board is sampled on a 2 mm grid (each cell = mean points of 4×4 sub-samples), the blur is
// separable (rows, then columns), darts beyond the double ring score nothing. A map takes some
// tens of milliseconds, also on the box.
import { bedAt, parse, score } from './darts.js';
import { aimPoint } from './bots.js';

export const CELL = 2;                         // mm per grid cell
export const HALF = 86;                        // cells from the centre to the edge: covers ±172 mm
const N = 2 * HALF + 1;
const SUB = 4;                                 // sub-samples per cell and axis

const pointsAt = (x, y) => { const k = bedAt(x, y); return k === 'Miss' ? 0 : score(parse(k)); };

let RASTER = null;
/** mean points per cell, row-major, y down (like the SVG board) */
function raster() {
  if (RASTER) return RASTER;
  const r = new Float64Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const cx = (i - HALF) * CELL, cy = (j - HALF) * CELL;
      if (Math.hypot(cx, cy) > 170 + CELL) continue;
      let sum = 0;
      for (let a = 0; a < SUB; a++) for (let b = 0; b < SUB; b++) {
        sum += pointsAt(cx + ((a + 0.5) / SUB - 0.5) * CELL, cy + ((b + 0.5) / SUB - 0.5) * CELL);
      }
      r[j * N + i] = sum / (SUB * SUB);
    }
  }
  RASTER = r;
  return r;
}

function kernel(sigma) {
  const rad = Math.max(1, Math.ceil((4 * sigma) / CELL));
  const k = new Float64Array(2 * rad + 1);
  let sum = 0;
  for (let d = -rad; d <= rad; d++) { k[d + rad] = Math.exp(-((d * CELL) ** 2) / (2 * sigma * sigma)); sum += k[d + rad]; }
  for (let d = 0; d < k.length; d++) k[d] /= sum;
  return { k, rad };
}

/** points per dart for every aim cell, with spread sigma (mm): Float64Array N×N */
function blur(sigma) {
  const src = raster(), { k, rad } = kernel(sigma);
  const tmp = new Float64Array(N * N), out = new Float64Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let d = Math.max(-rad, -i); d <= Math.min(rad, N - 1 - i); d++) s += k[d + rad] * src[j * N + i + d];
      tmp[j * N + i] = s;
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let d = Math.max(-rad, -j); d <= Math.min(rad, N - 1 - j); d++) s += k[d + rad] * tmp[(j + d) * N + i];
      out[j * N + i] = s;
    }
  }
  return out;
}

const cache = new Map();

/**
 * The aim map of a spread sigma (mm):
 *   { sigma, values (points per dart per cell), max, min (over the board), best: {x, y, ppd, key},
 *     at(x, y) -> points per dart aiming at (x, y) mm, ppdAt(spec) -> the same at a target ('T20', 'Bull', …) }
 */
export function aimMap(sigma) {
  sigma = Math.min(Math.max(sigma, 2), 200);
  const id = Math.round(sigma * 10);
  if (cache.has(id)) return cache.get(id);
  const values = blur(sigma);
  let best = -1, bi = 0, min = Infinity;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (Math.hypot(i - HALF, j - HALF) * CELL > 170) continue;           // only aim at the board
    const v = values[j * N + i];
    if (v > best) { best = v; bi = j * N + i; }
    if (v < min) min = v;
  }
  const at = (x, y) => {
    // bilinear between cell centres
    const fx = x / CELL + HALF, fy = y / CELL + HALF;
    const i = Math.min(Math.max(Math.floor(fx), 0), N - 2), j = Math.min(Math.max(Math.floor(fy), 0), N - 2);
    const u = Math.min(Math.max(fx - i, 0), 1), v = Math.min(Math.max(fy - j, 0), 1);
    return values[j * N + i] * (1 - u) * (1 - v) + values[j * N + i + 1] * u * (1 - v)
      + values[(j + 1) * N + i] * (1 - u) * v + values[(j + 1) * N + i + 1] * u * v;
  };
  const bx = ((bi % N) - HALF) * CELL, by = (Math.floor(bi / N) - HALF) * CELL;
  const map = {
    sigma, values, size: N, cell: CELL, half: HALF, min, max: best,
    best: { x: bx, y: by, ppd: best, key: bedAt(bx, by) },
    at,
    ppdAt: (spec) => { const [x, y] = aimPoint(parse(spec)); return at(x, y); },
  };
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  cache.set(id, map);
  return map;
}

/**
 * Advice for a player with spread sigma: where to aim when scoring, and what it is worth.
 * { best: {x, y, ppd, key}, t20, t19, gain (3-dart average gained over T20), stay (T20 is as good) }
 * Below a gain of 1 point of 3-dart average the advice is to stay on T20 – the model is not
 * that exact, and T20 is where the game usually needs you.
 */
export function aimAdvice(sigma) {
  const m = aimMap(sigma);
  const t20 = m.ppdAt('T20'), t19 = m.ppdAt('T19');
  const gain = 3 * (m.best.ppd - t20);
  return { best: m.best, t20, t19, gain, stay: gain < 1 };
}
