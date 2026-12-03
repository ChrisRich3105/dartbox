// Office league: an Elo table computed from the history.
//
// A game counts for the league when it was started as a league game (record.league), finished
// normally, was played by people only (no computer opponents) and had exactly two equal sides:
// 1 v 1 or 2 v 2. Nothing is stored besides the history and the season list, so deleting a
// record from the statistics simply recomputes the table.
//
// Elo: expected score E = 1 / (1 + 10^((Rb - Ra) / 400)). A side's rating is the average of its
// members; every member gets K * (S - E), with S = 1 win, 0.5 draw, 0 loss. New players move
// faster (K_NEW for their first NEW_GAMES games) and are marked provisional until then.

export const START = 1000;
export const K = 32;
export const K_NEW = 48;
export const NEW_GAMES = 5;
export const LEAGUE_TYPES = ['x01', 'cricket'];

export const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const isBot = (id) => String(id).startsWith('bot:');

/** the two sides of a record ([[ids], [ids]]) and the score of side 0 (1, 0.5, 0), or null */
export function sidesOf(r) {
  if (!r || !r.league || r.partial || r.training) return null;
  const sides = r.teams || (r.players || []).map((p) => [p.id]);
  if (sides.length !== 2 || sides[0].length !== sides[1].length || sides[0].length > 2 || !sides[0].length) return null;
  if (sides.flat().some(isBot) || new Set(sides.flat()).size !== sides.flat().length) return null;
  const winners = r.teams ? r.winners || [] : r.winner ? [r.winner] : [];
  const s0 = !winners.length ? 0.5 : sides[0].includes(winners[0]) ? 1 : sides[1].includes(winners[0]) ? 0 : null;
  return s0 === null ? null : { sides, s0 };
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
 *   matches – oldest first: { id, ts, type, title, sides, s0, before: {pid: rating}, delta: {pid: d}, p0 }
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
    const sd = sidesOf(r);
    if (!sd) continue;
    const { sides, s0 } = sd;
    const rating = sides.map((ids) => avg(ids.map((id) => get(id, r).rating)));
    const p0 = expected(rating[0], rating[1]);
    const before = {}, delta = {};
    sides.forEach((ids, k) => {
      const score = k === 0 ? s0 : 1 - s0;
      const e = k === 0 ? p0 : 1 - p0;
      for (const id of ids) {
        const p = get(id, r);
        before[id] = p.rating;
        delta[id] = (p.games < NEW_GAMES ? K_NEW : K) * (score - e);
      }
    });
    sides.forEach((ids, k) => {
      const score = k === 0 ? s0 : 1 - s0;
      const opp = sides[1 - k];
      for (const id of ids) {
        const p = get(id, r);
        p.rating += delta[id];
        p.peak = Math.max(p.peak, p.rating);
        p.games++;
        p.last = r.ts;
        if (ids.length === 2) p.doubles++; else p.singles++;
        const res = score === 1 ? 'W' : score === 0 ? 'L' : 'D';
        if (res === 'W') p.wins++; else if (res === 'L') p.losses++; else p.draws++;
        p.form = [...p.form, res].slice(-5);
        p.streak = res === 'D' ? 0 : res === 'W' ? Math.max(0, p.streak) + 1 : Math.min(0, p.streak) - 1;
        p.trend.push({ ts: r.ts, rating: p.rating });
        for (const o of opp) {
          const v = p.vs[o] || (p.vs[o] = { games: 0, wins: 0 });
          v.games++; if (res === 'W') v.wins++;
        }
        const st = (r.stats || {})[id] || {};
        if (r.stype === 'x01' || r.type === 'x01') {
          p.points += +st.points || 0; p.darts += +st.darts || 0;
          p.t180 += +st.t180 || 0; p.highCo = Math.max(p.highCo, +st.highCo || 0);
        }
      }
      if (ids.length === 2) {
        const key = [...ids].sort().join('|');
        const pr = pairs.get(key) || { ids: [...ids].sort(), games: 0, wins: 0 };
        pr.games++; if (score === 1) pr.wins++;
        pairs.set(key, pr);
      }
    });
    matches.push({ id: r.id, ts: r.ts, type: r.type, title: r.title, sides, s0, before, delta, p0 });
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
      const score = k === 0 ? m.s0 : 1 - m.s0;
      for (const id of ids) {
        const p = one(id, r);
        p.delta += m.delta[id]; p.games++; if (score === 1) p.wins++;
        const st = (r && r.stats && r.stats[id]) || {};
        if (m.type === 'x01') { p.points += +st.points || 0; p.darts += +st.darts || 0; p.t180 += +st.t180 || 0; p.highCo = Math.max(p.highCo, +st.highCo || 0); }
      }
      if (ids.length === 2) {
        const key = [...ids].sort().join('|');
        const pr = pairs.get(key) || { ids: [...ids].sort(), games: 0, wins: 0 };
        pr.games++; if (score === 1) pr.wins++;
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
