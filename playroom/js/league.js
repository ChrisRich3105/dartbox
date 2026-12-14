// Office league: an Elo table computed from the history.
//
// A game counts for the league when it was started as a league game (record.league), finished
// normally, was played by people only (no computer opponents) and had at least two sides – any
// game, any number of players or teams. Nothing is stored besides the history and the season
// list, so deleting a record from the statistics simply recomputes the table.
//
// Elo: expected score E = 1 / (1 + 10^((Rb - Ra) / 400)). A side's rating is the average of its
// members. A game is scored as head-to-head results between every two sides, by finishing place
// (record.places, see engine.js): the better place scores S = 1, the same place 0.5 (a draw),
// a decided place beats an undecided one, and two undecided sides do not play each other.
// Every member gets K * Σ(S - E) / (sides - 1), so a game of any size weighs like a 1 v 1 –
// and with two sides it is the plain Elo formula. New players move faster (K_NEW for their first
// NEW_GAMES games) and are marked provisional until then.
import { openPlace } from './engine.js';

export const START = 1000;
export const K = 32;
export const K_NEW = 48;
export const NEW_GAMES = 5;
/** the games the league page sets up for the suggested 1 v 1 / 2 v 2 line-up (any match game can be a league game) */
export const LEAGUE_TYPES = ['x01', 'cricket'];

export const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const isBot = (id) => String(id).startsWith('bot:');

/**
 * The sides of a league record ([[ids], …]) and their places ([place or null, …], null =
 * undecided), or null when it does not count. Records saved before places existed only know
 * the winner: the winner is 1st, the others undecided; no winner = a draw between everyone.
 */
export function resultOf(r) {
  if (!r || !r.league || r.partial || r.training) return null;
  const sides = r.teams || (r.players || []).map((p) => [p.id]);
  const all = sides.flat();
  if (sides.length < 2 || sides.some((ids) => !ids.length) || all.some(isBot) || new Set(all).size !== all.length) return null;
  if (r.places) {
    const places = sides.map((ids) => r.places[ids[0]] ?? null);
    return places.some((p) => p !== null) ? { sides, places } : null;
  }
  const winners = r.teams ? r.winners || [] : r.winner ? [r.winner] : [];
  if (!winners.length) return { sides, places: sides.map(() => 1) };
  const w = sides.findIndex((ids) => ids.includes(winners[0]));
  return w < 0 ? null : { sides, places: sides.map((_, k) => (k === w ? 1 : null)) };
}

/** score of side a against side b (1, 0.5, 0), or null when neither has a place (they did not play it out) */
export function pairScore(places, a, b) {
  const pa = places[a], pb = places[b];
  if (pa === null && pb === null) return null;
  const open = openPlace(places);
  const ea = pa ?? open, eb = pb ?? open;
  return ea < eb ? 1 : ea > eb ? 0 : 0.5;
}

/** 'W' alone in 1st place, 'D' sharing it, 'L' otherwise */
export const resultsOf = (places) => {
  const firsts = places.filter((p) => p === 1).length;
  return places.map((p) => (p === 1 ? (firsts > 1 ? 'D' : 'W') : 'L'));
};

/**
 * Rating change of every player for one game: sides [[ids], …], places as in resultOf,
 * ratingOf(id) and gamesOf(id). Returns { delta: {id: d}, pairs: [[a, b, score of a]] } or null
 * when no pair counts.
 */
export function gameDeltas(sides, places, ratingOf, gamesOf) {
  const rating = sides.map((ids) => avg(ids.map(ratingOf)));
  const sum = sides.map(() => 0), pairs = [];
  sides.forEach((_, a) => sides.forEach((__, b) => {
    if (a === b) return;
    const sc = pairScore(places, a, b);
    if (sc === null) return;
    sum[a] += sc - expected(rating[a], rating[b]);
    pairs.push([a, b, sc]);
  }));
  if (!pairs.length) return null;
  const delta = {};
  sides.forEach((ids, k) => { for (const id of ids) delta[id] = ((gamesOf(id) < NEW_GAMES ? K_NEW : K) * sum[k]) / (sides.length - 1); });
  return { delta, pairs };
}

const inSeason = (r, season) => !season || ((r.ts || 0) >= (season.start || 0) && (!season.end || r.ts < season.end));

function blank(id, name) {
  return { id, name, rating: START, peak: START, games: 0, wins: 0, losses: 0, draws: 0, form: [], streak: 0,
    points: 0, darts: 0, t180: 0, highCo: 0, singles: 0, doubles: 0, trend: [], vs: {}, last: 0 };
}

/**
 * Elo table for one season.
 * names: { pid: name } for current names (records keep the name of the day as a fallback).
 * Returns { table, matches, pairs }:
 *   table   – players sorted by rating (provisional players after the established ones)
 *   matches – oldest first: { id, ts, type, title, sides, places, result: ['W'|'D'|'L' per side], before: {pid: rating}, delta: {pid: d} }
 *   pairs   – doubles partnerships: { ids, games, wins }
 */
export function computeLeague(history, season = null, names = {}) {
  const ps = new Map();
  const get = (id, rec) => {
    if (!ps.has(id)) ps.set(id, blank(id, names[id] || ((rec.players || []).find((p) => p.id === id) || {}).name || '?'));
    return ps.get(id);
  };
  const matches = [];
  const pairs = new Map();
  for (const r of [...history].sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
    if (!inSeason(r, season)) continue;
    const res = resultOf(r);
    if (!res) continue;
    const { sides, places } = res;
    const gd = gameDeltas(sides, places, (id) => get(id, r).rating, (id) => get(id, r).games);
    if (!gd) continue;
    const { delta } = gd;
    const result = resultsOf(places);
    const before = {};
    for (const id of sides.flat()) before[id] = get(id, r).rating;
    for (const [a, b, sc] of gd.pairs) {                    // head to head, per counted pair
      for (const id of sides[a]) for (const o of sides[b]) {
        const v = get(id, r).vs[o] || (get(id, r).vs[o] = { games: 0, wins: 0 });
        v.games++; if (sc === 1) v.wins++;
      }
    }
    sides.forEach((ids, k) => {
      const res = result[k];
      for (const id of ids) {
        const p = get(id, r);
        p.rating += delta[id];
        p.peak = Math.max(p.peak, p.rating);
        p.games++;
        p.last = r.ts;
        if (ids.length > 1) p.doubles++; else p.singles++;
        if (res === 'W') p.wins++; else if (res === 'L') p.losses++; else p.draws++;
        p.form = [...p.form, res].slice(-5);
        p.streak = res === 'D' ? 0 : res === 'W' ? Math.max(0, p.streak) + 1 : Math.min(0, p.streak) - 1;
        p.trend.push({ ts: r.ts, rating: p.rating });
        const st = (r.stats || {})[id] || {};
        if (r.stype === 'x01' || r.type === 'x01') {
          p.points += +st.points || 0; p.darts += +st.darts || 0;
          p.t180 += +st.t180 || 0; p.highCo = Math.max(p.highCo, +st.highCo || 0);
        }
      }
      if (ids.length === 2) {
        const key = [...ids].sort().join('|');
        const pr = pairs.get(key) || { ids: [...ids].sort(), games: 0, wins: 0 };
        pr.games++; if (res === 'W') pr.wins++;
        pairs.set(key, pr);
      }
    });
    matches.push({ id: r.id, ts: r.ts, type: r.type, title: r.title, sides, places, result, before, delta });
  }
  const table = [...ps.values()].map((p) => ({ ...p, provisional: p.games < NEW_GAMES,
    avg: p.darts ? Math.round((p.points / p.darts) * 300) / 100 : null }));
  table.sort((a, b) => (a.provisional - b.provisional) || (b.rating - a.rating) || (b.games - a.games));
  table.forEach((p, k) => { p.rank = k + 1; });
  return { table, matches, pairs: [...pairs.values()] };
}

/** YYYY-MM of a timestamp (seconds) in local time */
export const monthKey = (ts) => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/**
 * One month across all seasons: per-player rating change, record and X01 numbers, plus awards.
 * results: [{ matches }] from computeLeague (one per season); hist: history records by id.
 */
export function monthStats(results, month, byId = {}, names = {}) {
  const per = new Map();
  const one = (id, r) => {
    if (!per.has(id)) per.set(id, { id, name: names[id] || ((r && r.players) || []).find((p) => p.id === id)?.name || '?',
      delta: 0, games: 0, wins: 0, points: 0, darts: 0, t180: 0, highCo: 0 });
    return per.get(id);
  };
  const matches = results.flatMap((x) => x.matches).filter((m) => monthKey(m.ts) === month);
  const pairs = new Map();
  for (const m of matches) {
    const r = byId[m.id];
    m.sides.forEach((ids, k) => {
      const won = m.result[k] === 'W';
      for (const id of ids) {
        const p = one(id, r);
        p.delta += m.delta[id]; p.games++; if (won) p.wins++;
        const st = (r && r.stats && r.stats[id]) || {};
        if (m.type === 'x01') { p.points += +st.points || 0; p.darts += +st.darts || 0; p.t180 += +st.t180 || 0; p.highCo = Math.max(p.highCo, +st.highCo || 0); }
      }
      if (ids.length === 2) {
        const key = [...ids].sort().join('|');
        const pr = pairs.get(key) || { ids: [...ids].sort(), games: 0, wins: 0 };
        pr.games++; if (won) pr.wins++;
        pairs.set(key, pr);
      }
    });
  }
  const players = [...per.values()].map((p) => ({ ...p, avg: p.darts ? Math.round((p.points / p.darts) * 300) / 100 : null }))
    .sort((a, b) => b.delta - a.delta);
  const best = (list, key, min = () => true) => {
    const c = list.filter((p) => min(p) && p[key] > 0).sort((a, b) => b[key] - a[key]);
    return c.length ? { ...c[0], value: c[0][key] } : null;
  };
  const duo = [...pairs.values()].filter((p) => p.games >= 2)
    .map((p) => ({ ...p, pct: p.wins / p.games })).sort((a, b) => b.pct - a.pct || b.games - a.games)[0] || null;
  return {
    month, games: matches.length, players,
    awards: {
      climber: best(players, 'delta', (p) => p.games >= 3),       // player of the month
      average: best(players, 'avg', (p) => p.darts >= 45),        // ≥ 15 visits
      t180: best(players, 't180'),
      checkout: best(players, 'highCo'),
      ironman: best(players, 'games'),
      duo: duo && duo.wins ? duo : null,
    },
  };
}

/** months with league games, newest first */
export const leagueMonths = (results) => [...new Set(results.flatMap((x) => x.matches).map((m) => monthKey(m.ts)))].sort().reverse();

/**
 * Teams from the table: 4 players → 1st & 4th v 2nd & 3rd, 2 players → 1 v 1.
 * ratingOf(id) gives the current rating (START for newcomers).
 * Returns { sides: [[ids], [ids]], p0, order } – side 0 is the weaker side and throws first;
 * order is the setup list (players are dealt into teams alternately, so it is also the throw order).
 */
export function lineup(ids, ratingOf) {
  if (ids.length !== 2 && ids.length !== 4) return null;
  const r = (id) => ratingOf(id) ?? START;
  const s = [...ids].sort((a, b) => r(b) - r(a));
  let sides = ids.length === 4 ? [[s[0], s[3]], [s[1], s[2]]] : [[s[0]], [s[1]]];
  const rt = (side) => avg(side.map(r));
  if (rt(sides[0]) >= rt(sides[1])) sides = [sides[1], sides[0]];       // tie: 2nd & 3rd throw first
  const p0 = expected(rt(sides[0]), rt(sides[1]));
  const order = sides[0].length === 2 ? [sides[0][0], sides[1][0], sides[0][1], sides[1][1]] : [sides[0][0], sides[1][0]];
  return { sides, p0, order };
}

/** rating change of every player for a win of side 0 / a win of side 1 */
export function stakes(sides, ratingOf, gamesOf = () => NEW_GAMES) {
  const r = (id) => ratingOf(id) ?? START;
  const p0 = expected(avg(sides[0].map(r)), avg(sides[1].map(r)));
  const k = (id) => (gamesOf(id) < NEW_GAMES ? K_NEW : K);
  const out = (s0) => Object.fromEntries(sides.flatMap((ids, j) => ids.map((id) => [id, k(id) * ((j === 0 ? s0 : 1 - s0) - (j === 0 ? p0 : 1 - p0))])));
  return { p0, win0: out(1), win1: out(0) };
}

/**
 * From more than four people present, the four to play next: fewest league games today first,
 * then whoever waited longest. Returns ids.
 */
export function nextFour(ids, todayGames = {}, lastPlayed = {}) {
  return [...ids].sort((a, b) => (todayGames[a] || 0) - (todayGames[b] || 0) || (lastPlayed[a] || 0) - (lastPlayed[b] || 0)).slice(0, 4);
}
