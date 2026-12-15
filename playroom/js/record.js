// The history record of a finished game or training session (what /api/history stores).
// Used wherever a game is hosted: the box's game service and, as a fallback, a browser tab.

/** the history record of game g (see the server's /api/history) */
export function historyRecord(g, partial) {
  const G = g.constructor, s = g.s;
  // players are always the people (the server filters history by them); teams add who played with whom
  const people = g.people.map((p) => ({ id: p.id, name: p.name }));
  const won = s.winner !== null && s.winner !== undefined;
  const ids = (i) => (g.teamMode ? s.players[i].members.map((k) => people[k].id) : [s.players[i].id]);
  return {
    type: G.id, stype: G.stype, title: G.title, training: !!G.training, partial, cfg: g.cfg,
    ...(g.cfg.league ? { league: true } : {}),
    players: people,
    winner: won && !g.teamMode ? s.players[s.winner].id : null,
    ranking: (s.ranking || []).flatMap(ids),
    // finishing place per person (team mates share their team's); players still undecided are left out
    ...(s.places ? { places: Object.fromEntries(s.places.flatMap((pl, i) => (pl === null ? [] : ids(i).map((pid) => [pid, pl])))) } : {}),
    stats: Object.fromEntries(people.map((p, k) => [p.id, g.summary(k)])),
    hist: Object.fromEntries(people.map((p, k) => [p.id, (s.hist && s.hist[k]) || {}])),
    pos: Object.fromEntries(people.map((p, k) => [p.id, (s.pos && s.pos[k]) || []])),
    // legs and sets won (a tournament shows "3–1")
    ...(g.teamMode || G.training ? {} : { score: Object.fromEntries(s.players.map((p, i) => [p.id, { legs: s.legsWon[i], sets: s.setsWon[i] }])) }),
    ...(g.teamMode ? { teams: s.players.map((_, i) => ids(i)), winners: won ? ids(s.winner) : [] } : {}),
  };
}
