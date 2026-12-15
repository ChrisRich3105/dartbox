// Tournaments: knockout, round robin, or groups followed by a knockout.
//
// The box stores only the tournament itself (tournaments.json: name, game and settings, format,
// players in seed order). The results come from the history like the league table: a match of a
// tournament is a game whose cfg.tournament = {id, match} names it. The latest finished record
// of a match with exactly that match's two players counts, so undoing a game, deleting it in the
// statistics or replaying a match simply recomputes everything – a later knockout result whose
// players no longer fit (an earlier result changed) is ignored.
//
// Matches are always 1 v 1. A draw (only possible in single-leg games with a round limit) gives
// each player 1 point in a group; in the knockout the match has to be played again.

export const FORMATS = ['ko', 'rr', 'groups'];
export const LIMITS = { ko: [3, 32], rr: [3, 10], groups: [6, 32] };
export const MAX_PLAYERS = 32;
export const POINTS = { win: 2, draw: 1 };

export const formatOk = (format, n) => !!LIMITS[format] && n >= LIMITS[format][0] && n <= LIMITS[format][1];
/** the format that suits n players best */
export const defaultFormat = (n) => (n <= 5 ? 'rr' : n <= 8 ? 'ko' : 'groups');

/** bracket positions of seeds 1..size (size a power of two): 1 and 2 can only meet in the final */
export function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const m = order.length * 2 + 1;
    order = order.flatMap((s) => [s, m - s]);
  }
  return order;
}

/** number of groups for n players: 2, 4 or 8 with 3–6 players each; 2 go through */
export const groupCount = (n) => (n < 12 ? 2 : n < 24 ? 4 : 8);

/** players (seed order) dealt into groups like a snake: 1 2 3 4 | 8 7 6 5 | 9 … */
export function groupsOf(ids) {
  const G = groupCount(ids.length), out = Array.from({ length: G }, () => []);
  ids.forEach((id, k) => {
    const row = Math.floor(k / G), col = k % G;
    out[row % 2 ? G - 1 - col : col].push(id);
  });
  return out;
}

/** round robin schedule (circle method): [[ [a, b], … ] per round]; everyone plays everyone once */
export function roundRobin(ids) {
  const list = ids.length % 2 ? [...ids, null] : [...ids];
  const n = list.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let k = 0; k < n / 2; k++) {
      const a = list[k], b = list[n - 1 - k];
      if (a !== null && b !== null) pairs.push(r % 2 && k === 0 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());               // rotate everyone but the first
  }
  return rounds;
}

/** the tournament this history record is a match of ({id, match}) or null */
export const matchOf = (r) => (r && !r.partial && !r.training && r.cfg && r.cfg.tournament && r.cfg.tournament.id ? r.cfg.tournament : null);

/** result of a record for players a and b: {winner: id | null (draw), score: [a, b] | null, hid, ts} or null */
export function resultFor(r, a, b, cfg = {}) {
  const ids = (r.players || []).map((p) => p.id);
  if (ids.length !== 2 || !ids.includes(a) || !ids.includes(b)) return null;
  if (r.winner && r.winner !== a && r.winner !== b) return null;
  const winner = r.winner || null;                  // no winner: a draw
  let score = null;
  if (r.score && r.score[a] && r.score[b]) {
    const k = +cfg.sets > 1 ? 'sets' : 'legs';
    score = [+r.score[a][k] || 0, +r.score[b][k] || 0];
  }
  return { winner, score, hid: r.id, ts: r.ts || 0 };
}

/** latest record per match key of tournament id: {key: [records, newest first]} */
function recordsByMatch(id, history) {
  const by = {};
  for (const r of history || []) {
    const m = matchOf(r);
    if (!m || m.id !== id) continue;
    (by[m.match] = by[m.match] || []).push(r);
  }
  for (const k of Object.keys(by)) by[k].sort((x, y) => (y.ts || 0) - (x.ts || 0));
  return by;
}

const firstResult = (recs, a, b, cfg) => {
  for (const r of recs || []) { const res = resultFor(r, a, b, cfg); if (res) return res; }
  return null;
};

/** group table: [{id, played, won, drawn, lost, pts, lf, la}] best first */
export function table(ids, matches) {
  const row = Object.fromEntries(ids.map((id, seed) => [id, { id, seed, played: 0, won: 0, drawn: 0, lost: 0, pts: 0, lf: 0, la: 0 }]));
  for (const m of matches) {
    if (!m.result) continue;
    const A = row[m.a], B = row[m.b], { winner, score } = m.result;
    A.played++; B.played++;
    if (winner === null) { A.drawn++; B.drawn++; A.pts += POINTS.draw; B.pts += POINTS.draw; }
    else { const [W, L] = winner === m.a ? [A, B] : [B, A]; W.won++; L.lost++; W.pts += POINTS.win; }
    if (score) { A.lf += score[0]; A.la += score[1]; B.lf += score[1]; B.la += score[0]; }
  }
  const level = (x, y) => x.pts === y.pts && x.lf - x.la === y.lf - y.la && x.lf === y.lf;
  const rows = Object.values(row).sort((x, y) => (y.pts - x.pts) || ((y.lf - y.la) - (x.lf - x.la)) || (y.lf - x.lf) || (x.seed - y.seed));
  // players level on all that: the points of the games among themselves decide (a circle stays level)
  for (let k = 0; k < rows.length;) {
    let e = k + 1;
    while (e < rows.length && level(rows[k], rows[e])) e++;
    const run = rows.slice(k, e), inRun = new Set(run.map((r) => r.id));
    for (const r of run) r.mini = 0;
    for (const m of matches) {
      if (!m.result || !inRun.has(m.a) || !inRun.has(m.b)) continue;
      if (m.result.winner === null) { row[m.a].mini += POINTS.draw; row[m.b].mini += POINTS.draw; } else row[m.result.winner].mini += POINTS.win;
    }
    run.sort((x, y) => (y.mini - x.mini) || (x.seed - y.seed));
    run.forEach((r, j) => { r.tied = j > 0 && r.mini === run[j - 1].mini; });   // shares the place of the one above
    rows.splice(k, run.length, ...run);
    k = e;
  }
  return rows;
}

/**
 * A knockout bracket for entrants (seed order; an entrant is an id or a {label} placeholder).
 * Returns rounds: [[{key, a, b, la, lb, bye, result, winner}]]; a and b are ids or null.
 */
function bracket(entrants, recs, cfg, prefix = 'k') {
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, entrants.length)));
  const order = seedOrder(size);
  const slot = (seed) => (seed <= entrants.length ? entrants[seed - 1] : null);       // null = bye
  const rounds = [];
  let prev = null;
  for (let r = 0, count = size / 2; count >= 1; r++, count /= 2) {
    const round = [];
    for (let m = 0; m < count; m++) {
      let ea, eb;
      if (r === 0) { ea = slot(order[2 * m]); eb = slot(order[2 * m + 1]); }
      else { ea = side(prev[2 * m]); eb = side(prev[2 * m + 1]); }
      const id = (e) => (typeof e === 'string' ? e : null);
      const lab = (e) => (e && typeof e === 'object' ? e.label : null);
      const match = { key: `${prefix}${r}-${m}`, round: r, a: id(ea), b: id(eb), la: lab(ea), lb: lab(eb), bye: false, result: null, winner: null };
      if (r === 0 && (ea === null || eb === null)) {
        match.bye = true;
        match.winner = id(ea) || id(eb);
        if (!match.winner) match.wlabel = lab(ea) || lab(eb);
      } else if (match.a && match.b) {
        match.result = firstResult(recs[match.key], match.a, match.b, cfg);
        if (match.result && match.result.winner) match.winner = match.result.winner;
      }
      round.push(match);
    }
    rounds.push(round);
    prev = round;
  }
  return rounds;
}
/** what goes on from a match: its winner, a placeholder, or null (a bye against a bye) */
function side(m) {
  if (m.winner) return m.winner;
  if (m.bye) return m.wlabel ? { label: m.wlabel } : null;
  return { label: '', from: m.key };
}

/**
 * Everything about tournament T computed from the history:
 * { groups: [{ids, rounds, matches, table, done}] | null, rounds: [[match]] | null (knockout),
 *   matches: [every match to play, in playing order], next: match | null, done, champion, places: [{place, ids}] }
 * A match: {key, a, b, result, winner, …}; playable when a and b are known and it has no winner.
 */
export function tournamentState(T, history) {
  const ids = (T.players || []).map((p) => p.id);
  const cfg = T.cfg || {};
  const recs = recordsByMatch(T.id, history);
  const out = { groups: null, rounds: null, matches: [], next: null, done: false, champion: null, places: [] };

  const rrMatches = (gids, gi) => roundRobin(gids).map((pairs, r) => pairs.map(([a, b]) => {
    const key = `g${gi}/${a}/${b}`;
    const result = firstResult(recs[key], a, b, cfg);
    return { key, group: gi, round: r, a, b, result, winner: result ? result.winner : null };
  }));

  if (T.format === 'rr' || T.format === 'groups') {
    const gs = T.format === 'rr' ? [ids] : groupsOf(ids);
    out.groups = gs.map((gids, gi) => {
      const rounds = rrMatches(gids, gi), matches = rounds.flat();
      return { ids: gids, rounds, matches, table: table(gids, matches), done: matches.every((m) => m.result) };
    });
    // playing order: round 1 of every group, then round 2, …
    const most = Math.max(...out.groups.map((g) => g.rounds.length));
    for (let r = 0; r < most; r++) for (const g of out.groups) out.matches.push(...(g.rounds[r] || []));
  }

  if (T.format === 'rr') {
    const g = out.groups[0];
    out.done = g.done;
    if (out.done) {
      out.champion = g.table[0].id;
      // the table order decides; players level on everything (games among themselves included) share a place
      g.table.forEach((row, k) => {
        if (row.tied) out.places[out.places.length - 1].ids.push(row.id);
        else out.places.push({ place: k + 1, ids: [row.id] });
      });
    }
  } else if (T.format === 'ko' || T.format === 'groups') {
    let entrants;
    if (T.format === 'ko') entrants = ids;
    else {
      const G = out.groups.length, letter = (gi) => String.fromCharCode(65 + gi);
      const allDone = out.groups.every((g) => g.done);
      const pick = (gi, k) => (allDone ? out.groups[gi].table[k].id : { label: `${letter(gi)}${k + 1}` });
      // group winners first (seeds 1..G), then the runners-up: no two of a group meet in round 1
      entrants = [...Array.from({ length: G }, (_, gi) => pick(gi, 0)), ...Array.from({ length: G }, (_, gi) => pick(gi, 1))];
    }
    out.rounds = bracket(entrants, recs, cfg);
    out.matches.push(...out.rounds.flat().filter((m) => !m.bye));
    const final = out.rounds[out.rounds.length - 1][0];
    if (final.winner) {
      out.done = true;
      out.champion = final.winner;
      out.places.push({ place: 1, ids: [final.winner] });
      // losers of each round share a place: final 2, semi-finals 3, quarter-finals 5, …
      for (let r = out.rounds.length - 1; r >= 0; r--) {
        const losers = out.rounds[r].filter((m) => !m.bye && m.winner).map((m) => (m.winner === m.a ? m.b : m.a));
        if (losers.length) out.places.push({ place: out.places.reduce((a, p) => a + p.ids.length, 0) + 1, ids: losers });
      }
      if (T.format === 'groups') {
        const out2 = new Set(out.places.flatMap((p) => p.ids));
        const rest = out.groups.flatMap((g) => g.table.slice(2).map((row) => row.id)).filter((id) => !out2.has(id));
        if (rest.length) out.places.push({ place: out.places.reduce((a, p) => a + p.ids.length, 0) + 1, ids: rest });
      }
    }
  }
  out.next = out.matches.find((m) => playable(m)) || null;
  out.played = out.matches.filter((m) => m.winner || (m.group !== undefined && m.result)).length;
  out.total = out.matches.length;
  return out;
}

export const playable = (m) => !!(m && m.a && m.b && !m.bye && !m.winner && !(m.group !== undefined && m.result));

/** knockout round name from the end: 0 = final, 1 = semi-final, 2 = quarter-final, else "Round n" */
export function roundName(r, count) {
  const fromEnd = count - 1 - r;
  return fromEnd === 0 ? 'Final' : fromEnd === 1 ? 'Semi-finals' : fromEnd === 2 ? 'Quarter-finals' : `Round ${r + 1}`;
}
