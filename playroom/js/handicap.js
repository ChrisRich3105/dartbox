// Fair start (X01 handicap): every player gets a start score that makes the game even by their
// 3-dart averages. Points per dart are what the average measures, so a player with half the
// average gets half the start score: start × average / best average. The strongest player keeps
// the full start. The averages come from the trainer's skill model (skill.js) – the same scale
// for people (measured from their darts) and computer opponents (their level).
import { assess, avgOf } from './skill.js';
import { botLevel } from './bots.js';

export const MIN_START = 41;      // never below a two-dart finish

/** the 3-dart average a fair start is based on: a bot's level, a person's measured scoring (or overall) level; null = unknown */
export function averageOf(pid, history = [], now = Date.now() / 1000) {
  const m = /^bot:([a-z]+):\d+$/.exec(String(pid));
  if (m) { const lv = botLevel(m[1]); return lv ? avgOf(lv.sigma) : null; }
  const A = assess(history, pid, now);
  if (A.scoring.enough) return A.scoring.avgEq;
  if (A.overall.enough) return A.overall.avgEq;
  return null;
}

/** {pid: average|null} -> {pid: start score}; players without an average keep the full start */
export function fairStarts(start, avgs) {
  const known = Object.values(avgs).filter((a) => a > 0);
  const best = known.length ? Math.max(...known) : 0;
  const out = {};
  for (const [pid, a] of Object.entries(avgs)) {
    out[pid] = a > 0 && best > 0 ? Math.min(start, Math.max(MIN_START, Math.round((start * a) / best))) : start;
  }
  return out;
}
