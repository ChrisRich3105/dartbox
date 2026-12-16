// Hit statistics for the interactive hit map: counts per bed and per number, the details of
// a tapped bed or number, and the history filter of the statistics page. Pure, no DOM.
//
// A heat is { 'S20': 12, 'T20': 3, 'D16': 1, '25': 2, 'Bull': 1, 'Miss': 4 } (darts per bed;
// both single beds of a number share 'S20').

/** 20 for 'S20' / 'D20' / 'T20', 25 for '25' and 'Bull', null for a miss */
export function numberOf(key) {
  if (key === '25' || key === 'Bull') return 25;
  const m = /^[SDT](\d+)$/.exec(key || '');
  return m ? +m[1] : null;
}

/** darts per number: { 20: { total, S, D, T }, 25: { total, S (= 25), D (= Bull), T: 0 } } */
export function numberTotals(heat) {
  const out = {};
  for (const [k, v] of Object.entries(heat || {})) {
    const n = numberOf(k);
    if (n === null || !v) continue;
    const e = (out[n] = out[n] || { total: 0, S: 0, D: 0, T: 0 });
    e.total += v;
    e[k === '25' ? 'S' : k === 'Bull' ? 'D' : k[0]] += v;
  }
  return out;
}

/** { darts, misses, board (darts on the board), beds: [min, max] of the beds hit, numbers: [min, max] } */
export function hitSummary(heat) {
  const beds = Object.entries(heat || {}).filter(([k, v]) => k !== 'Miss' && v > 0).map(([, v]) => v);
  const nums = Object.values(numberTotals(heat)).map((e) => e.total);
  const darts = Object.values(heat || {}).reduce((a, b) => a + b, 0);
  const span = (l) => (l.length ? [Math.min(...l), Math.max(...l)] : [0, 0]);
  return { darts, misses: (heat && heat.Miss) || 0, board: darts - ((heat && heat.Miss) || 0), beds: span(beds), numbers: span(nums) };
}

const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0);

/**
 * Details of a tapped bed ('T20', 'S20', '25', 'Bull', 'Miss') or number ('N20', 'N25'):
 * { key, n (darts), pct (of all darts), number, numTotal, numPct, split: { S, D, T } (% of the number), rank (1 = most hit) }
 */
export function hitDetail(heat, key) {
  const sum = hitSummary(heat), nums = numberTotals(heat);
  if (key === 'Miss') return { key, n: sum.misses, pct: pct(sum.misses, sum.darts), number: null };
  const number = key[0] === 'N' ? +key.slice(1) : numberOf(key);
  if (number === null) return null;
  const e = nums[number] || { total: 0, S: 0, D: 0, T: 0 };
  const n = key[0] === 'N' ? e.total : (heat && heat[key]) || 0;
  const ranked = key[0] === 'N'
    ? Object.values(nums).map((x) => x.total)
    : Object.entries(heat || {}).filter(([k]) => k !== 'Miss').map(([, v]) => v);
  return {
    key, n, pct: pct(n, sum.darts), number,
    numTotal: e.total, numPct: pct(e.total, sum.darts),
    split: { S: pct(e.S, e.total), D: pct(e.D, e.total), T: pct(e.T, e.total) },
    rank: n ? 1 + ranked.filter((v) => v > n).length : null,
  };
}

/** the hits of a player in some records: { heat, pos } (pos: the exact spots the board saw) */
export function collectHits(records, pid) {
  const heat = {}, pos = [];
  for (const r of records) {
    for (const [k, v] of Object.entries((r.hist && r.hist[pid]) || {})) heat[k] = (heat[k] || 0) + v;
    for (const p of (r.pos && r.pos[pid]) || []) pos.push(p);
  }
  return { heat, pos };
}

// ---- the statistics page's filter
export const PERIODS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['365', 'Last year'], ['all', 'All time']];
export const KINDS = [['all', 'Everything'], ['games', 'Games'], ['training', 'Training']];

/** history records in the period (days back from now, seconds) and of the kind */
export function filterHistory(hist, { period = 'all', kind = 'all' } = {}, now = Date.now() / 1000) {
  const from = period === 'all' ? -Infinity : now - (+period || 0) * 86400;
  return (hist || []).filter((r) => (r.ts || 0) >= from
    && (kind === 'all' || (kind === 'training' ? !!r.training : !r.training)));
}
